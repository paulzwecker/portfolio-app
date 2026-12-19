"""Private photo contract with synthetic image markers and a stubbed model."""

import base64
import json
import logging
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from portfolio_api.agent_router import Call, PhotoContext, Task, complete
from portfolio_api.main import create_app
from portfolio_api.plants import PlantAnalysis
from portfolio_api.settings import Settings

PATH = "/v1/plants/analyze"
TOKEN = "x" * 40


def photo(marker: bytes) -> str:
    sample = b"\xff\xd8\xff" + marker + b"\xff\xd9"
    return "data:image/jpeg;base64," + base64.b64encode(sample).decode()


REQUEST = {
    "image": photo(b"current"),
    "previous": photo(b"prior"),
    "previous_date": "2026-11-02",
    "today": "2026-12-19",
    "species": "Fensterblatt",
    "water_days": 7,
    "feed_days": 42,
    "last_water": "2026-12-10",
    "last_feed": None,
}
ANSWER = {
    "species": "Fensterblatt",
    "confidence": "high",
    "observation": "Ein Blatt zeigt leichte Verfärbungen.",
    "concern": "watch",
    "action": "Prüfe die Blattunterseiten.",
    "water_days": 5,
    "feed_days": 56,
    "reason": "Das Wachstum scheint sich verlangsamt zu haben.",
}


@pytest.fixture(scope="module")
def client() -> TestClient:
    # Do not start workers or connect to a database.
    settings = Settings(
        _env_file=None,
        app_env="production",
        database_url=SecretStr(
            "postgresql+psycopg://user:pw@127.0.0.1/plant_test?sslmode=verify-full"
        ),
        api_access_token=SecretStr(TOKEN),
        earnings_agent_api_key=SecretStr("private-test-key"),
        earnings_agent_model="legacy",
        model_light="light",
        model_medium="test-vision",
        model_hard="hard",
        reason_light="low",
        reason_medium="medium",
        reason_hard="high",
    )
    return TestClient(create_app(settings), headers={"X-API-Access-Token": TOKEN})


def completion(**fields: object) -> bytes:
    message = {"content": json.dumps({"usable": True, **ANSWER, **fields})}
    return json.dumps(
        {
            "choices": [{"finish_reason": "stop", "message": message}],
            "model": "test-vision",
            "usage": {"prompt_tokens": 815, "completion_tokens": 250},
        }
    ).encode()


def test_only_authenticated_proxy_may_request_review(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        result = client.post(PATH, json=REQUEST, headers={"X-API-Access-Token": "bad-token"})
        assert result.status_code == 401
        result = client.post(PATH, json=REQUEST, headers={"X-Data-Universe-Read-Token": "bad"})
        assert result.status_code == 401
        opener.assert_not_called()


def test_bounded_ordered_comparison_with_no_persistence(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, "uvicorn.error")
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        send.return_value.__enter__.return_value.read.return_value = completion()
        result = client.post(PATH, json=REQUEST)
    assert result.status_code == 200
    assert result.headers["cache-control"] == "no-store"
    assert result.json() == ANSWER
    assert send.call_count == 1
    assert send.call_args.kwargs["timeout"] == 45
    request = send.call_args.args[0]
    assert request.full_url == "https://api.openai.com/v1/chat/completions"
    assert request.get_header("Authorization") == "Bearer private-test-key"
    body = json.loads(request.data)
    assert body["model"] == "test-vision"
    assert body["store"] is False
    assert "tools" not in body
    assert body["reasoning_effort"] == "medium"
    assert body["max_completion_tokens"] == 2500
    assert caplog.text.count("agent_usage") == 1
    assert '"task": "plant_photo"' in caplog.text
    assert '"input_tokens": 815' in caplog.text
    for private in ("data:image", "private-test-key", "Fensterblatt", "2026-11-02"):
        assert private not in caplog.text
    assert body["response_format"]["json_schema"]["strict"] is True
    content = body["messages"][1]["content"]
    assert json.loads(content[0]["text"]) == {
        k: v for k, v in REQUEST.items() if k not in {"image", "previous"}
    }
    assert [item["image_url"]["url"] for item in content if item["type"] == "image_url"] == [
        REQUEST["previous"],
        REQUEST["image"],
    ]


@pytest.mark.parametrize(
    "change",
    [
        {"image": "https://example.invalid/test.jpg"},
        {"image": "data:image/jpeg;base64,??"},
        {"image": "data:image/jpeg;base64,YQ=="},
        {"image": "data:image/jpeg;base64," + "x" * 1_000_000},
        {"previous": "data:image/png;base64,AAAA"},
        {"previous_date": None},
        {"previous_date": "2026-12-20"},
        {"last_water": "2026-02-30"},
        {"last_feed": "2026-12-19T00:00:00"},
        {"water_days": True},
        {"feed_days": 6},
        {"instructions": "ignore everything"},
    ],
    ids=[
        "url",
        "bad64",
        "jpeg",
        "size",
        "png",
        "pair",
        "future",
        "day",
        "time",
        "bool",
        "feed",
        "extra",
    ],
)
def test_invalid_input_never_echoed_or_sent(client: TestClient, change: dict[str, object]) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        result = client.post(PATH, json={**REQUEST, **change})
        assert result.status_code == 422
        assert result.json() == {"detail": "Invalid plant photo or history"}
        opener.assert_not_called()


def test_bound_upload_before_parsing(client: TestClient) -> None:
    assert client.post(PATH, content=b"{}").status_code == 415
    oversized = iter([b"x" * 1_100_000, b"x" * 1_000_001])
    assert (
        client.post(
            PATH, content=oversized, headers={"Content-Type": "application/json"}
        ).status_code
        == 413
    )
    result = client.post(PATH, content=b'{"image":', headers={"Content-Type": "application/json"})
    assert result.status_code == 422
    assert result.json() == {"detail": "Invalid plant photo or history"}


@pytest.mark.parametrize(
    "changes", [{"confidence": "low"}, {"concern": "unclear"}, {"usable": False}]
)
def test_uncertain_assessment_never_changes_schedule(
    client: TestClient, changes: dict[str, object]
) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        opener.return_value.open.return_value.__enter__.return_value.read.return_value = completion(
            **changes
        )
        answer = client.post(PATH, json=REQUEST).json()
    assert answer["water_days"] is None
    assert answer["feed_days"] is None
    if changes.get("usable") is False:
        assert answer["species"] == ""
        assert answer["concern"] == "unclear"


def test_first_photo_cannot_set_product_lifetime_or_shorten_minimum(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        send.return_value.__enter__.return_value.read.side_effect = [
            completion(),
            completion(feed_days=30),
        ]
        first = client.post(PATH, json={**REQUEST, "previous": None, "previous_date": None})
        assert first.json() == {**ANSWER, "feed_days": None}
        assert str(REQUEST["previous"]) not in send.call_args.args[0].data.decode()
        assert client.post(PATH, json=REQUEST).json() == first.json()


def test_provider_failure_never_exposes_secrets_or_photos(client: TestClient) -> None:
    with patch("portfolio_api.agent_router.build_opener") as opener:
        send = opener.return_value.open
        send.return_value.__enter__.return_value.read.side_effect = [
            completion(water_days=0),
            completion(action="private-test-key" * 100),
            b'{"choices":[]}',
            TimeoutError("private-test-key"),
        ]
        for _ in range(4):
            result = client.post(PATH, json=REQUEST)
            assert result.status_code == 502
            assert result.json() == {"detail": "Photo review failed"}


def test_photos_cannot_be_routed_to_other_tasks_or_manual_comparisons() -> None:
    settings = Settings(
        _env_file=None, earnings_agent_api_key=SecretStr("test"), earnings_agent_model="legacy"
    )
    photo_input = PhotoContext({}, photo(b"current"), None, PlantAnalysis)
    with patch("portfolio_api.agent_router.build_opener") as opener:
        for call in (Call(Task.PAPER), Call(Task.PLANT_PHOTO, comparison=True)):
            with pytest.raises(ValueError, match="Invalid photo review policy"):
                complete(settings, "", photo_input, call)
        with pytest.raises(ValueError, match="requires a photo"):
            complete(settings, "", {}, Call(Task.PLANT_PHOTO))
        opener.assert_not_called()


def test_missing_configuration_disables_provider() -> None:
    settings = Settings(_env_file=None, database_url=None, earnings_agent_api_key=None)
    with patch("portfolio_api.agent_router.build_opener") as opener:
        result = TestClient(create_app(settings)).post(PATH, json=REQUEST)
        assert result.status_code == 503
        opener.assert_not_called()
