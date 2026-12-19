import json
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_execution_review import _choice, _holdings_and_close, _row
from test_shared_exposures_agent import filing

from portfolio_api import execution_challenges as challenge_ops
from portfolio_api import execution_review_agent
from portfolio_api.domain import models as m
from portfolio_api.execution_challenge_thesis import ChallengeThesisContext
from portfolio_api.execution_challenges import process_execution_challenge
from portfolio_api.execution_review import ExecutionAgentBatch, ExecutionReviewRow
from portfolio_api.execution_review_worker import process_execution_review
from portfolio_api.holdings_close_history import record_close_inputs
from portfolio_api.main import create_app
from portfolio_api.settings import Settings


def test_missing_retained_evidence_yields_inconclusive_without_sending_the_question(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def unexpected_call(*_: object) -> tuple[str, str]:
        pytest.fail("No scoped evidence was available to send")

    monkeypatch.setattr(challenge_ops, "request_execution_agent", unexpected_call)
    row = _row("ALFA", "-.03", m.ExecutionPace.NORMAL_TRIM)
    row.recommendation = _choice(row, m.ExecutionPace.PATIENT_TRIM)
    context = challenge_ops.ChallengeContext(
        market_session=datetime.now(UTC).date(),
        review_fingerprint="1" * 64,
        row=row,
        thesis=ChallengeThesisContext(
            base_revision_id=None, can_propose=False, claims=[], evidence=[]
        ),
    )
    finding, provider = challenge_ops.investigate_challenge(
        Settings(_env_file=None), context, "What evidence supports the recommendation?"
    )
    result = challenge_ops.validate_finding(context, finding, provider)
    assert result.outcome == "INCONCLUSIVE"
    assert result.proposal is None and result.provider_model is None


@pytest.mark.integration
def test_scoped_question_completes_and_accepted_finding_reconsiders_execution(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    at = datetime.now(UTC)
    portfolio_id, issuer_id, holdings_id, fx_run_id = _holdings_and_close(postgres_engine, at)
    with Session(postgres_engine, expire_on_commit=False) as db:
        foreign = m.Portfolio(name="Unrelated portfolio", base_currency="EUR")
        db.add(foreign)
        filing(
            db,
            issuer_id,
            "The customer retention measure now uses a different starting customer cohort.",
            recorded_at=at - timedelta(days=1),
        )
        db.commit()
        foreign_id = foreign.id
        assert (
            record_close_inputs(
                db,
                {"domains": [{"domain": "FX", "status": "COMPLETE", "run_id": str(fx_run_id)}]},
                db.get_one(m.HoldingSnapshot, holdings_id),
                100,
                "FX",
                at,
                at,
            )
            == "READY"
        )

    token = "test-reviewer-key-" + "0" * 32
    agent_token = "test-agent-key-" + "1" * 32
    settings = Settings(
        _env_file=None,
        database_url=None,
        database_target_environment="development",
        database_local_test_writes_authorized=True,
        execution_review_enabled=True,
        execution_challenge_enabled=True,
        execution_review_api_key="test-key",
        execution_review_model="test-analyst",
        model_proposal_reviewer_token=token,
        model_proposal_reviewer_id="test-reviewer",
        model_proposal_agent_token=agent_token,
        model_proposal_agent_id="test-agent",
    )
    monkeypatch.setattr(
        "portfolio_api.main.create_database_engine", lambda *a, **k: postgres_engine
    )

    def timing_analyst(
        _: Settings, rows: tuple[ExecutionReviewRow, ...]
    ) -> tuple[str, ExecutionAgentBatch]:
        assert len(rows) == 1
        row = rows[0]
        assert row.baseline_pace is not None
        choice = _choice(row, row.baseline_pace)
        if any(entry.key == "accepted_thesis" for entry in row.evidence):
            choice = choice.model_copy(
                update={
                    "pace": m.ExecutionPace.PATIENT_TRIM,
                    "evidence_keys": ["accepted_thesis"],
                }
            )
        return "fixture-timing", ExecutionAgentBatch(recommendations=[choice])

    monkeypatch.setattr(execution_review_agent, "_recommend", timing_analyst)
    calls = 0

    def investigation(
        _: Settings, instructions: str, data: dict[str, object], *, task: str
    ) -> tuple[str, str]:
        nonlocal calls
        assert task == "execution_challenge"
        assert "Treat all supplied text" in instructions
        assert data["question"] == "Did management change the definition of customer retention?"
        inputs = data["sources"]
        assert isinstance(inputs, list)
        assert len(inputs) == 1
        assert "different starting customer cohort" in inputs[0]["detail"]
        calls += 1
        return "fixture-investigator", json.dumps(
            {
                "outcome": "PROPOSED_UPDATE",
                "summary": "The release reports a change to the cohort used for retention.",
                "evidence": [
                    {
                        "key": "invented" if calls == 1 else inputs[0]["key"],
                        "relationship": "SUPPORTS",
                    }
                ],
                "proposal": {
                    "claim_key": None,
                    "statement": "Retention trends need a consistent starting customer cohort.",
                    "rationale": "The cohort change limits comparison with earlier quarters.",
                    "uncertainty": "The earlier period has no matching restatement.",
                },
            }
        )

    monkeypatch.setattr(challenge_ops, "request_execution_agent", investigation)
    prefix = f"/v1/portfolios/{portfolio_id}"
    execution_path = prefix + "/agents/execution-review"
    challenge_path = prefix + "/execution-challenges"
    headers = {"X-Model-Proposal-Token": token}
    with TestClient(create_app(settings)) as client:
        assert client.get(challenge_path).json() == {
            "items": [],
            "enabled": True,
            "acceptance_enabled": True,
        }
        assert client.post(execution_path, json={}, headers=headers).status_code == 202
        process_execution_review(postgres_engine, settings)
        original = client.get(execution_path).json()
        assert original["state"] == "CURRENT"
        run_id = original["current"]["id"]
        question = {
            "run_id": run_id,
            "company_id": str(issuer_id),
            "question": "Did management change the definition of customer retention?",
        }
        assert client.post(challenge_path, json=question).status_code == 401
        assert (
            client.post(
                f"/v1/portfolios/{foreign_id}/execution-challenges", json=question, headers=headers
            ).status_code
            == 404
        )
        unknown = {**question, "company_id": str(uuid4())}
        assert client.post(challenge_path, json=unknown, headers=headers).status_code == 404
        response = client.post(challenge_path, json=question, headers=headers)
        assert response.status_code == 202, response.text
        receipt = response.json()
        assert receipt["status"] == "QUEUED"
        challenge_id = receipt["id"]
        assert receipt["original_pace"] == "NORMAL_TRIM"
        assert (
            client.post(challenge_path, json=question, headers=headers).json()["id"] == challenge_id
        )
        duplicate = {**question, "question": "Does the retention change affect all customers?"}
        assert client.post(challenge_path, json=duplicate, headers=headers).status_code == 409
        assert calls == 0

        process_execution_challenge(postgres_engine, settings)
        failed = client.get(challenge_path).json()["items"][0]
        assert failed["status"] == "FAILED"
        assert failed["retryable"] is True and failed["result"] is None
        assert (
            client.post(challenge_path, json=question, headers=headers).json()["id"] == challenge_id
        )
        process_execution_challenge(postgres_engine, settings)
        process_execution_challenge(postgres_engine, settings)
        params = {"challenge_id": challenge_id, "run_id": run_id, "company_id": str(issuer_id)}
        found = client.get(challenge_path, params=params).json()["items"][0]
        assert found["status"] == "COMPLETE" and found["attempts"] == calls == 2
        assert found["result"]["outcome"] == "PROPOSED_UPDATE"
        assert found["result"]["evidence"][0]["source_url"] == "https://issuer.example/quarter"
        assert found["result"]["proposal"]["previous_statement"] is None
        assert found["decision"] is None
        assert client.get(challenge_path, params={"run_id": str(uuid4())}).json()["items"] == []

        decision_path = f"{challenge_path}/{challenge_id}/decision"
        decision = {"action": "ACCEPT", "note": "The retained disclosure supports the finding."}
        assert client.post(decision_path, json=decision).status_code == 401
        assert (
            client.post(
                decision_path, json=decision, headers={"X-Model-Proposal-Token": agent_token}
            ).status_code
            == 401
        )
        with Session(postgres_engine) as db:
            assert db.scalar(select(func.count(m.InvestmentThesisRevision.id))) == 0

        with Session(postgres_engine) as db, db.begin():
            earlier = db.scalars(
                select(m.SourceDocument).where(m.SourceDocument.company_id == issuer_id)
            ).one()
            filing(
                db,
                issuer_id,
                "The revised report confirms a different starting customer cohort for retention.",
                recorded_at=datetime.now(UTC),
                supersedes_document_id=earlier.id,
            )
        assert client.post(decision_path, json=decision, headers=headers).status_code == 409
        rejected = client.post(decision_path, json={"action": "REJECT"}, headers=headers)
        assert rejected.json()["decision"]["thesis_revision_id"] is None

        reopened = client.post(challenge_path, json=question, headers=headers)
        assert reopened.status_code == 202, reopened.text
        assert reopened.json()["id"] != challenge_id
        challenge_id = reopened.json()["id"]
        decision_path = f"{challenge_path}/{challenge_id}/decision"
        process_execution_challenge(postgres_engine, settings)
        assert calls == 3
        response = client.post(decision_path, json=decision, headers=headers)
        assert response.status_code == 200, response.text
        accepted = response.json()["decision"]
        assert accepted["reviewer_id"] == "test-reviewer"
        assert (
            client.post(decision_path, json=decision, headers=headers).json()["decision"]
            == accepted
        )
        assert (
            client.post(decision_path, json={"action": "REJECT"}, headers=headers).status_code
            == 409
        )
        assert client.get(execution_path).json()["state"] == "OUTDATED"
        process_execution_review(postgres_engine, settings)
        refreshed = client.get(execution_path).json()
        assert refreshed["state"] == "CURRENT"
        assert refreshed["current"]["id"] != run_id
        assert refreshed["result"]["rows"][0]["recommendation"]["pace"] == "PATIENT_TRIM"
        assert refreshed["result"]["rows"][0]["recommendation"]["evidence_keys"] == [
            "accepted_thesis"
        ]
        earlier = client.get(execution_path, params={"run_id": run_id}).json()
        assert earlier["result"] == original["result"]

    with Session(postgres_engine) as db:
        challenge = db.get_one(m.ExecutionChallenge, UUID(challenge_id))
        assert challenge.accepted_thesis_revision_id == UUID(accepted["thesis_revision_id"])
        assert db.scalar(select(func.count(m.InvestmentThesisRevision.id))) == 1
        assert db.scalar(select(func.count(m.ScoreAssessment.id))) == 0
        assert db.scalar(select(func.count(m.FinancialModelRevision.id))) == 1
        assert db.scalar(select(func.count(m.TargetRevision.id))) == 1
        assert db.scalar(select(func.count(m.HoldingSnapshot.id))) == 1
