"""Read-only EUR risk analytics on completed weekly observations."""

from collections import defaultdict
from collections.abc import Mapping, Sequence, Set
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from itertools import pairwise
from math import expm1, fsum, isfinite, sqrt
from typing import Literal
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from portfolio_api.domain import queries
from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import CorporateAction, MarketDataBatch, PriceObservation
from portfolio_api.ecb_short_term_index import SOURCE_URL, compounded_estr
from portfolio_api.export_shadow_benchmark import portfolio_benchmark_listing
from portfolio_api.holdings_close_dates import latest_closed_weekday
from portfolio_api.performance_sessions import closing_session, ecb_session
from portfolio_api.portfolio_performance import performance_history
from portfolio_api.transaction_performance import ONE, ZERO, _rate, _rates

RiskWindow = Literal["6M", "1Y", "3Y"]
WINDOW_WEEKS: Mapping[RiskWindow, int] = {"6M": 26, "1Y": 52, "3Y": 156}
WEEK = timedelta(weeks=1)
ANNUAL_WEEKS = 52


class RiskPoint(s.Contract):
    label: str
    listing_id: UUID | None = None
    ticker: str | None = None
    venue: str | None = None
    observations: int = 0
    first_week: date | None = None
    last_week: date | None = None
    annual_return: s.FixedDecimal | None = None
    annual_volatility: s.FixedDecimal | None = None
    sharpe: s.FixedDecimal | None = None
    beta: s.FixedDecimal | None = None
    annual_alpha: s.FixedDecimal | None = None


class ConcentrationPosition(s.Contract):
    name: str
    weight: s.FixedDecimal
    company_id: UUID | None = None
    listing_id: UUID | None = None


class RiskConcentration(s.Contract):
    as_of: datetime | None
    top_five_weight: s.FixedDecimal | None
    positions: list[ConcentrationPosition]


class PortfolioRiskRead(s.Contract):
    portfolio_id: UUID
    window: RiskWindow
    through: date
    expected_weeks: int
    minimum_weeks: int
    risk_free_source_url: str | None
    risk_free_weeks: int
    portfolio: RiskPoint
    benchmark: RiskPoint
    holdings: list[RiskPoint]
    concentration: RiskConcentration
    issues: list[str]


@dataclass(frozen=True)
class ReturnClose:
    value: Decimal
    stream: tuple[str, str]
    batch: UUID
    basis_date: date


def _week_ends(known_at: datetime, count: int) -> list[date]:
    through = latest_closed_weekday(known_at)
    last_friday = through - timedelta(days=(through.weekday() - 4) % 7)
    return [last_friday - WEEK * i for i in range(count, -1, -1)]


def _return_closes(
    session: Session,
    currencies: Mapping[UUID, str],
    anchors: Set[date],
    known_at: datetime,
) -> dict[UUID, dict[date, ReturnClose]]:
    p, b = PriceObservation, MarketDataBatch
    timestamps = [datetime.combine(day, time.min, UTC) for day in anchors]
    rows = session.execute(
        select(p, b.id, b.source_as_of, b.recorded_at)
        .join(b, b.id == p.batch_id)
        .where(
            p.listing_id.in_(currencies),
            p.market_date.in_(timestamps),
            p.price_kind == "DAILY_CLOSE",
            p.provider == "YAHOO_FINANCE",
            p.recorded_at <= known_at,
            or_(p.observed_at.is_(None), p.observed_at <= known_at),
            b.recorded_at <= known_at,
            b.provider_id == p.provider,
            b.source_kind == "PROVIDER_RESPONSE",
        )
        .order_by(p.recorded_at.desc(), p.id)
    )
    grouped = defaultdict(list)
    for row in rows:
        price = row[0]
        grouped[price.listing_id, price.market_date.astimezone(UTC).date()].append(row)

    result: dict[UUID, dict[date, ReturnClose]] = defaultdict(dict)
    for (listing, day), records in grouped.items():
        superseded = {price.supersedes_observation_id for price, *_ in records}
        active = [row for row in records if row[0].id not in superseded]
        if not active:
            continue
        price, batch_id, as_of, recorded = active[0]
        value = price.total_return_close
        basis = as_of or recorded
        signature = (
            price.currency,
            price.provider_symbol,
            price.adjustment_basis,
            price.data_quality,
            value,
        )
        if (
            value is None
            or not value.is_finite()
            or value <= 0
            or price.currency != currencies[listing]
            or price.data_quality != "PASS"
            or basis > known_at
            or any(
                (
                    other.currency,
                    other.provider_symbol,
                    other.adjustment_basis,
                    other.data_quality,
                    other.total_return_close,
                )
                != signature
                for other, *_ in active[1:]
            )
        ):
            continue
        result[listing][day] = ReturnClose(
            value, (price.provider_symbol, price.adjustment_basis), batch_id, basis.date()
        )
    return result


def _action_dates(
    session: Session, listings: Set[UUID], start: date, known_at: datetime
) -> dict[UUID, set[date]]:
    a, b = CorporateAction, MarketDataBatch
    actions = session.execute(
        select(a.listing_id, a.effective_date)
        .join(b, b.id == a.batch_id)
        .where(
            a.listing_id.in_(listings),
            a.effective_date.between(datetime.combine(start, time.min, UTC), known_at),
            or_(a.observed_at.is_(None), a.observed_at <= known_at),
            b.recorded_at <= known_at,
        )
    )
    result: dict[UUID, set[date]] = defaultdict(set)
    for listing, effective in actions:
        result[listing].add(effective.astimezone(UTC).date())
    return result


def listing_returns(
    closes: Mapping[date, ReturnClose],
    weeks: Sequence[date],
    anchor_dates: Sequence[date],
    currency: str,
    rates: dict[str, dict[date, Decimal | None]],
    actions: Set[date],
) -> dict[date, Decimal]:
    result: dict[date, Decimal] = {}
    for (start, end), (start_day, end_day) in zip(
        pairwise(weeks), pairwise(anchor_dates), strict=True
    ):
        left, right = closes.get(start_day), closes.get(end_day)
        if left is None or right is None or left.stream != right.stream:
            continue
        if start_day >= end_day or start - start_day >= WEEK or end - end_day >= WEEK:
            continue
        # A later provider snapshot can restate adjusted levels after a payout
        # or split. Two source batches across such a revision cannot prove a ratio.
        earlier, later = sorted((left.basis_date, right.basis_date))
        if left.batch != right.batch and any(earlier < day <= later for day in actions):
            continue
        fx0, fx1 = _rate(rates, currency, start), _rate(rates, currency, end)
        if fx0 is not None and fx1 is not None:
            result[end] = right.value * fx1 / (left.value * fx0) - ONE
    return result


def _account_returns(
    points: Sequence[s.AccountPerformancePoint], weeks: Sequence[date]
) -> dict[date, Decimal]:
    levels = {
        p.day: ONE + p.cumulative_return
        for p in points
        if p.cumulative_return is not None
        and p.portfolio_value is not None
        and p.portfolio_value > ZERO
        and p.cumulative_return > -ONE
    }
    return {
        end: levels[end] / levels[start] - ONE
        for start, end in pairwise(weeks)
        if start in levels and end in levels
    }


def _variance(values: Sequence[float], mean: float) -> float:
    if max(values) == min(values):
        return 0.0
    return fsum((n - mean) ** 2 for n in values) / (len(values) - 1)


def _fixed(value: float) -> Decimal | None:
    return Decimal(format(value, ".10f")) if isfinite(value) else None


def point_metrics(
    point: RiskPoint,
    returns: Mapping[date, Decimal],
    benchmark: Mapping[date, Decimal],
    risk_free: Mapping[date, Decimal],
    minimum: int,
) -> RiskPoint:
    days = sorted(day for day, rate in returns.items() if rate.is_finite() and rate > -ONE)
    point.observations = len(days)
    if days:
        point.first_week = days[0]
        point.last_week = days[-1]
    if len(days) < minimum:
        return point

    values = [float(returns[day]) for day in days]
    mean = fsum(values) / len(values)
    annual_growth = fsum(float((ONE + returns[day]).ln()) for day in days)
    try:
        point.annual_return = _fixed(expm1(annual_growth * ANNUAL_WEEKS / len(days)))
    except OverflowError:
        point.annual_return = None
    point.annual_volatility = _fixed(sqrt(_variance(values, mean) * ANNUAL_WEEKS))

    paired = [day for day in days if day in benchmark]
    beta = None
    if len(paired) >= minimum:
        ours = [float(returns[day]) for day in paired]
        reference = [float(benchmark[day]) for day in paired]
        ours_mean, reference_mean = fsum(ours) / len(paired), fsum(reference) / len(paired)
        dispersion = _variance(reference, reference_mean) * (len(paired) - 1)
        if dispersion > 0:
            beta = (
                fsum(
                    (r - ours_mean) * (b - reference_mean)
                    for r, b in zip(ours, reference, strict=True)
                )
                / dispersion
            )
            point.beta = _fixed(beta)

    # Keep the rate-sensitive metrics on the same samples as their underlying returns.
    if all(day in risk_free for day in days):
        excess = [float(returns[day] - risk_free[day]) for day in days]
        excess_mean = fsum(excess) / len(excess)
        dispersion = _variance(excess, excess_mean)
        if dispersion > 0:
            point.sharpe = _fixed(excess_mean * sqrt(ANNUAL_WEEKS / dispersion))
        if beta is not None:
            alpha = fsum(
                float(returns[day] - risk_free[day]) - beta * float(benchmark[day] - risk_free[day])
                for day in paired
            ) / len(paired)
            point.annual_alpha = _fixed(alpha * ANNUAL_WEEKS)
    return point


def concentration(overview: s.PortfolioOverview) -> RiskConcentration:
    positions = [
        ConcentrationPosition(name=c.company.name, weight=c.current_weight, company_id=c.company.id)
        for c in overview.companies
        if c.current_weight is not None and c.current_weight > ZERO
    ] + [
        ConcentrationPosition(
            name=p.security_name, weight=p.portfolio_weight, listing_id=p.listing_id
        )
        for p in overview.standalone_positions
        if p.portfolio_weight is not None and p.portfolio_weight > ZERO
    ]
    largest = sorted(positions, key=lambda p: (-p.weight, p.name))[:5]
    available = (
        overview.valuation_status == "VALUED"
        and overview.base_market_value is not None
        and overview.base_market_value > ZERO
    )
    return RiskConcentration(
        as_of=overview.valuation_as_of,
        positions=largest if available else [],
        top_five_weight=sum((p.weight for p in largest), ZERO) if available else None,
    )


def portfolio_risk(
    session: Session,
    portfolio_id: UUID,
    window: RiskWindow,
    known_at: datetime,
    *,
    include_risk_free: bool = True,
) -> PortfolioRiskRead:
    overview = queries.overview(session, portfolio_id, known_at)
    count = WINDOW_WEEKS[window]
    minimum = (count * 4 + 4) // 5  # At least 80% of the requested weekly intervals.
    weeks = _week_ends(known_at, count)
    holdings = [
        (company.company.name, position)
        for company in overview.companies
        for position in company.positions
        if position.quantity is not None and position.quantity > ZERO
    ] + [
        (position.security_name, position)
        for position in overview.standalone_positions
        if position.quantity is not None and position.quantity > ZERO
    ]
    benchmark_listing = portfolio_benchmark_listing(session, portfolio_id)
    benchmark = RiskPoint(label="SPYY benchmark", ticker="SPYY", venue="ETR")
    account = RiskPoint(label="Portfolio")
    for_plot = holdings
    if benchmark_listing is not None:
        benchmark.listing_id = benchmark_listing.id
        for_plot = [(name, p) for name, p in holdings if p.listing_id != benchmark_listing.id]
    held_points = {
        p.listing_id: RiskPoint(label=name, listing_id=p.listing_id, ticker=p.ticker, venue=p.venue)
        for name, p in for_plot
    }

    issues = []
    risk_free: dict[date, Decimal] = {}
    if overview.valuation_currency != "EUR":
        issues.append("Portfolio risk metrics currently use a EUR account history.")
    else:
        if benchmark_listing is None:
            issues.append("The canonical Xetra EUR SPYY listing is unavailable.")
        currencies = {p.listing_id: p.currency for _, p in holdings if p.currency is not None}
        venues = {p.listing_id: p.venue for _, p in holdings if p.currency is not None}
        if benchmark_listing is not None:
            currencies[benchmark_listing.id] = "EUR"
            venues[benchmark_listing.id] = "ETR"
        anchors = {
            lid: [closing_session(venue, day) for day in weeks] for lid, venue in venues.items()
        }
        closes = _return_closes(
            session, currencies, {day for days in anchors.values() for day in days}, known_at
        )
        rates = _rates(
            session, set(currencies.values()), ecb_session(weeks[0]), weeks[-1], known_at
        )
        actions = _action_dates(session, set(currencies), weeks[0] - WEEK, known_at)
        listing_series = {
            lid: listing_returns(
                closes.get(lid, {}), weeks, anchors[lid], currency, rates, actions.get(lid, set())
            )
            for lid, currency in currencies.items()
        }

        history = performance_history(
            session, portfolio_id, "EUR", known_at=known_at, account_only=True
        )
        account_returns = _account_returns(history.account_points, weeks) if history else {}
        benchmark_returns = (
            listing_series.get(benchmark.listing_id, {}) if benchmark.listing_id else {}
        )
        shared = account_returns.keys() & benchmark_returns.keys()
        # The primary comparison shares the exact same weeks. An incomplete
        # benchmark still permits standalone risk and return calculations.
        if len(benchmark_returns) >= minimum:
            account_returns = {day: account_returns[day] for day in shared}
            if len(shared) >= minimum:
                benchmark_returns = {day: benchmark_returns[day] for day in shared}

        if len(account_returns) < minimum:
            issues.append("Too few eligible weekly portfolio returns for this period.")
        if benchmark_listing is not None and len(benchmark_returns) < minimum:
            issues.append("Too few verified SPYY total-return observations for this period.")

        if include_risk_free and (
            max([len(account_returns), *(len(series) for series in listing_series.values())])
            >= minimum
        ):
            index = compounded_estr(weeks[-1])
            risk_free = {
                end: index[ecb_session(end)] / index[ecb_session(start)] - ONE
                for start, end in pairwise(weeks)
                if ecb_session(end) in index and ecb_session(start) in index
            }
            if len(risk_free) < count:
                issues.append("ECB €STR coverage limits Sharpe and alpha for some series.")

        point_metrics(account, account_returns, benchmark_returns, risk_free, minimum)
        point_metrics(benchmark, benchmark_returns, benchmark_returns, risk_free, minimum)
        for lid, point in held_points.items():
            series = listing_series.get(lid, {})
            if len(benchmark_returns) >= minimum:
                series = {day: series[day] for day in series.keys() & benchmark_returns.keys()}
            point_metrics(point, series, benchmark_returns, risk_free, minimum)

    return PortfolioRiskRead(
        portfolio_id=portfolio_id,
        window=window,
        through=weeks[-1],
        expected_weeks=count,
        minimum_weeks=minimum,
        risk_free_source_url=SOURCE_URL if risk_free else None,
        risk_free_weeks=len(risk_free),
        portfolio=account,
        benchmark=benchmark,
        holdings=sorted(
            held_points.values(), key=lambda p: (p.label, p.ticker or "", p.venue or "")
        ),
        concentration=concentration(overview),
        issues=issues,
    )
