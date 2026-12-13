from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_release_drafts import published_booking

from portfolio_api import review_workspace as ws
from portfolio_api.assumption_reviews import review_history, review_queue
from portfolio_api.domain import models as m
from portfolio_api.earnings_calendar import earnings_calendar


@pytest.mark.integration
def test_active_reviews_and_read_only_history(postgres_engine: Engine) -> None:
    settings, portfolio, assessment, model, base, _ = published_booking(
        postgres_engine, "INSUFFICIENT_EVIDENCE"
    )
    note = ws.ReviewNote(
        reasoning="Quarterly volumes alone do not establish annual revenue growth.",
        counterargument="The volume gain could persist.",
        falsifier="Comparable annual revenue shows a sustained change.",
        next_check="Full-year revenue reconciliation",
    )
    with Session(postgres_engine) as db, db.begin():
        (item,) = review_queue(db, portfolio).items
        assert item.report.assessment_id == assessment
        assert not review_history(db, portfolio).threads
        db.add(
            m.SourceDocument(
                company_id=item.report.company_id,
                provider_id="sec_edgar",
                source_name="SEC",
                title="Test filing",
                external_identifier="test-10-q",
                canonical_url="https://example.org/results",
                filed_at=date(2025, 2, 4),
                period_end=date(2024, 12, 31),
                source_form="10-Q",
                document_type="10-Q",
            )
        )
        db.flush()
        for scope in (portfolio, None):
            (event,) = earnings_calendar(db, "2025-02", scope).events
            assert event.assumptions and not event.captured_at
            assert not event.expected and not event.actuals
        for source, period in [("results", 31), ("other", 31), ("results", 30)]:
            db.add(
                m.ModelInputEvidence(
                    revision_id=base,
                    metric="Revenue",
                    kind="REPORTED_ACTUAL",
                    as_of=date(2025, 2, 4),
                    period_end=date(2024, 12, period),
                    fiscal_period="Q4",
                    value=Decimal("10"),
                    unit="USD",
                    basis="GAAP",
                    publisher="Test issuer " + source,
                    source_url="https://example.org/" + source,
                    locator="Income statement",
                )
            )
        db.flush()
        (filing,) = earnings_calendar(db, "2025-02", portfolio).events
        (actual,) = filing.actuals
        assert actual.metric == "Revenue" and actual.value == 10
        ws.workspace(
            db,
            settings,
            portfolio,
            assessment,
            ws.ReviewCommand(revision_id=base, version=0, action="retain", note=note),
        )
    with Session(postgres_engine) as db:
        assert not review_queue(db, portfolio).items
        (thread,) = review_history(db, portfolio).threads
        assert thread.steps[0].note == note
        assert thread.model_id == model


@pytest.mark.integration
def test_release_proposal_without_discussion(postgres_engine: Engine) -> None:
    _, portfolio, assessment, _, _, _ = published_booking(postgres_engine, "CHANGE")
    with Session(postgres_engine) as db:
        (thread,) = review_history(db, portfolio).threads
        assert thread.assessment_id == assessment
        (step,) = thread.steps
        assert step.proposal_id and step.action == "release_proposal"
        assert list(step.changes.values()) == [Decimal("0.21")]
