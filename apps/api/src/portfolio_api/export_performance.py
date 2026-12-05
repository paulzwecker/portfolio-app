"""Reconstruct EUR account history from the active full export and subsequent bookings."""

from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api import transaction_history as journal
from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import HoldingPosition, HoldingSnapshot, Listing
from portfolio_api.domain.services import DomainError
from portfolio_api.holdings_close_dates import latest_closed_weekday
from portfolio_api.ledger_account_performance import MAX_PERFORMANCE_DAYS
from portfolio_api.performance_sessions import closing_session, ecb_session
from portfolio_api.portfolio_ledger import _listing_identities
from portfolio_api.transaction_performance import (
    DAY,
    ONE,
    ZERO,
    DailyTotals,
    Settlement,
    Split,
    _accumulate,
    _add,
    _prices,
    _rate,
    _rates,
    _splits,
    append_security_points,
)


@dataclass(frozen=True)
class AccountBooking:
    settlement: Settlement
    # An unmapped ISIN remains distinct and affects NAV only while held.
    security: UUID | str | None
    external: Decimal = ZERO
    effective_at: datetime | None = None
    # Date-only captures have no intraday sequence in the source.
    tie_breaker: str = ""


def _journal_additions(
    rows: Sequence[journal.TransactionRead], through: date
) -> list[AccountBooking]:
    additions = []
    for row in rows:
        if row.source_superseded:
            continue
        draft = row.draft
        effective_at = None
        if isinstance(draft, dict):
            kind = str(draft["kind"])
            day = date.fromisoformat(str(draft["booking_date"]))
            if kind in {"SECURITY_TRANSFER", "CASH_TRANSFER"}:
                continue  # Equal, opposite legs inside this portfolio.
            currency = str(draft["currency"])
            if row.source == "LEDGER" and "effective_at" in draft:
                effective_at = datetime.fromisoformat(str(draft["effective_at"]))
        else:
            day, kind, currency = draft.booking_date, draft.kind, draft.currency
        if day > through:
            continue
        if row.source == "IMPORTED" and kind != "SPLIT":
            # Other cumulative holding reviews are neither full-account exports
            # nor evidence of which cash account settled a trade.
            continue
        split = (
            draft.amount if isinstance(draft, journal.HistoricBooking) and kind == "SPLIT" else None
        )
        cash = row.cash_effect
        if kind != "SPLIT" and cash is None:
            raise DomainError("A later account booking lacks its settled cash amount", status=409)
        additions.append(
            AccountBooking(
                Settlement(day, kind, currency, cash, row.quantity_effect or ZERO, split),
                row.listing.listing_id if row.listing else None,
                cash if kind in {"DEPOSIT", "WITHDRAWAL"} and cash is not None else ZERO,
                effective_at,
                str(row.id) if row.source == "CAPTURE" else "",
            )
        )
    return additions


def _in_eur(
    amount: Decimal, currency: str, day: date, rates: dict[str, dict[date, Decimal | None]]
) -> Decimal | None:
    if amount == 0:
        return ZERO
    fx = _rate(rates, currency, day)
    return amount * fx if fx is not None else None


@dataclass
class ReturnChain:
    """Deposits participate from the opening, withdrawals leave after the close."""

    index: Decimal | None = ONE
    peak: Decimal = ONE
    base: Decimal = ZERO
    prior_nav_known: bool = True

    def close(
        self, nav: Decimal | None, deposits: Decimal | None, withdrawals: Decimal | None
    ) -> tuple[Decimal | None, Decimal | None]:
        if deposits is None or withdrawals is None or (deposits and not self.prior_nav_known):
            self.index = None
        if deposits is not None:
            self.base += deposits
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
        self.peak = max(self.peak, self.index)
        return round(self.index - ONE, 10), round(self.index / self.peak - ONE, 10)


def account_points(
    bookings: list[AccountBooking],
    market: dict[date, DailyTotals],
    rates: dict[str, dict[date, Decimal | None]],
    first: date,
    through: date,
    *,
    cash_account_tracked: bool = True,
) -> list[s.AccountPerformancePoint]:
    by_day: dict[date, list[AccountBooking]] = defaultdict(list)
    for booking in bookings:
        by_day[booking.settlement.day].append(booking)
    cash: dict[str, Decimal] = defaultdict(Decimal)
    capital: Decimal | None = ZERO if cash_account_tracked else None
    chain = ReturnChain()
    points = []
    day = first
    while day <= through:
        deposits: Decimal | None = ZERO
        withdrawals: Decimal | None = ZERO
        dividends: Decimal | None = ZERO
        for booking in by_day[day]:
            row = booking.settlement
            if row.kind == "SPLIT":
                continue
            assert row.cash is not None
            cash[row.currency] += row.cash
            if booking.external:
                gross = _in_eur(abs(booking.external), row.currency, day, rates)
                if booking.external > 0:
                    deposits = _add(deposits, gross)
                else:
                    withdrawals = _add(withdrawals, gross)
            if row.kind == "DIVIDEND":
                dividends = _add(dividends, _in_eur(row.cash, row.currency, day, rates))
        balance: Decimal | None = ZERO if cash_account_tracked else None
        for currency, amount in cash.items():
            balance = _add(balance, _in_eur(amount, currency, day, rates))
        capital = _add(_add(capital, deposits), -withdrawals if withdrawals is not None else None)
        nav = _add(balance, market[day].market if day in market else ZERO)
        ret, drawdown = chain.close(nav, deposits, withdrawals)
        points.append(
            s.AccountPerformancePoint(
                day=day,
                portfolio_value=round(nav, 2) if nav is not None else None,
                cash_balance=round(balance, 2) if balance is not None else None,
                net_contributed_capital=round(capital, 2) if capital is not None else None,
                net_gain=round(nav - capital, 2)
                if nav is not None and capital is not None
                else None,
                cumulative_return=ret,
                drawdown=drawdown,
                net_dividends=dividends,
            )
        )
        day += DAY
    return points


def _confirmed_positions(
    db: Session, portfolio_id: UUID, first: date, through: date, known: datetime
) -> tuple[date | None, dict[UUID, tuple[str, Decimal | None]]]:
    snapshot = db.scalar(
        select(HoldingSnapshot)
        .where(
            HoldingSnapshot.portfolio_id == portfolio_id,
            HoldingSnapshot.completeness == "COMPLETE",
            HoldingSnapshot.recorded_at <= known,
            HoldingSnapshot.effective_at.between(
                datetime.combine(first, time.min, UTC),
                min(known, datetime.combine(through, time.max, UTC)),
            ),
        )
        .order_by(HoldingSnapshot.effective_at.desc(), HoldingSnapshot.recorded_at.desc())
        .limit(1)
    )
    if snapshot is None:
        return None, {}
    rows = db.execute(
        select(Listing.id, Listing.ticker, HoldingPosition.quantity)
        .join(HoldingPosition, HoldingPosition.listing_id == Listing.id)
        .where(HoldingPosition.snapshot_id == snapshot.id)
    )
    return snapshot.effective_at.astimezone(UTC).date(), {
        lid: (ticker, quantity) for lid, ticker, quantity in rows
    }


def export_history(db: Session, portfolio_id: UUID, known: datetime) -> s.GainHistory | None:
    from portfolio_api.export_shadow_benchmark import export_shadow_history
    from portfolio_api.parqet_import import export_activities, latest_export

    receipt = latest_export(db, portfolio_id, known)
    if receipt is None:
        return None
    through = latest_closed_weekday(known)
    bookings: list[AccountBooking] = []
    activities = export_activities(db, receipt.id)
    cash_account_tracked = any(row.asset_type == "CASH" for row in activities)
    for row in activities:
        if row.booking_date > through:
            continue
        shares = row.shares or ZERO
        quantity = shares if row.kind == "BUY" else -shares if row.kind == "SELL" else ZERO
        external = (
            row.amount
            if row.kind == "DEPOSIT"
            else -row.amount
            if row.kind == "WITHDRAWAL"
            else ZERO
        )
        bookings.append(
            AccountBooking(
                Settlement(
                    row.booking_date, row.kind, row.currency, row.cash_effect, quantity, None
                ),
                (row.listing_id or row.identifier) if row.asset_type == "SECURITY" else None,
                external,
                row.effective_at,
            )
        )
    history = s.GainHistory(
        account_source="PARQET_EXPORT",
        account_export_through=receipt.through,
        securities_source="TRANSACTIONS",
        portfolio_id=portfolio_id,
        open_positions=0,
        closed_positions=0,
        provisional=[],
        excluded=[],
        points=[],
    )
    additions = _journal_additions(
        journal.native_additions(db, portfolio_id, receipt, known=known), through
    )
    bookings.extend(additions)
    first = min((b.settlement.day for b in bookings if b.settlement.kind != "SPLIT"), default=None)
    if first is None:
        return history
    if (through - first).days >= MAX_PERFORMANCE_DAYS:
        raise DomainError("Export history exceeds the supported date range", status=422)
    security_events: dict[UUID | str, list[Settlement]] = defaultdict(list)
    for b in bookings:
        if b.security is not None and b.settlement.kind != "SPLIT":
            security_events[b.security].append(b.settlement)
    for b in additions:
        if b.security in security_events and b.settlement.kind == "SPLIT":
            events = security_events[b.security]
            if b.settlement.day >= min(r.day for r in events):
                events.append(b.settlement)
    ids = {key for key in security_events if isinstance(key, UUID)}
    listings = _listing_identities(db, ids)
    start = min([ecb_session(first), *(closing_session(v.venue, first) for v in listings.values())])
    currencies = {v.currency for v in listings.values()} | {b.settlement.currency for b in bookings}
    actions = _splits(db, ids, known)
    price_actions = {lid: dict(actions.get(lid, {})) for lid in listings}
    for lid in listings:
        for settlement in security_events[lid]:
            if settlement.split is not None:
                corroboration = price_actions[lid].get(settlement.day)
                if corroboration is None or corroboration.ratio != settlement.split:
                    price_actions[lid][settlement.day] = Split(None, False)
    prices = _prices(db, listings, start, through, known, price_actions)
    rates = _rates(db, currencies, start, through, known)
    totals: dict[date, DailyTotals] = {}
    anchor, confirmed = _confirmed_positions(db, portfolio_id, first, through, known)
    mismatches = {
        ticker for lid, (ticker, qty) in confirmed.items() if lid not in listings and qty != ZERO
    }
    unmapped = []
    for key, events in security_events.items():
        listing = listings.get(key) if isinstance(key, UUID) else None
        if listing is None:
            unmapped.append(str(key))
        qty, at_anchor = _accumulate(
            totals,
            events,
            prices.get(listing.listing_id, {}) if listing else {},
            listing.currency if listing else "EUR",
            listing.venue if listing else "",
            rates,
            actions.get(listing.listing_id, {}) if listing else {},
            through,
            anchor,
        )
        expected = confirmed.get(listing.listing_id, ("", ZERO))[1] if listing else ZERO
        if qty is None or (anchor is not None and at_anchor != expected):
            mismatches.add(listing.ticker if listing else str(key))
        if qty is not None and qty > ZERO:
            history.open_positions += 1
        elif qty == ZERO:
            history.closed_positions += 1
    history.quantity_differences = sorted(mismatches)
    if unmapped:
        history.account_coverage_issues.append(
            "Missing historical listing mappings: " + ", ".join(sorted(unmapped))
        )
    settlement_days = {
        r.day for events in security_events.values() for r in events if r.kind != "SPLIT"
    }
    append_security_points(history, totals, settlement_days)
    history.account_points = account_points(
        bookings, totals, rates, first, through, cash_account_tracked=cash_account_tracked
    )
    if not cash_account_tracked:
        history.account_coverage_issues.append(
            "The export contains no cash-account activity to establish the cash history."
        )
    if any(p.portfolio_value is None for p in history.account_points):
        history.account_coverage_issues.append(
            "Some dates lack a complete valuation of all holdings and cash."
        )
    if history.account_points[-1].cumulative_return is None:
        history.account_coverage_issues.append(
            "Since-inception return needs complete valuations at external cash-flow boundaries."
        )
    if cash_account_tracked:
        history.shadow_benchmark = export_shadow_history(
            db, portfolio_id, bookings, actions, rates, first, through, known
        )
    return history
