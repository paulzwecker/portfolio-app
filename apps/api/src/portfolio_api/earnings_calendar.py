"""One month of sourced filing dates, announced results and model context."""

from collections import defaultdict
from datetime import UTC, date, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError
from portfolio_api.earnings_expectations import (
    AcceptedAssumption,
    ExpectationCaptureRead,
    base_assumptions,
    read_capture,
)
from portfolio_api.scheduled_expectations import CONFIRMED


class ReportedValue(s.Contract):
    metric: str
    value: s.FixedDecimal
    unit: str
    period: str


class CalendarEvent(s.Contract):
    company_id: UUID
    company: str
    listing_id: UUID | None
    ticker: str | None
    day: date
    period_end: date | None
    title: str
    form: str
    url: str | None
    expected: bool
    captured_at: datetime | None = None
    assumptions: list[AcceptedAssumption] = []
    actuals: list[ReportedValue] = []


class EarningsCalendar(s.Contract):
    month: str
    portfolio_id: UUID | None
    events: list[CalendarEvent]


def earnings_calendar(db: Session, month: str, portfolio_id: UUID | None) -> EarningsCalendar:
    try:
        start = date.fromisoformat(month + "-01")
        end = date(start.year + (start.month == 12), start.month % 12 + 1, 1)
    except ValueError as exc:
        raise DomainError("Select a valid calendar month.", 422) from exc
    today = datetime.now(UTC).date()
    calendar = EarningsCalendar(month=month, portfolio_id=portfolio_id, events=[])
    scope = (
        select(m.Company.id, m.Company.name, m.Listing, m.FinancialModel)
        .select_from(m.Company)
        .outerjoin(m.Security, m.Security.company_id == m.Company.id)
        .outerjoin(m.Listing, m.Listing.security_id == m.Security.id)
        .outerjoin(m.FinancialModel, m.FinancialModel.valuation_listing_id == m.Listing.id)
        .order_by(m.Company.name, m.Listing.ticker, m.Listing.id, m.FinancialModel.id)
    )
    if portfolio_id is not None:
        if not db.get(m.Portfolio, portfolio_id):
            raise DomainError("Portfolio not found", 404)
        snapshot = db.scalar(
            select(m.HoldingSnapshot.id)
            .where(
                m.HoldingSnapshot.portfolio_id == portfolio_id,
                m.HoldingSnapshot.completeness == "COMPLETE",
                m.HoldingSnapshot.effective_at <= datetime.now(UTC),
            )
            .order_by(m.HoldingSnapshot.effective_at.desc(), m.HoldingSnapshot.id)
            .limit(1)
        )
        if not snapshot:
            raise DomainError("A complete holdings snapshot is required.", 409)
        scope = scope.join(m.HoldingPosition, m.HoldingPosition.listing_id == m.Listing.id).where(
            m.HoldingPosition.snapshot_id == snapshot, m.HoldingPosition.quantity > 0
        )
    names: dict[UUID, str] = {}
    listings: dict[UUID, dict[UUID, m.Listing]] = defaultdict(dict)
    models: dict[UUID, list[m.FinancialModel]] = defaultdict(list)
    for cid, name, listing, model in db.execute(scope):
        names[cid] = name
        if listing:
            listings[cid][listing.id] = listing
        if (
            model
            and model.current_revision_id
            and model.model_type in ("UFCF_DCF_10Y_FADE", "OWNER_CASH_FLOW_10Y")
        ):
            models[cid].append(model)

    doc = m.SourceDocument
    published = func.coalesce(doc.published_at, doc.filed_at)
    documents = db.scalars(
        select(doc)
        .where(
            doc.company_id.in_(names),
            doc.data_quality == "PASS",
            published >= start,
            published < end,
            published <= today,
        )
        .order_by(doc.id)
    ).all()
    cap = m.EarningsExpectationCapture
    captures: dict[tuple[UUID, date], ExpectationCaptureRead] = {}
    model_ids = [x.id for group in models.values() for x in group]
    for record in db.scalars(
        select(cap).where(cap.model_id.in_(model_ids)).order_by(cap.captured_at, cap.id)
    ):
        capture = read_capture(record)
        captures[record.model_id, record.reporting_period_end] = capture

    # A filing must own the reported number. Never attach a later restatement or
    # another company's observations just because the fiscal periods coincide.
    facts: dict[tuple[UUID, str], list[ReportedValue]] = defaultdict(list)
    f = m.ReportedFundamentalObservation
    accessions = [d.external_identifier for d in documents if d.external_identifier]
    periods = {(d.company_id, d.external_identifier): d.period_end for d in documents}
    sources = {(d.company_id, d.canonical_url): d.external_identifier for d in documents}
    for fact in db.scalars(
        select(f)
        .where(
            f.company_id.in_(names),
            f.accession_number.in_(accessions)
            | (
                f.accession_number.is_(None)
                & func.split_part(f.source_url, "#", 1).in_([url for _, url in sources])
            ),
            f.data_quality == "PASS",
            f.metric.in_(("REVENUE", "OPERATING_INCOME", "NET_INCOME", "CAPITAL_EXPENDITURES")),
            f.revision_context != "COMPARATIVE_REPORTED",
        )
        .order_by(f.source_priority, f.mapping_priority, f.id)
    ):
        ref = fact.accession_number or sources.get((fact.company_id, fact.source_url.split("#")[0]))
        if not ref:
            continue
        key = (fact.company_id, ref)
        if periods.get(key) == fact.period_end.date() and not any(
            x.metric == fact.metric and x.period == fact.period_type for x in facts[key]
        ):
            facts[key].append(
                ReportedValue(
                    metric=fact.metric,
                    period=fact.period_type,
                    value=fact.value,
                    unit=fact.currency or fact.unit,
                )
            )
    e = m.ModelInputEvidence
    evidence: dict[tuple[UUID, str, date], list[ReportedValue]] = defaultdict(list)
    for company, obs in db.execute(
        select(m.FinancialModel.company_id, e)
        .select_from(e)
        .join(m.FinancialModelRevision, m.FinancialModelRevision.id == e.revision_id)
        .join(m.FinancialModel, m.FinancialModel.id == m.FinancialModelRevision.model_id)
        .where(
            m.FinancialModel.company_id.in_(names),
            e.kind == "REPORTED_ACTUAL",
            e.source_url.in_([d.canonical_url for d in documents]),
            e.as_of <= today,
        )
        .order_by(e.metric, e.id)
    ):
        evidence[company, obs.source_url, obs.period_end].append(
            ReportedValue(
                metric=obs.metric, value=obs.value, unit=obs.unit, period=obs.fiscal_period
            )
        )

    current: dict[UUID, list[AcceptedAssumption]] = {}

    def add(
        cid: UUID,
        listing: m.Listing | None,
        model: m.FinancialModel | None,
        day: date,
        period: date | None,
        title: str,
        form: str,
        url: str | None,
        expected: bool,
        actuals: list[ReportedValue],
    ) -> None:
        event = CalendarEvent(
            company_id=cid,
            company=names[cid],
            listing_id=listing.id if listing else None,
            ticker=listing.ticker if listing else None,
            day=day,
            period_end=period,
            title=title,
            form=form,
            url=url if url and url.startswith("https://") else None,
            expected=expected,
            actuals=actuals,
        )
        if model and model.current_revision_id:
            saved = captures.get((model.id, period)) if period else None
            if saved and saved.captured_at.date() < day:
                event.captured_at = saved.captured_at
                event.assumptions = saved.assumptions
            else:
                if model.id not in current:
                    try:
                        current[model.id] = base_assumptions(db, model, model.current_revision_id)
                    except DomainError:
                        current[model.id] = []
                event.assumptions = current[model.id]
        calendar.events.append(event)

    for d in documents:
        day = d.published_at or d.filed_at
        if not day:
            continue
        choices = [
            item
            for item in listings[d.company_id].values()
            if not d.security_id or item.security_id == d.security_id
        ]
        if d.security_id and not choices and portfolio_id:
            continue
        candidates = [
            x
            for x in models[d.company_id]
            if x.valuation_listing_id in {item.id for item in choices}
        ]
        # Do not silently select one valuation when independent methodologies coexist.
        selected = candidates[0] if len(candidates) == 1 else None
        match = (
            listings[d.company_id][selected.valuation_listing_id]
            if selected
            else (choices[0] if choices else None)
        )
        reported = facts.get((d.company_id, d.external_identifier or ""), [])
        if not reported and d.period_end:
            reported = evidence.get((d.company_id, d.canonical_url, d.period_end), [])
        add(
            d.company_id,
            match,
            selected,
            day,
            d.period_end,
            d.title,
            d.source_form or d.document_type,
            d.canonical_url,
            False,
            reported,
        )
    for cid, group in listings.items():
        for item in group.values():
            dates = {
                c.reporting_period_end: (c.expected_release_date, c.release_source_url)
                for c in captures.values()
                if c.listing_id == item.id
            }
            announced = CONFIRMED.get(f"{item.venue}:{item.ticker}")
            if announced:
                dates.setdefault(announced.period_end, (announced.release, announced.calendar_url))
            for period, (day, url) in dates.items():
                if not start <= day < end or day < today:
                    continue
                matching = [x for x in models[cid] if x.valuation_listing_id == item.id]
                add(
                    cid,
                    item,
                    matching[0] if len(matching) == 1 else None,
                    day,
                    period,
                    "Expected results",
                    "Results",
                    url,
                    True,
                    [],
                )
    calendar.events.sort(key=lambda i: (i.day, i.company, i.form))
    return calendar
