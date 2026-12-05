"""Closing-value performance for selected calendar windows and dated investor cash flows."""

from calendar import monthrange
from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from itertools import pairwise
from math import exp, expm1, fsum, isfinite

from portfolio_api.domain import schemas as s
from portfolio_api.performance_sessions import DAY
from portfolio_api.transaction_performance import ONE, ZERO


@dataclass
class ReturnChain:
    """Deposits participate from the opening, withdrawals leave after the close."""

    index: Decimal | None = ONE
    peak: Decimal = ONE
    base: Decimal = ZERO
    prior_nav_known: bool = True
    funded: bool = False

    def close(
        self, nav: Decimal | None, deposits: Decimal | None, withdrawals: Decimal | None
    ) -> tuple[Decimal | None, Decimal | None]:
        if deposits is None or withdrawals is None or (deposits and not self.prior_nav_known):
            self.index = None
        if deposits is not None:
            self.base += deposits
        self.funded = self.funded or self.base > 0
        self.prior_nav_known = nav is not None
        if nav is None:
            if withdrawals:
                # The close immediately before the money left cannot be reconstructed.
                self.index = None
            return None, None
        if self.index is None or withdrawals is None:
            return None, None
        ending = nav + withdrawals
        if self.base > 0 and ending >= 0:
            self.index *= ending / self.base
        elif self.base != 0 or ending != 0:
            self.index = None
            return None, None
        self.base = nav
        if not self.funded:
            return None, None
        self.peak = max(self.peak, self.index)
        return round(self.index - ONE, 10), round(self.index / self.peak - ONE, 10)


@dataclass(frozen=True)
class PeriodMark:
    day: date
    nav: Decimal | None
    deposits: Decimal | None
    withdrawals: Decimal | None
    dividends: Decimal | None


def dated_irr(cash: Mapping[date, Decimal]) -> Decimal | None:
    """Annualized actual/365 investor IRR, reported only for an unambiguous investment."""
    payments = sorted((day, amt) for day, amt in cash.items() if amt)
    if len(payments) < 2 or payments[0][1] >= 0 or payments[-1][1] <= 0:
        return None
    scale = max(abs(amount) for _, amount in payments)
    first, end = payments[0][0], payments[-1][0]
    terms = [(float(amount / scale), (day - first).days / 365) for day, amount in payments]
    span = (end - first).days / 365

    def discounted(log_rate: float) -> list[float]:
        # Scale the entire NPV by one positive factor to avoid exponent overflow.
        origin = 0.0 if log_rate >= 0 else span
        return [amount * exp(-log_rate * (years - origin)) for amount, years in terms]

    rate = 0.0
    if sum(cash.values(), ZERO) != ZERO:
        lo, hi = -1.0, 1.0
        while fsum(discounted(lo)) <= 0 or fsum(discounted(hi)) >= 0:
            lo, hi = lo * 2, hi * 2
            if hi > 1024:
                return None
        for _ in range(90):
            mid = (lo + hi) / 2
            if fsum(discounted(mid)) > 0:
                lo = mid
            else:
                hi = mid
        rate = (lo + hi) / 2

    # At zero NPV, nonpositive discounted prefix sums imply nonnegative suffix sums.
    # A higher rate gives earlier negative prefixes more weight, a lower rate gives
    # later positive suffixes more weight. A second root is then impossible.
    # A single sign change guarantees uniqueness even with very small early payments.
    changes = sum((a > 0) != (b > 0) for (_, a), (_, b) in pairwise(payments))
    if changes > 1:
        discounted_cash = discounted(rate)
        outstanding = 0.0
        for amount in discounted_cash[:-1]:
            outstanding += amount
            if outstanding >= 0:
                return None
    try:
        result = expm1(rate)
    except OverflowError:
        return None
    if not isfinite(result) or result <= -1:
        return None
    rounded = Decimal(format(result, ".10f"))
    return rounded if rounded > -1 else Decimal(str(result))


type _WindowCurve = list[tuple[Decimal | None, Decimal | None]]


def _metrics(
    marks: Sequence[PeriodMark], start_index: int
) -> tuple[s.PeriodMetrics, _WindowCurve | None]:
    window = marks[start_index:]
    curve: _WindowCurve | None = [] if start_index else None
    opening = marks[start_index - 1].nav if start_index else ZERO
    chain = ReturnChain(base=opening or ZERO)
    if opening is None or opening < ZERO:
        chain.index = None
    flows: dict[date, Decimal] = defaultdict(Decimal)
    if start_index and opening is not None:
        flows[marks[start_index - 1].day] -= opening
    complete_flows = opening is not None and opening >= 0
    dividends: Decimal | None = ZERO
    worst: Decimal | None = None
    funded = bool(opening and opening > 0)
    period_return: Decimal | None = None
    for mark in window:
        if mark.deposits is None or mark.withdrawals is None:
            complete_flows = False
        else:
            flows[mark.day] += mark.withdrawals - mark.deposits
            funded = funded or mark.deposits > ZERO
        dividends = (
            dividends + mark.dividends
            if dividends is not None and mark.dividends is not None
            else None
        )
        period_return, drawdown = chain.close(mark.nav, mark.deposits, mark.withdrawals)
        if curve is not None:
            curve.append((period_return, drawdown) if funded else (None, None))
        if drawdown is not None and funded:
            worst = min(worst, drawdown) if worst is not None else drawdown
    irr = None
    closing = window[-1].nav
    if complete_flows and closing is not None and closing >= ZERO and funded:
        flows[window[-1].day] += closing
        irr = dated_irr(flows)
    metrics = s.PeriodMetrics(
        ttwror=period_return if funded else None,
        annualized_irr=irr,
        max_drawdown=worst if chain.index is not None else None,
        net_dividends=dividends,
    )
    return metrics, curve


def period_kpis(
    actual: Sequence[PeriodMark], shadow: Sequence[PeriodMark]
) -> list[s.PortfolioPeriodKpis]:
    if not actual:
        return []
    first, end = actual[0].day, actual[-1].day
    starts: list[tuple[s.PerformancePeriod, date]] = [
        ("Week", end - 6 * DAY),
        ("Month", end - 29 * DAY),
        ("MTD", end.replace(day=1)),
        ("YTD", end.replace(month=1, day=1)),
    ]
    years: list[tuple[s.PerformancePeriod, int]] = [("1Y", 1), ("2Y", 2), ("3Y", 3), ("5Y", 5)]
    for period, length in years:
        year = end.year - length
        starts.append((period, date(year, end.month, min(end.day, monthrange(year, end.month)[1]))))
    starts.append(("All", first))
    result = []
    for period, requested_start in starts:
        start = max(first, requested_start)
        index = (start - first).days
        account_metrics, account_curve = _metrics(actual, index)
        shadow_metrics, shadow_curve = _metrics(shadow, index) if shadow else (None, None)
        result.append(
            s.PortfolioPeriodKpis(
                period=period,
                start=start,
                end=end,
                actual=account_metrics,
                shadow=shadow_metrics,
                actual_curve=account_curve,
                shadow_curve=shadow_curve,
            )
        )
    return result
