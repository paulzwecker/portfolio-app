"""Resolve Y1 for a specific immutable model revision, as known at a supplied time."""

from calendar import monthrange
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Self
from uuid import UUID

from pydantic import Field, ValidationError, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.earnings_expectations import FiscalAnchor
from portfolio_api.earnings_measurements import fiscal_period


class ForecastYearLink(FiscalAnchor):
    fiscal_year: int = Field(strict=True, ge=1900, le=9999)
    # Some models project net sales or segment revenue, even in the same currency.
    comparable_revenue: bool = Field(default=False, strict=True)

    @model_validator(mode="after")
    def check_label(self) -> Self:
        if abs(self.fiscal_year - self.period_end.year) > 1:
            raise ValueError("Check the issuer's fiscal year and annual period end.")
        return self


class YearOne(s.Contract):
    period_end: date
    source_url: str
    locator: str
    recorded_at: datetime
    fiscal_year: int | None = None
    comparable_revenue: bool = False

    def can_complete(self, link: ForecastYearLink) -> bool:
        """A missing label or basis can be supplied later, without rewriting the year."""
        if self.period_end != link.period_end:
            return False
        if self.fiscal_year is None:
            return True
        return (
            self.fiscal_year == link.fiscal_year
            and self.source_url == link.source_url
            and self.locator == link.locator
            and not self.comparable_revenue
            and link.comparable_revenue
        )


class YearMapping(s.Contract):
    confirmed: YearOne | None = None
    matched: ForecastYearLink | None = None
    conflict: bool = False
    suggestion: ForecastYearLink | None = None


def match_year_one(
    model: s.FinancialModelRead, periods: list[s.ReportedFundamentalPeriodRead]
) -> ForecastYearLink | None:
    """Match the model's operating base to an annual filing, never to the import date."""
    revision = model.current_revision
    target = revision.base.base_revenue * Decimal(1_000_000_000)
    annual = [
        p
        for p in periods
        if p.metric == "REVENUE"
        and p.period_type == "ANNUAL"
        and p.currency == model.model_currency
        and p.unit == "currency"
        and p.period_end.date() < revision.effective_at.date()
    ]
    matches = [p for p in annual if p.value == target]
    if len(matches) != 1:
        return None
    base = matches[0]
    end = base.period_end.date()

    def year_end(y: int) -> date:
        return date(y, end.month, monthrange(y, end.month)[1])

    source = base.selected_observation
    if (
        not base.fiscal_year
        or base.fiscal_period != "FY"
        or not source
        or source.company_id != model.company_id
        or source.revision_context != "ORIGINAL"
        or source.fiscal_year != base.fiscal_year
        or source.period_end != base.period_end
        or source.currency != model.model_currency
        or not source.filed_at
        or source.filed_at > revision.effective_at
        or source.value != target
        or end != year_end(end.year)
        or revision.effective_at.date() > year_end(end.year + 1)
        or any(
            p.period_end.date() > end
            and p.selected_observation
            and p.selected_observation.filed_at
            and p.selected_observation.filed_at <= revision.effective_at
            for p in annual
        )
    ):
        return None
    # Two consecutive full years ending on the same calendar month end. Excludes
    # stub periods and shifting 52/53-week calendars, which require an explicit link.
    for y in (end.year, end.year - 1):
        closing = year_end(y)
        rows = [p for p in annual if p.period_end.date() == closing]
        if len(rows) != 1:
            return None
        p = rows[0]
        if (
            p.selection_status != "AVAILABLE"
            or p.identity_issue
            or p.value is None
            or not p.selected_observation
            or p.selected_observation.company_id != model.company_id
            or not p.selected_observation.filed_at
            or p.selected_observation.filed_at > revision.effective_at
            or p.selected_observation.data_quality != "PASS"
            or not p.period_start
            or p.period_start.date() != year_end(y - 1) + timedelta(days=1)
        ):
            return None
    try:
        return ForecastYearLink(
            fiscal_year=base.fiscal_year + 1,
            period_end=year_end(end.year + 1),
            source_url=source.source_url,
            locator=f"Annual revenue · FY{base.fiscal_year} ended {end}. Exact base match.",
        )
    except ValidationError:
        return None


def year_mappings(db: Session, revisions: set[UUID], cutoff: datetime) -> dict[UUID, YearMapping]:
    """Never infer a year from the revision date, or move Y1 when new actuals arrive."""
    if not revisions:
        return {}
    result: dict[UUID, YearMapping] = {}

    def add(key: UUID, item: YearOne) -> None:
        state = result.setdefault(key, YearMapping())
        if state.conflict:
            return
        previous = state.confirmed
        if previous is not None:
            if previous.period_end != item.period_end or (
                previous.fiscal_year
                and item.fiscal_year
                and previous.fiscal_year != item.fiscal_year
            ):
                state.confirmed = None
                state.conflict = True
                return
            # Prefer the earliest record with the most complete evidence as of the cutoff.
            # A later verification of the revenue basis starts its own comparison clock.
            prior = (bool(previous.fiscal_year), previous.comparable_revenue)
            new = (bool(item.fiscal_year), item.comparable_revenue)
            if prior > new or (prior == new and previous.recorded_at <= item.recorded_at):
                return
        state.confirmed = item

    capture = m.EarningsExpectationCapture
    for revision, saved, raw in db.execute(
        select(capture.revision_id, capture.captured_at, capture.snapshot["year_one_anchor"]).where(
            capture.revision_id.in_(revisions), capture.captured_at <= cutoff
        )
    ):
        if not isinstance(revision, UUID) or not isinstance(raw, dict):
            continue
        try:
            anchor = FiscalAnchor.model_validate(raw)
        except ValidationError:
            continue
        add(revision, YearOne(**anchor.model_dump(), recorded_at=saved))
    turn = m.ModelReviewTurn
    # Restricted evidence workers have no access to investor conversations.
    # They may use existing expectation receipts, never broaden their grants.
    if not db.scalar(select(func.has_table_privilege(turn.__tablename__, "SELECT"))):
        return result
    for revision, raw_link in db.execute(
        select(turn.revision_id, turn.record["year_one"]).where(
            turn.revision_id.in_(revisions),
            turn.record["action"].as_string().in_(("link_year", "retain", "propose")),
            turn.record["year_one"]["recorded_at"].as_string().is_not(None),
        )
    ):
        linked = YearOne.model_validate(raw_link)
        if isinstance(revision, UUID) and linked.recorded_at <= cutoff:
            add(revision, linked)
    return result


def review_year(
    db: Session,
    model: s.FinancialModelRead,
    end: date,
    now: datetime,
    periods: list[s.ReportedFundamentalPeriodRead],
) -> YearMapping:
    revision = model.current_revision_id
    state = year_mappings(db, {revision}, now).get(revision, YearMapping())
    if state.conflict or (state.confirmed and state.confirmed.fiscal_year):
        return state
    if not state.confirmed:
        state.matched = match_year_one(model, periods)
    # Guidance can suggest the issuer's year-end. Only the investor can link it to Y1.
    evidence = m.ModelInputEvidence
    for row in db.scalars(
        select(evidence)
        .where(
            evidence.revision_id == revision,
            evidence.period_end >= end,
            evidence.period_end <= end + timedelta(days=370),
            evidence.kind == "MANAGEMENT_GUIDANCE",
            evidence.as_of <= now.date(),
            evidence.retrieved_at <= now,
        )
        .order_by(evidence.period_end, evidence.as_of.desc(), evidence.id)
    ):
        period = fiscal_period(row.fiscal_period)
        if (
            not period
            or period[0] != "FY"
            or (state.confirmed and state.confirmed.period_end != row.period_end)
        ):
            continue
        try:
            candidate = ForecastYearLink(
                fiscal_year=period[1],
                period_end=row.period_end,
                source_url=row.source_url,
                locator=row.locator,
            )
        except ValidationError:
            continue
        if state.matched:
            same_label = candidate.fiscal_year == state.matched.fiscal_year
            same_end = candidate.period_end == state.matched.period_end
            if same_label != same_end:
                state.matched = None
        if not state.suggestion:
            state.suggestion = candidate
    return state
