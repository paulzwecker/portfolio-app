"""Freeze the evidence and accepted assumptions that an investor knew before a release."""

import hashlib
import json
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit
from uuid import UUID, uuid4

from pydantic import AfterValidator, AwareDatetime, Field, model_validator
from sqlalchemy import JSON, Date, DateTime, func, literal, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from portfolio_api import holding_earnings_publication
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError

ExpectationKind = Literal["ANALYST_CONSENSUS", "ANALYST_ESTIMATE", "MANAGEMENT_GUIDANCE"]


def _source_url(value: str) -> str:
    parts = urlsplit(value)
    if (
        parts.scheme != "https"
        or not parts.hostname
        or parts.username is not None
        or parts.password is not None
        or any(c.isspace() for c in value)
    ):
        raise ValueError("Provide an HTTPS source URL without credentials.")
    return value


SourceUrl = Annotated[str, Field(min_length=1, max_length=1000), AfterValidator(_source_url)]


class CoverageGap(s.Contract):
    metric: Annotated[str, Field(min_length=1, max_length=120)]
    kind: ExpectationKind
    fiscal_period: Annotated[str, Field(min_length=1, max_length=40)]
    period_end: date
    source_url: SourceUrl
    reason: Annotated[str, Field(min_length=1, max_length=500)]
    checked_at: Annotated[AwareDatetime, AfterValidator(lambda dt: dt.astimezone(UTC))] | None = (
        None
    )


class FiscalAnchor(s.Contract):
    """An explicitly sourced fiscal end for the selected model's first forecast year."""

    period_end: date
    source_url: SourceUrl
    locator: Annotated[str, Field(min_length=1, max_length=350)]


class ExpectationCaptureCreate(s.Contract):
    model_id: UUID
    listing_id: UUID
    revision_id: UUID
    reporting_period_end: date
    expected_release_date: date
    release_source_url: SourceUrl
    year_one_anchor: FiscalAnchor | None = None
    evidence_ids: list[UUID] = Field(default_factory=list, max_length=100)
    context_actual_ids: list[UUID] = Field(default_factory=list, max_length=250)
    gaps: list[CoverageGap] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def validate_scope(self) -> Self:
        if self.reporting_period_end >= self.expected_release_date:
            raise ValueError("The expected results date must follow the reporting period.")
        if not self.evidence_ids and not self.gaps:
            raise ValueError("Select a sourced expectation or record which source was checked.")
        if len(set(self.context_actual_ids)) != len(self.context_actual_ids):
            raise ValueError("Duplicate prior actual IDs.")
        if len(set(self.evidence_ids)) != len(self.evidence_ids):
            raise ValueError("Duplicate evidence IDs.")
        if any(g.period_end < self.reporting_period_end for g in self.gaps):
            raise ValueError("A coverage gap must concern the event period or a later outlook.")
        gap_keys = {
            (g.metric, g.kind, g.period_end, g.fiscal_period, g.source_url) for g in self.gaps
        }
        if len(gap_keys) != len(self.gaps):
            raise ValueError("Duplicate coverage gap for the same source.")
        return self


class AcceptedAssumption(s.Contract):
    field: str
    value: s.FixedDecimal
    unit: Literal["ratio", "billion shares"]


class CapturedObservation(s.ModelInputEvidenceRead):
    retrieved_at: datetime


class ExpectationCaptureRead(s.Contract):
    id: UUID
    company_id: UUID
    model_id: UUID
    listing_id: UUID
    revision_id: UUID
    model_type: str
    reporting_period_end: date
    expected_release_date: date
    captured_at: datetime
    release_source_url: SourceUrl | None
    year_one_anchor: FiscalAnchor | None
    assumptions: list[AcceptedAssumption]
    observations: list[CapturedObservation]
    context_actuals: list[CapturedObservation] = Field(default_factory=list)
    gaps: list[CoverageGap]


def _utc(moment: datetime) -> datetime:
    return moment.replace(tzinfo=UTC) if moment.tzinfo is None else moment.astimezone(UTC)


def _observation(row: m.ModelInputEvidence) -> dict[str, object]:
    captured = CapturedObservation.model_validate(row)
    return captured.model_copy(update={"retrieved_at": _utc(row.retrieved_at)}).model_dump(
        mode="json"
    )


def _sorted_gaps(value: ExpectationCaptureCreate) -> list[CoverageGap]:
    return sorted(
        value.gaps,
        key=lambda g: (g.metric, g.kind, g.fiscal_period, g.period_end, g.source_url),
    )


def _request_digest(company_id: UUID, value: ExpectationCaptureCreate) -> str:
    data = value.model_dump(mode="json")
    data.update(
        company_id=str(company_id),
        evidence_ids=sorted(str(i) for i in value.evidence_ids),
        context_actual_ids=sorted(str(i) for i in value.context_actual_ids),
        gaps=[g.model_dump(mode="json") for g in _sorted_gaps(value)],
    )
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def read_capture(row: m.EarningsExpectationCapture) -> ExpectationCaptureRead:
    return ExpectationCaptureRead.model_validate(
        {
            **row.snapshot,
            "id": row.id,
            "model_id": row.model_id,
            "revision_id": row.revision_id,
            "reporting_period_end": row.reporting_period_end,
            "expected_release_date": row.expected_release_date,
            "captured_at": _utc(row.captured_at),
        }
    )


def load_capture(db: Session, capture_id: UUID) -> ExpectationCaptureRead:
    row = db.get(m.EarningsExpectationCapture, capture_id)
    if row is None:
        raise DomainError("Expectation capture not found.", 404)
    return read_capture(row)


def list_captures(
    db: Session, company_id: UUID, model_id: UUID, listing_id: UUID
) -> list[ExpectationCaptureRead]:
    rows = db.scalars(
        select(m.EarningsExpectationCapture)
        .join(m.FinancialModel, m.FinancialModel.id == m.EarningsExpectationCapture.model_id)
        .where(
            m.FinancialModel.company_id == company_id,
            m.FinancialModel.id == model_id,
            m.FinancialModel.valuation_listing_id == listing_id,
        )
        .order_by(m.EarningsExpectationCapture.captured_at.desc(), m.EarningsExpectationCapture.id)
        .limit(100)
    )
    return [read_capture(row) for row in rows]


def base_assumptions(
    db: Session, model: m.FinancialModel, revision_id: UUID
) -> list[AcceptedAssumption]:
    year: m.DcfYearAssumption | m.OwnerCashFlowYearAssumption | None
    if model.model_type == "UFCF_DCF_10Y_FADE":
        year = db.scalar(
            select(m.DcfYearAssumption)
            .join(m.DcfScenarioAssumptions)
            .where(
                m.DcfScenarioAssumptions.revision_id == revision_id,
                m.DcfScenarioAssumptions.scenario == "BASE",
                m.DcfYearAssumption.forecast_year == 1,
            )
        )
        fields = ("revenue_growth", "ebit_margin", "capex_to_revenue")
    elif model.model_type == "OWNER_CASH_FLOW_10Y":
        year = db.scalar(
            select(m.OwnerCashFlowYearAssumption)
            .join(m.OwnerCashFlowScenarioAssumptions)
            .where(
                m.OwnerCashFlowScenarioAssumptions.revision_id == revision_id,
                m.OwnerCashFlowYearAssumption.revision_id == revision_id,
                m.OwnerCashFlowScenarioAssumptions.scenario == "BASE",
                m.OwnerCashFlowYearAssumption.forecast_year == 1,
            )
        )
        fields = ("revenue_growth", "owner_cash_flow_margin", "diluted_shares")
    else:
        raise DomainError("This model method has no supported earnings review assumptions.", 422)
    if not year:
        raise DomainError("The accepted model is missing its first-year base inputs.", 409)
    return [
        AcceptedAssumption(
            field=field, value=v, unit="billion shares" if field == "diluted_shares" else "ratio"
        )
        for field in fields
        if (v := getattr(year, field)) is not None
    ]


def _known_result(
    company_id: UUID, model_id: UUID, listing_id: UUID, period_end: date, moment: datetime
) -> ColumnElement[bool]:
    actual = (
        select(m.ModelInputEvidence.id)
        .join(
            m.FinancialModelRevision,
            m.FinancialModelRevision.id == m.ModelInputEvidence.revision_id,
        )
        .join(m.FinancialModel, m.FinancialModel.id == m.FinancialModelRevision.model_id)
        .where(
            m.FinancialModel.company_id == company_id,
            m.ModelInputEvidence.kind == "REPORTED_ACTUAL",
            m.ModelInputEvidence.period_end == period_end,
            m.ModelInputEvidence.as_of <= moment.date(),
            m.ModelInputEvidence.retrieved_at <= moment,
            ~func.upper(m.ModelInputEvidence.fiscal_period).contains("TTM"),
            ~func.upper(m.ModelInputEvidence.fiscal_period).contains("TRAILING"),
        )
        .correlate(None)
        .exists()
    )
    document = (
        select(m.SourceDocument.id)
        .where(
            m.SourceDocument.company_id == company_id,
            m.SourceDocument.period_end == period_end,
            m.SourceDocument.document_type.in_(
                ("10-K", "10-Q", "20-F", "ANNUAL_REPORT", "EARNINGS_RELEASE")
            ),
            m.SourceDocument.data_quality == "PASS",
            func.coalesce(m.SourceDocument.published_at, m.SourceDocument.filed_at)
            <= moment.date(),
        )
        .exists()
    )
    # The legacy Booking collector stores a verified release exhibit before the
    # periodic filing is ingested. Only the exhibit attached to this model counts.
    packet = m.EarningsReleaseDraft.assessment
    source = packet["evidence"][0]
    published = source["published_at"].as_string()
    draft = (
        select(m.EarningsReleaseDraft.id)
        .join(
            m.FinancialModelRevision,
            m.FinancialModelRevision.id == m.EarningsReleaseDraft.base_revision_id,
        )
        .where(
            m.EarningsReleaseDraft.listing_id == listing_id,
            m.FinancialModelRevision.model_id == model_id,
            packet["earnings_review"]["period_end"].as_string() == period_end.isoformat(),
            source["source_url"].as_string().like("https://%"),
            packet["source_reference"].as_string() == source["source_url"].as_string(),
            source["external_identifier"].as_string() == m.EarningsReleaseDraft.accession,
            published.regexp_match(r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"),
            published.between(period_end.isoformat(), moment.date().isoformat()),
        )
        .exists()
    )
    return actual | document | draft


def known_result(
    db: Session,
    company_id: UUID,
    model_id: UUID,
    listing_id: UUID,
    reporting_period_end: date,
    moment: datetime,
) -> bool:
    return bool(
        db.scalar(
            select(_known_result(company_id, model_id, listing_id, reporting_period_end, moment))
        )
    )


def _prior_context(
    db: Session, revision_id: UUID, period_end: date, metrics: set[str], known_at: datetime
) -> list[m.ModelInputEvidence]:
    prior_actuals = db.scalars(
        select(m.ModelInputEvidence)
        .where(
            m.ModelInputEvidence.revision_id == revision_id,
            m.ModelInputEvidence.kind == "REPORTED_ACTUAL",
            m.ModelInputEvidence.metric.in_(metrics),
            m.ModelInputEvidence.period_end >= period_end - timedelta(days=370),
            m.ModelInputEvidence.period_end < period_end,
            m.ModelInputEvidence.as_of <= known_at.date(),
            m.ModelInputEvidence.retrieved_at <= known_at,
        )
        .order_by(m.ModelInputEvidence.period_end, m.ModelInputEvidence.id)
        .limit(251)
    ).all()
    if len(prior_actuals) > 250:
        raise DomainError("Narrow the input scope to freeze all its prior-year context.", 422)
    return list(prior_actuals)


def prior_context_ids(
    db: Session,
    revision_id: UUID,
    reporting_period_end: date,
    metrics: set[str],
    known_at: datetime,
) -> list[UUID]:
    """Version automatic captures when an interim actual first becomes available."""
    return [r.id for r in _prior_context(db, revision_id, reporting_period_end, metrics, known_at)]


def capture_expectations(
    db: Session,
    company_id: UUID,
    value: ExpectationCaptureCreate,
    *,
    held_reviewer_only: bool = False,
) -> ExpectationCaptureRead:
    model = db.scalar(
        select(m.FinancialModel)
        .where(
            m.FinancialModel.id == value.model_id,
            m.FinancialModel.valuation_listing_id == value.listing_id,
            m.FinancialModel.company_id == company_id,
        )
        .execution_options(populate_existing=True)
    )
    if model is None:
        raise DomainError("No model matches this company and listing.", 404)
    digest = _request_digest(company_id, value)
    prior = db.scalar(
        select(m.EarningsExpectationCapture).where(
            m.EarningsExpectationCapture.request_digest == digest
        )
    )
    if prior:
        return read_capture(prior)
    if held_reviewer_only:
        holding_earnings_publication.require_current_holding(db, value.listing_id)
    statement_time = func.statement_timestamp(type_=DateTime(timezone=True))
    now = _utc(db.execute(select(statement_time)).scalar_one())
    revision = db.get(m.FinancialModelRevision, value.revision_id)
    if (
        revision is None
        or revision.model_id != model.id
        or model.current_revision_id != revision.id
        or max(_utc(revision.recorded_at), _utc(revision.effective_at)) > now
    ):
        raise DomainError("Refresh the exact accepted revision before capturing.", 409)
    if now.date() >= value.expected_release_date:
        raise DomainError(
            "This release can no longer be captured as a pre-results expectation.", 409
        )
    rows = list(
        db.scalars(
            select(m.ModelInputEvidence)
            .where(
                m.ModelInputEvidence.id.in_(value.evidence_ids),
                m.ModelInputEvidence.revision_id == value.revision_id,
            )
            .order_by(m.ModelInputEvidence.id)
        )
    )
    if len(rows) != len(value.evidence_ids) or any(
        row.kind not in ("ANALYST_CONSENSUS", "ANALYST_ESTIMATE", "MANAGEMENT_GUIDANCE")
        or row.as_of > now.date()
        or _utc(row.retrieved_at) > now
        or row.period_end < value.reporting_period_end
        for row in rows
    ):
        raise DomainError(
            "Select eligible expectations known for this revision and fiscal period.", 422
        )
    if any(
        (r.metric, r.kind, r.period_end, r.fiscal_period, r.source_url)
        == (g.metric, g.kind, g.period_end, g.fiscal_period, g.source_url)
        for r in rows
        for g in value.gaps
    ):
        raise DomainError("A source cannot supply and lack the same selected observation.", 422)
    assumptions = base_assumptions(db, model, revision.id)
    metrics = {row.metric for row in rows} | {gap.metric for gap in value.gaps}
    prior_actuals = _prior_context(db, revision.id, value.reporting_period_end, metrics, now)
    if not set(value.context_actual_ids).issubset(r.id for r in prior_actuals):
        raise DomainError(
            "A prior actual is outside this revision, metric, or capture window.", 422
        )
    if any(g.checked_at and g.checked_at > now for g in value.gaps):
        raise DomainError("A checked source date cannot be in the future.", 422)
    snapshot = {
        "company_id": str(company_id),
        "listing_id": str(value.listing_id),
        "model_type": model.model_type,
        "release_source_url": value.release_source_url,
        "year_one_anchor": value.year_one_anchor.model_dump(mode="json")
        if value.year_one_anchor
        else None,
        "assumptions": [a.model_dump(mode="json") for a in assumptions],
        "observations": [_observation(r) for r in rows],
        "context_actuals": [_observation(r) for r in prior_actuals],
        "gaps": [
            g.model_copy(update={"checked_at": g.checked_at or now}).model_dump(mode="json")
            for g in _sorted_gaps(value)
        ],
    }
    # The final INSERT rechecks the accepted pointer and any intervening release in a
    # single statement. SELECT on financial_models is enough for the evidence worker.
    # A concurrent reader racing on the same digest returns the single winning snapshot.
    capture_id = uuid4()
    selection = select(
        literal(capture_id),
        m.FinancialModel.id,
        m.FinancialModel.current_revision_id,
        literal(value.reporting_period_end),
        literal(value.expected_release_date),
        statement_time,
        literal(digest),
        literal(snapshot, type_=JSON),
    ).where(
        m.FinancialModel.id == value.model_id,
        m.FinancialModel.company_id == company_id,
        m.FinancialModel.valuation_listing_id == value.listing_id,
        m.FinancialModel.current_revision_id == value.revision_id,
        func.timezone("UTC", statement_time).cast(Date) < value.expected_release_date,
        ~_known_result(company_id, model.id, value.listing_id, value.reporting_period_end, now),
    )
    db.execute(
        insert(m.EarningsExpectationCapture)
        .from_select(
            [
                "id",
                "model_id",
                "revision_id",
                "reporting_period_end",
                "expected_release_date",
                "captured_at",
                "request_digest",
                "snapshot",
            ],
            selection,
        )
        .on_conflict_do_nothing(index_elements=["request_digest"])
    )
    captured = db.scalar(
        select(m.EarningsExpectationCapture).where(
            m.EarningsExpectationCapture.request_digest == digest
        )
    )
    if not captured:
        raise DomainError("The revision changed or results are already known for this period.", 409)
    return read_capture(captured)
