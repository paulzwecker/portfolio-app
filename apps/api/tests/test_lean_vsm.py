"""Private, stateless VSM review with an offline provider and a local test issuer."""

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
from portfolio_api.lean_sites import PREFIX
from portfolio_api.lean_vsm import VsmResponse
from portfolio_api.main import create_app
from portfolio_api.settings import Settings

PATH = PREFIX + "/vsm/draft"
JPEG = "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xffsynthetic-map\xff\xd9").decode()
PNG = (
    "data:image/png;base64,"
    + base64.b64encode(
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRsynthetic-map\x00\x00\x00\x00IEND\xaeB`\x82"
    ).decode()
)
CATALOG = {
    "product": "Private product",
    "locations": ["Goods in"],
    "labs": ["Lab 3"],
    "materials": ["Base resin"],
    "equipment": ["M2"],
    "processes": ["Resin production"],
}
INPUT: dict[str, Any] = {"notes": "Private note about the delivery", "context": CATALOG}
STEPS: list[dict[str, Any]] = [
    {"id": "a", "kind": "event", "name": "Arrival", "source": "Map upper left"},
    {
        "id": "b",
        "kind": "activity",
        "name": "Receive",
        "source": "Notes, first line",
        "minutes": None,
        "owner": "Warehouse",
        "people": 1,
    },
    {"id": "c", "kind": "release", "name": "Release lot", "source": "Map right"},
]
PROPOSAL = {
    "title": "Receiving",
    "steps": STEPS,
    "links": [
        {"from": "a", "to": "b", "kind": "control", "source": "Arrow left", "when": None},
        {"from": "b", "to": "c", "kind": "material", "source": "Arrow right", "when": None},
    ],
    "questions": ["How many minutes for receiving?"],
}


@pytest.fixture(scope="module")
def settings() -> Settings:
    config = production_settings(uuid4())
    config.earnings_agent_api_key = SecretStr("test-vsm-key")
    config.model_light, config.model_medium, config.model_hard = "light", "vision", "hard"
    config.reason_light, config.reason_medium, config.reason_hard = "low", "medium", "high"
    return config


@pytest.fixture(scope="module")
def client(settings: Settings) -> TestClient:
    # Do not run lifespan, database, workers or a real provider call.
    return TestClient(create_app(settings), headers=PROXY)


def completion(**fields: object) -> bytes:
    return json.dumps(
        {
            "choices": [
                {
                    "finish_reason": "stop",
                    "message": {"content": json.dumps({**PROPOSAL, **fields})},
                }
            ],
            "model": "vision",
            "usage": {"prompt_tokens": 900, "completion_tokens": 300},
        }
    ).encode()


def test_only_authenticated_proxy_and_real_owner(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        assert client.post(PATH, json=INPUT).status_code == 401
        assert client.post(PATH, json=INPUT, headers=session(sub="user_other")).status_code == 403
        assert (
            client.post(
                PATH, json=INPUT, headers={**session(), "X-API-Access-Token": "invalid"}
            ).status_code
            == 401
        )
        assert (
            client.post(
                PATH, json=INPUT, headers={**session(), "X-Data-Universe-Read-Token": "bad"}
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
        opener.assert_not_called()


@pytest.mark.parametrize("image", [JPEG, PNG, None], ids=["jpeg", "png", "notes"])
def test_scoped_review_and_correction(
    client: TestClient, caplog: pytest.LogCaptureFixture, image: str | None
) -> None:
    caplog.set_level(logging.INFO, "uvicorn.error")
    value = INPUT if not image else {**INPUT, "image": image, "notes": ""}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        send.return_value.__enter__.return_value.read.return_value = completion()
        result = client.post(PATH, json=value, headers=session())
        assert result.status_code == 200 and result.headers["cache-control"] == "no-store"
        draft = result.json()["draft"]
        assert draft["format"] == "factory-twin-vsm/1"
        assert draft["links"][1] == {
            "from": "b",
            "to": "c",
            "kind": "material",
            "source": "Arrow right",
        }
        assert "minutes" not in draft["steps"][1]
        assert draft["questions"] == PROPOSAL["questions"]
        assert send.call_count == 1
        assert send.call_args.kwargs["timeout"] == 140
        request = send.call_args.args[0]
        body = json.loads(request.data)
        assert body["model"] == "vision" and body["reasoning_effort"] == "medium"
        assert body["store"] is False and "tools" not in body
        assert body["max_completion_tokens"] == 12_000
        schema = body["response_format"]["json_schema"]
        assert schema["strict"] is True and schema["name"] == "vsm_draft"
        for schema_part in [schema["schema"], *schema["schema"]["$defs"].values()]:
            assert set(schema_part["properties"]) == set(schema_part["required"])
            assert schema_part["additionalProperties"] is False
        content = body["messages"][1]["content"]
        assert json.loads(content[0]["text"]) == {"notes": value["notes"], "context": CATALOG}
        assert content[1:] == (
            [{"type": "image_url", "image_url": {"url": image, "detail": "high"}}] if image else []
        )
        revised = [STEPS[0], {**STEPS[1], "minutes": 5, "source": "Answer 1"}, STEPS[2]]
        send.return_value.__enter__.return_value.read.return_value = completion(
            steps=revised, questions=[]
        )
        amendment = {**value, "notes": "5 minutes.", "previous": json.dumps(draft)}
        amended = client.post(PATH, json=amendment, headers=session())
        assert amended.status_code == 200
        assert amended.json()["draft"]["steps"] == revised
        messages = json.loads(send.call_args.args[0].data)["messages"]
        assert json.loads(messages[1]["content"][0]["text"])["previous"] == draft
        assert caplog.text.count("agent_usage") == 2
        assert '"task": "vsm_draft"' in caplog.text
        for private in ("Private product", "Private note", "test-vsm-key", JPEG, PNG, "Answer 1"):
            assert private not in caplog.text


@pytest.mark.parametrize(
    "change",
    [
        {"notes": " "},
        {"notes": "X" * 8001},
        {"image": "https://example.test/data.jpg"},
        {"image": "data:image/jpeg;base64,??"},
        {"image": JPEG.replace("jpeg", "png")},
        {"image": JPEG + "a" * 2_800_000},
        {"context": {**CATALOG, "people": ["full names"]}},
        {"context": {**CATALOG, "labs": ["Lab"] * 61}},
        {"context": {**CATALOG, "product": "A" * 121}},
        {"previous": "[]"},
        {"previous": json.dumps({"format": "factory-twin-vsm/1", **PROPOSAL, "site": {}})},
        {"model": "unauthorized"},
    ],
)
def test_no_provider_or_reflection_on_bad_input(client: TestClient, change: dict[str, Any]) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        response = client.post(PATH, json={**INPUT, **change}, headers=session())
        assert response.status_code == 422 and response.content == b""
        assert response.headers["cache-control"] == "no-store"
        opener.assert_not_called()


def test_limits_before_decode_and_no_concurrent_calls(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        assert client.post(PATH, content=b"{}", headers=session()).status_code == 415
        oversized = iter([b"x" * 2_000_000, b"x" * 1_500_001])
        assert (
            client.post(
                PATH, content=oversized, headers={**session(), "Content-Type": "application/json"}
            ).status_code
            == 413
        )
        with _slot:
            assert client.post(PATH, json=INPUT, headers=session()).status_code == 429
        opener.assert_not_called()


def test_provider_failures_are_generic_and_never_retried(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        send.return_value.__enter__.return_value.read.side_effect = [
            TimeoutError("Private transport information"),
            completion(steps=[{**STEPS[1], "minutes": "secret"}]),
            completion(steps=[{**STEPS[0], "source": ""}]),
            completion(links=[{"from": "a", "to": "c", "kind": "control", "when": None}]),
            completion(command="run"),
        ]
        for n in range(5):
            result = client.post(PATH, json=INPUT, headers=session())
            assert result.status_code == 502 and send.call_count == n + 1
            assert result.json() == {"detail": "Process drafting failed"}


def test_restricted_router_context(settings: Settings) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        context = TwinContext({}, JPEG, VsmResponse)
        for call in (Call(Task.PAPER), Call(Task.VSM_DRAFT, comparison=True)):
            with pytest.raises(ValueError):
                complete(settings, "", context, call)
        with pytest.raises(ValueError):
            complete(settings, "", {}, Call(Task.VSM_DRAFT))
        opener.assert_not_called()
