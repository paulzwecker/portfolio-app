"""Comparable historical ratios and reasoning for one accepted DCF revision."""

from collections import defaultdict
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.domain import models as m
from portfolio_api.domain import queries
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError
from portfolio_api.model_narrative import read_narrative


class ReviewYear(s.Contract):
    period_end: date
    ratios: dict[str, s.FixedDecimal]


class ReviewContext(s.Contract):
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


def review_context(db: Session, model: s.FinancialModelRead, assessment: UUID) -> ReviewContext:
    revision = model.current_revision
    packet = db.get_one(m.ResearchRevision, assessment)
    driver = s.EarningsAssessment.model_validate(packet.earnings_review).driver
    narrative = read_narrative(db, model.id)
    if narrative.revision_id != revision.id:
        raise DomainError("Reopen the current model.", 409)
    bindings = {
        c.thesis_revision_id for c in narrative.conditions if c.model_revision_id == revision.id
    }
    thesis = m.InvestmentThesisRevision
    reasons = [
        " · ".join(filter(None, [r.thesis_statement, r.rationale, r.uncertainty]))
        for r in db.scalars(
            select(thesis).where(thesis.id.in_(bindings)).order_by(thesis.stream_key)
        )
    ]
    facts = queries.company_reported_fundamentals(
        db, model.company_id, period_type="ANNUAL", as_of=datetime.now(UTC).date()
    )
    return ReviewContext(
        driver=driver,
        rationale=revision.rationale,
        scenarios={c.scenario: c.rationale for c in revision.scenarios},
        conditions=reasons,
        annual=annual_ratios(facts.periods),
    )
