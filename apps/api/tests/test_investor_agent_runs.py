"""A manual analysis enrolls exactly one scope, with durable, duplicate-safe input changes."""

from uuid import uuid4

import pytest
from browser_server import fixture_application, fixture_settings
from fastapi.testclient import TestClient
from pydantic import BaseModel, SecretStr
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_expectations import seed

from portfolio_api import investor_agents as agents
from portfolio_api.database_write_target import (
    INVESTOR_AGENT_WRITE_OPERATION,
    DatabaseWriteTargetError,
    _write_permission_scope,
)
from portfolio_api.domain.models import InvestorAgentRun, Portfolio
from portfolio_api.domain.services import DomainError


class ExampleResult(BaseModel):
    value: int


@pytest.mark.integration
def test_changed_analysis_enrollment_and_concurrency(
    postgres_engine: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with Session(postgres_engine) as db:
        portfolio = Portfolio(name="Fixture investor", base_currency="EUR")
        db.add(portfolio)
        db.flush()
        subject = portfolio.id
        db.commit()

    inputs = ExampleResult(value=1)
    monkeypatch.setattr(agents, "analyze_shared_exposures", lambda *_: inputs)
    with Session(postgres_engine) as first, Session(postgres_engine) as second:
        assert agents.watched_agent_scopes(first) == []
        with pytest.raises(DomainError, match="Run this analyst once"):
            agents.run_investor_agent(first, "SHARED_EXPOSURES", subject, trigger="INPUT_CHANGE")
        # First checkpoint is explicit; a concurrent worker cannot create another.
        assert (
            agents.run_investor_agent(first, "SHARED_EXPOSURES", subject, trigger="MANUAL")
            == "CREATED"
        )
        with pytest.raises(DomainError, match="already running"):
            agents.run_investor_agent(second, "SHARED_EXPOSURES", subject, trigger="INPUT_CHANGE")
        first.commit()
        second.rollback()
        assert agents.watched_agent_scopes(second) == [("SHARED_EXPOSURES", subject)]
        assert (
            agents.run_investor_agent(second, "SHARED_EXPOSURES", subject, trigger="MANUAL")
            == "UNCHANGED"
        )
        inputs.value = 2
        assert (
            agents.run_investor_agent(second, "SHARED_EXPOSURES", subject, trigger="INPUT_CHANGE")
            == "CREATED"
        )
        second.commit()
        # A -> B -> A records a third change. Only consecutive identical inputs are skipped.
        inputs.value = 1
        assert (
            agents.run_investor_agent(first, "SHARED_EXPOSURES", subject, trigger="INPUT_CHANGE")
            == "CREATED"
        )
        first.commit()
        history = agents.investor_agent_history(second, "SHARED_EXPOSURES", subject, ExampleResult)
        assert [summary.trigger for summary in history.history] == [
            "INPUT_CHANGE",
            "INPUT_CHANGE",
            "MANUAL",
        ]
        assert history.latest and history.latest.result.value == 1
        assert history.previous and history.previous.result.value == 2
        assert history.latest.id != history.history[2].id
        assert history.latest.input_fingerprint == history.history[2].input_fingerprint


@pytest.mark.integration
def test_model_and_portfolio_buttons_only_run_the_authenticated_subject(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        portfolio = Portfolio(name="Fixture portfolio", base_currency="EUR")
        db.add(portfolio)
        db.flush()
        paths = {
            "MARKET_EXPECTATIONS": (
                model.id,
                f"/v1/financial-models/{model.id}/agents/market-expectations",
            ),
            "SHARED_EXPOSURES": (
                portfolio.id,
                f"/v1/portfolios/{portfolio.id}/agents/shared-exposures",
            ),
        }
        accepted = model.current_revision_id
        db.commit()

    settings = fixture_settings().model_copy(
        update={
            "model_proposal_reviewer_id": "investor",
            "model_proposal_reviewer_token": SecretStr("fixture-investor"),
            "model_proposal_agent_id": "external-agent",
            "model_proposal_agent_token": SecretStr("fixture-proposer"),
        }
    )
    owner = {"X-Model-Proposal-Token": "fixture-investor"}
    with TestClient(fixture_application(postgres_engine, settings)) as client:
        for kind, (subject, path) in paths.items():
            assert client.get(path).json()["latest"] is None
            assert client.post(path, json={}).status_code == 401
            assert (
                client.post(
                    path, json={}, headers={"X-Model-Proposal-Token": "fixture-proposer"}
                ).status_code
                == 401
            )
            assert (
                client.post(path, json={"trigger": "INPUT_CHANGE"}, headers=owner).status_code
                == 422
            )
            made = client.post(path, json={}, headers=owner)
            assert made.status_code == 200, made.text
            result = made.json()
            assert result["agent"] == kind and result["subject_id"] == str(subject)
            assert result["disposition"] == "CREATED" and result["previous"] is None
            assert client.get(path).json()["latest"] == result["latest"]
            repeat = client.post(path, json={}, headers=owner).json()
            assert repeat["disposition"] == "UNCHANGED" and repeat["latest"] == result["latest"]
            assert client.get(path.replace(str(subject), str(uuid4()))).status_code == 404

    with Session(postgres_engine) as db:
        assert db.scalar(select(func.count()).select_from(InvestorAgentRun)) == 2
        stored_model = db.get(type(model), paths["MARKET_EXPECTATIONS"][0])
        assert stored_model and stored_model.current_revision_id == accepted


def test_investor_agent_guard_only_allows_receipt_inserts() -> None:
    scope = _write_permission_scope(INVESTOR_AGENT_WRITE_OPERATION, "application")
    assert scope and {
        table: grants - {"SELECT"} for table, grants in scope.items() if grants - {"SELECT"}
    } == {"investor_agent_runs": {"INSERT"}}
    with pytest.raises(DatabaseWriteTargetError, match="write_permission_scope_mismatch"):
        _write_permission_scope(INVESTOR_AGENT_WRITE_OPERATION, "ingestion")
