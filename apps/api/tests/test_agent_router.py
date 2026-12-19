from __future__ import annotations

import json
import logging
from io import BytesIO
from unittest.mock import patch
from urllib.request import Request

import pytest
from pydantic import ValidationError

from portfolio_api import agent_router as router
from portfolio_api.agent_router import MATRIX, Call, Task, classify, complete
from portfolio_api.domain.services import DomainError
from portfolio_api.settings import Settings
from portfolio_api.strategy_agent import ResearchQuestion, compare_paper, write


@pytest.fixture
def settings(monkeypatch: pytest.MonkeyPatch) -> Settings:
    for key, value in {
        "MODEL_LIGHT": "gpt-6-luna",
        "MODEL_MEDIUM": "gpt-6.2-sol",
        "MODEL_HARD": "gpt-6.3-astra",
        "REASON_LIGHT": "low",
        "REASON_MEDIUM": "medium",
        "REASON_HARD": "high",
        "EARNINGS_AGENT_API_KEY": "research-fixture",
        "EXECUTION_REVIEW_API_KEY": "execution-fixture",
    }.items():
        monkeypatch.setenv(key, value)
    return Settings()


def test_model_and_effort_are_independent(settings: Settings) -> None:
    assert set(Task) == set(MATRIX)
    assert settings.research_configured
    assert not settings.execution_review_configured
    assert Call(Task.FIT).resolve(settings) == ("gpt-6.2-sol", "high")
    assert Call(Task.EXTRACT).resolve(settings) == ("gpt-6-luna", "medium")
    assert Call(Task.PAPER).resolve(settings) == ("gpt-6.3-astra", "high")
    assert Call(Task.PAPER, "quick").resolve(settings) == ("gpt-6-luna", "low")
    assert Call(Task.PAPER, "standard").resolve(settings) == ("gpt-6.2-sol", "medium")
    assert Call(Task.TRANSLATE, "deep").resolve(settings) == ("gpt-6.3-astra", "high")
    assert router.execution_basis(settings) != router.execution_basis(
        settings.model_copy(update={"reason_medium": "high"})
    )


def test_legacy_and_invalid_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings(earnings_agent_model="legacy", execution_review_model="old-execution")
    assert Call(Task.PAPER).resolve(settings) == ("legacy", None)
    assert Call(Task.EXECUTION).resolve(settings) == ("old-execution", None)
    with pytest.raises(ValueError):
        Call(Task.PAPER, "deep").resolve(settings)
    monkeypatch.setenv("MODEL_HARD", "next")
    with pytest.raises(ValidationError):
        Settings()


@pytest.mark.parametrize(
    ("question", "task"),
    [
        ("Translate the active text to English", Task.TRANSLATE),
        ("Rewrite this investment paper in professional English.", Task.PAPER),
        ("Rewrite and reconcile with the latest accepted model. Include charts.", Task.RECONCILE),
        ("Bitte die Annahmen kritisch prüfen und einen Chart ergänzen.", Task.CHALLENGE),
        ("Insert a chart for the supplied data", Task.CHART),
        ("Kürze den Absatz.", Task.REPHRASE),
        ("Tighten this chapter.", Task.SECTION),
        ("Formulate thesis breakers.", Task.BREAKERS),
    ],
)
def test_auto_routes(question: str, task: Task) -> None:
    assert classify(question, paper=True, suggest=True) == task
    assert classify(question, review=True, suggest=True) == Task.PROPOSE


def request() -> ResearchQuestion:
    return ResearchQuestion(
        base_version=1,
        draft_version=1,
        mode="suggest",
        stream_key="company-thesis",
        section="Investment paper",
        document="Company thesis",
        limit=24000,
        question="Rewrite the paper",
        markdown="# Issuer\n\nOriginal",
        context="Private evidence",
        compare_models=True,
    )


def answer(model: str) -> BytesIO:
    result = {"reply": "Revised", "edits": [{"section": 0, "after": "New opening."}]}
    return BytesIO(
        json.dumps(
            {
                "model": model + "-2026-10-01",
                "usage": {
                    "prompt_tokens": 1000,
                    "completion_tokens": 120,
                    "prompt_tokens_details": {"cached_tokens": 400},
                    "completion_tokens_details": {"reasoning_tokens": 90},
                },
                "choices": [{"finish_reason": "stop", "message": {"content": json.dumps(result)}}],
            }
        ).encode()
    )


def test_time_for_selected_tier_and_effort(settings: Settings) -> None:
    for call, expected in [
        (Call(Task.EXECUTION), 180),
        (Call(Task.COMPARE), 240),
        (Call(Task.FIT), 240),
        (Call(Task.PAPER), 240),
        (Call(Task.TRANSLATE), 140),
        (Call(Task.SUMMARY, "deep"), 240),
        (Call(Task.SUMMARY, "quick"), 70),
        (Call(Task.PAPER, "standard"), 180),
        (Call(Task.EXTRACT), 180),
    ]:
        _, effort = call.resolve(settings)
        assert call.timeout(effort) == expected
    assert Call(Task.EXECUTION).timeout(None) == 55
    assert Call(Task.SCREEN).timeout("xhigh") == 240


def test_three_way_comparison(settings: Settings, caplog: pytest.LogCaptureFixture) -> None:
    cmd = request()
    requests: list[dict[str, object]] = []

    def provider(req: Request, timeout: int) -> BytesIO:
        assert isinstance(req.data, bytes) and timeout == 240
        data = json.loads(req.data)
        assert req.get_header("Authorization") == "Bearer research-fixture"
        requests.append(data)
        if data["model"] == settings.model_medium:
            raise TimeoutError()
        return answer(data["model"])

    with (
        caplog.at_level(logging.INFO, "uvicorn.error"),
        patch.object(router, "build_opener") as opener,
    ):
        opener.return_value.open.side_effect = provider
        rows = compare_paper(settings, cmd, "Issuer")
        assert [x.failed for x in rows] == [False, True, False]
        assert len(requests) == 3
        assert {r["model"] for r in requests} == {
            settings.model_light,
            settings.model_medium,
            settings.model_hard,
        }
        assert all(r["reasoning_effort"] == "medium" and r["store"] is False for r in requests)
        assert all(r["messages"] == requests[0]["messages"] for r in requests)
        assert rows[0].edits == rows[2].edits
        assert rows[0].agent and rows[0].agent.comparison
        assert rows[2].agent and rows[2].agent.reasoning_tokens == 90
        assert rows[2].agent.model == "gpt-6.3-astra-2026-10-01"
        assert rows[2].agent.estimated_usd == pytest.approx(0.00976)
        assert cmd.markdown.endswith("Original")
        assert caplog.text.count("agent_usage") == 3
        assert "Private evidence" not in caplog.text and "research-fixture" not in caplog.text
        assert "TimeoutError" in caplog.text
        invalid: list[dict[str, object]] = [
            {"mode": "ask"},
            {"profile": "quick"},
            {"stream_key": None},
            {"section": "Other"},
        ]
        for changes in invalid:
            with pytest.raises(DomainError):
                compare_paper(settings, cmd.model_copy(update=changes), "Issuer")
        assert len(requests) == 3


def test_no_fallback_or_arbitrary_model(settings: Settings) -> None:
    with pytest.raises(ValidationError):
        ResearchQuestion.model_validate({**request().model_dump(), "profile": "arbitrary"})
    with patch.object(router, "build_opener") as opener:
        opener.return_value.open.side_effect = TimeoutError()
        with pytest.raises(DomainError) as err:
            write(settings, request().model_copy(update={"compare_models": False}))
        assert err.value.status == 504
        opener.return_value.open.assert_called_once()
        req = opener.return_value.open.call_args.args[0]
        assert json.loads(req.data)["model"] == settings.model_hard
        assert json.loads(req.data)["reasoning_effort"] == "high"
    assert router.estimate("unknown", 200, 100, 10) is None


def test_execution_credential_stays_separate(settings: Settings) -> None:
    with patch.object(router, "build_opener") as opener:
        opener.return_value.open.return_value = answer("gpt-6.2-sol")
        complete(settings, "Return JSON", {}, Call(Task.EXECUTION))
        req = opener.return_value.open.call_args.args[0]
        assert req.get_header("Authorization") == "Bearer execution-fixture"
        assert json.loads(req.data)["model"] == settings.model_medium
