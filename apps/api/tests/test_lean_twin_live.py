"""Four paid provider calls only with FACTORY_TWIN_LIVE_TEST=1 and explicit env settings.

Exercise the real chat boundary using synthetic focused targets, without a project or DB.
"""

import os

import pytest
from fastapi import HTTPException

from portfolio_api.lean_chat import (
    TwinChatChange,
    TwinChatRequest,
    TwinChatResponse,
    TwinChatTarget,
    TwinObjectChange,
    TwinObjectField,
    chat_about_twin,
)
from portfolio_api.settings import Settings


def _target(key: str, label: str, current: str, impact: str = "") -> TwinChatTarget:
    return TwinChatTarget(
        id=key, label=label, current=current, impact=impact, kind="object", unit=""
    )


def _edit(key: str, **fields: str) -> TwinObjectChange:
    return TwinObjectChange(
        id=key,
        fields=[TwinObjectField(key=k, value=v) for k, v in fields.items()],
        reason="Requested edit",
        assumption=False,
    )


_CASES: dict[str, tuple[TwinChatRequest, TwinChatChange | TwinObjectChange]] = {
    "equipment": (
        TwinChatRequest(
            message="Could you please increase the maximum capacity of M1 to 350kg?",
            context="Equipment",
            history=[],
            targets=[
                TwinChatTarget(
                    id="capacity:M1",
                    label="M1 · Maximum batch size",
                    kind="number",
                    current="280",
                    unit="kg",
                    impact="Existing recipe quantities stay fixed.",
                )
            ],
        ),
        TwinChatChange(id="capacity:M1", values=[350], reason="Requested limit", assumption=False),
    ),
    "people": (
        TwinChatRequest(
            message="Could you please add a new worker to the early shift "
            "that is qualified for F1 and F2?",
            context="People",
            history=[],
            targets=[
                _target(
                    "equipment:F1",
                    "Equipment · F1",
                    "Existing equipment",
                    "Qualification reference only.",
                ),
                _target(
                    "equipment:F2",
                    "Equipment · F2",
                    "Existing equipment",
                    "Qualification reference only.",
                ),
                _target(
                    "create:operator:1",
                    "New operator · 1",
                    "Not added",
                    "Adds a production operator. Qualifications and assignment are separate.",
                ),
            ],
        ),
        _edit("create:operator:1", shift="early", skills="equipment:F1,equipment:F2"),
    ),
    "map": (
        TwinChatRequest(
            message="Add a gate to the selected room.",
            context="Plant map",
            history=[],
            targets=[
                _target(
                    "location:RT",
                    "Location · Thaw",
                    "Thaw · Room · 55 × 82 m · No gates",
                    "Selected room · Plant map · 800 × 500 m.",
                )
            ],
        ),
        _edit("location:RT", gate="new"),
    ),
    "materials": (
        TwinChatRequest(
            message="Add pack 160 kg, ±10% for Base resin.",
            context="Materials",
            history=[],
            targets=[
                _target(
                    "material:base",
                    "Material · Base resin",
                    "Base resin · Raw material · 200 kg per Drum · 2 per slot",
                    "Packaging does not rescale recipes.",
                )
            ],
        ),
        _edit("material:base", pack="new", quantity="160", twoSigmaPct="10"),
    ),
}


def test_focused_chat_fixtures() -> None:
    for prompt, expected in _CASES.values():
        TwinChatResponse(reply="Proposed", questions=[], changes=[expected]).verify(prompt)


@pytest.mark.skipif(os.getenv("FACTORY_TWIN_LIVE_TEST") != "1", reason="Paid provider opt-in")
@pytest.mark.parametrize("area", _CASES)
def test_live_focused_chat(area: str) -> None:
    prompt, expected = _CASES[area]
    try:
        reply = chat_about_twin(prompt, Settings(_env_file=None))
    except HTTPException as error:
        if (error.headers or {}).get("X-Twin-Error") == "provider-access":
            pytest.exit("Provider access denied. Stopping before additional calls.", returncode=1)
        raise
    assert not reply.questions and not reply.backlog
    assert len(reply.changes) == 1
    change = reply.changes[0]
    assert change.id == expected.id
    if isinstance(expected, TwinChatChange):
        assert isinstance(change, TwinChatChange)
        assert change.values == expected.values
        return
    assert isinstance(change, TwinObjectChange)
    fields = {f.key: f.value.strip() for f in change.fields}
    wanted = {f.key: f.value for f in expected.fields}
    if area == "people":
        fields["skills"] = ",".join(sorted(s.strip() for s in fields["skills"].split(",")))
        assert fields.pop("assignment", "none") == "none"
        assert fields.pop("training", "none") == "none"
    if area == "materials":
        assert fields.pop("container", "Drum").casefold() == "drum"
        assert fields.pop("containersPerSlot", "2") == "2"
        for key in ("quantity", "twoSigmaPct"):
            assert float(fields.pop(key)) == float(wanted.pop(key))
    assert fields == wanted


def test_provider_scope_has_one_action_and_no_unrelated_context() -> None:
    from unittest.mock import patch

    from pydantic import SecretStr

    from portfolio_api.agent_router import TwinContext
    from portfolio_api.lean_chat import TwinChatTurn

    settings = Settings(
        _env_file=None, earnings_agent_api_key=SecretStr("offline"), earnings_agent_model="offline"
    )
    for prompt, expected in _CASES.values():
        turn = prompt.model_copy(
            update={"history": [TwinChatTurn(role="user", text="other turn")], "allow_lookup": True}
        )
        with patch("portfolio_api.lean_chat.complete") as complete:
            complete.return_value = TwinChatResponse(
                reply="Proposed", questions=[], changes=[expected]
            ).model_dump_json(exclude_unset=True)
            assert chat_about_twin(turn, settings).changes == [expected]
            assert complete.call_count == 1
            context = complete.call_args.args[2]
            assert isinstance(context, TwinContext)
            assert context.metadata["history"] == []
            assert len(complete.call_args.args[1]) < 2000
            properties = context.schema.model_json_schema()["properties"]
            assert set(properties) == {"reply", "questions", "changes"}
            assert properties["changes"]["maxItems"] == 1


def test_existing_gates_and_packs_do_not_receive_add_instructions() -> None:
    from portfolio_api.lean_chat import _focused_turn

    for area, text in [
        ("map", "Set gate G1 width to 3 m"),
        ("materials", "Change pack P2 to 160 kg ±10%"),
    ]:
        prompt, _ = _CASES[area]
        assert _focused_turn(prompt.model_copy(update={"message": text})) is None


def test_worker_qualifications_never_authorize_equipment_changes() -> None:
    from unittest.mock import patch

    from pydantic import SecretStr

    prompt, _ = _CASES["people"]
    settings = Settings(
        _env_file=None, earnings_agent_api_key=SecretStr("offline"), earnings_agent_model="offline"
    )
    with patch("portfolio_api.lean_chat.complete") as complete:
        complete.return_value = TwinChatResponse(
            reply="Proposed", questions=[], changes=[_edit("equipment:F1", name="Wrong target")]
        ).model_dump_json(exclude_unset=True)
        with pytest.raises(HTTPException) as caught:
            chat_about_twin(prompt, settings)
        assert caught.value.status_code == 502
