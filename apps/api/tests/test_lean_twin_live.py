"""Automated tests always use demo replies. The paid check is a separate manual command.

Exercise the real chat boundary using synthetic focused targets, without a project or DB.
"""

import argparse
import json
import os
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from pydantic import SecretStr

from portfolio_api.lean_chat import (
    TwinChatChange,
    TwinChatRequest,
    TwinChatResponse,
    TwinChatTarget,
    TwinChatTurn,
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
            context="People / Production · Early shift",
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
                    "Adds a production operator. "
                    "Qualifications and assignment are separate from department staffing.",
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


def _manual_check(area: str) -> None:
    prompt, expected = _CASES[area]
    try:
        reply = chat_about_twin(prompt, Settings(_env_file=None))
    except HTTPException as error:
        if (error.headers or {}).get("X-Twin-Error") == "provider-access":
            raise SystemExit("Provider access denied. No further calls.") from error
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


@pytest.fixture
def offline() -> Settings:
    return Settings(
        _env_file=None, earnings_agent_api_key=SecretStr("offline"), earnings_agent_model="offline"
    )


@pytest.mark.parametrize("area", _CASES)
def test_provider_scope_has_one_action_and_no_unrelated_context(
    area: str, offline: Settings
) -> None:
    prompt, expected = _CASES[area]
    turn = prompt.model_copy(
        update={"history": [TwinChatTurn(role="user", text="other turn")], "allow_lookup": True}
    )
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        content = TwinChatResponse(
            reply="Proposed", questions=[], changes=[expected]
        ).model_dump_json(exclude_unset=True)
        choice = {"finish_reason": "stop", "message": {"content": content}}
        send.return_value.__enter__.return_value.read.return_value = json.dumps(
            {"choices": [choice], "model": "offline"}
        ).encode()
        assert chat_about_twin(turn, offline).changes == [expected]
        assert send.call_count == 1
        body = json.loads(send.call_args.args[0].data)
    assert json.loads(body["messages"][1]["content"][0]["text"])["history"] == []
    assert len(body["messages"][0]["content"]) < 2000
    format_spec = body["response_format"]["json_schema"]
    assert format_spec["strict"] is True
    schema = format_spec["schema"]
    properties = schema["properties"]
    assert set(properties) == {"reply", "questions", "changes"}
    assert properties["changes"]["maxItems"] == 1
    edit = schema["$defs"][properties["changes"]["items"]["$ref"].split("/")[-1]]
    assert ("values" in edit["properties"]) == (area == "equipment")
    if area != "equipment":
        ref = edit["properties"]["fields"]["items"]["$ref"]
        keys = schema["$defs"][ref.split("/")[-1]]["properties"]["key"]["enum"]
        assert (
            set(keys)
            == {
                "map": {"gate", "gateWall", "gatePositionM", "gateWidthM"},
                "people": {"skills", "shift"},
                "materials": {"pack", "quantity", "twoSigmaPct", "massKg", "heightMm"},
            }[area]
        )


def test_worker_prompt_uses_the_supplied_numbered_slot(offline: Settings) -> None:
    prompt, _ = _CASES["people"]
    first, second, slot = prompt.targets
    slot = slot.model_copy(update={"id": "create:operator:3", "label": "New operator · 3"})
    turn = prompt.model_copy(
        update={
            "targets": [first, slot, second],
            "history": [TwinChatTurn(role="user", text=_CASES["equipment"][0].message)],
            "allow_lookup": True,
        }
    )
    edit = _edit(slot.id, shift="early", skills="equipment:F1,equipment:F2")
    with patch("portfolio_api.lean_chat.complete") as complete:
        complete.return_value = TwinChatResponse(
            reply="Proposed", questions=[], changes=[edit]
        ).model_dump_json(exclude_unset=True)
        assert chat_about_twin(turn, offline).changes == [edit]
        instructions = complete.call_args.args[1]
        assert '"create:operator:3"' in instructions
        assert "create:operator:1" not in instructions
        assert complete.call_count == 1


def test_existing_gates_and_packs_do_not_receive_add_instructions() -> None:
    from portfolio_api.lean_chat import _focused_turn

    for area, text in [
        ("map", "Set gate G1 width to 3 m"),
        ("materials", "Change pack P2 to 160 kg ±10%"),
    ]:
        prompt, _ = _CASES[area]
        assert _focused_turn(prompt.model_copy(update={"message": text})) is None


@pytest.mark.parametrize(
    ("area", "wrong"),
    [
        ("people", _edit("equipment:F1", name="Wrong target")),
        ("people", _edit("create:operator:1", shift="early", skills="equipment:F1")),
        ("people", _edit("create:operator:1", shift="late", skills="equipment:F1,equipment:F2")),
        (
            "people",
            _edit(
                "create:operator:1",
                shift="early",
                skills="equipment:F1,equipment:F2",
                assignment="equipment:F1",
            ),
        ),
        ("materials", _edit("material:base", quantity="160", twoSigmaPct="10")),
        ("materials", _edit("material:base", pack="new", quantity="160")),
        ("materials", _edit("material:base", pack="new", quantity="-1", twoSigmaPct="10")),
        ("materials", _edit("material:base", pack="new", quantity="160 kg", twoSigmaPct="10")),
        ("map", _edit("location:RT", gate="G1", gateWidthM="2")),
        ("map", _edit("location:RT", gate="new", gateWidthM="0")),
        ("map", _edit("location:RT", gate="new", gatePositionM="1e999")),
        ("map", _edit("location:RT", gate="new", name="Other room")),
        # Observed on the deployed version. Only a distribution can use an empty list.
        ("map", TwinChatChange(id="location:RT", values=[], reason="Gate", assumption=False)),
        (
            "materials",
            TwinChatChange(id="material:base", values=[], reason="Pack", assumption=False),
        ),
    ],
)
def test_wrong_or_incomplete_action_is_never_previewed(
    area: str, wrong: TwinChatChange | TwinObjectChange, offline: Settings
) -> None:
    prompt, _ = _CASES[area]
    with patch("portfolio_api.lean_chat.complete") as complete:
        complete.return_value = TwinChatResponse(
            reply="Proposed", questions=[], changes=[wrong]
        ).model_dump_json(exclude_unset=True)
        with pytest.raises(HTTPException) as caught:
            chat_about_twin(prompt, offline)
        assert caught.value.status_code == 502 and complete.call_count == 1
        assert (caught.value.headers or {}).get("X-Twin-Error") == "invalid-reply"


def test_correcting_an_object_cannot_offer_a_numeric_action(offline: Settings) -> None:
    prompt, gate = _CASES["map"]
    turn = prompt.model_copy(
        update={
            "message": "Bitte doch an der Südwand.",
            "focus": gate.id,
            "targets": [*prompt.targets, *_CASES["equipment"][0].targets],
        }
    )
    with patch("portfolio_api.lean_chat.complete") as complete:
        edit = _edit(gate.id, gate="new", gateWall="S")
        complete.return_value = TwinChatResponse(
            reply="Vorschlag", questions=[], changes=[edit]
        ).model_dump_json(exclude_unset=True)
        assert chat_about_twin(turn, offline).changes == [edit]
        schema = complete.call_args.args[2].schema.model_json_schema()
        assert schema["properties"]["changes"]["items"] == {"$ref": "#/$defs/TwinObjectChange"}


def test_qualified_worker_in_german_uses_named_references_only(offline: Settings) -> None:
    prompt, _ = _CASES["people"]
    text = "Bitte eine neue Person für die Spätschicht, die für F1 und F2 qualifiziert ist."
    turn = prompt.model_copy(update={"message": text})
    edit = _edit("create:operator:1", shift="late", skills="equipment:F2, equipment:F1")
    with patch("portfolio_api.lean_chat.complete") as complete:
        complete.return_value = TwinChatResponse(
            reply="Vorschlag", questions=[], changes=[edit]
        ).model_dump_json(exclude_unset=True)
        assert chat_about_twin(turn, offline).changes == [edit]
        schema = complete.call_args.args[2].schema.model_json_schema()
        assert schema["properties"]["changes"]["maxItems"] == 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Manual Factory Twin model check")
    parser.add_argument("--paid", action="store_true", help="Allow paid model requests")
    parser.add_argument("areas", nargs="+", choices=list(_CASES))
    args = parser.parse_args()
    if not args.paid or os.getenv("FACTORY_TWIN_LIVE_TEST") != "1":
        parser.error("Paid checks require --paid and FACTORY_TWIN_LIVE_TEST=1")
    for requested in dict.fromkeys(args.areas):
        _manual_check(requested)
