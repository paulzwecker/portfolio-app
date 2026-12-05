"""Use reviewed export bookings and exact Xetra closes for the ETF comparison."""

from collections import defaultdict
from datetime import UTC, date, datetime, time
from decimal import Decimal
from fractions import Fraction
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import Listing, Portfolio, Security
from portfolio_api.export_performance import AccountBooking, _in_eur
from portfolio_api.performance_periods import PeriodMark
from portfolio_api.performance_sessions import closing_session
from portfolio_api.portfolio_ledger import _listing_identities
from portfolio_api.shadow_benchmark import ShadowOrder, simulate_shadow
from portfolio_api.transaction_performance import ZERO, Split, _prices, _splits


def _quantity_bases(
    bookings: list[AccountBooking], actions: dict[UUID, dict[date, Split]]
) -> dict[int, Fraction | None]:
    """Keep actual trade quantities comparable across known splits for FIFO matching."""
    trades: dict[UUID | str, list[int]] = defaultdict(list)
    broker: dict[UUID | str, dict[date, list[Decimal | None]]] = defaultdict(
        lambda: defaultdict(list)
    )
    for i, booking in enumerate(bookings):
        key, row = booking.security, booking.settlement
        if key is not None:
            if row.kind in {"BUY", "SELL"}:
                trades[key].append(i)
            elif row.kind == "SPLIT":
                broker[key][row.day].append(row.split)
    normalized: dict[int, Fraction | None] = {}
    for key, indexes in trades.items():
        published = actions.get(key, {}) if isinstance(key, UUID) else {}
        splits = iter(sorted(set(published) | set(broker.get(key, {}))))
        next_split: date | None = next(splits, None)
        factor: Fraction | None = Fraction(1)
        outstanding = Fraction()
        for i in indexes:
            row = bookings[i].settlement
            while next_split is not None and next_split <= row.day:
                explicit = broker[key].get(next_split, [])
                corroboration = published.get(next_split)
                if outstanding and factor is not None:
                    ratio = (
                        explicit[0]
                        if len(explicit) == 1
                        else corroboration.ratio
                        if not explicit and corroboration and corroboration.verified
                        else None
                    )
                    if (
                        ratio is None
                        or ratio <= ZERO
                        or (corroboration is not None and corroboration.ratio != ratio)
                    ):
                        factor = None
                    else:
                        split = Fraction(ratio)
                        factor *= split
                        outstanding *= split
                next_split = next(splits, None)
            quantity = Fraction(row.quantity)
            normalized[i] = abs(quantity) / factor if factor is not None else None
            outstanding += quantity
            if not outstanding and factor is not None:
                factor = Fraction(1)
    return normalized


def portfolio_benchmark_listing(db: Session, portfolio_id: UUID) -> Listing | None:
    return db.scalar(
        select(Listing)
        .join(Security, Security.id == Listing.security_id)
        .join(Portfolio, Portfolio.id == portfolio_id)
        .where(
            Portfolio.base_currency == "EUR",
            Listing.venue == "ETR",
            Listing.ticker == "SPYY",
            Listing.currency == "EUR",
            Security.security_type == "ETF",
            Listing.is_demo == Portfolio.is_demo,
            Security.is_demo == Portfolio.is_demo,
        )
    )


def export_shadow_history(
    db: Session,
    portfolio_id: UUID,
    bookings: list[AccountBooking],
    actual_actions: dict[UUID, dict[date, Split]],
    rates: dict[str, dict[date, Decimal | None]],
    first: date,
    through: date,
    known: datetime,
    *,
    marks: list[PeriodMark] | None = None,
) -> s.ShadowBenchmark:
    benchmark = portfolio_benchmark_listing(db, portfolio_id)
    if benchmark is None:
        return s.ShadowBenchmark(
            ticker="SPYY", points=[], issues=["The Xetra EUR benchmark listing is unavailable."]
        )
    listing_id = benchmark.id
    listing = _listing_identities(db, {listing_id})
    benchmark_actions = _splits(db, {listing_id}, known)
    prices = _prices(db, listing, closing_session("ETR", first), through, known, benchmark_actions)
    # Export rows arrive in source order. Keep that order for equal timestamps.
    # Date-only captures sort after timed bookings, with a stable tie-break.
    ordered = sorted(
        bookings,
        key=lambda b: (
            b.settlement.day,
            b.effective_at or datetime.combine(b.settlement.day, time.max, UTC),
            b.tie_breaker,
        ),
    )
    normalized = _quantity_bases(ordered, actual_actions)
    orders = []
    for i, booking in enumerate(ordered):
        row = booking.settlement
        kind = row.kind
        if kind == "BUY" or kind == "SELL":
            budget = (
                _in_eur(-row.cash, row.currency, row.day, rates)
                if kind == "BUY" and row.cash is not None
                else None
            )
            orders.append(
                ShadowOrder(
                    row.day,
                    "BUY" if kind == "BUY" else "SELL",
                    security=booking.security,
                    quantity=normalized.get(i),
                    euro_amount=budget,
                )
            )
        elif kind == "DEPOSIT" or kind == "WITHDRAWAL":
            amount = booking.external if kind == "DEPOSIT" else -booking.external
            orders.append(
                ShadowOrder(
                    row.day,
                    "DEPOSIT" if kind == "DEPOSIT" else "WITHDRAWAL",
                    euro_amount=_in_eur(amount, row.currency, row.day, rates),
                )
            )
    return simulate_shadow(
        orders,
        prices.get(listing_id, {}),
        benchmark_actions.get(listing_id, {}),
        first,
        through,
        marks=marks,
    )
