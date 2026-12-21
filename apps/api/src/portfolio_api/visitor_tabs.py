"""Allowlisted portfolio sections for a separately approved public read."""

import re
from collections import Counter
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from threading import Lock
from time import monotonic
from typing import Literal, cast, get_args
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response

from portfolio_api import earnings_calendar, mandates, transaction_history
from portfolio_api.domain import queries, services
from portfolio_api.domain import schemas as s
from portfolio_api.domain.routes import LedgerDb
from portfolio_api.earnings_inbox import earnings_inbox
from portfolio_api.portfolio_exposures import portfolio_exposures
from portfolio_api.portfolio_performance import performance_history
from portfolio_api.portfolio_risk import RiskPoint, RiskWindow, concentration, portfolio_risk
from portfolio_api.visitor import VISITOR_PATH, VisitorPortfolio, project_holdings

tabs = APIRouter(prefix=VISITOR_PATH)
_PATH = re.compile(
    re.escape(VISITOR_PATH) + r"/(?:summary|performance|risk/(?:6M|1Y|3Y)|transactions|review|"
    r"calendar/[0-9]{4}-(?:0[1-9]|1[0-2]))"
)


def is_tab_path(path: str) -> bool:
    return _PATH.fullmatch(path) is not None


class VisitorCache:
    """Reuse public projections after access and single-portfolio checks on every request."""

    def __init__(self) -> None:
        self.lock = Lock()
        self.rows: dict[str, tuple[float, UUID, s.Contract]] = {}

    def read[T: s.Contract](self, key: str, target: UUID, build: Callable[[UUID], T]) -> T:
        # Only sanitized responses live here, never a Session or a private overview.
        with self.lock:
            row = self.rows.get(key)
            if row is not None and row[0] > monotonic() and row[1] == target:
                return cast(T, row[2])
        result = build(target)
        with self.lock:
            if len(self.rows) >= 40:
                self.rows.pop(next(iter(self.rows)))
            self.rows[key] = (monotonic() + 60, target, result)
        return result


def read_projection[T: s.Contract](
    request: Request, response: Response, build: Callable[[UUID], T], *, cacheable: bool = True
) -> T:
    target = getattr(request.state, "visitor_portfolio_id", None)
    if not isinstance(target, UUID):
        raise HTTPException(404, "Portfolio not shared.")
    response.headers["Cache-Control"] = "private, no-store"
    if not cacheable:
        return build(target)
    cache: VisitorCache = request.app.state.visitor_cache
    return cache.read(request.url.path, target, build)


def _rounded(value: Decimal | None) -> Decimal | None:
    if value is None or not value.is_finite():
        return None
    return value.quantize(Decimal("0.01"))


def _pct(ratio: Decimal | None) -> Decimal | None:
    return _rounded(None if ratio is None else ratio * 100)


class VisitorAllocation(s.Contract):
    name: str
    weight: s.FixedDecimal | None
    target: s.FixedDecimal | None
    gap: s.FixedDecimal | None


class VisitorExposure(s.Contract):
    label: str
    weight: s.FixedDecimal | None
    tickers: list[str]


class VisitorStrategy(s.Contract):
    effective: date
    required_return: s.FixedDecimal | None
    max_position: s.FixedDecimal | None


class VisitorSummary(VisitorPortfolio):
    cash: VisitorAllocation
    allocations: list[VisitorAllocation]
    strategy: VisitorStrategy | None
    country: list[VisitorExposure]
    technology: list[VisitorExposure]
    top_five: s.FixedDecimal | None


def _exposure(series: s.ExposureBreakdown) -> list[VisitorExposure]:
    return [
        VisitorExposure(
            label=item.label,
            weight=_pct(Decimal(str(item.weight))),
            tickers=[part.ticker for part in item.contributors],
        )
        for item in series.slices
    ]


def summary(view: s.PortfolioOverview, mandate: s.MandateRevision | None) -> VisitorSummary:
    core = project_holdings(view)
    current = view.valuation_status == "VALUED"
    exposures = portfolio_exposures(view) if current else None
    accepted = view.target_revision
    strategy = None
    if mandate:
        rules = mandate.rules
        strategy = VisitorStrategy(
            effective=mandate.recorded_at.date(),
            required_return=_rounded(rules.annual_return_pct),
            max_position=_rounded(rules.max_position_pct)
            if isinstance(rules, s.MandateDocument)
            else None,
        )
    allocations = [
        VisitorAllocation(
            name=row.company.name,
            weight=_pct(row.current_weight) if current else None,
            target=_pct(row.target_weight),
            gap=_pct(row.allocation_gap) if current else None,
        )
        for row in view.companies
        if any(p.quantity is not None and p.quantity > 0 for p in row.positions)
    ]
    allocations.extend(
        VisitorAllocation(
            name=p.security_name,
            weight=_pct(p.portfolio_weight) if current else None,
            target=None,
            gap=None,
        )
        for p in view.standalone_positions
        if p.quantity is not None and p.quantity > 0
    )
    allocations.sort(key=lambda r: (-(r.weight or Decimal(0)), r.name))
    return VisitorSummary(
        holdings=core.holdings,
        market_date=core.market_date,
        top_five=_pct(concentration(view).top_five_weight),
        cash=VisitorAllocation(
            name="Cash",
            weight=_pct(view.current_cash_weight) if current else None,
            target=_pct(accepted.strategic_cash_weight) if accepted else None,
            gap=_pct(view.cash_allocation_gap) if current else None,
        ),
        allocations=allocations,
        strategy=strategy,
        country=_exposure(exposures.country) if exposures else [],
        technology=_exposure(exposures.technology) if exposures else [],
    )


@tabs.get("/summary")
def visitor_summary(request: Request, response: Response, db: LedgerDb) -> VisitorSummary:
    return read_projection(
        request,
        response,
        lambda target: summary(queries.overview(db, target), mandates.current(db, target)),
    )


class VisitorPeriod(s.Contract):
    period: s.PerformancePeriod
    start: date
    end: date
    total_return: s.FixedDecimal | None
    annualized_irr: s.FixedDecimal | None
    drawdown: s.FixedDecimal | None
    benchmark: s.FixedDecimal | None
    # Bound the chart payload. Dates are the ends of the sampled intervals.
    points: list[tuple[date, s.FixedDecimal | None, s.FixedDecimal | None]]


class VisitorPerformance(s.Contract):
    periods: list[VisitorPeriod]


def performance(history: s.GainHistory | None) -> VisitorPerformance:
    periods: list[VisitorPeriod] = []
    if not history:
        return VisitorPerformance(periods=[])
    for window in history.period_kpis:
        curve = window.actual_curve
        if curve is None:
            curve = [
                (p.cumulative_return, p.drawdown)
                for p in history.account_points
                if window.start <= p.day <= window.end
            ]
        # These are the owner's period-specific returns. Never rebase a partial series.
        points = []
        if len(curve) == (window.end - window.start).days + 1:
            stride = max(1, (len(curve) + 179) // 180)
            for i, (growth, drawdown) in enumerate(curve):
                if (
                    i % stride == 0
                    or i == len(curve) - 1
                    or (
                        i
                        and (growth is None, drawdown is None)
                        != (curve[i - 1][0] is None, curve[i - 1][1] is None)
                    )
                ):
                    points.append((window.start + timedelta(days=i), _pct(growth), _pct(drawdown)))
        periods.append(
            VisitorPeriod(
                period=window.period,
                start=window.start,
                end=window.end,
                total_return=_pct(window.actual.ttwror),
                annualized_irr=_pct(window.actual.annualized_irr),
                drawdown=_pct(window.actual.max_drawdown),
                benchmark=_pct(window.shadow.ttwror) if window.shadow else None,
                points=points,
            )
        )
    return VisitorPerformance(periods=periods)


@tabs.get("/performance")
def visitor_performance(request: Request, response: Response, db: LedgerDb) -> VisitorPerformance:
    return read_projection(
        request,
        response,
        lambda target: performance(
            performance_history(db, target, services.portfolio(db, target).base_currency)
        ),
    )


class VisitorRiskPoint(s.Contract):
    name: str
    ticker: str | None
    annual_return: s.FixedDecimal | None
    volatility: s.FixedDecimal | None


class VisitorRisk(s.Contract):
    window: RiskWindow
    through: date
    portfolio: VisitorRiskPoint
    benchmark: VisitorRiskPoint
    holdings: list[VisitorRiskPoint]


def _risk_point(point: RiskPoint) -> VisitorRiskPoint:
    return VisitorRiskPoint(
        name=point.label,
        ticker=point.ticker,
        annual_return=_pct(point.annual_return),
        volatility=_pct(point.annual_volatility),
    )


@tabs.get("/risk/{window}")
def visitor_risk(
    request: Request, response: Response, window: RiskWindow, db: LedgerDb
) -> VisitorRisk:
    def build(target: UUID) -> VisitorRisk:
        # Public requests never cause provider calls. No Sharpe or alpha is published.
        risk = portfolio_risk(db, target, window, datetime.now(UTC), include_risk_free=False)
        return VisitorRisk(
            window=risk.window,
            through=risk.through,
            portfolio=_risk_point(risk.portfolio),
            benchmark=_risk_point(risk.benchmark),
            holdings=[_risk_point(row) for row in risk.holdings],
        )

    return read_projection(request, response, build)


class VisitorEvent(s.Contract):
    day: date
    name: str
    ticker: str | None
    expected: bool
    period_end: date | None
    form: Literal["10-K", "10-Q", "8-K", "6-K", "20-F", "40-F", "Results", "Filing"]


class VisitorCalendar(s.Contract):
    month: str
    events: list[VisitorEvent]


@tabs.get("/calendar/{month}")
def visitor_calendar(
    request: Request, response: Response, month: str, db: LedgerDb
) -> VisitorCalendar:
    if not is_tab_path(request.url.path):
        raise HTTPException(404, "Month unavailable.")
    now = datetime.now(UTC)
    offset = (int(month[:4]) - now.year) * 12 + int(month[5:]) - now.month
    if not -12 <= offset <= 12:
        raise HTTPException(404, "Month unavailable.")

    def build(target: UUID) -> VisitorCalendar:
        entries = earnings_calendar.earnings_calendar(db, month, target)
        return VisitorCalendar(
            month=month,
            events=[
                VisitorEvent(
                    day=item.day,
                    name=item.company,
                    ticker=item.ticker,
                    expected=item.expected,
                    period_end=item.period_end,
                    form="Results"
                    if item.expected
                    else (
                        item.form
                        if item.form in {"10-K", "10-Q", "8-K", "6-K", "20-F", "40-F"}
                        else "Filing"
                    ),
                )
                for item in entries.events
            ],
        )

    return read_projection(request, response, build)


type ReviewState = Literal[
    "Awaiting assessment",
    "In review",
    "Accepted",
    "Rejected",
    "Keep",
    "Revisit",
    "More evidence needed",
    "Reviewed",
    "No publication",
]
_STATES: dict[str, ReviewState] = {
    "Awaiting assessment": "Awaiting assessment",
    "READY": "In review",
    "PENDING": "In review",
    "CONFLICT": "In review",
    "INVALID": "In review",
    "ACCEPTED": "Accepted",
    "REJECTED": "Rejected",
    "RETAIN": "Keep",
    "KEEP": "Keep",
    "REVISE": "Revisit",
    "CHANGE": "Revisit",
    "WAIT": "More evidence needed",
    "INSUFFICIENT_EVIDENCE": "More evidence needed",
}


class VisitorReviewItem(s.Contract):
    name: str
    published: date | None
    status: ReviewState


class VisitorReview(s.Contract):
    items: list[VisitorReviewItem]


@tabs.get("/review")
def visitor_review(request: Request, response: Response, db: LedgerDb) -> VisitorReview:
    def build(target: UUID) -> VisitorReview:
        inbox = earnings_inbox(db, target)
        return VisitorReview(
            items=[
                VisitorReviewItem(
                    name=item.company,
                    published=item.published_at,
                    status="No publication"
                    if not item.url and not item.published_at
                    else _STATES.get(item.outcome, "Reviewed"),
                )
                for item in inbox.rows
            ]
        )

    return read_projection(request, response, build)


type ActivityKind = Literal[
    "BUY",
    "SELL",
    "DIVIDEND",
    "SPLIT",
    "DEPOSIT",
    "WITHDRAWAL",
    "INTEREST",
    "FEE",
    "TAX",
    "CASH_TRANSFER",
    "SECURITY_TRANSFER",
]


class VisitorActivity(s.Contract):
    month: str
    kind: ActivityKind
    share: s.FixedDecimal | None


class VisitorTransactions(s.Contract):
    items: list[VisitorActivity]


def transactions(rows: list[transaction_history.TransactionRead]) -> VisitorTransactions:
    # Distribution by booking frequency, never by cash amount or number of shares.
    counts: Counter[tuple[str, ActivityKind]] = Counter()
    months: Counter[str] = Counter()
    for row in rows:
        if row.source_superseded:
            continue
        draft = row.draft
        kind = draft.get("kind") if isinstance(draft, dict) else draft.kind
        day = draft.get("booking_date") if isinstance(draft, dict) else draft.booking_date
        if kind not in get_args(ActivityKind.__value__):
            continue
        month = date.fromisoformat(str(day)).strftime("%Y-%m")
        counts[month, cast(ActivityKind, kind)] += 1
        months[month] += 1
    return VisitorTransactions(
        items=[
            VisitorActivity(month=month, kind=kind, share=_pct(Decimal(count) / months[month]))
            for (month, kind), count in sorted(counts.items(), reverse=True)
        ]
    )


@tabs.get("/transactions")
def visitor_transactions(request: Request, response: Response, db: LedgerDb) -> VisitorTransactions:
    return read_projection(
        request, response, lambda target: transactions(transaction_history.transactions(db, target))
    )
