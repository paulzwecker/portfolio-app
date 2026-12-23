"""Comparable historical ratios and reasoning for one accepted DCF revision."""

from collections import defaultdict
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.domain import models as m
from portfolio_api.domain import queries
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError
from portfolio_api.earnings_expectations import CapturedObservation
from portfolio_api.earnings_measurements import fiscal_period, label_key, measurement_unit
from portfolio_api.forecast_accuracy import YearOneRevenue, year_one_revenue
from portfolio_api.investment_thesis import thesis_revision_read
from portfolio_api.model_narrative import BRIEF_PREFIX, read_narrative
from portfolio_api.review_year import YearMapping, review_year


class ReviewYear(s.Contract):
    period_end: date
    ratios: dict[str, s.FixedDecimal]


class CaseInputs(s.Contract):
    probability: s.FixedDecimal
    terminal_growth: s.FixedDecimal
    year10_ufcf_growth: s.FixedDecimal


class PeriodEvidence(s.Contract):
    period_end: date
    observations: list[CapturedObservation]
    omitted_metrics: int


def period_evidence(db: Session, assessment: s.EarningsAssessment) -> PeriodEvidence:
    """Same-period sources for discussion only. Never manufacture a pre-release capture."""
    fact = m.ModelInputEvidence
    rows = db.scalars(
        select(fact)
        .where(
            fact.revision_id == assessment.base_revision_id,
            fact.period_end == assessment.period_end,
            fact.retrieved_at <= datetime.now(UTC),
        )
        .order_by(fact.metric, fact.as_of, fact.kind, fact.id)
    )
    period = fiscal_period(assessment.period) or label_key(assessment.period)
    groups: dict[tuple[str, str], list[m.ModelInputEvidence]] = defaultdict(list)
    for row in rows:
        # A quarter, half year and year to date can end on exactly the same day.
        if (fiscal_period(row.fiscal_period) or label_key(row.fiscal_period)) != period:
            continue
        groups[(row.metric, measurement_unit(row.unit)[0])].append(row)
    observations: list[CapturedObservation] = []
    omitted = 0
    for group in groups.values():
        kinds = {row.kind for row in group}
        if "REPORTED_ACTUAL" not in kinds or len(kinds) < 2:
            continue
        # Keep a complete set (including both ends of guidance) or defer it in full.
        if len(observations) + len(group) > 24:
            omitted += 1
            continue
        observations.extend(CapturedObservation.model_validate(row) for row in group)
    return PeriodEvidence(
        period_end=assessment.period_end, observations=observations, omitted_metrics=omitted
    )


class ReviewContext(s.Contract):
    year_one: YearMapping | None = None
    year_one_revenue: YearOneRevenue | None = None
    period_evidence: PeriodEvidence | None = None
    brief: s.InvestmentThesisRevisionRead | None = None
    evidence: list[s.FinancialModelEvidenceRead] = Field(default_factory=list)
    case_inputs: dict[str, CaseInputs] = Field(default_factory=dict)
    driver: str
    rationale: str
    scenarios: dict[str, str]
    conditions: list[str]
    annual: list[ReviewYear]


def annual_ratios(periods: list[s.ReportedFundamentalPeriodRead]) -> list[ReviewYear]:
    """Only unambiguous amounts in the same currency and fiscal duration are comparable."""
    groups: dict[date, dict[str, list[s.ReportedFundamentalPeriodRead]]] = defaultdict(
        lambda: defaultdict(list)
    )
    for f in periods:
        if f.period_type == "ANNUAL" and f.metric.value in {
            "REVENUE",
            "OPERATING_INCOME",
            "CAPITAL_EXPENDITURES",
        }:
            groups[f.period_end.date()][f.metric.value].append(f)

    def usable(
        rows: list[s.ReportedFundamentalPeriodRead],
    ) -> s.ReportedFundamentalPeriodRead | None:
        if len(rows) != 1:
            return None
        row = rows[0]
        if (
            row.selection_status != "AVAILABLE"
            or row.identity_issue
            or row.unit != "currency"
            or not row.currency
            or not row.period_start
            or row.value is None
            or not 350 <= (row.period_end - row.period_start).days <= 380
        ):
            return None
        return row

    result = []
    previous = None
    for end, group in sorted(groups.items()):
        sales = usable(group["REVENUE"])
        ratios: dict[str, Decimal] = {}
        if sales and sales.value is not None and sales.value > 0:
            if (
                previous
                and previous.value
                and previous.value > 0
                and previous.currency == sales.currency
                and sales.period_start
                and (sales.period_start.date() - previous.period_end.date()).days == 1
            ):
                ratios["revenue_growth"] = sales.value / previous.value - 1
            for metric, driver in (
                ("OPERATING_INCOME", "ebit_margin"),
                ("CAPITAL_EXPENDITURES", "capex_to_revenue"),
            ):
                fact = usable(group[metric])
                if (
                    fact
                    and fact.currency == sales.currency
                    and fact.period_start == sales.period_start
                    and fact.value is not None
                ):
                    # Capex is a positive spend assumption. Preserve source signs in the statements.
                    ratios[driver] = (
                        abs(fact.value) if driver == "capex_to_revenue" else fact.value
                    ) / sales.value
        result.append(ReviewYear(period_end=end, ratios=ratios))
        previous = sales
    return result[-4:]


def current_brief(db: Session, model: s.FinancialModelRead) -> m.InvestmentThesisRevision | None:
    thesis = m.InvestmentThesisRevision
    brief = db.scalar(
        select(thesis)
        .where(
            thesis.company_id == model.company_id,
            thesis.stream_key == f"{BRIEF_PREFIX}{model.id}:{model.current_revision_id}",
        )
        .order_by(thesis.revision_number.desc())
        .limit(1)
    )
    # A withdrawal supersedes the earlier publication, too.
    return brief if brief and brief.status == "PUBLISHED" else None


def review_context(db: Session, model: s.FinancialModelRead, assessment: UUID) -> ReviewContext:
    revision = model.current_revision
    packet = db.get_one(m.ResearchRevision, assessment)
    review = s.EarningsAssessment.model_validate(packet.earnings_review)
    if review.listing_id != model.valuation_listing.id:
        raise DomainError("Reopen the current assessment.", 409)
    narrative = read_narrative(db, model.id)
    if narrative.revision_id != revision.id:
        raise DomainError("Reopen the current model.", 409)
    thesis = m.InvestmentThesisRevision
    brief = current_brief(db, model)
    if brief and brief.security_id != narrative.security_id:
        raise DomainError("Investment case security mismatch.", 409)
    bindings = {
        c.thesis_revision_id: c for c in narrative.conditions if c.model_revision_id == revision.id
    }
    reasons = []
    if bindings:
        claim = m.InvestmentThesisClaim
        ev = m.InvestmentThesisEvidence
        rows = db.execute(
            select(thesis, claim, ev)
            .join(claim, claim.revision_id == thesis.id)
            .join(ev, ev.claim_id == claim.id)
            .where(
                thesis.id.in_(bindings),
                thesis.security_id == narrative.security_id,
                ev.source_url.is_not(None)
                | ev.source_document_id.is_not(None)
                | ev.reported_fundamental_observation_id.is_not(None),
            )
            .order_by(thesis.stream_key, ev.id)
        )
        grouped: dict[UUID, list[str]] = {}
        for record, point, source in rows:
            c = bindings[record.id]
            if c.claim_key != point.claim_key:
                continue
            if record.id not in grouped:
                title = f"{c.scenario} · {c.label}"
                if c.forecast_year:
                    title += f" · Y{c.forecast_year}"
                parts = (
                    title,
                    record.thesis_statement,
                    record.rationale,
                    point.statement,
                    record.uncertainty,
                    point.uncertainty,
                )
                grouped[record.id] = list(dict.fromkeys(part for part in parts if part))
            grouped[record.id].append(
                " · ".join(
                    filter(
                        None,
                        [
                            source.relationship,
                            source.source_name,
                            source.excerpt,
                            source.note,
                            source.source_url,
                        ],
                    )
                )
            )
        reasons = ["\n".join(lines) for lines in grouped.values()]
    now = datetime.now(UTC)
    facts = queries.company_reported_fundamentals(
        db,
        model.company_id,
        period_type="ANNUAL",
        as_of=now.date(),
        known_at=now,
        effective_cutoff=now,
    )
    mapping = (
        review_year(db, model, review.period_end, now, facts.periods)
        if review.base_revision_id == revision.id
        else None
    )
    return ReviewContext(
        year_one=mapping,
        year_one_revenue=year_one_revenue(model, mapping.confirmed, facts, now)
        if mapping and mapping.confirmed
        else None,
        period_evidence=period_evidence(db, review)
        if review.base_revision_id == revision.id
        else None,
        brief=thesis_revision_read(db, brief) if brief else None,
        evidence=revision.supporting_evidence,
        case_inputs={
            c.scenario: CaseInputs(
                probability=c.probability,
                terminal_growth=c.terminal_growth,
                year10_ufcf_growth=c.year10_ufcf_growth,
            )
            for c in revision.scenarios
        },
        driver=review.driver,
        rationale=revision.rationale,
        scenarios={c.scenario: c.rationale for c in revision.scenarios},
        conditions=reasons,
        annual=annual_ratios(facts.periods),
    )
