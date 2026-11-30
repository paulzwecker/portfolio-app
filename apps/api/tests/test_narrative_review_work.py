from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from sqlalchemy.orm import Session

from portfolio_api.company_observations import CompanyGuidanceObservation, CompanyMetricObservation
from portfolio_api.domain.models import (
    FinancialModel,
    FinancialModelRevision,
    InvestmentThesisRevision,
    ModelInputEvidence,
    ResearchQueueTaskType,
)
from portfolio_api.model_narrative import NarrativeCondition
from portfolio_api.narrative_review_work import _driver_sources, _matches_input, _withdrawals

REVIEW = datetime(2026, 11, 25, tzinfo=UTC)
FISCAL_END = date(2026, 12, 31)


def _condition() -> NarrativeCondition:
    return NarrativeCondition(
        stream_key="test",
        thesis_revision_id=uuid4(),
        claim_key="revenue-mix",
        model_revision_id=uuid4(),
        scenario="BASE",
        forecast_year=1,
        field="driver_abc",
        label="Net revenue",
        unit="EUR",
        metric_id="net_revenue",
        period_end=FISCAL_END,
        period_type="FY",
        bound_value=Decimal(2),
        current_value=Decimal(2),
        numeric_status="UNCHANGED",
    )


def test_staged_observation_needs_same_metric_period_end_and_fiscal_granularity() -> None:
    claim = _condition()
    row = ModelInputEvidence(
        revision_id=claim.model_revision_id,
        metric="Net revenue",
        fiscal_period="FY 2026",
        period_end=FISCAL_END,
    )
    assert _matches_input(claim, row, {})
    row.metric = "Diluted EPS"
    assert not _matches_input(claim, row, {})
    row.metric, row.fiscal_period = "net_revenue", "Q4 FY2026"
    assert not _matches_input(claim, row, {})
    row.fiscal_period, row.period_end = "FY 2027", date(2027, 12, 31)
    assert not _matches_input(claim, row, {})


def test_native_year_one_has_no_implicit_calendar_year() -> None:
    claim = _condition().model_copy(
        update={"metric_id": None, "period_end": None, "period_type": None, "field": "ebit_margin"}
    )
    row = ModelInputEvidence(
        revision_id=claim.model_revision_id,
        metric="EBIT margin",
        fiscal_period="FY 2026",
        period_end=FISCAL_END,
    )
    assert not _matches_input(claim, row, {})
    assert _matches_input(claim, row, {claim.model_revision_id: FISCAL_END})
    assert not _matches_input(
        claim.model_copy(update={"forecast_year": 2}), row, {claim.model_revision_id: FISCAL_END}
    )


def test_native_restated_actual_and_withdrawn_guidance_prompt_relevance_reviews() -> None:
    company = uuid4()
    claim = _condition()
    common = {
        "company_id": company,
        "recorded_at": REVIEW + timedelta(hours=1),
        "period_type": "FY",
        "period_end": FISCAL_END,
        "basis": "Reported",
        "unit": "EUR",
        "source_reference": "https://issuer.example/report",
    }
    actual = CompanyMetricObservation(id=uuid4(), quality_status="RESTATED", **common)
    guidance = CompanyGuidanceObservation(id=uuid4(), status="WITHDRAWN", **common)
    future = CompanyGuidanceObservation(
        id=uuid4(), status="ACTIVE", issued_at=REVIEW + timedelta(days=4), **common
    )
    db = MagicMock(spec=Session)
    db.execute.side_effect = [
        [(actual, "net_revenue"), (actual, "diluted_eps")],
        [(guidance, "net_revenue"), (future, "net_revenue")],
    ]
    sources = _driver_sources(db, company, [claim], REVIEW, REVIEW + timedelta(days=1))
    found = sources["net_revenue", "FY", FISCAL_END]
    assert [r.source_record_id for r in found] == [str(actual.id), str(guidance.id)]
    assert "RESTATED" in found[0].title
    assert "WITHDRAWN" in found[1].title
    assert all(r.source_url == common["source_reference"] for r in found)


@pytest.mark.parametrize("valid_prior", [True, False])
def test_withdrawal_refers_to_previously_known_assumption_without_reopening_twice(
    valid_prior: bool,
) -> None:
    model = FinancialModel(id=uuid4(), company_id=uuid4())
    bound = FinancialModelRevision(
        id=uuid4(),
        model_id=model.id,
        effective_at=REVIEW,
        recorded_at=REVIEW if valid_prior else REVIEW + timedelta(days=1),
    )
    stream = f"model-narrative:{model.id}:pricing"
    base = InvestmentThesisRevision(
        id=uuid4(),
        company_id=model.company_id,
        stream_key=stream,
        revision_number=1,
        status="PUBLISHED",
        observed_at=REVIEW,
        recorded_at=REVIEW,
        thesis_statement="Pricing holds",
        source_reference="https://issuer.example/pricing",
    )
    withdrawn = InvestmentThesisRevision(
        id=uuid4(),
        company_id=model.company_id,
        stream_key=stream,
        revision_number=2,
        status="WITHDRAWN",
        observed_at=REVIEW,
        recorded_at=REVIEW,
        rationale="Contract ended.",
        source_reference="https://issuer.example/update",
    )
    db = MagicMock(spec=Session)
    db.scalar.return_value = f"model-assumption:{bound.id}:BASE:1:revenue_growth"
    db.get.return_value = bound
    history = [withdrawn, base]
    work = list(_withdrawals(db, model, history, []))
    if not valid_prior:
        assert work == []
        return
    assert len(work) == 1
    assert work[0].task_type == ResearchQueueTaskType.MODEL_REUNDERWRITE
    assert work[0].stream == stream
    assert work[0].condition == (str(withdrawn.id),)
    assert withdrawn.rationale in work[0].reason
    assert {str(base.id), str(withdrawn.id), str(bound.id)} <= {
        s.source_record_id for s in work[0].sources
    }
    assert work == list(_withdrawals(db, model, history, []))
    restored = InvestmentThesisRevision(
        id=uuid4(),
        company_id=model.company_id,
        stream_key=stream,
        revision_number=3,
        status="PUBLISHED",
    )
    assert list(_withdrawals(db, model, [*history, restored], [])) == []
