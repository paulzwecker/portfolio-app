"""Exercise the same linked condition through publication, queue, and agent delivery."""

from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_expectations import seed
from test_investment_thesis import contract

from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import transition_lifecycle
from portfolio_api.investment_thesis import publish_investment_thesis_revision
from portfolio_api.research_agent_operations import deliver_agent_work, record_agent_acknowledgment
from portfolio_api.research_queue import complete_research_queue_task, get_research_queue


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
            db, condition(model, listing.security_id, initial.id), narrative_reviewer="fixture-reviewer"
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
