"""Exercise the same linked condition through publication, queue, and agent delivery."""

import hashlib
import json
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

import pytest
from browser_server import fixture_application, fixture_settings
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_expectations import seed
from test_investment_thesis import contract

from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import transition_lifecycle
from portfolio_api.investment_thesis import (
    company_investment_thesis,
    publish_investment_thesis_revision,
)
from portfolio_api.research_agent_operations import deliver_agent_work, record_agent_acknowledgment
from portfolio_api.research_queue import complete_research_queue_task, get_research_queue
from portfolio_api.settings import Settings


def condition(
    model: m.FinancialModel, security_id: UUID, previous: UUID | None = None
) -> s.InvestmentThesisRevisionPublishContract:
    key = "retention"
    observed_at = datetime.now(UTC)
    statement = (
        "Recurring renewals support growth." if previous is None else "Renewals are slowing."
    )
    source = "https://issuer.example/renewals" if previous is None else "https://issuer.example/q2"
    return contract(
        model.company_id,
        security_id=security_id,
        stream_key=f"model-narrative:{model.id}:{key}",
        external_revision_id="update" if previous else "initial",
        supersedes_revision_id=previous,
        source_reference=source,
        observed_at=observed_at,
        thesis_statement=statement,
        claims=[
            {
                "claim_key": key,
                "claim_type": "GROWTH_DRIVER",
                "statement": statement,
                "uncertainty": "Recheck if renewal rates fall below 90%.",
                "evidence": [
                    {
                        "relationship": "CONTEXT",
                        "source_name": "Accepted model input",
                        "external_identifier": (
                            f"model-assumption:{model.current_revision_id}:BASE:1:revenue_growth"
                        ),
                    },
                    {
                        "relationship": "CONTRADICTS" if previous else "SUPPORTS",
                        "source_name": "Synthetic issuer",
                        "source_url": source,
                        "published_at": observed_at.date(),
                        "excerpt": statement,
                    },
                ],
            }
        ],
    )


def next_revision(db: Session, model: m.FinancialModel) -> UUID:
    revision = m.FinancialModelRevision(
        model_id=model.id,
        model_type=model.model_type,
        revision_number=2,
        base_revision_id=model.current_revision_id,
        methodology_version="fixture",
        effective_at=datetime.now(UTC),
        actor="LOCAL_USER",
        rationale="Reviewed lower revenue growth",
    )
    db.add(revision)
    db.flush()
    scenario = m.OwnerCashFlowScenarioAssumptions(
        revision_id=revision.id,
        scenario="BASE",
        probability=Decimal("0.6"),
        required_return=Decimal("0.1"),
        terminal_growth=Decimal("0.03"),
        rationale="Fixture",
    )
    db.add(scenario)
    db.flush()
    db.add(
        m.OwnerCashFlowYearAssumption(
            revision_id=revision.id,
            scenario_id=scenario.id,
            forecast_year=1,
            revenue_growth=Decimal("0.10"),
            owner_cash_flow_margin=Decimal("0.19"),
            diluted_shares=Decimal("0.215"),
        )
    )
    model.current_revision_id = revision.id
    db.flush()
    return revision.id


def linked_tasks(
    db: Session, model: m.FinancialModel, *, cutoff: datetime | None = None
) -> list[s.ResearchQueueTask]:
    return [
        task
        for task in get_research_queue(db, as_of=cutoff).tasks
        if any(
            row.source_type == "MODEL_NARRATIVE" and row.source_record_id == str(model.id)
            for row in task.sources
        )
    ]


@pytest.mark.integration
def test_changed_narrative_and_input_require_separate_review_receipts(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        transition_lifecycle(
            db,
            model.company_id,
            s.LifecycleChange(
                actor=m.Actor.LOCAL_USER,
                reason="Synthetic review",
                source="test",
                effective_at=datetime.now(UTC),
                new_state=m.Lifecycle.WATCHLIST,
                expected_event_id=None,
            ),
        )
        listing = db.get(m.Listing, model.valuation_listing_id)
        assert listing is not None
        before = datetime.now(UTC)
        old_model_revision = model.current_revision_id
        initial, _ = publish_investment_thesis_revision(
            db, condition(model, listing.security_id), narrative_reviewer="fixture-reviewer"
        )
        assert not linked_tasks(db, model, cutoff=before)
        first = next(t for t in linked_tasks(db, model) if t.task_type == "MODEL_REUNDERWRITE")
        assert any(
            t.title == "Create or restore the investment thesis"
            and t.company.id == model.company_id
            for t in get_research_queue(db).tasks
        )
        completion = s.ResearchQueueCompletionCreate(
            condition_fingerprint=first.condition_fingerprint,
            completed_by="fixture reviewer",
            completion_note="Keep the assumption pending the next disclosure.",
        )
        assert complete_research_queue_task(db, first.task_id, completion)[1] == "COMPLETED"
        _, replay_status = complete_research_queue_task(db, first.task_id, completion)
        assert replay_status == "ALREADY_COMPLETED"
        assert first.task_id not in {t.task_id for t in linked_tasks(db, model)}

        update, _ = publish_investment_thesis_revision(
            db,
            condition(model, listing.security_id, initial.id),
            narrative_reviewer="fixture-reviewer",
        )
        reopened = next(t for t in linked_tasks(db, model) if t.task_type == "MODEL_REUNDERWRITE")
        assert reopened.task_id == first.task_id
        assert reopened.condition_fingerprint != first.condition_fingerprint
        assert model.current_revision_id == old_model_revision
        before_revision = datetime.now(UTC)
        approved_revision_id = next_revision(db, model)
        prior = linked_tasks(db, model, cutoff=before_revision)
        assert not any(t.task_type == "THESIS_REVIEW" for t in prior)
        challenge = next(t for t in linked_tasks(db, model) if t.task_type == "THESIS_REVIEW")
        request = s.ResearchAgentWorkRequest(limit=50)
        role = "PORTFOLIO_THESIS_SENTINEL"
        work = deliver_agent_work(db, role, request)
        item = next(row for row in work.items if row.work_key == challenge.task_id)
        ack = s.ResearchAgentAcknowledgmentContractV1(
            agent_role="PORTFOLIO_THESIS_SENTINEL",
            work_type=item.work_type,
            work_key=item.work_key,
            work_fingerprint=item.work_fingerprint,
            external_update_id="condition-review",
            agent_run_id="synthetic-source-check",
            actor_id="sentinel",
            status="COMPLETED",
            observed_at=datetime.now(UTC),
        )
        assert record_agent_acknowledgment(db, ack).result == "RECORDED"
        assert record_agent_acknowledgment(db, ack).result == "ALREADY_RECORDED"
        remaining = deliver_agent_work(db, role, request)
        assert item.delivery_id not in {i.delivery_id for i in remaining.items}
        assert model.current_revision_id == approved_revision_id
        assert update.supersedes_revision_id == initial.id


@pytest.mark.integration
def test_agent_proposal_requires_reviewer_and_preserves_receipt_on_readback(
    postgres_engine: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with Session(postgres_engine) as db, db.begin():
        model = seed(db)
        listing = db.get(m.Listing, model.valuation_listing_id)
        assert listing is not None
        model_id, company_id, original_revision = (
            model.id,
            model.company_id,
            model.current_revision_id,
        )
        proposal = condition(model, listing.security_id).model_copy(
            update={
                "source_id": "scheduled-model-research",
                "author_id": "fixture-research-agent",
                "external_revision_id": "synthetic-run-42-renewals",
            }
        )
    settings = fixture_settings().model_copy(
        update={
            "app_env": "production",
            "database_target_environment": "production",
            "database_production_writes_authorized": False,
            "api_access_token": SecretStr("fixture-server-token"),
            "model_proposal_reviewer_id": "fixture-human-reviewer",
            "model_proposal_reviewer_token": SecretStr("fixture-reviewer-token"),
            "model_proposal_agent_id": "fixture-research-agent",
            "model_proposal_agent_token": SecretStr("fixture-agent-token"),
        }
    )
    operations: list[str] = []

    def fixture_writer(scoped_settings: Settings, *, write_operation: str) -> Engine:
        assert scoped_settings is settings
        assert not scoped_settings.database_production_writes_authorized
        operations.append(write_operation)
        return postgres_engine

    monkeypatch.setattr("portfolio_api.domain.routes.create_database_engine", fixture_writer)
    path = f"/v1/financial-models/{model_id}/narrative"
    read_headers = {"X-API-Access-Token": "fixture-server-token"}
    agent_headers = {**read_headers, "X-Model-Proposal-Token": "fixture-agent-token"}
    reviewer_headers = {**read_headers, "X-Model-Proposal-Token": "fixture-reviewer-token"}
    with TestClient(fixture_application(postgres_engine, settings)) as client:
        body = proposal.model_dump(mode="json")
        assert client.get(path, headers=read_headers).json()["conditions"] == []
        assert client.post(path, headers=agent_headers, json=body).status_code == 401
        assert operations == []
        approved = client.post(path, headers=reviewer_headers, json=body)
        assert approved.status_code == 201, approved.text
        revision = approved.json()["revision"]
        assert revision["author_id"] == "fixture-human-reviewer"
        submitted = json.dumps(
            body, sort_keys=True, ensure_ascii=False, separators=(",", ":")
        ).encode()
        receipt_id = "model-narrative-review:" + hashlib.sha256(submitted).hexdigest()
        receipts = [
            e for e in revision["claims"][0]["evidence"] if e["external_identifier"] == receipt_id
        ]
        assert len(receipts) == 1
        assert receipts[0]["relationship"] == "CONTEXT"
        assert receipts[0]["note"] == "fixture-research-agent"
        assert revision["rationale"] == proposal.rationale
        assert revision["source_id"] == proposal.source_id
        assert revision["external_revision_id"] == proposal.external_revision_id
        assert revision["source_reference"] == proposal.source_reference
        assert revision["claims"][0]["uncertainty"] == proposal.claims[0].uncertainty
        citation = next(e for e in revision["claims"][0]["evidence"] if e["source_url"])
        assert citation["relationship"] == "SUPPORTS"
        assert citation["source_url"] == "https://issuer.example/renewals"
        assert citation["excerpt"] == proposal.thesis_statement
        replay = client.post(path, headers=reviewer_headers, json=body)
        assert replay.status_code == 200 and replay.json()["result"] == "ALREADY_PUBLISHED"
        assert replay.json()["revision"]["id"] == revision["id"]
        conflict = client.post(
            path, headers=reviewer_headers, json={**body, "author_id": "another-agent"}
        )
        assert conflict.status_code == 409
        assert operations == ["reviewer_model_narrative"] * 3

    with Session(postgres_engine) as db:
        model_now = db.get(m.FinancialModel, model_id)
        assert model_now is not None and model_now.current_revision_id == original_revision
        archive = company_investment_thesis(db, company_id)
        assert len(archive.streams) == 1
        assert len(archive.streams[0].history) == 1
        assert archive.streams[0].current_revision.model_dump(mode="json") == revision
