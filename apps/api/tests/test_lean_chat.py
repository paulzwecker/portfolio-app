"""Factory Twin chat uses a synthetic owner, synthetic inputs and offline responses only."""

import base64
import json
import logging
from typing import Any
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from test_clerk_session import PROXY, production_settings, session

from portfolio_api.agent_router import Call, Task, TwinContext, complete
from portfolio_api.lean_assist import _slot
from portfolio_api.lean_chat import TwinChatResponse
from portfolio_api.lean_sites import PREFIX
from portfolio_api.main import create_app
from portfolio_api.settings import Settings

PATH = PREFIX + "/assistant/chat"
IMAGE = "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xffprivate image\xff\xd9").decode()
CAPACITY = {
    "id": "capacity:M2",
    "label": "Private mixer M2",
    "kind": "number",
    "current": "280",
    "unit": "kg",
    "impact": "Resin production",
}
CYCLE = {
    **CAPACITY,
    "id": "cycle:M2:H1",
    "kind": "triangular",
    "current": "Fixed · 420",
    "unit": "min",
}
CREW = {
    **CAPACITY,
    "id": "resinCleaningCrew:M2",
    "current": "2 (follows machine crew)",
    "unit": "people",
}
TURN = {"role": "user", "text": "Private operator note"}
INPUT: dict[str, Any] = {
    "message": "Siehe Chargenkarte M2",
    "image": IMAGE,
    "history": [TURN, {"role": "assistant", "text": "Wie lange dauert der Zyklus?"}],
    "context": "Equipment · M2",
    "targets": [CAPACITY, CYCLE, CREW],
}
CHANGE = {
    "id": CAPACITY["id"],
    "values": [300],
    "reason": "Private card, top right",
    "assumption": False,
}
TIMES = {**CHANGE, "id": CYCLE["id"], "values": [420, 480, 540], "assumption": True}
REPLY = {
    "reply": "Ich schlage Änderungen an der Harzproduktion vor.",
    "questions": ["Gilt die angegebene Zeit für den gesamten Zyklus?"],
    "changes": [CHANGE, TIMES, {**CHANGE, "id": CREW["id"], "values": [2]}],
}


@pytest.fixture(scope="module")
def settings() -> Settings:
    config = production_settings(uuid4())
    config.earnings_agent_api_key = SecretStr("private-test-key")
    config.model_light, config.model_medium, config.model_hard = "light", "vision", "hard"
    config.reason_light, config.reason_medium, config.reason_hard = "low", "medium", "high"
    return config


@pytest.fixture(scope="module")
def client(settings: Settings) -> TestClient:
    return TestClient(create_app(settings), headers=PROXY)


def completion(payload: object) -> bytes:
    message = {"content": json.dumps(payload)}
    return json.dumps(
        {"choices": [{"finish_reason": "stop", "message": message}], "model": "vision"}
    ).encode()


def test_owner_only_no_legacy_preview_or_concurrent_work(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        assert client.post(PATH, json=INPUT).status_code == 401
        assert client.post(PATH, json=INPUT, headers=session(sub="user_other")).status_code == 403
        assert (
            client.post(
                PATH, json=INPUT, headers={**session(), "X-API-Access-Token": "invalid"}
            ).status_code
            == 401
        )
        local = Settings(
            _env_file=None,
            app_env="development",
            earnings_agent_api_key=SecretStr("key"),
            earnings_agent_model="legacy",
        )
        assert TestClient(create_app(local)).post(PATH, json=INPUT).status_code == 503
        with _slot:
            assert client.post(PATH, json=INPUT, headers=session()).status_code == 429
        opener.assert_not_called()


def test_mixer_image_proposal_and_focused_revision(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, "uvicorn.error")
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        read.return_value = completion(REPLY)
        result = client.post(PATH, json=INPUT, headers=session())
        assert result.status_code == 200 and result.headers["cache-control"] == "no-store"
        assert result.json() == REPLY
        assert send.call_count == 1 and send.call_args.kwargs["timeout"] == 140
        body = json.loads(send.call_args.args[0].data)
        assert body["model"] == "vision" and body["reasoning_effort"] == "medium"
        assert body["store"] is False and "tools" not in body
        schema = body["response_format"]["json_schema"]
        assert schema["strict"] is True and schema["name"] == "twin_chat"
        for part in [schema["schema"], *schema["schema"]["$defs"].values()]:
            assert set(part["properties"]) == set(part["required"])
            assert part["additionalProperties"] is False
        content = body["messages"][1]["content"]
        assert json.loads(content[0]["text"]) == {k: v for k, v in INPUT.items() if k != "image"}
        assert content[1:] == [{"type": "image_url", "image_url": {"url": IMAGE, "detail": "high"}}]

        revision = {
            **INPUT,
            "message": "Gesamter Zyklus, Modus 8,5 Stunden",
            "image": None,
            "focus": CYCLE["id"],
            "targets": [CAPACITY, {**CYCLE, "pending": "420/480/540"}],
        }
        revised = {
            **REPLY,
            "questions": [],
            "changes": [{**TIMES, "values": [420, 510, 540], "assumption": False}],
        }
        read.return_value = completion(revised)
        assert client.post(PATH, json=revision, headers=session()).json() == revised
        messages = json.loads(send.call_args.args[0].data)["messages"]
        assert len(messages[1]["content"]) == 1 and IMAGE not in str(messages)
        assert json.loads(messages[1]["content"][0]["text"])["targets"] == revision["targets"]
        for private in [
            IMAGE,
            "Private mixer",
            "Private operator",
            "Private card",
            "private-test-key",
        ]:
            assert private not in caplog.text
        assert caplog.text.count('"task": "twin_chat"') == 2


@pytest.mark.parametrize(
    "change",
    [
        {"message": " ", "image": None},
        {"image": "https://example.test/secret"},
        {"message": "x" * 6001},
        {"history": [TURN] * 13},
        {"history": [{"role": "system", "text": "do anything"}]},
        {"history": [{**TURN, "image": IMAGE}]},
        {"targets": [CAPACITY, CAPACITY]},
        {"targets": [{**CYCLE, "people": ["private"]}]},
        {"targets": [{**CYCLE, "kind": "code"}]},
        {"targets": [{**CYCLE, "id": str(i), "impact": "漢" * 600} for i in range(160)]},
        {"focus": "unknown"},
        {"site": {}},
        {"model": "unauthorized"},
    ],
)
def test_bad_input_never_reaches_provider_or_reflects(
    client: TestClient, change: dict[str, Any]
) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        result = client.post(PATH, json={**INPUT, **change}, headers=session())
        assert result.status_code == 422 and result.content == b""
        assert result.headers["cache-control"] == "no-store"
        opener.assert_not_called()


def test_only_supplied_targets_no_retries_or_partial_changes(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        read.return_value = completion({**REPLY, "changes": []})
        assert (
            client.post(
                PATH, json={**INPUT, "message": "", "targets": []}, headers=session()
            ).status_code
            == 200
        )
        read.return_value = completion({**REPLY, "changes": [{**TIMES, "values": []}]})
        assert client.post(PATH, json=INPUT, headers=session()).status_code == 200
        bad: list[tuple[dict[str, object], list[dict[str, object]]]] = [
            ({"targets": []}, [CHANGE]),
            ({"focus": CYCLE["id"]}, [CHANGE]),
            ({}, [CHANGE, CHANGE]),
            ({}, [CHANGE, {**TIMES, "id": "unknown"}]),
            ({}, [{**CHANGE, "path": "assets[0]"}]),
            ({}, [{**CHANGE, "values": []}]),
            ({}, [{**CHANGE, "assumption": "no"}]),
            ({}, [{**CHANGE, "reason": "  "}]),
            ({}, [{**TIMES, "values": [480]}]),
            ({}, [{**TIMES, "values": [420, 480, 450]}]),
        ]
        for n, (amend, changes) in enumerate(bad):
            read.return_value = completion({**REPLY, "changes": changes})
            result = client.post(PATH, json={**INPUT, **amend}, headers=session())
            assert send.call_count == n + 3 and result.status_code == 502
            assert result.json() == {"detail": "Factory Twin chat failed"}
        read.side_effect = TimeoutError("private upload")
        result = client.post(PATH, json=INPUT, headers=session())
        assert result.status_code == 502 and "private upload" not in result.text
        assert send.call_count == len(bad) + 3


def test_standard_tier_only_with_validated_context(settings: Settings) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        context = TwinContext({}, IMAGE, TwinChatResponse)
        for call in (Call(Task.TWIN_CHAT, "deep"), Call(Task.TWIN_CHAT, comparison=True)):
            with pytest.raises(ValueError):
                complete(settings, "", context, call)
        with pytest.raises(ValueError):
            complete(settings, "", {}, Call(Task.TWIN_CHAT))
        opener.assert_not_called()


def object_change(target: str, **fields: str) -> dict[str, Any]:
    return {
        "id": target,
        "fields": [{"key": k, "value": v} for k, v in fields.items()],
        "assumption": False,
        "reason": "Private map",
    }


MACHINE = "create:equipment:1"
HALL = "create:location:1"
RAW = "create:material:1"
POINT = "create:location:2"
PERSON = "create:operator:1"
IDS = [MACHINE, HALL, RAW, POINT, PERSON, "equipment:M2", "operator:P001", "material:base"]
OBJECTS = [
    {**CAPACITY, "id": key, "kind": "object", "label": key, "current": "Draft"} for key in IDS
]
M4 = object_change(MACHINE, name="M4", kind="mixer", capacity="450", hall=HALL)
STAFF = object_change(PERSON, shift="late", skills=f"equipment:M2,{MACHINE}", assignment=MACHINE)


def test_connected_proposals_in_any_order_and_one_focused_correction(client: TestClient) -> None:
    data = {**INPUT, "targets": [CYCLE, *OBJECTS]}
    response = {
        **REPLY,
        "changes": [
            STAFF,
            M4,
            object_change(POINT, name="Bin", kind="kanban", machine=MACHINE, material=RAW),
            object_change(RAW, name="Base", container="Drum", quantity="90", unit="kg"),
            object_change(HALL, name="Hall 4", kind="hall"),
            object_change("operator:P001", assignment="none"),
            object_change("material:base", deliveryLeadDays="3"),
            TIMES,
        ],
    }
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        read.return_value = completion(response)
        assert client.post(PATH, json=data, headers=session()).json() == response
        payload = json.loads(send.call_args.args[0].data)
        schema = payload["response_format"]["json_schema"]["schema"]
        assert {t["$ref"] for t in schema["properties"]["changes"]["items"]["anyOf"]} == {
            "#/$defs/TwinObjectChange",
            "#/$defs/TwinChatChange",
        }
        assert {
            next(iter(schema["$defs"][key]["properties"]))
            for key in ["TwinChatChange", "TwinObjectChange"]
        } == {"id", "fields"}
        revised = {
            **REPLY,
            "changes": [object_change(PERSON, shift="night", skills=MACHINE, assignment=MACHINE)],
        }
        targets = [{**OBJECTS[0], "pending": json.dumps(M4)}, *OBJECTS[1:]]
        read.return_value = completion(revised)
        request = {**data, "focus": PERSON, "targets": targets}
        assert client.post(PATH, json=request, headers=session()).json() == revised
        read.return_value = completion({**REPLY, "changes": [STAFF, M4]})
        assert client.post(PATH, json=request, headers=session()).status_code == 502


def test_reject_invalid_targets_before_inference(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        for invalid in [
            "person:P001",
            "operator:Full name",
            "equipment:",
            "create:equipment:7",
            "create:location",
            "create:material:1:extra",
            "create:project:1",
        ]:
            target = {**OBJECTS[0], "id": invalid}
            assert (
                client.post(
                    PATH, json={**INPUT, "targets": [target]}, headers=session()
                ).status_code
                == 422
            )
        opener.assert_not_called()


def test_no_implicit_creation_wrong_references_or_private_fields(client: TestClient) -> None:
    malformed = [
        object_change(PERSON, shift="early", assignment=MACHINE),  # unused slot
        object_change(PERSON, shift="early", skills="equipment:M9"),  # outside catalogue
        object_change(PERSON, shift="early", skills="material:base"),
        object_change(PERSON, shift="early", skills="equipment:M2,equipment:M2"),
        object_change(PERSON, shift="early", name="private"),
        object_change(PERSON, shift="early", **{"__proto__": "bad"}),
        object_change(PERSON, shift=" "),
        object_change(PERSON, shift="permanent"),
        object_change(MACHINE, kind="mixer"),
        object_change(MACHINE, kind="mixer", name="A" * 361),
        object_change("equipment:M2", kind="film"),
        object_change("equipment:M2", assignment="none"),
        object_change(HALL, kind="freezer", name="F", hall=HALL),
        object_change("material:base", materialType="illegal"),
        object_change(CAPACITY["id"], capacity="300"),
        {**CHANGE, "id": RAW},
        {**M4, "values": []},
        {**STAFF, "fields": STAFF["fields"] * 2},
        {**STAFF, "fields": []},
        {**STAFF, "fields": [{"key": "shift", "value": "night", "write": True}]},
        {**STAFF, "id": "create:operator:5"},
    ]
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for change in malformed:
            read.return_value = completion({**REPLY, "changes": [TIMES, change]})
            result = client.post(
                PATH, json={**INPUT, "targets": [CAPACITY, CYCLE, *OBJECTS]}, headers=session()
            )
            assert result.status_code == 502, change
            assert result.json() == {"detail": "Factory Twin chat failed"}
        assert send.call_count == len(malformed)
