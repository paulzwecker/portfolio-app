"""Daily account estimates from confirmed inventory and the current private transaction journal."""

from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal, localcontext
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from portfolio_api import transaction_history as journal
from portfolio_api.domain.models import (
    HoldingSnapshot,
    PortfolioActivityCapture,
    PortfolioTransactionCorrection,
)
from portfolio_api.holdings_close_history import (
    NEW_YORK,
    CloseQuotes,
    estimated_close_quotes,
    snapshot_balances,
)
from portfolio_api.ledger_account_performance import MAX_PERFORMANCE_DAYS, _value
from portfolio_api.performance_inputs import DailyAccountMark


@dataclass(frozen=True)
class Booking:
    day: date
    kind: str
    currency: str
    cash: Decimal | None
    listing: UUID | None
    quantity: Decimal
    # For settled ledger entries the exact effective instant is available. For
    # date-only captures, approval before a confirmation establishes the order.
    at: datetime | None = None
    recorded: datetime | None = None
    split: Decimal | None = None


def _valuation_day(at: datetime) -> date:
    local = at.astimezone(NEW_YORK)
    return local.date() + timedelta(days=int(local.time() > time(16)))


@dataclass
class Balances:
    positions: dict[UUID, Decimal] = field(default_factory=dict)
    cash: dict[str, Decimal] = field(default_factory=dict)

    def with_bookings(self, rows: Sequence[Booking]) -> "Balances | None":
        # Imported splits have a day but no intraday sequence. A same-day trade
        # on that listing has an unknown share basis until the next confirmation.
        split_listings = {row.listing for row in rows if row.split is not None}
        if any(
            row.cash is None or (row.listing in split_listings and row.quantity) for row in rows
        ):
            return None
        positions = dict(self.positions)
        cash = dict(self.cash)
        for row in rows:
            if row.listing and row.split is not None:
                positions[row.listing] = positions.get(row.listing, Decimal(0)) * row.split
            elif row.listing and row.quantity:
                positions[row.listing] = positions.get(row.listing, Decimal(0)) + row.quantity
            if row.cash:
                cash[row.currency] = cash.get(row.currency, Decimal(0)) + row.cash
        return Balances(
            {lid: qty for lid, qty in positions.items() if qty},
            {ccy: amount for ccy, amount in cash.items() if amount},
        )


@dataclass(frozen=True)
class Anchor:
    id: UUID
    at: datetime
    balances: Balances | None


def _apply_day(
    opening: Balances | None, rows: list[Booking], confirmations: list[Anchor]
) -> tuple[Balances | None, bool]:
    """Return end-of-day balances and whether the previous segment can continue."""
    if not confirmations:
        return (opening.with_bookings(rows) if opening is not None else None), True
    anchor = confirmations[-1]
    if anchor.balances is None:
        return None, False
    before: list[Booking] = []
    after: list[Booking] = []
    ambiguous: list[Booking] = []
    day = anchor.at.astimezone(NEW_YORK).date()
    for row in rows:
        if (row.at is not None and row.at > anchor.at) or (row.at is None and row.day > day):
            after.append(row)
        elif (
            row.at is None and row.day == day and (row.recorded is None or row.recorded > anchor.at)
        ):
            ambiguous.append(row)
        else:
            before.append(row)
    expected = opening.with_bookings(before) if opening is not None else None
    if not ambiguous:
        return anchor.balances.with_bookings(after), expected == anchor.balances
    # Compare day-only entries against independent starting and ending quantities
    # AND currency balances. Two intraday confirmations can also establish this.
    starts = [expected, *(a.balances for a in confirmations[:-1])]
    if any(b is not None and b.with_bookings(ambiguous) == anchor.balances for b in starts):
        return anchor.balances.with_bookings(after), (
            expected is not None and expected.with_bookings(ambiguous) == anchor.balances
        )
    if len(ambiguous) == 1 and anchor.balances in starts:
        # The confirmation still matches the pre-booking balances. The one
        # recorded change can only belong after that confirmation in this projection.
        return anchor.balances.with_bookings(after + ambiguous), expected == anchor.balances
    return None, False


def _external_flow(rows: list[Booking], quote: CloseQuotes | None) -> Decimal | None:
    total = Decimal(0)
    for row in rows:
        if row.kind in {"DEPOSIT", "WITHDRAWAL"}:
            rate = (
                Decimal(1)
                if row.currency == "EUR"
                else (quote.rates.get(row.currency) if quote else None)
            )
            if rate is None or row.cash is None:
                return None
            total += row.cash * rate
    return round(total, 2)


def _segments(
    anchors: Sequence[Anchor],
    bookings: Sequence[Booking],
    currencies: dict[UUID, str],
    quotes: Mapping[date, CloseQuotes],
) -> list[list[DailyAccountMark]]:
    """Begin at a supported close. Link across silent days and matching confirmations."""
    if not quotes or not anchors:
        return []
    last = max(quotes)
    by_day: dict[date, list[Booking]] = defaultdict(list)
    for booking in bookings:
        by_day[booking.day].append(booking)
    confirmations: dict[date, list[Anchor]] = defaultdict(list)
    for anchor in sorted(anchors, key=lambda a: a.at):
        confirmations[_valuation_day(anchor.at)].append(anchor)
    day = min(confirmations)
    if (last - day).days >= MAX_PERFORMANCE_DAYS:
        return []
    segments: list[list[DailyAccountMark]] = []
    segment: list[DailyAccountMark] | None = None
    balances = None
    current_id = None
    with localcontext() as precision:
        precision.prec = 80
        while day <= last:
            rows, updates = by_day[day], confirmations[day]
            balances, linked = _apply_day(balances, rows, updates)
            if updates:
                current_id = updates[-1].id
            quote = quotes.get(day)
            if quote and quote.snapshot_id != current_id:
                quote = None
            valid = balances is not None and (
                all(q > 0 and lid in currencies for lid, q in balances.positions.items())
                and all(balance >= 0 for balance in balances.cash.values())
            )
            nav = (
                _value(balances.positions, balances.cash, currencies, quote)
                if valid and balances is not None and quote
                else None
            )
            flow = _external_flow(rows, quote)
            if not linked or not valid or flow is None or (nav is None and flow != 0):
                segment = None
            if segment is None and nav is not None:
                segment = []
                segments.append(segment)
            if segment is not None:
                segment.append(DailyAccountMark(day=day, closing_nav=nav, net_external_flow=flow))
            if nav == 0:
                # A subsequent funding starts a new positive-capital return chain.
                segment = None
            day += timedelta(days=1)
    return segments


def estimated_segments(
    db: Session,
    portfolio_id: UUID,
    snapshots: dict[UUID, HoldingSnapshot],
    quotes: dict[date, CloseQuotes],
    *,
    journal_rows: Sequence[journal.TransactionRead] | None = None,
) -> list[list[DailyAccountMark]]:
    if not quotes:
        return []
    positions, cash = snapshot_balances(db, snapshots)
    currencies: dict[UUID, str] = {}
    anchors = []
    for sid, snap in snapshots.items():
        valid = snap.completeness == "COMPLETE"
        amounts = Balances()
        for lid, (qty, ccy) in positions[sid].items():
            if qty is None or ccy is None:
                valid = False
            elif qty:
                currencies[lid] = ccy
                amounts.positions[lid] = qty
        for ccy, amount in cash[sid].items():
            if amount is None:
                valid = False
            elif amount:
                amounts.cash[ccy] = amount
        anchors.append(Anchor(sid, snap.effective_at, amounts if valid else None))

    first = min(_valuation_day(anchor.at) for anchor in anchors)
    last = max(quotes)
    known = dict(
        db.execute(
            select(PortfolioActivityCapture.id, PortfolioActivityCapture.approved_at).where(
                PortfolioActivityCapture.portfolio_id == portfolio_id
            )
        ).all()
    )
    known.update(
        db.execute(
            select(
                PortfolioTransactionCorrection.transaction_id,
                func.max(PortfolioTransactionCorrection.recorded_at),
            )
            .where(PortfolioTransactionCorrection.portfolio_id == portfolio_id)
            .group_by(PortfolioTransactionCorrection.transaction_id)
        ).all()
    )
    bookings = []
    listing_starts: dict[UUID, date] = {}
    currency_starts: dict[str, date] = {}
    for row in (
        journal_rows
        if journal_rows is not None
        else journal.native_transactions(db, portfolio_id, datetime.now(UTC))
    ):
        if row.source_superseded:
            continue
        draft = row.draft
        at = None
        split = None
        settled_cash: Decimal | None = row.cash_effect or Decimal(0)
        if isinstance(draft, dict):
            kind = str(draft["kind"])
            if kind in {"CASH_TRANSFER", "SECURITY_TRANSFER"}:
                continue  # Both legs are inside the tracked portfolio.
            at = datetime.fromisoformat(str(draft["effective_at"]))
            day = _valuation_day(at)
            currency = str(draft["currency"])
        else:
            day, kind, currency = draft.booking_date, draft.kind, draft.currency
            if isinstance(draft, journal.HistoricBooking):
                if draft.kind == "SPLIT":
                    split = draft.amount
                else:
                    # Historical reviews translated the cash to their reporting
                    # currency; the debited/credited account currency is unknown.
                    settled_cash = None
        if not first <= day <= last:
            continue
        booked_listing = row.listing.listing_id if row.listing else None
        if row.listing:
            currencies[row.listing.listing_id] = row.listing.currency
            listing_starts[row.listing.listing_id] = min(
                listing_starts.get(row.listing.listing_id, day), day
            )
        currency_starts[currency] = min(currency_starts.get(currency, day), day)
        if row.listing:
            ccy = row.listing.currency
            currency_starts[ccy] = min(currency_starts.get(ccy, day), day)
        bookings.append(
            Booking(
                day,
                kind,
                currency,
                settled_cash,
                booked_listing,
                row.quantity_effect or Decimal(0),
                at,
                known.get(row.id),
                split,
            )
        )
    enriched = estimated_close_quotes(db, quotes, listing_starts, currency_starts, snapshots)
    return _segments(anchors, bookings, currencies, enriched)
