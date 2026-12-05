"""Replay a cash-funded comparison portfolio from a verified activity stream."""

from bisect import bisect_right
from collections import defaultdict, deque
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from fractions import Fraction
from typing import Literal
from uuid import UUID

from portfolio_api.domain import schemas as s
from portfolio_api.performance_periods import PeriodMark, ReturnChain
from portfolio_api.performance_sessions import DAY, closing_session
from portfolio_api.transaction_performance import ZERO, Split

_TRADE_KINDS = {"BUY", "SELL"}
_ZERO = Fraction(0)


@dataclass(frozen=True)
class ShadowOrder:
    day: date
    kind: Literal["BUY", "SELL", "DEPOSIT", "WITHDRAWAL"]
    security: UUID | str | None = None
    # The adapter converts each real listing's trade quantities to a common split basis.
    quantity: Decimal | Fraction | None = ZERO
    euro_amount: Decimal | None = None


@dataclass
class _Lot:
    actual_units: Fraction
    etf_units: Fraction


class _IncompleteReplay(ValueError):
    """The shadow portfolio cannot execute its dated operations from verified inputs."""


def _euro_amount(order: ShadowOrder) -> Fraction:
    if order.euro_amount is None or order.euro_amount < ZERO:
        raise _IncompleteReplay("A mirrored booking needs a verified EUR amount.")
    return Fraction(order.euro_amount)


def _execution_price(price: Fraction | None, purpose: str) -> Fraction:
    if price is None or price <= 0:
        raise _IncompleteReplay(f"A verified SPYY session close is needed for {purpose}.")
    return price


def _decimal(value: Fraction) -> Decimal:
    return Decimal(value.numerator) / Decimal(value.denominator)


def _unavailable(day: date) -> s.ShadowBenchmarkPoint:
    return s.ShadowBenchmarkPoint(
        day=day,
        portfolio_value=None,
        cash_balance=None,
        cumulative_return=None,
        purchase_shortfall=None,
        withdrawal_funding_sale=None,
    )


@dataclass
class _ShadowPortfolio:
    # Keep fractional units exact when computing the cash available for a trade.
    cash: Fraction = _ZERO
    etf_units: Fraction = _ZERO
    lots: dict[UUID | str, deque[_Lot]] = field(default_factory=lambda: defaultdict(deque))

    def open_lots(self) -> Iterator[_Lot]:
        for lots in self.lots.values():
            yield from lots

    def apply_split(self, action: Split) -> None:
        if not self.etf_units:
            return
        if not action.verified or action.ratio is None or action.ratio <= ZERO:
            raise _IncompleteReplay("A SPYY split needs a verified ratio.")
        ratio = Fraction(action.ratio)
        self.etf_units *= ratio
        for lot in self.open_lots():
            lot.etf_units *= ratio

    def trade(self, order: ShadowOrder, price: Fraction | None) -> Fraction:
        if order.security is None or order.quantity is None or order.quantity <= ZERO:
            raise _IncompleteReplay("A mirrored trade needs the original listing and share units.")
        lots = self.lots[order.security]
        if order.kind == "BUY":
            outlay = _euro_amount(order)
            fill = min(outlay, self.cash)
            units = fill / _execution_price(price, "a mirrored buy") if fill else _ZERO
            lots.append(_Lot(Fraction(order.quantity), units))
            self.etf_units += units
            self.cash -= fill
            return outlay - fill

        remaining = Fraction(order.quantity)
        sold = _ZERO
        while remaining and lots:
            lot = lots[0]
            if remaining >= lot.actual_units:
                sold += lot.etf_units
                remaining -= lot.actual_units
                lots.popleft()
            else:
                portion = lot.etf_units * remaining / lot.actual_units
                lot.etf_units -= portion
                lot.actual_units -= remaining
                sold += portion
                remaining = _ZERO
        if remaining:
            raise _IncompleteReplay("A mirrored sell exceeds the matched original purchase lots.")
        if sold:
            self.cash += sold * _execution_price(price, "a mirrored sell")
            self.etf_units -= sold
        return _ZERO

    def withdraw(self, amount: Fraction, price: Fraction | None) -> Fraction:
        if amount <= self.cash:
            self.cash -= amount
            return _ZERO
        needed = amount - self.cash
        if not self.etf_units:
            raise _IncompleteReplay("Shadow holdings cannot cover the full mirrored withdrawal.")
        nav = self.etf_units * _execution_price(price, "a withdrawal funding sale")
        if needed > nav:
            raise _IncompleteReplay("Shadow holdings cannot cover the full mirrored withdrawal.")
        remaining = (nav - needed) / nav
        self.etf_units *= remaining
        for lot in self.open_lots():
            lot.etf_units *= remaining
        # The sale funds exactly the withdrawal shortfall. No credit balance is carried.
        self.cash = _ZERO
        return needed


def simulate_shadow(
    orders: Sequence[ShadowOrder],
    prices: Mapping[date, Decimal],
    actions: Mapping[date, Split],
    first: date,
    through: date,
    *,
    marks: list[PeriodMark] | None = None,
) -> s.ShadowBenchmark:
    by_day: dict[date, list[ShadowOrder]] = defaultdict(list)
    for order in orders:
        if first <= order.day <= through:
            by_day[order.day].append(order)
    portfolio = _ShadowPortfolio()
    pending: deque[ShadowOrder] = deque()
    chain = ReturnChain()
    points: list[s.ShadowBenchmarkPoint] = []
    issues: list[str] = []
    closes = {day: Fraction(price) for day, price in prices.items()}
    close_days = sorted(closes)
    split_days = sorted(actions)
    missing_marks = 0
    contributed = _ZERO
    stopped = False
    for offset in range((through - first).days + 1):
        day = first + offset * DAY
        if stopped:
            points.append(_unavailable(day))
            if marks is not None:
                marks.append(PeriodMark(day, None, None, None, None))
            continue
        try:
            rows = by_day[day]
            deposits = sum((_euro_amount(o) for o in rows if o.kind == "DEPOSIT"), _ZERO)
            withdrawals = sum((_euro_amount(o) for o in rows if o.kind == "WITHDRAWAL"), _ZERO)
            contributed += deposits - withdrawals
            portfolio.cash += deposits
            if (action := actions.get(day)) is not None:
                portfolio.apply_split(action)
            pending.extend(o for o in rows if o.kind in _TRADE_KINDS)
            session = closing_session("ETR", day)
            execution_close = closes.get(day) if session == day else None
            shortfall = _ZERO
            if session == day:
                while pending:
                    shortfall += portfolio.trade(pending.popleft(), execution_close)
            funding_sale = portfolio.withdraw(withdrawals, execution_close)

            mark = closes.get(session)
            if session < day and (
                bisect_right(close_days, session) != bisect_right(close_days, day)
                or bisect_right(split_days, session) != bisect_right(split_days, day)
            ):
                mark = None
            nav: Decimal | None = None
            if not portfolio.etf_units:
                nav = _decimal(portfolio.cash)
            elif mark is not None and mark > 0:
                nav = _decimal(portfolio.cash + portfolio.etf_units * mark)
            if nav is None:
                missing_marks += 1
            cumulative_return, drawdown = chain.close(
                nav, _decimal(deposits), _decimal(withdrawals)
            )
            if marks is not None:
                marks.append(PeriodMark(day, nav, _decimal(deposits), _decimal(withdrawals), ZERO))
            points.append(
                s.ShadowBenchmarkPoint(
                    day=day,
                    portfolio_value=round(nav, 2) if nav is not None else None,
                    cash_balance=round(_decimal(portfolio.cash), 2),
                    cumulative_return=cumulative_return,
                    net_gain=round(nav - _decimal(contributed), 2) if nav is not None else None,
                    drawdown=drawdown,
                    net_dividends=ZERO,
                    purchase_shortfall=round(_decimal(shortfall), 2),
                    withdrawal_funding_sale=round(_decimal(funding_sale), 2),
                )
            )
        except _IncompleteReplay as exc:
            points.append(_unavailable(day))
            if marks is not None:
                marks.append(PeriodMark(day, None, None, None, None))
            issues.append(f"{day.isoformat()} · {exc}")
            stopped = True
    if missing_marks:
        issues.append(f"Verified SPYY closing valuations are missing on {missing_marks} dates.")
    if pending and not stopped:
        issues.append("Mirrored trades on closed days await the next Xetra session.")
    if points and points[-1].cumulative_return is None and not stopped:
        issues.append("Shadow return needs verified valuations at external cash-flow boundaries.")
    return s.ShadowBenchmark(ticker="SPYY", points=points, issues=issues)
