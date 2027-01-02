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


BACKLOG_ITEM = {
    "component": "Delivery notification",
    "kind": "model",
    "purpose": "Warn planning when a batch is held for inspection.",
    "priority": "high",
    "rationale": "Private marker. Dispatch may assume the material is ready.",
    "targetId": CAPACITY["id"],
    "question": "Who tells planning if a lot fails?",
}


def test_backlog_is_typed_separate_from_changes_and_optional_without_context(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, "uvicorn.error")
    reply = {**REPLY, "changes": [TIMES], "backlog": [BACKLOG_ITEM]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        read.return_value = completion(reply)
        result = client.post(PATH, json={**INPUT, "focus": CYCLE["id"]}, headers=session())
        assert result.status_code == 200 and result.json() == reply
        schema = json.loads(send.call_args.args[0].data)["response_format"]["json_schema"]["schema"]
        assert "backlog" in schema["required"]
        assert set(schema["$defs"]["TwinBacklogItem"]["required"]) == set(BACKLOG_ITEM)
        assert "Private marker" not in caplog.text

        note = {**BACKLOG_ITEM, "targetId": "", "kind": "component"}
        no_context = {"message": "We need an alert.", "history": [], "context": "", "targets": []}
        unbound = {**REPLY, "changes": [], "backlog": [note]}
        read.return_value = completion(unbound)
        assert client.post(PATH, json=no_context, headers=session()).json() == unbound
        legacy = {**REPLY, "changes": []}
        read.return_value = completion({**legacy, "backlog": []})
        assert client.post(PATH, json=no_context, headers=session()).json() == legacy


def test_bad_backlog_rejects_the_whole_answer_and_never_relays_private_data(
    client: TestClient,
) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        invalid: list[tuple[dict[str, object], object]] = [
            ({"targets": []}, [BACKLOG_ITEM]),
            ({"targets": OBJECTS}, [{**BACKLOG_ITEM, "targetId": MACHINE}]),
            ({}, [{**BACKLOG_ITEM, "targetId": "capacity:Unknown"}]),
            ({}, [{**BACKLOG_ITEM, "targetId": " capacity:M2"}]),
            ({}, [{**BACKLOG_ITEM, "priority": "P0"}]),
            ({}, [{**BACKLOG_ITEM, "kind": "edit"}]),
            ({}, [{**BACKLOG_ITEM, "component": "x" * 101}]),
            ({}, [{**BACKLOG_ITEM, "purpose": "x" * 301}]),
            ({}, [{**BACKLOG_ITEM, "rationale": "x" * 241}]),
            ({}, [{**BACKLOG_ITEM, "question": "x" * 241}]),
            ({}, [{**BACKLOG_ITEM, "rationale": " "}]),
            ({}, [{**BACKLOG_ITEM, "component": "Receipt\u202e"}]),
            ({}, [{**BACKLOG_ITEM, "purpose": "do\nsomething"}]),
            ({}, [{**BACKLOG_ITEM, "status": "resolved"}]),
            ({}, [BACKLOG_ITEM] * 9),
            ({}, None),
        ]
        for changes, rows in invalid:
            read.return_value = completion({**REPLY, "changes": [], "backlog": rows})
            result = client.post(PATH, json={**INPUT, **changes}, headers=session())
            assert result.status_code == 502 and "Private marker" not in result.text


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
STORE = "create:location:3"
IDS = [MACHINE, HALL, RAW, POINT, STORE, PERSON, "equipment:M2", "operator:P001", "material:base"]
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
            object_change(STORE, name="Store", kind="rack", material=f"{RAW},material:base"),
            object_change(RAW, name="Base", container="Drum", quantity="90", unit="kg"),
            object_change(HALL, name="Hall 4", kind="hall"),
            object_change("operator:P001", assignment="none"),
            object_change(
                "material:base",
                deliveryLeadDays="3",
                supplierLeadHours="16",
                purchaseReviewHours="4",
            ),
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
        operation = schema["$defs"]["TwinProcessOperation"]
        assert operation["properties"]["fields"]["maxItems"] == 20
        assert {t["$ref"] for t in schema["properties"]["changes"]["items"]["anyOf"]} == {
            "#/$defs/TwinObjectChange",
            "#/$defs/TwinChatChange",
            "#/$defs/TwinProcessChange",
        }
        assert {
            next(iter(schema["$defs"][key]["properties"]))
            for key in ["TwinChatChange", "TwinObjectChange", "TwinProcessChange"]
        } == {"id", "fields", "operations"}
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


def test_resource_edits_use_anonymous_role_specific_links_and_allow_forward_creation(
    client: TestClient,
) -> None:
    vehicle, device, lab = "create:vehicle:6", "create:device:2", "create:location:1"
    changes = [
        object_change("create:warehouse:2", shift="night", skills=vehicle, assignment=vehicle),
        object_change("create:labstaff:2", shift="early", skills=device, assignment=device),
        object_change("warehouse:W001", assignment="none", skills="none"),
        object_change("labstaff:L001", shift="late"),
        object_change(device, name="Test rig", lab=lab, status="available"),
        object_change(lab, kind="lab", name="Quality"),
        object_change(
            vehicle,
            name="Lift",
            status="maintenance",
            vehicleType="forklift",
            slots="2",
            payloadKg="1800",
            speedKmh="12.25",
            refrigerated="yes",
        ),
        object_change("vehicle:V%3A1", speedKmh="none", payloadKg="none"),
        object_change("device:D2", lab="none"),
    ]
    targets = [{**OBJECTS[0], "id": c["id"]} for c in changes]
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        response = {**REPLY, "changes": changes}
        read.return_value = completion(response)
        assert (
            client.post(PATH, json={**INPUT, "targets": targets}, headers=session()).json()
            == response
        )
        payload = json.loads(send.call_args.args[0].data)
        schema = payload["response_format"]["json_schema"]["schema"]["$defs"]
        assert schema["TwinObjectChange"]["properties"]["fields"]["maxItems"] == 30
        assert "TwinProcessOperation" not in schema and "TwinChatChange" not in schema
        prompt = payload["messages"][0]["content"]
        for guidance in ["profiles=yes", "remove=yes", "carrierType", "control:C", "slotsPerLevel"]:
            assert guidance in prompt


def test_material_and_storage_fields_conversions_removals_and_single_control(
    client: TestClient,
) -> None:
    material = object_change(
        RAW,
        name="Base",
        materialType="raw",
        container="Drum",
        quantity="60",
        unit="kg",
        storage="Cold",
        containersPerSlot="3",
        deliveryLeadDays="2",
        minRest="1",
        minRestUnit="kg",
        thaw="1",
        warm="2",
        outtime="10",
        carrierType="euro-pallet",
        widthMm="1200",
        depthMm="800",
        heightMm="810",
        grossKg="200",
        minTemperatureC="-15.5",
        maxTemperatureC="5",
        hazards="Toxic,Custom property",
        spoolLengthM="none",
    )
    removable = [
        "warehouse:W001",
        "labstaff:L001",
        "vehicle:V",
        "device:D",
        "operator:P001",
        "equipment:M2",
        "location:R",
        "material:base",
    ]
    batches = [
        [
            material,
            object_change(
                POINT,
                name="Rack",
                kind="rack",
                heightM="3.5",
                bays="2",
                levels="3",
                slotsPerLevel="4",
                parent="location:R",
            ),
        ],
        [
            object_change(
                "material:base",
                carrierType="none",
                minTemperatureC="none",
                maxTemperatureC="none",
                hazards="none",
                spoolLengthM="120",
            ),
            object_change("location:R", parent="none"),
        ],
        [
            object_change("create:warehouse:1", profiles="yes"),
            object_change("create:labstaff:1", profiles="yes"),
        ],
        [
            object_change("vehicle:V", vehicleType="walkieStacker"),
            object_change(
                "warehouse:W001", training="vehicle:V", assignment="vehicle:V", absencePct="3.5"
            ),
            object_change(
                "material:base",
                tareKg="25",
                twoSigmaPct="10",
                testTriggers="receipt,age",
                agePercent="70",
                shelfLifeDays="50",
            ),
        ],
        [object_change("warehouse:W001", absencePct="0;5;5;8.5")],
        [object_change(key, remove="yes") for key in removable],
        [object_change("control:C1", value="clear")],
        [object_change("control:C99999999", value="yes")],
    ]
    with patch("portfolio_api.agent_router.build_opener") as opener:
        read = opener.return_value.open.return_value.__enter__.return_value.read
        for changes in batches:
            targets = [{**OBJECTS[0], "id": c["id"]} for c in changes]
            if changes[0] == material:
                targets.append({**OBJECTS[0], "id": "location:R"})
            response = {**REPLY, "changes": changes}
            read.return_value = completion(response)
            assert (
                client.post(PATH, json={**INPUT, "targets": targets}, headers=session()).json()
                == response
            )


def test_reject_cross_role_links_unsafe_removals_and_invalid_control_values(
    client: TestClient,
) -> None:
    keys = [
        "warehouse:W001",
        "labstaff:L001",
        "vehicle:V",
        "device:D",
        "location:R",
        "create:warehouse:1",
        "create:warehouse:2",
        "create:labstaff:1",
        "create:vehicle:1",
        "create:device:1",
        "material:base",
        "control:C1",
        "control:C2",
    ]
    targets = [CAPACITY, *[{**OBJECTS[0], "id": key} for key in keys]]
    control = object_change("control:C1", value="no")
    remove = object_change("vehicle:V", remove="yes")
    invalid = [
        object_change("warehouse:W001", name="private"),
        object_change("labstaff:L001", name="private"),
        object_change("warehouse:W001", assignment="device:D"),
        object_change("warehouse:W001", training="device:D"),
        object_change("warehouse:W001", absencePct="101"),
        object_change("warehouse:W001", absencePct="0;6;101"),
        object_change("warehouse:W001", absencePct="0;;10"),
        object_change("material:base", tareKg="-1"),
        object_change("material:base", twoSigmaPct="100"),
        object_change("material:base", testTriggers="dispatch,age,age"),
        object_change("labstaff:L001", skills="vehicle:V"),
        object_change("labstaff:L001", skills="device:D,device:D"),
        object_change("warehouse:W001", skills="create:vehicle:1"),
        object_change("warehouse:W001", profiles="yes"),
        object_change("create:warehouse:2", profiles="yes"),
        object_change("create:warehouse:1", profiles="yes", shift="early"),
        object_change("create:labstaff:1", profiles="no"),
        object_change("create:device:1", name="Missing status"),
        object_change(
            "create:vehicle:1", name="Missing slots", status="available", vehicleType="truck"
        ),
        object_change("vehicle:V", status="broken"),
        object_change("vehicle:V", vehicleType="train"),
        object_change("vehicle:V", speedKmh="201"),
        object_change("vehicle:V", payloadKg="0"),
        object_change("vehicle:V", slots="1.5"),
        object_change("vehicle:V", refrigerated="true"),
        object_change("device:D", lab="vehicle:V"),
        object_change("device:D", lab="location:unknown"),
        object_change("location:R", parent="location:R"),
        object_change("location:R", parent="device:D"),
        object_change("location:R", bays="100", levels="100", slotsPerLevel="101"),
        object_change("location:R", heightM="-3"),
        object_change("location:R", bays="1001"),
        object_change("material:base", carrierType="none", heightMm="1"),
        object_change("material:base", grossKg="0"),
        object_change("material:base", hazards="Toxic, toxic"),
        object_change("material:base", minTemperatureC="5", maxTemperatureC="4"),
        object_change("create:device:1", remove="yes"),
        object_change("vehicle:V", remove="yes", status="maintenance"),
        {**remove, "assumption": True},
        {**control, "assumption": True},
        object_change("control:C1", remove="yes"),
        object_change("control:C1", value="yes", name="private"),
        object_change("control:C1", value="x" * 361),
    ]
    with patch("portfolio_api.agent_router.build_opener") as opener:
        read = opener.return_value.open.return_value.__enter__.return_value.read
        for changes in [
            *[[entry] for entry in invalid],
            [remove, object_change("warehouse:W001", skills="vehicle:V")],
            [control, CHANGE],
            [control, object_change("control:C2", value="no")],
        ]:
            read.return_value = completion({**REPLY, "changes": changes})
            result = client.post(PATH, json={**INPUT, "targets": targets}, headers=session())
            assert result.status_code == 502, changes


def test_single_shift_policy_accepts_partial_or_full_typed_settings(client: TestClient) -> None:
    key = "breaks:policy"
    request = {**INPUT, "targets": [{**OBJECTS[0], "id": key}]}
    full = object_change(
        key,
        enabled="yes",
        relief="yes",
        interruptSetup="no",
        autonomousMixing="yes",
        mode="random",
        regularEarliest="0",
        regularLatest="200",
        regularDuration="30",
        flexibleEarliest="300",
        flexibleLatest="479",
        flexibleDuration="1",
        walkMinutes="0",
        handoverMinutes="480",
        seed="2147483647",
    )
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for change in [full, object_change(key, mode="adaptive")]:
            response = {**REPLY, "changes": [change]}
            read.return_value = completion(response)
            assert client.post(PATH, json=request, headers=session()).json() == response
        assert "breaks:policy" in json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        for field, value in [
            ("enabled", "true"),
            ("mode", "other"),
            ("regularLatest", "481"),
            ("flexibleEarliest", "-1"),
            ("regularDuration", "0"),
            ("flexibleDuration", "1.5"),
            ("walkMinutes", "none"),
            ("seed", "0"),
            ("seed", "2147483648"),
            ("remove", "yes"),
            ("private", "data"),
        ]:
            read.return_value = completion(
                {**REPLY, "changes": [object_change(key, **{field: value})]}
            )
            assert client.post(PATH, json=request, headers=session()).status_code == 502


def test_room_gates_and_shared_assignments_use_supplied_targets(client: TestClient) -> None:
    targets = [
        {**OBJECTS[0], "id": "location:room", "current": "G1 West entrance"},
        {**OBJECTS[0], "id": "location:rack", "impact": "Selected rack · B1L2S1, B1L4S3"},
        {**OBJECTS[0], "id": "material:base"},
    ]
    data = {**INPUT, "targets": targets}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        read = opener.return_value.open.return_value.__enter__.return_value.read
        for changes in [
            [
                object_change("location:room", gate="new", gateWall="E", gateWidthM="2"),
                object_change("location:rack", scope="selected", usage="inbound", machine="none"),
            ],
            [
                object_change("location:room", gate="G1", gatePositionM="6"),
                object_change(
                    "location:rack",
                    scope="L1",
                    usage="kanban",
                    material="material:base",
                    machine="none",
                    reorderAt="1",
                    replenishment="yes",
                    unitsPerSlot="25,5",
                    leadMinutes="30",
                ),
            ],
        ]:
            response = {**REPLY, "changes": changes}
            read.return_value = completion(response)
            assert client.post(PATH, json=data, headers=session()).json() == response


def test_reject_invalid_targets_before_inference(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        for invalid in [
            "person:P001",
            "operator:Full name",
            "warehouse:Name",
            "warehouse:L001",
            "labstaff:W003",
            "labstaff:L1",
            "device:",
            "vehicle:a,b",
            "create:vehicle:7",
            "create:control:1",
            "create:breaks:1",
            "breaks:other",
            "control:C0",
            "control:C01",
            "control:C100000000",
            "control:form.input",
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
        object_change(POINT, kind="room", name="Store", gate="new", gateWall="bad"),
        object_change(POINT, kind="room", name="Store", gatePositionM="4"),
        object_change(POINT, kind="rack", name="Store", scope="all", usage="inbound"),
        object_change(POINT, kind="rack", name="Store", scope="B1", usage="bad"),
        object_change(POINT, kind="rack", name="Store", scope="rack", usage="inherit"),
        object_change(POINT, kind="rack", name="Store", scope="B1", leadMinutes="10081"),
        object_change(POINT, kind="rack", name="Store", scope="B1", unitsPerSlot="0.001"),
        object_change(POINT, kind="rack", name="Store", scope="B1", reorderAt="1.5"),
        object_change(POINT, kind="rack", name="Store", replenishment="yes"),
        object_change(POINT, kind="room", name="Store", material="material:base"),
        object_change(POINT, kind="rack", name="Store", material="material:base,material:base"),
        object_change(POINT, kind="rack", name="Store", material="material:base,equipment:M2"),
        object_change(POINT, kind="rack", name="Store", material=f"material:base,{RAW}"),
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
        object_change("material:base", supplierLeadHours="8761"),
        object_change("material:base", purchaseReviewHours="1.5"),
        object_change("material:base", materialType="wip", purchaseReviewHours="2"),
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


def operation(op: str, ref: str, **fields: str) -> dict[str, Any]:
    return {"op": op, "ref": ref, "fields": object_change("", **fields)["fields"]}


GRAPH: dict[str, Any] = {
    "groups": [["g1", "Preparation", None, False], ["g2", "Shared", None, True]],
    "blocks": [
        ["b1", "Goods receipt", "activity", "g1", {"owner": "Warehouse"}],
        ["b2", "Mixer", "activity", "g1", {"asset": "equipment:M2", "phases": True}],
        ["b3", "Linked", "activity", "g2", {"locked": True}],
    ],
    "edges": [["e1", "b1", "b2", "material", None, {}]],
    "focus": "b2",
}
PROCESS = {
    **CAPACITY,
    "id": "process:Comet%3Av2",
    "kind": "process",
    "current": json.dumps(GRAPH),
    "unit": "",
}
INSERT = operation(
    "insert", "B1", edge="e1", group="G1", kind="activity", name="Inspect", owner="Lab", minutes="8"
)
NEW_GROUP = operation("group", "G1", name="Receiving", parent="g1")
CURRENT_BLOCK = operation("block", "b1", minutes="10")
OPS = [
    INSERT,
    NEW_GROUP,
    CURRENT_BLOCK,
    operation(
        "block",
        "B2",
        kind="activity",
        name="Prepare",
        material="material:base",
        asset="equipment:M2",
    ),
    operation("edge", "E1", **{"from": "B1", "to": "B2", "kind": "material"}),
]
PATCH = {"id": PROCESS["id"], "operations": OPS, "reason": "Receiving note", "assumption": False}


EXPERIMENT = {
    "mode": "experiment",
    "scope": "lab",
    "targetId": PROCESS["id"],
    "lever": "labStaff",
    "values": [1, 2, 3],
    "weeks": 8,
    "trials": 10000,
    "metric": "labWaitMinutes",
    "includeCost": True,
    "question": "Can another person reduce the wait for Lab staff?",
    "rationale": "Private trial. Compare early, late and both shifts.",
}


def test_readiness_and_manual_simulation_discussion_are_only_proposals(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, "uvicorn.error")
    data = {**INPUT, "targets": [PROCESS], "message": "Compare staffing."}
    reply = {"reply": "Review this proposal.", "changes": [], "questions": []}
    suggested = {**reply, "simulation": EXPERIMENT}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        read.return_value = completion(suggested)
        assert client.post(PATH, json=data, headers=session()).json() == suggested
        body = json.loads(send.call_args.args[0].data)
        schema = body["response_format"]["json_schema"]["schema"]
        assert "simulation" in schema["required"]
        assert {"type": "null"} in schema["properties"]["simulation"]["anyOf"]
        assert set(schema["$defs"]["TwinSimulationRequest"]["required"]) == set(EXPERIMENT)
        assert "simulation" not in json.loads(body["messages"][1]["content"][0]["text"])
        assert "never substitute another lever" in body["messages"][0]["content"]
        assert "tools" not in body

        # Send only settings explicitly under discussion, preserving camelCase.
        edited = {**EXPERIMENT, "weeks": 5, "values": [1, 4, 7]}
        revised = {**reply, "simulation": {**edited, "trials": 70}}
        read.return_value = completion(revised)
        discussion = {**data, "simulation": edited, "message": "Use 70 trials."}
        assert client.post(PATH, json=discussion, headers=session()).json() == revised
        metadata = json.loads(send.call_args.args[0].data)["messages"][1]["content"][0]["text"]
        assert json.loads(metadata)["simulation"] == edited
        assert "Private trial" not in caplog.text

        unbound = {**EXPERIMENT, "mode": "check", "lever": "current", "values": [], "targetId": ""}
        read.return_value = completion({**reply, "simulation": unbound})
        result = client.post(PATH, json={**data, "targets": []}, headers=session())
        assert result.json()["simulation"] == unbound
        read.return_value = completion({**reply, "simulation": None})
        assert client.post(PATH, json=discussion, headers=session()).json() == reply


def test_invalid_simulation_data_rejected_before_inference_and_on_reply(client: TestClient) -> None:
    data = {**INPUT, "targets": [PROCESS, CAPACITY]}
    reply = {"reply": "Check the form.", "changes": [], "questions": []}
    invalid: list[dict[str, object]] = [
        {"mode": "run"},
        {"mode": "check"},
        {"scope": "planning", "metric": "otif"},
        {"scope": "production", "lever": "vehicles"},
        {"targetId": CAPACITY["id"]},
        {"targetId": "process:missing"},
        {"targetId": MACHINE},
        {"lever": "current"},
        {"lever": "private"},
        {"lever": "vehicles", "values": [201]},
        {"lever": "labSlots", "values": [0]},
        {"lever": "campaign", "values": [9]},
        {"lever": "crewBonus", "values": [31]},
        {"lever": "freezerSlots", "values": [1_000_001]},
        {"lever": "cadence", "values": [8736]},
        {"values": []},
        {"values": [1, 1]},
        {"values": [1, 2, 3, 4, 5, 6, 7]},
        {"values": [8]},
        {"values": [0]},
        {"values": [1.5]},
        {"values": [True]},
        {"weeks": 53},
        {"weeks": 0},
        {"trials": 1},
        {"trials": 100001, "values": [1]},
        {"trials": 66667},  # Three settings would require 200001 pairs.
        {"trials": "3"},
        {"metric": "cost"},
        {"includeCost": 1},
        {"question": " "},
        {"rationale": "x" * 301},
        {"rationale": "hidden\u202e"},
        {"rate": 12},
        {"execute": True},
    ]
    with patch("portfolio_api.agent_router.build_opener") as opener:
        for override in invalid:
            trial = {**EXPERIMENT, **override}
            result = client.post(PATH, json={**data, "simulation": trial}, headers=session())
            assert result.status_code == 422 and result.content == b"", override
        opener.assert_not_called()
        read = opener.return_value.open.return_value.__enter__.return_value.read
        for override in invalid:
            read.return_value = completion({**reply, "simulation": {**EXPERIMENT, **override}})
            result = client.post(PATH, json=data, headers=session())
            assert result.status_code == 502 and "Private trial" not in result.text, override


def test_discussions_cannot_mix_plant_edits_with_simulations(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        read = opener.return_value.open.return_value.__enter__.return_value.read
        control = object_change("control:C1", value="yes")
        data = {**INPUT, "targets": [PROCESS, CAPACITY, {**OBJECTS[0], "id": control["id"]}]}
        propose = {**REPLY, "changes": [], "simulation": EXPERIMENT}
        edit = {**REPLY, "changes": [CHANGE]}
        for request, answer in [
            (data, {**edit, "simulation": EXPERIMENT}),
            (data, {**propose, "changes": [control]}),
            ({**data, "simulation": EXPERIMENT}, {**edit, "changes": [control]}),
            ({**data, "simulation": EXPERIMENT}, edit),
            ({**data, "focus": CAPACITY["id"]}, propose),
        ]:
            read.return_value = completion(answer)
            assert client.post(PATH, json=request, headers=session()).status_code == 502


def test_process_edits_are_atomic_and_focus_revises_the_pending_graph(client: TestClient) -> None:
    data = {**INPUT, "targets": [PROCESS, *OBJECTS, CYCLE]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        batch = {**REPLY, "changes": [PATCH, TIMES]}
        read.return_value = completion(batch)
        assert client.post(PATH, json=data, headers=session()).json() == batch
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        assert "complete revised list" in prompt
        assert "Never edit locked" in prompt
        draft = {**PROCESS, "pending": json.dumps(OPS)}
        revised = {**data, "focus": PROCESS["id"], "targets": [draft, *OBJECTS, CYCLE]}
        assert client.post(PATH, json=revised, headers=session()).status_code == 502
        reply = {
            **REPLY,
            "changes": [
                {
                    **PATCH,
                    "operations": [*OPS[:2], operation("block", "b1", minutes="12"), *OPS[3:]],
                }
            ],
        }
        read.return_value = completion(reply)
        assert client.post(PATH, json=revised, headers=session()).json() == reply
        content = json.loads(send.call_args.args[0].data)["messages"][1]["content"]
        assert json.loads(content[0]["text"])["targets"][0] == draft


def test_unloading_accepts_only_confirmed_materials_and_scoped_cargo(client: TestClient) -> None:
    unit: dict[str, Any] = {
        "id": "D-01",
        "lot": "L-1",
        "materialId": "material:base",
        "carrierId": "EUR-1",
        "container": "Drum",
        "unit": "kg",
        "expected": 200,
    }
    units = [
        unit,
        {**unit, "id": "D-02", "actual": 190},
        {**unit, "id": "D-03", "carrierId": "EUR-2", "damaged": True},
    ]
    manifest = json.dumps(units)
    assert len(manifest) > 360
    module = {
        "ref": "m1",
        "name": "Unload",
        "parameters": [["p1", "Unload", "cargo", json.dumps([unit])]],
        "ports": [],
        "resources": [],
        "uses": {"g2": ["b3"]},
    }
    graph = {
        **GRAPH,
        "blocks": [*GRAPH["blocks"], ["b4", "Unload", "activity", None, {"cargo": units}]],
        "modules": [module],
    }
    target = {**PROCESS, "current": json.dumps(graph)}
    data = {**INPUT, "targets": [target, *OBJECTS]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for ops in [
            [operation("block", "b1", cargo=manifest), operation("module", "g2", p1=manifest)],
            [operation("block", "b4", cargo="none"), operation("module", "g2", p1="none")],
            [
                operation("block", "B1", kind="activity", name="Unload", cargo=manifest),
                operation("block", "B2", kind="decision", name="Matched?", condition="cargo"),
            ],
            [operation("module", "M1", module="m1", p1=json.dumps([{**unit, "actual": 0}]))],
        ]:
            reply = {**REPLY, "changes": [{**PATCH, "operations": ops}]}
            read.return_value = completion(reply)
            assert client.post(PATH, json=data, headers=session()).json() == reply
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        assert "condition=cargo" in prompt
        invalid: list[object] = [
            [],
            [unit, {**unit, "id": " D-01 "}],
            [{**unit, "expected": 0}],
            [{**unit, "damaged": "yes"}],
            [{**unit, "actual": -1}],
            [{**unit, "actual": True}],
            [{**unit, "carrierId": " "}],
            [{**unit, "id": "a" * 81}],
            [{**unit, "lot": "a\nGroup"}],
            [{**unit, "private": "secret"}],
            [{**unit, "materialId": "equipment:M2"}],
            [{**unit, "materialId": "create:material:1"}],
            [{**unit, "id": str(i)} for i in range(65)],
        ]
        for value in [*invalid, [{**unit, "materialId": "material:missing"}]]:
            for bad in [
                operation("block", "b1", cargo=json.dumps(value)),
                operation("module", "g2", p1=json.dumps(value)),
            ]:
                read.return_value = completion(
                    {**REPLY, "changes": [{**PATCH, "operations": [bad]}]}
                )
                assert client.post(PATH, json=data, headers=session()).status_code == 502
        send.reset_mock()
        for value in invalid:
            broken = {
                **target,
                "current": json.dumps(
                    {
                        **graph,
                        "blocks": [
                            *GRAPH["blocks"],
                            ["b4", "Unload", "activity", None, {"cargo": value}],
                        ],
                    }
                ),
            }
            assert (
                client.post(PATH, json={**data, "targets": [broken]}, headers=session()).status_code
                == 422
            )
        send.assert_not_called()


def test_cargo_storage_and_quality_use_scoped_manifest_references(client: TestClient) -> None:
    units = [
        {
            "id": "IBC-01",
            "carrierId": "C-01",
            "lot": "L-01",
            "unit": "kg",
            "expected": 600,
            "container": "IBC",
            "materialId": "material:base",
        }
    ]
    inspection = {"cargoAction": "inspect", "cargoSource": "b4", "releasePercent": 96.5}
    blocks = [
        *GRAPH["blocks"],
        ["b4", "Unload", "activity", None, {"cargo": units}],
        ["b5", "Test", "activity", None, inspection],
        [
            "b6",
            "Store",
            "activity",
            None,
            {
                "cargoAction": "store",
                "cargoSource": "b4",
                "to": "a1",
                "minutes": 4,
                "carriersPerTrip": 1,
            },
        ],
    ]
    module = {
        "ref": "m1",
        "name": "Incoming",
        "parameters": [["p1", "Storage", "to", "r1"]],
        "ports": [],
        "resources": [["r1", "Primary"]],
        "uses": {"g2": ["b3"]},
    }
    graph = {**GRAPH, "blocks": blocks, "resources": [["a1", "Warehouse"]], "modules": [module]}
    target = {**PROCESS, "current": json.dumps(graph)}
    data = {**INPUT, "targets": [target, *OBJECTS]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for ops in [
            [
                operation(
                    "block",
                    "B2",
                    kind="activity",
                    name="Store",
                    cargoAction="store",
                    cargoSource="B1",
                    to="a1",
                    minutes="5",
                    carriersPerTrip="2",
                ),
                operation(
                    "block",
                    "B3",
                    kind="activity",
                    name="Inspect",
                    cargoAction="inspect",
                    cargoSource="B1",
                    releasePercent="99.5",
                    minutes="90",
                ),
                operation("block", "B1", kind="activity", name="Unload", cargo=json.dumps(units)),
            ],
            [operation("block", "b5", releasePercent="0"), operation("block", "b6", to="a1")],
            [
                operation(
                    "block", "b1", cargoAction="issue", cargoSource="b4", material="material:base"
                )
            ],
            [operation("block", "b1", cargoAction="remove", cargoSource="b4")],
            [operation("block", "b5", cargoAction="none")],
            [operation("block", "b6", carriersPerTrip="2")],
            [operation("block", "b6", carriersPerTrip="none", cargoAction="none")],
            [operation("module", "g2", p1="a1")],
        ]:
            reply = {**REPLY, "changes": [{**PATCH, "operations": ops}]}
            read.return_value = completion(reply)
            assert client.post(PATH, json=data, headers=session()).json() == reply
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        assert "cargoAction=store" in prompt
        assert "releasePercent" in prompt
        for bad in [
            operation("block", "b1", cargoAction="issue", cargoSource="b2"),
            operation("block", "b1", cargoAction="release", cargoSource="b4"),
            operation("block", "b1", cargoAction="inspect", cargoSource="b4"),
            operation("block", "b1", cargoAction="store", cargoSource="b4", to="a2"),
            operation("block", "b4", cargo="none"),
            operation("block", "b5", releasePercent="-1"),
            operation("block", "b5", releasePercent="100.1"),
            operation("block", "b6", releasePercent="99"),
            operation("block", "b6", cargoSource="B1"),
            operation("block", "b6", carriersPerTrip="0"),
            operation("block", "b6", minutes="0"),
            operation("block", "b6", cargoAction="none"),
            operation("block", "b6", repeatCount="3"),
            operation("block", "b5", minutes="1", carriersPerTrip="2"),
            operation("block", "b4", minutes="1", repeatCount="2"),
            operation("module", "g2", p1="a2"),
        ]:
            read.return_value = completion({**REPLY, "changes": [{**PATCH, "operations": [bad]}]})
            assert client.post(PATH, json=data, headers=session()).status_code == 502
        send.reset_mock()
        invalid_cases: list[dict[str, Any]] = [
            {"cargoSource": "b3"},
            {"releasePercent": True},
            {"releasePercent": 101},
            {"cargoAction": "approve"},
        ]
        for invalid in invalid_cases:
            rows = [*blocks, ["b7", "Inspection", "activity", None, {**inspection, **invalid}]]
            broken = {**target, "current": json.dumps({**graph, "blocks": rows})}
            assert (
                client.post(PATH, json={**data, "targets": [broken]}, headers=session()).status_code
                == 422
            )
        send.assert_not_called()


def test_production_supply_uses_material_demand_and_whole_trips(client: TestClient) -> None:
    module: dict[str, Any] = {
        "ref": "m1",
        "name": "Factory supply",
        "parameters": [["p1", "Supply", "demandQuantity", "1200"]],
        "ports": [],
        "resources": [],
        "uses": {"g2": ["b3"]},
    }
    unit = {
        "id": "D1",
        "carrierId": "C1",
        "lot": "A",
        "container": "Drum",
        "unit": "kg",
        "expected": 200,
        "materialId": "material:base",
    }
    supply: dict[str, Any] = {
        "cargoAction": "supply",
        "material": "material:base",
        "minutes": 4,
        "carriersPerTrip": 1,
        "demandQuantity": 1200,
    }

    def target(details: dict[str, Any]) -> dict[str, Any]:
        rows = [
            *GRAPH["blocks"],
            ["b4", "Unload", "activity", None, {"cargo": [unit]}],
            ["b5", "Supply", "activity", None, details],
        ]
        graph = {
            **GRAPH,
            "blocks": rows,
            "modules": [module],
            "resources": [["a1", "Delivery point"]],
        }
        return {**PROCESS, "current": json.dumps(graph)}

    data = {**INPUT, "targets": [target(supply), *OBJECTS]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for valid in [
            operation(
                "block",
                "B1",
                kind="activity",
                name="Supply",
                minutes="3",
                material="material:base",
                cargoAction="supply",
                carriersPerTrip="1",
                demandQuantity="0.5",
            ),
            operation("block", "b5", demandQuantity="800"),
            operation("block", "b5", to="a1"),
            operation("block", "b5", demandQuantity="1000000000"),
            operation("block", "b5", cargoAction="none", carriersPerTrip="none"),
            operation("block", "b5", cargoAction="issue", cargoSource="b4"),
            operation("module", "g2", p1="12.25"),
            operation("module", "g2", p1="none"),
        ]:
            reply = {**REPLY, "changes": [{**PATCH, "operations": [valid]}]}
            read.return_value = completion(reply)
            assert client.post(PATH, json=data, headers=session()).json() == reply
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        assert "cargoAction=supply" in prompt and "demandQuantity" in prompt
        for bad in [
            operation("block", "b1", demandQuantity="800"),
            operation(
                "block",
                "b1",
                minutes="3",
                cargoAction="supply",
                carriersPerTrip="1",
                material="material:base",
            ),
            operation(
                "block",
                "b1",
                minutes="3",
                cargoAction="supply",
                demandQuantity="800",
                material="material:base",
            ),
            operation("block", "b5", material="material:unshared"),
            operation("block", "b5", material="none"),
            operation("block", "b5", cargoSource="b4"),
            operation("block", "b5", to="a2"),
            operation("block", "b5", releasePercent="100"),
            operation("block", "b5", carriersPerTrip="none"),
            operation("module", "g2", p1="-1"),
            *[
                operation("block", "b5", demandQuantity=q)
                for q in ["0", "-1", "1.2kg", "NaN", "1e12", "none", "1000000001"]
            ],
        ]:
            read.return_value = completion({**REPLY, "changes": [{**PATCH, "operations": [bad]}]})
            assert client.post(PATH, json=data, headers=session()).status_code == 502, bad
        send.reset_mock()
        invalid_cases: list[dict[str, Any]] = [
            {"demandQuantity": True},
            {"demandQuantity": "5"},
            {"demandQuantity": 0},
            {"demandQuantity": 1e10},
            {"cargoSource": "b4"},
            {"minutes": 0},
            {"material": "none"},
            {"carriersPerTrip": False},
            {"cargoAction": "issue", "cargoSource": "b4"},
        ]
        for invalid in invalid_cases:
            broken = target({**supply, **invalid})
            assert (
                client.post(PATH, json={**data, "targets": [broken]}, headers=session()).status_code
                == 422
            )
        module["parameters"] = [["p1", "Supply", "demandQuantity", None]]
        assert (
            client.post(
                PATH, json={**data, "targets": [target(supply)]}, headers=session()
            ).status_code
            == 422
        )
        send.assert_not_called()


def test_repetition_is_bounded_and_scoped_to_each_proposal(client: TestClient) -> None:
    module = {
        "ref": "m1",
        "name": "Incoming",
        "parameters": [
            ["p1", "Store", "carriersPerTrip", "1"],
            ["p2", "Label", "repeatCount", "3"],
        ],
        "ports": [],
        "resources": [],
        "uses": {"g2": ["b3", "b3"]},
    }
    work = {"minutes": 3, "repeatCount": 2}

    def target(details: dict[str, Any]) -> dict[str, Any]:
        rows = [*GRAPH["blocks"], ["b4", "Label", "activity", None, details]]
        graph = {**GRAPH, "blocks": rows, "modules": [module]}
        return {**PROCESS, "current": json.dumps(graph)}

    data = {**INPUT, "targets": [target(work), *OBJECTS]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for valid in [
            operation("block", "b1", minutes="5", repeatCount="64"),
            operation("block", "b4", minutes="0", repeatCount="none"),
            operation("module", "g2", p1="2", p2="4"),
            operation("module", "g2", p1="0", p2="1"),
            operation("module", "g2", p1="none", p2="none"),
        ]:
            reply = {**REPLY, "changes": [{**PATCH, "operations": [valid]}]}
            read.return_value = completion(reply)
            assert client.post(PATH, json=data, headers=session()).json() == reply
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        assert "repeatCount" in prompt and "carriersPerTrip" in prompt
        for bad in [
            operation("block", "b1", repeatCount="2"),
            operation("block", "b2", minutes="3", repeatCount="2"),
            operation("block", "b4", repeatCount="1"),
            operation("block", "b4", repeatCount="1.5"),
            operation("block", "b4", repeatCount="65"),
            operation("block", "b4", carriersPerTrip="1"),
            operation("block", "b4", asset="equipment:M2", holdUntil="b1"),
            operation("module", "g2", p1="65"),
            operation("module", "g2", p2="0"),
        ]:
            read.return_value = completion({**REPLY, "changes": [{**PATCH, "operations": [bad]}]})
            assert client.post(PATH, json=data, headers=session()).status_code == 502
        send.reset_mock()
        invalid_cases: list[dict[str, Any]] = [
            {"minutes": 0},
            {"repeatCount": True},
            {"repeatCount": "2"},
            {"repeatCount": 1},
            {"carriersPerTrip": 1},
            {"phases": True},
            {"singleRun": True},
        ]
        for invalid in invalid_cases:
            broken = target({**work, **invalid})
            assert (
                client.post(PATH, json={**data, "targets": [broken]}, headers=session()).status_code
                == 422
            )
        send.assert_not_called()


def test_read_compare_and_local_routes_follow_the_selected_graph(client: TestClient) -> None:
    graph = {
        **GRAPH,
        "blocks": [
            *GRAPH["blocks"],
            ["b4", "Need", "activity", None, {"read": "demand"}],
            ["b5", "Enough", "decision", None, {"operator": "gte", "limit": 100}],
            ["b6", "Move", "transport", None, {"from": "a1", "to": "a2"}],
        ],
        "resources": [["a1", "Dock"], ["a2", "Stores"]],
    }
    target = {**PROCESS, "current": json.dumps(graph)}
    data = {**INPUT, "targets": [target, *OBJECTS]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for valid in [
            operation(
                "block",
                "B1",
                kind="activity",
                name="Read",
                read="inventory",
                material="material:base",
            ),
            operation("block", "B1", kind="decision", name="Check", operator="lt", limit="12.5"),
            operation("block", "b4", read="crew", owner="Lab"),
            operation("block", "b5", operator="eq", limit="none"),
            operation("block", "b6", **{"from": "a2", "to": "a1"}),
        ]:
            reply = {**REPLY, "changes": [{**PATCH, "operations": [valid]}]}
            read.return_value = completion(reply)
            assert client.post(PATH, json=data, headers=session()).json() == reply
        for bad in [
            operation("block", "b1", read="crew"),
            operation("block", "b4", read="private"),
            operation("block", "b4", minutes="1"),
            operation("block", "b4", operator="gt"),
            operation("block", "b5", limit="Infinity"),
            operation("block", "b5", operator="="),
            operation("block", "b6", to="a3"),
            operation(
                "block",
                "B1",
                name="Wrong",
                kind="activity",
                read="elapsed",
                material="material:base",
            ),
        ]:
            read.return_value = completion({**REPLY, "changes": [{**PATCH, "operations": [bad]}]})
            assert client.post(PATH, json=data, headers=session()).status_code == 502, bad


def test_reservations_cannot_escape_their_process_or_module(client: TestClient) -> None:
    module = {
        "ref": "m1",
        "name": "Dock visit",
        "parameters": [["p1", "Dock", "alternatives", "r1"]],
        "ports": [],
        "resources": [["r1", "Covered"], ["r2", "Outside"]],
        "uses": {"g2": ["b3"]},
    }
    graph = {
        **GRAPH,
        "blocks": [*GRAPH["blocks"], ["b4", "Unload", "event", "g1", {}]],
        "resources": [["a1", "Door 1"], ["a2", "Door 2"]],
        "modules": [module],
    }
    target = {**PROCESS, "current": json.dumps(graph)}
    data = {**INPUT, "targets": [target, *OBJECTS]}
    change = operation("block", "b1", asset="a1", alternatives="a2,equipment:M2", holdUntil="b4")
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for ops in [
            [change, operation("module", "g2", p1="r2,r1")],
            [operation("module", "g2", p1="empty")],
            [operation("module", "g2", p1="none")],
            [
                operation("block", "B1", kind="activity", name="Dock", asset="a1", holdUntil="B2"),
                operation("block", "B2", kind="event", name="Done"),
            ],
        ]:
            reply = {**REPLY, "changes": [{**PATCH, "operations": ops}]}
            read.return_value = completion(reply)
            assert client.post(PATH, json=data, headers=session()).json() == reply
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        assert "holdUntil" in prompt and "alternatives" in prompt
        resources = [[f"a{i}", f"Door {i}"] for i in range(1, 129)]
        large = {**target, "current": json.dumps({**graph, "resources": resources})}
        ordered = ",".join(r[0] for r in resources)
        full = operation("block", "b1", asset="equipment:M2", alternatives=ordered)
        reply = {**REPLY, "changes": [{**PATCH, "operations": [full]}]}
        read.return_value = completion(reply)
        assert (
            client.post(PATH, json={**data, "targets": [large, *OBJECTS]}, headers=session()).json()
            == reply
        )
        oversized = [
            operation(
                "block",
                f"B{i}",
                kind="activity",
                name="Hold",
                asset="equipment:M2",
                alternatives=ordered,
            )
            for i in range(1, 61)
        ]
        read.return_value = completion({**REPLY, "changes": [{**PATCH, "operations": oversized}]})
        assert (
            client.post(
                PATH, json={**data, "targets": [large, *OBJECTS]}, headers=session()
            ).status_code
            == 502
        )
        for bad in [
            operation("block", "b1", name="A" * 361),
            operation("block", "b1", holdUntil="b4"),
            operation("block", "b1", asset="a1", holdUntil="b1"),
            operation("block", "b1", asset="a1", holdUntil="b3"),
            operation("block", "b1", asset="a1", holdUntil="B2"),
            operation("block", "b1", asset="a1", holdUntil="g1"),
            operation("block", "b4", asset="a1", holdUntil="b1"),
            operation("block", "b1", asset="a3"),
            operation("block", "b1", asset="a1", alternatives="a1"),
            operation("block", "b1", asset="a1", alternatives="a2,a2"),
            operation("block", "b1", asset="a1", alternatives="a2,r1"),
            operation("block", "b1", asset="a1", alternatives="equipment:unshared"),
            operation("module", "g2", p1="r2,r2"),
            operation("module", "g2", p1="a1"),
            operation("module", "g2", p1="r1,material:base"),
        ]:
            read.return_value = completion({**REPLY, "changes": [{**PATCH, "operations": [bad]}]})
            assert client.post(PATH, json=data, headers=session()).status_code == 502, bad
        send.reset_mock()
        invalid_graphs: list[dict[str, Any]] = [
            {"resources": [["a2", "out of sequence"]]},
            {"resources": [["a1", "Door", "private"]]},
            {"blocks": [["b1", "Door", "activity", None, {"holdUntil": "b7"}]]},
            {"blocks": [["b1", "Door", "activity", None, {"asset": "a1", "alternatives": [{}]}]]},
            {"blocks": [["b1", "Door", "activity", None, {"asset": "a1", "alternatives": ["r1"]}]]},
            {"blocks": [["b1", "Door", "activity", None, {"asset": "a1", "alternatives": ["a1"]}]]},
            {"blocks": [["b1", "Door", "event", None, {"asset": "a1", "alternatives": ["a2"]}]]},
        ]
        for malformed in invalid_graphs:
            invalid = {**target, "current": json.dumps({**graph, **malformed})}
            assert (
                client.post(
                    PATH, json={**data, "targets": [invalid]}, headers=session()
                ).status_code
                == 422
            )
        send.assert_not_called()


def test_module_links_are_local_to_the_shared_process(client: TestClient) -> None:
    definition = {
        "ref": "m1",
        "name": "Gate to dock",
        "parameters": [
            ["p1", "Check", "minutes", "7"],
            ["p2", "Dock", "assetId", "r1"],
            ["p3", "Dock", "materialId", None],
        ],
        "ports": [
            ["v1", "Arrived", "in", "control", None],
            ["v2", "Assigned", "out", "information", None],
        ],
        "resources": [["r1", "Dock A"], ["r2", "Dock B"]],
        "uses": {"g2": ["b3", "b3", "b3"]},
    }
    target = {**PROCESS, "current": json.dumps({**GRAPH, "modules": [definition]})}
    data = {**INPUT, "targets": [target, *OBJECTS]}
    place = operation("module", "M1", module="m1", parent="g1", p1="6", p2="r2")
    update = operation("module", "g2", p1="none", p2="equipment:M2", p3="material:base")
    edge = operation("edge", "E1", **{"from": "b1", "to": "M1.v1", "kind": "control"})
    link = operation("edge", "E2", **{"from": "g2.v2", "to": "b1", "kind": "information"})
    standalone = operation("module", "M1", module="m1", start="independent")
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for ops in [[edge, place, update, link], [standalone]]:
            reply = {**REPLY, "changes": [{**PATCH, "operations": ops}]}
            read.return_value = completion(reply)
            assert client.post(PATH, json=data, headers=session()).json() == reply
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        assert "M1.v1" in prompt and "shared default" in prompt
        for invalid in [
            [operation("module", "M1", module="m2")],
            [operation("module", "M1", module="m1", parent="g2")],
            [operation("module", "g1", p1="5")],
            [operation("module", "g2", module="m1")],
            [operation("module", "g2", p1="-1")],
            [operation("module", "g2", p2="equipment:unshared")],
            [operation("module", "g2", p2="r3")],
            [operation("module", "g2", p3="r1")],
            [operation("module", "g2", p3="equipment:M2")],
            [operation("module", "g2", p4="10")],
            [operation("module", "g2", name="Rename")],
            [operation("block", "b3", minutes="3")],
            [edge],
            [operation("edge", "E1", **{"from": "b1", "to": "g2.v2"})],
            [operation("edge", "E1", **{"from": "g2.v2", "to": "b1", "kind": "material"})],
            [standalone],
        ]:
            read.return_value = completion(
                {
                    **REPLY,
                    "changes": [
                        {**PATCH, "operations": invalid, "assumption": invalid == [standalone]}
                    ],
                }
            )
            assert client.post(PATH, json=data, headers=session()).status_code == 502, invalid
        send.reset_mock()
        for malformed in [
            None,
            [definition, definition],
            [{**definition, "uses": {"g1": ["b3"] * 3}}],
            [{**definition, "parameters": [["p1", "Check", "name", "5"]]}],
            [{**definition, "private": "secret"}],
        ]:
            change = {**target, "current": json.dumps({**GRAPH, "modules": malformed})}
            assert (
                client.post(PATH, json={**data, "targets": [change]}, headers=session()).status_code
                == 422
            )
        send.assert_not_called()


def test_required_event_inputs_use_scoped_refs_and_explicit_relaxation(client: TestClient) -> None:
    graph = {
        **GRAPH,
        "blocks": [
            *GRAPH["blocks"],
            ["b4", "Handover", "event", "g1", {}],
            ["b5", "Approval", "message", "g1", {}],
            ["b6", "Delivery", "transport", "g1", {"inputRequired": True}],
            ["b7", "Linked event", "event", "g2", {"locked": True}],
            ["b8", "Order", "event", "g1", {"role": "order"}],
        ],
        "edges": [
            *GRAPH["edges"],
            ["e2", "b6", "b4", "material", None, {}],
            ["e3", "b5", "b4", "information", None, {}],
        ],
    }
    data = {**INPUT, "targets": [{**PROCESS, "current": json.dumps(graph)}]}
    require = operation("block", "b4", inputRequired="yes")
    relax = operation("block", "b4", inputRequired="no")
    create = operation("block", "B1", kind="event", name="Ready", inputRequired="yes")
    insert = operation("insert", "B1", kind="event", name="Ready", inputRequired="yes", edge="e1")
    delivery = operation("edge", "E1", **{"from": "b6", "to": "B1", "kind": "material"})
    approval = operation("edge", "E2", **{"from": "b5", "to": "B1", "kind": "information"})
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for ops in [[require], [create, delivery, approval], [insert, approval]]:
            reply = {**REPLY, "changes": [{**PATCH, "operations": ops}]}
            read.return_value = completion(reply)
            assert client.post(PATH, json=data, headers=session()).json() == reply
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        assert "inputRequired=yes" in prompt and "ignores skipped paths" in prompt
        graph["blocks"][3][-1] = {"inputRequired": True}
        data["targets"][0]["current"] = json.dumps(graph)
        reply = {**REPLY, "changes": [{**PATCH, "operations": [relax]}]}
        read.return_value = completion(reply)
        assert client.post(PATH, json=data, headers=session()).json() == reply
        for invalid, assumed in [
            (relax, True),
            (operation("block", "b4", inputRequired="true"), False),
            (operation("block", "b6", inputRequired="yes"), False),
            (operation("block", "b7", inputRequired="yes"), False),
            (operation("block", "b8", inputRequired="yes"), False),
            (operation("block", "B1", name="All", kind="join", inputRequired="yes"), False),
            (
                operation(
                    "block", "B1", name="Start", kind="event", role="order", inputRequired="yes"
                ),
                False,
            ),
        ]:
            change = {**PATCH, "operations": [invalid], "assumption": assumed}
            read.return_value = completion({**REPLY, "changes": [change]})
            assert client.post(PATH, json=data, headers=session()).status_code == 502


def test_reject_invalid_workflow_targets_and_pending_context(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        for invalid in [
            {"id": "process:"},
            {"id": "process:one:two"},
            {"current": "bad"},
            {"current": json.dumps({**GRAPH, "focus": "b90"})},
            {"current": json.dumps({**GRAPH, "blocks": [*GRAPH["blocks"], GRAPH["blocks"][0]]})},
            {"current": json.dumps({**GRAPH, "private": "secret"})},
            {
                "current": json.dumps(
                    {
                        **GRAPH,
                        "blocks": [["b2", "Gate", "event", "g1", {"inputRequired": "yes"}]],
                    }
                )
            },
            {
                "current": json.dumps(
                    {
                        **GRAPH,
                        "edges": [["e1", "b1", "b2", "material", None, {"mapSource": "Private"}]],
                    }
                )
            },
            {"current": "x" * 48001},
            {"pending": "bad"},
            {"pending": "x" * 32001},
            {"pending": json.dumps([CURRENT_BLOCK] * 61)},
            {"pending": json.dumps([operation("block", "b90", name="Unknown")])},
            {"pending": json.dumps([operation("block", "b1", inputRequired="yes")])},
        ]:
            result = client.post(
                PATH, json={**INPUT, "targets": [{**PROCESS, **invalid}]}, headers=session()
            )
            assert result.status_code == 422 and result.content == b""
        opener.assert_not_called()


def test_process_contract_rejects_out_of_scope_or_malformed_operations(client: TestClient) -> None:
    data = {**INPUT, "targets": [PROCESS, *OBJECTS, CYCLE]}
    malformed = [
        [],
        [CURRENT_BLOCK] * 61,
        [CURRENT_BLOCK, CURRENT_BLOCK],
        [operation("delete", "b1", name="Never")],
        [operation("block", "b1", mapSource="Private")],
        [operation("block", "b1", role="sample")],
        [operation("block", "b1", kind="message")],
        [operation("block", "B2", name="Missing kind")],
        [operation("block", "B0", name="Zero", kind="wait")],
        [operation("block", "b4", name="Unknown")],
        [operation("block", "b3", name="Locked")],
        [operation("block", "b1", group="g2")],
        [operation("block", "b1", people="2.5")],
        [operation("block", "b1", minutes="-1")],
        [operation("block", "b1", owner="All")],
        [operation("block", "b1", skill="material:base")],
        [operation("block", "b1", asset="equipment:other")],
        [operation("block", "b1", asset=MACHINE)],
        [operation("block", "b1", condition="script")],
        [operation("edge", "E1", **{"from": "B9", "to": "b2"})],
        [operation("edge", "E1", **{"from": "b1", "to": "e1"})],
        [operation("edge", "e1", kind="script")],
        [operation("group", "G2", name="Cycle", parent="G2")],
        [INSERT],
        [INSERT, NEW_GROUP, operation("edge", "e1", name="Already split")],
        [INSERT, NEW_GROUP, {**INSERT, "ref": "B2"}],
        [{**CURRENT_BLOCK, "fields": CURRENT_BLOCK["fields"] * 2}],
        [{**CURRENT_BLOCK, "execute": "yes"}],
    ]
    with patch("portfolio_api.agent_router.build_opener") as opener:
        read = opener.return_value.open.return_value.__enter__.return_value.read
        for change in [
            *[{**PATCH, "operations": ops} for ops in malformed],
            {**PATCH, "id": CYCLE["id"]},
            {**PATCH, "id": "equipment:M2"},
            {**TIMES, "id": PROCESS["id"]},
            object_change(PROCESS["id"], name="Not a form"),
            {**PATCH, "values": []},
        ]:
            read.return_value = completion({**REPLY, "changes": [M4, change]})
            result = client.post(PATH, json=data, headers=session())
            assert result.status_code == 502, change
            assert result.json() == {"detail": "Factory Twin chat failed"}


def test_recipe_sheet_has_no_plant_context_or_edit_permission(client: TestClient) -> None:
    sheet = {**INPUT, "context": "Recipe sheet transcription", "history": [], "targets": []}
    reply = {
        "reply": "recipe\tResin\noutput\tH1\ninput\t?\t30\tkg\nphase\tMix\t4",
        "questions": [],
        "changes": [],
    }
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        for fields in ({"history": [TURN]}, {"targets": [CAPACITY]}):
            assert client.post(PATH, json={**sheet, **fields}, headers=session()).status_code == 422
        send.assert_not_called()
        read = send.return_value.__enter__.return_value.read
        read.return_value = completion(reply)
        assert client.post(PATH, json=sheet, headers=session()).json() == reply
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        assert "Transcribe a single recipe" in prompt
        for reply_fields in ({"questions": ["Unrelated"]}, {"changes": [CHANGE]}):
            read.return_value = completion({**reply, **reply_fields})
            assert client.post(PATH, json=sheet, headers=session()).status_code == 502


def test_v21_equipment_shift_and_material_proposals(client: TestClient) -> None:
    mat, eq, shift = "material:base", "equipment:M2", "breaks:policy"
    request = {**INPUT, "targets": [{**OBJECTS[0], "id": k} for k in (mat, eq, shift)]}
    valid = [
        object_change(
            mat, pack="new", quantity="5200", massKg="260", twoSigmaPct="10", heightMm="1150"
        ),
        object_change(mat, pack="P2", packDefault="yes"),
        object_change(mat, pack="P101", packRemove="yes"),
        object_change(
            mat,
            testTriggers="receipt,age",
            agePercent="75",
            shelfLifeDays="60",
            testMethod="Lab",
            sampleUnit="kg",
            sampleQuantity="0.5",
            samplePeople="1",
            samplingMinutes="5",
            labMinutes="15",
            testFrequency="lot",
        ),
        object_change(mat, testRemove="yes"),
        object_change(
            eq,
            component="Drive",
            intervalHours="120",
            serviceMinutes="30",
            elapsedHours="0",
            lastService="2024-02-29",
            serviceStaff="3",
            scheduleService="no",
            stopRequired="yes",
            cleanFirst="no",
        ),
        object_change(eq, component="Drive", removeComponent="yes"),
        object_change(shift, absenceShift="early", absenceTeam="Warehouse", absencePct="0"),
        object_change(
            shift, absenceShift="late", absenceTeam="all", absencePct="inherit", relief="yes"
        ),
    ]
    invalid = [
        object_change(mat, pack="new", heightMm="900"),
        object_change(mat, pack="P2", name="Cross scope"),
        object_change(mat, pack="P1", packRemove="yes"),
        object_change(mat, pack="P102", quantity="1"),
        object_change(mat, pack="P2", packDefault="yes", packRemove="yes"),
        object_change(mat, testRemove="yes", sampleUnit="m"),
        object_change(mat, samplePeople="1.5"),
        object_change(mat, testFrequency="invalid"),
        object_change(mat, testInterval="-1"),
        object_change(eq, serviceMinutes="40"),
        object_change(eq, component="Drive", serviceMinutes="10081"),
        object_change(eq, component="Drive", lastService="2025-02-29"),
        object_change(eq, component="Drive", lastService="20250512"),
        object_change(eq, component="Drive", serviceStaff="0"),
        object_change(eq, component="Drive", serviceStaff="1.5"),
        object_change(eq, component="Drive", scheduleService="maybe"),
        object_change(eq, component="Drive", serviceMinutes="none", cleanFirst="yes"),
        object_change(shift, absenceTeam="Lab", absencePct="2"),
        object_change(shift, absenceShift="early", absenceTeam="Lab", absencePct="101"),
        *[{**valid[i], "assumption": True} for i in (2, 4, 6)],
    ]
    with patch("portfolio_api.agent_router.build_opener") as opener:
        read = opener.return_value.open.return_value.__enter__.return_value.read
        for changes, code in [(valid, 200), (invalid, 502)]:
            for change in changes:
                read.return_value = completion({**REPLY, "changes": [change]})
                assert client.post(PATH, json=request, headers=session()).status_code == code, (
                    change
                )


def test_assistant_rotation_targets_and_team_references() -> None:
    from portfolio_api.lean_chat import TwinObjectChange

    def verify(key: str, **values: str) -> None:
        change = TwinObjectChange.model_validate(
            {
                "id": key,
                "fields": [{"key": k, "value": v} for k, v in values.items()],
                "reason": "Operator roster",
                "assumption": False,
            }
        )
        change.verify_fields({"rotation:continuous": "rotation", "create:rotation:1": "rotation"})

    verify("create:rotation:1", template="24/7", name="Continuous")
    verify(
        "rotation:continuous", duty1="06:00-14:00 RRRRRX-", absenceTeam="Production", absencePct="3"
    )
    for key in ["operator:P001", "labstaff:L001", "warehouse:W001"]:
        verify(key, shift="rotation:continuous/D")
        verify(key, shift="create:rotation:1/B")
        with pytest.raises(ValueError):
            verify(key, shift="create:rotation:2/B")
        with pytest.raises(ValueError):
            verify(key, shift="create:rotation:1/E")
        with pytest.raises(ValueError):
            verify(key, shift="rotation:missing/A")
    with pytest.raises(ValueError):
        verify("rotation:continuous", duty1="25:00-14:00 ----")
    with pytest.raises(ValueError):
        verify("rotation:continuous", absenceTeam="Lab", absencePct="120")


def test_saved_lookup_never_selects_project_or_coexists_with_edits(client: TestClient) -> None:
    lookup = {
        "topic": "people",
        "search": None,
        "exact": False,
        "skills": ["F1", "F2"],
        "shift": "early",
        "role": "production",
        "hazard": None,
        "kind": None,
    }
    value = {**INPUT, "image": None, "allowLookup": True, "message": "Who is qualified for both?"}
    answer: dict[str, Any] = {
        "reply": "Query the current saved revision.",
        "questions": [],
        "changes": [],
        "lookup": lookup,
    }
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        read.return_value = completion(answer)
        result = client.post(PATH, json=value, headers=session())
        assert result.status_code == 200 and result.json() == answer
        payload = json.loads(send.call_args.args[0].data)
        schema = payload["response_format"]["json_schema"]["schema"]
        assert set(schema["$defs"]["TwinLookupFilter"]["required"]) == set(lookup)
        assert "project_id" not in str(payload)
        assert (
            client.post(PATH, json={**value, "allowLookup": False}, headers=session()).status_code
            == 502
        )
        invalid: list[dict[str, Any]] = [
            {"lookup": {**lookup, "project_id": str(uuid4())}},
            {"lookup": {**lookup, "skills": ["x"] * 11}},
            {"lookup": {**lookup, "topic": "materials"}},
            {"changes": [CHANGE]},
        ]
        for changes in invalid:
            read.return_value = completion({**answer, **changes})
            assert client.post(PATH, json=value, headers=session()).status_code == 502
        assert (
            client.post(PATH, json={**value, "image": IMAGE}, headers=session()).status_code == 422
        )
        assert send.call_count == 6


def test_private_transport_diagnostics_do_not_repeat_provider_text(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    from email.message import Message
    from io import BytesIO
    from urllib.error import HTTPError

    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        for error, tag in [
            (TimeoutError("secret-token"), "timeout"),
            (
                HTTPError(
                    "private-url",
                    401,
                    "secret-token",
                    Message(),
                    BytesIO(b'{"error":{"message":"Missing scopes: secret-token"}}'),
                ),
                "provider-access",
            ),
            (
                HTTPError(
                    "private-url",
                    401,
                    "secret-token",
                    Message(),
                    BytesIO(b'{"error":{"message":"API key has expired: secret-token"}}'),
                ),
                "provider-access",
            ),
            (
                HTTPError(
                    "private-url",
                    400,
                    "secret-token",
                    Message(),
                    BytesIO(b'{"error":{"code":"invalid_json_schema","message":"secret-token"}}'),
                ),
                "provider",
            ),
            (ValueError("secret-token"), "invalid-reply"),
        ]:
            send.side_effect = error
            result = client.post(PATH, json=INPUT, headers=session())
            assert result.headers["X-Twin-Error"] == tag
            assert result.status_code == 502
            assert "secret-token" not in result.text + caplog.text
            assert "private-url" not in result.text + caplog.text
        assert send.call_count == 5
        assert "upstream_status=401 fault=missing_scope" in caplog.text
        assert "upstream_status=401 fault=expired_api_key" in caplog.text
        assert "upstream_status=400 fault=invalid_json_schema" in caplog.text


def test_grouped_fields_validate_every_nested_row_before_review() -> None:
    from portfolio_api.lean_chat import TwinObjectChange

    def verify(target: str, values: dict[str, str]) -> None:
        change = TwinObjectChange.model_validate(
            {
                "id": target,
                "fields": [{"key": k, "value": v} for k, v in values.items()],
                "reason": "Planner request",
                "assumption": False,
            }
        )
        change.verify_fields({})

    gates = {"gate": "new", "gateWall": "N", "gate#2": "new", "gateWall#2": "S"}
    packs = {"pack": "new", "quantity": "80", "pack#2": "new", "quantity#2": "160"}
    parts = {
        "component": "Valve",
        "intervalHours": "100",
        "component#2": "Seal",
        "intervalHours#2": "500",
    }
    verify("create:location:1", {"kind": "room", "name": "Stores", **gates})
    verify("material:base", packs)
    verify("material:base", {**packs, "containersPerSlot": "1", "containersPerSlot#2": "4"})
    verify("material:base", {"containersPerSlot": "1000000"})
    verify("equipment:m1", parts)
    for target, values in [
        ("location:room", {**gates, "gateWall#2": "Z"}),
        ("location:room", {**gates, "gateWidthM#2": "-3"}),
        ("location:room", {**gates, "name#2": "Hidden"}),
        ("location:room", {"gate": "new", "gate#3": "new"}),
        ("location:room", {"gate": "new", "gate#1": "new"}),
        ("location:room", {"gate": "new", "gate#2": "G1", "gateRemove#2": "yes"}),
        ("material:base", {**packs, "twoSigmaPct#2": "200"}),
        ("material:base", {**packs, "quantity#2": "-2"}),
        ("material:base", {"containersPerSlot": "0"}),
        ("material:base", {"containersPerSlot": "1.5"}),
        ("material:base", {"containersPerSlot": "1000001"}),
        ("material:base", {"carrierType": "ibc", "containersPerSlot": "2"}),
        (
            "material:base",
            {**packs, "carrierType#2": "euro-pallet", "containersPerSlot#2": "5"},
        ),
        ("material:base", {**packs, "packDefault#2": "yes"}),
        ("equipment:m1", {**parts, "component#2": "valve"}),
        ("equipment:m1", {**parts, "intervalHours#2": "0"}),
        ("operator:P001", {"shift": "early", "shift#2": "late"}),
    ]:
        with pytest.raises(ValueError):
            verify(target, values)


def test_mixer_checks_pack_and_quality_trial_round_trip_through_chat(client: TestClient) -> None:
    # One reviewed recipe edit per turn. The quality trial uses only a
    # selected field, separate from the machine and the saved recipe.
    machine = "equipment:M2"
    focused = [row for row in OBJECTS if row["id"] in (machine, "material:base")]
    recipe = {
        "message": "Ändere das Mischrezept.",
        "context": "Equipment",
        "history": [],
        "focus": machine,
        "targets": focused,
    }
    edits = [
        {"phase": "Add", "phaseCharge": "material:base", "phasePeople": "1"},
        {"phase": "Check", "phaseCheck": "material:base", "shortfall": "0,25", "topUpMinutes": "5"},
        {"fillPack": "Drum", "minutesPerContainer": "6", "minutesPerSlot": "0"},
    ]
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        for edit in edits:
            change = object_change(machine, recipe="Blend", **edit)
            reply = {"reply": "Vorschlag", "questions": [], "changes": [change]}
            read.return_value = completion(reply)
            assert client.post(PATH, json=recipe, headers=session()).json() == reply
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        for field in (
            "phaseCharge",
            "phaseCheck",
            "minutesPerSlot",
            "Resin quality trial",
            "Film supply trial",
            "Film production trial",
            "Track individual film rolls",
            "Film metres per day",
            "Wrap roll",
            "Label roll",
            "Direct transfer window",
            "Plan film campaigns",
            "Film sequence",
            "Adaptive sets",
            "Films per set",
            "Minimum tape lead",
            "Allow different resin batches",
            "Tape roll change",
            "Use returned film",
            "Check before mixing",
            "Reallocate released materials",
            "dynamic material planning",
            "Material reallocation",
            "Confirmed orders stay fixed",
            "manual mixer bookings",
            "Film reuse policy",
            "Prefer remnants",
            "Save time",
            "Remnant change",
            "Minimum remainder",
            "Remainder unit",
        ):
            assert field in prompt
        for unsupported in (
            "resinReview",
            "hold",
            "mixerScrapMinutes",
            "release",
            "filmTrial",
            "stagingMinutes",
            "filmRolls",
            "dailyM",
            "packMinutes",
            "labelMinutes",
            "directMinutes",
            "filmReuse",
            "beforeMix",
            "dynamicMaterials",
            "filmCampaign",
            "setSize",
            "crossBatch",
            "minLeadMinutes",
            "rollChangeMinutes",
        ):
            change = object_change(machine, recipe="Blend", **{unsupported: "1"})
            read.return_value = completion({**reply, "changes": [change]})
            assert client.post(PATH, json=recipe, headers=session()).status_code == 502

        control = {
            "id": "control:C1",
            "kind": "object",
            "label": "Selected field",
            "current": "Hidden",
            "unit": "",
            "impact": "Select · Use the visible option label.",
        }
        selected = {
            "message": "Set this field to Simulate a quality hold.",
            "context": "Selected form field",
            "history": [TURN],
            "targets": [control],
        }
        change = object_change(control["id"], value="Simulate a quality hold")
        read.return_value = completion({**reply, "changes": [change]})
        assert client.post(PATH, json=selected, headers=session()).json()["changes"] == [change]
        body = json.loads(send.call_args.args[0].data)
        assert json.loads(body["messages"][1]["content"][0]["text"]) == {**selected, "history": []}
        read.return_value = completion({**reply, "changes": [{**change, "assumption": True}]})
        assert client.post(PATH, json=selected, headers=session()).status_code == 502


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("Extra staging time", 15),
        ("Container change", 3),
        ("Film metres per day", 24000),
        ("Wrap roll", 5),
        ("Label roll", 2),
        ("Direct transfer window", 90),
        ("Films per set", 3),
        ("Minimum tape lead", 60),
        ("Tape roll change", 5),
        ("Remnant change", 8),
        ("Check before mixing", "yes"),
        ("Check before mixing", "no"),
        ("Reallocate released materials", "yes"),
        ("Reallocate released materials", "no"),
    ],
)
def test_film_and_material_trials_send_only_one_control_for_review(
    client: TestClient, field: str, value: int | str
) -> None:
    kind = "Number" if isinstance(value, int) else "Checkbox"
    control = {
        "id": "control:C1",
        "kind": "object",
        "label": "Selected field",
        "current": "0" if kind == "Number" else ("yes" if value == "no" else "no"),
        "unit": "",
        "impact": f"{kind} · Explicitly selected in this editor. Use the requested value only.",
    }
    request = {
        "context": "Selected form field",
        "message": f"Set {field} to {value}",
        "history": [TURN],
        "targets": [control],
    }
    change = object_change(control["id"], value=str(value))
    reply = {"reply": "Review this setting.", "questions": [], "changes": [change]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        read.return_value = completion(reply)
        assert client.post(PATH, json=request, headers=session()).json() == reply
        body = json.loads(send.call_args.args[0].data)
        assert json.loads(body["messages"][1]["content"][0]["text"]) == {**request, "history": []}


def test_preparation_uses_linked_demand_and_checked_resources(client: TestClient) -> None:
    oven = {"cargoAction": "preheat", "minutes": 480, "asset": "a1"}
    scale = {"cargoAction": "weigh", "minutes": 10}
    put_back = {"cargoAction": "return", "minutes": 5, "to": "a2"}
    graph = {
        **GRAPH,
        "resources": [["a1", "Oven"], ["a2", "Store"]],
        "blocks": [
            *GRAPH["blocks"],
            ["b4", "Heat", "activity", None, oven],
            ["b5", "Weigh", "activity", None, scale],
            ["b6", "Return", "activity", None, put_back],
        ],
    }
    data = {**INPUT, "targets": [{**PROCESS, "current": json.dumps(graph)}, *OBJECTS]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        read = send.return_value.__enter__.return_value.read
        valid = [
            operation("block", "b4", minutes="420"),
            operation("block", "b5", minutes="20"),
            operation("block", "b6", to="a2", asset="a1"),
        ]
        reply = {**REPLY, "changes": [{**PATCH, "operations": valid}]}
        read.return_value = completion(reply)
        assert client.post(PATH, json=data, headers=session()).json() == reply
        prompt = json.loads(send.call_args.args[0].data)["messages"][0]["content"]
        for action in ("preheat", "weigh", "return"):
            assert "cargoAction=" + action in prompt
        for bad in [
            operation("block", "b4", asset="none"),
            operation("block", "b4", minutes="0"),
            operation("block", "b4", cargoSource="b1"),
            operation("block", "b5", demandQuantity="12"),
            operation("block", "b5", to="a2"),
            operation("block", "b5", carriersPerTrip="1"),
            operation("block", "b6", to="none"),
            operation("block", "b6", to="a9"),
            operation("block", "b6", asset="a2"),
            operation("block", "b6", repeatCount="2"),
        ]:
            read.return_value = completion({**REPLY, "changes": [{**PATCH, "operations": [bad]}]})
            assert client.post(PATH, json=data, headers=session()).status_code == 502, bad
