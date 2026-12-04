"""Read-time EUR securities performance from the effective journal and retained market facts."""

from bisect import bisect_right
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from itertools import groupby
from math import prod
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, load_only

from portfolio_api import transaction_history as journal
from portfolio_api.domain import queries
from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import (
    CorporateAction,
    FxObservation,
    MarketDataBatch,
    PriceObservation,
)
from portfolio_api.holdings_close_dates import latest_closed_weekday
from portfolio_api.holdings_close_history import selected_close
from portfolio_api.ledger_account_performance import MAX_PERFORMANCE_DAYS
from portfolio_api.performance_sessions import closing_session, ecb_session
from portfolio_api.portfolio_ledger_contracts import LedgerListingRead

ZERO = Decimal(0)
ONE = Decimal(1)
DAY = timedelta(days=1)


@dataclass(frozen=True)
class Settlement:
    day: date
    kind: str
    currency: str
    cash: Decimal | None
    quantity: Decimal
    split: Decimal | None


@dataclass(frozen=True)
class Split:
    ratio: Decimal | None
    verified: bool
    batches: frozenset[UUID] = frozenset()


def _settlements(
    rows: Sequence[journal.TransactionRead], through: date
) -> tuple[dict[UUID, LedgerListingRead], dict[UUID, list[Settlement]]]:
    listings: dict[UUID, LedgerListingRead] = {}
    events: dict[UUID, list[Settlement]] = defaultdict(list)
    for row in rows:
        if row.source_superseded or row.listing is None:
            continue
        draft = row.draft
        if isinstance(draft, dict):
            kind = str(draft["kind"])
            if kind not in {"BUY", "SELL", "DIVIDEND"}:
                continue
            day = date.fromisoformat(str(draft["booking_date"]))
            currency = str(draft["currency"])
        else:
            day, kind, currency = draft.booking_date, draft.kind, draft.currency
        if day > through or kind not in {"BUY", "SELL", "DIVIDEND", "SPLIT"}:
            continue
        split = (
            draft.amount if isinstance(draft, journal.HistoricBooking) and kind == "SPLIT" else None
        )
        listing = row.listing
        listings[listing.listing_id] = listing
        events[listing.listing_id].append(
            Settlement(day, kind, currency, row.cash_effect, row.quantity_effect or ZERO, split)
        )
    return listings, events


def _splits(db: Session, ids: set[UUID], known: datetime) -> dict[UUID, dict[date, Split]]:
    actions: dict[UUID, dict[date, Split]] = defaultdict(dict)
    for a in db.scalars(
        select(CorporateAction)
        .join(MarketDataBatch, MarketDataBatch.id == CorporateAction.batch_id)
        .where(
            CorporateAction.listing_id.in_(ids),
            CorporateAction.action_type.in_(("SPLIT", "STOCK_SPLIT", "REVERSE_SPLIT")),
            CorporateAction.effective_date <= known,
            or_(CorporateAction.observed_at.is_(None), CorporateAction.observed_at <= known),
            MarketDataBatch.recorded_at <= known,
            MarketDataBatch.source_kind == "PROVIDER_RESPONSE",
            MarketDataBatch.provider_id == CorporateAction.provider,
        )
    ):
        day = a.effective_date.astimezone(UTC).date()
        ratio = (
            a.ratio_after / a.ratio_before
            if a.ratio_after and a.ratio_after > 0 and a.ratio_before and a.ratio_before > 0
            else None
        )
        prior = actions[a.listing_id].get(day)
        actions[a.listing_id][day] = Split(
            ratio if prior is None or prior.ratio == ratio else None,
            a.verified or (prior is not None and prior.verified),
            (prior.batches if prior else frozenset()) | {a.batch_id},
        )
    return actions


def _prices(
    db: Session,
    listings: dict[UUID, LedgerListingRead],
    start: date,
    through: date,
    known: datetime,
    actions: dict[UUID, dict[date, Split]],
) -> dict[UUID, dict[date, Decimal]]:
    p = PriceObservation
    b = MarketDataBatch
    rows = db.execute(
        select(p, b.provider_id, b.source_kind, b.source_as_of)
        .options(
            load_only(
                p.listing_id,
                p.batch_id,
                p.market_date,
                p.provider,
                p.provider_symbol,
                p.recorded_at,
                p.observed_at,
                p.data_quality,
                p.currency,
                p.adjustment_basis,
                p.price_kind,
                p.provider_close,
                p.source_price_multiplier,
                p.split_adjusted_close,
                p.supersedes_observation_id,
            )
        )
        .outerjoin(b, b.id == p.batch_id)
        .where(
            p.listing_id.in_(listings),
            p.price_kind == "DAILY_CLOSE",
            p.market_date.between(
                datetime.combine(start, time.min, UTC), datetime.combine(through, time.max, UTC)
            ),
            p.recorded_at <= known,
            or_(p.observed_at.is_(None), p.observed_at <= known),
            or_(p.batch_id.is_(None), b.recorded_at <= known),
        )
        .order_by(
            p.listing_id,
            func.date(func.timezone("UTC", p.market_date)),
            *queries._price_ordering(),
            p.id,
        )
        .execution_options(yield_per=1000)
    )
    prices: dict[UUID, dict[date, Decimal]] = defaultdict(dict)
    for (lid, day), group in groupby(
        rows, lambda r: (r[0].listing_id, r[0].market_date.astimezone(UTC).date())
    ):
        records = list(group)
        chosen = selected_close([r[0] for r in records], listings[lid].currency, known)
        if chosen is None:
            continue
        mark, value = chosen
        _, provider, source, as_of = next(r for r in records if r[0].id == mark.id)
        if source != "PROVIDER_RESPONSE" or provider != mark.provider or value <= 0:
            continue
        # The journal holds shares in the units of the trade date. Undo only
        # splits already reflected in this particular observation's adjusted close.
        if mark.split_adjusted_close is not None:
            basis = as_of or mark.observed_at
            basis_day = (basis or mark.recorded_at).astimezone(UTC).date()
            later = [a for d, a in actions.get(lid, {}).items() if day < d <= basis_day]
            if any(
                a.ratio is None or (basis is None and mark.batch_id not in a.batches) for a in later
            ):
                continue
            value *= prod((a.ratio for a in later if a.ratio is not None), start=ONE)
        prices[lid][day] = value
    return prices


def _rates(
    db: Session, currencies: set[str], start: date, through: date, known: datetime
) -> dict[str, dict[date, Decimal | None]]:
    f, b = FxObservation, MarketDataBatch
    rows = db.execute(
        select(f, b.provider_id, b.source_kind)
        .outerjoin(b, b.id == f.batch_id)
        .where(
            f.provider == "ECB_REFERENCE",
            f.base_currency.in_(currencies - {"EUR"}),
            f.quote_currency == "EUR",
            f.effective_at.between(
                datetime.combine(start, time.min, UTC), datetime.combine(through, time.max, UTC)
            ),
            f.recorded_at <= known,
            or_(f.observed_at.is_(None), f.observed_at <= known),
            or_(f.batch_id.is_(None), b.recorded_at <= known),
        )
        .order_by(f.base_currency, f.effective_at)
    )
    rates: dict[str, dict[date, Decimal | None]] = defaultdict(dict)
    for (currency, day), group in groupby(
        rows, lambda r: (r[0].base_currency, r[0].effective_at.astimezone(UTC).date())
    ):
        records = list(group)
        superseded = {f.supersedes_observation_id for f, _, _ in records}
        values = {
            obs.rate
            if provider == obs.provider
            and source == "PROVIDER_RESPONSE"
            and obs.data_quality == "PASS"
            and obs.rate > 0
            else None
            for obs, provider, source in records
            if obs.id not in superseded
        }
        rates[currency][day] = values.pop() if len(values) == 1 else None
    return rates


def _rate(rates: dict[str, dict[date, Decimal | None]], currency: str, day: date) -> Decimal | None:
    if currency == "EUR":
        return ONE
    return rates.get(currency, {}).get(ecb_session(day))


@dataclass
class DailyTotals:
    market: Decimal | None = ZERO
    net_cash: Decimal | None = ZERO
    purchases: Decimal | None = ZERO
    dividends: Decimal | None = ZERO


def _add(a: Decimal | None, b: Decimal | None) -> Decimal | None:
    return a + b if a is not None and b is not None else None


def _accumulate(
    totals: dict[date, DailyTotals],
    bookings: list[Settlement],
    closes: dict[date, Decimal],
    currency: str,
    venue: str,
    rates: dict[str, dict[date, Decimal | None]],
    splits: dict[date, Split],
    through: date,
    anchor: date | None,
) -> tuple[Decimal | None, Decimal | None]:
    close_days = sorted(closes)
    by_day: dict[date, list[Settlement]] = defaultdict(list)
    for booking in bookings:
        by_day[booking.day].append(booking)
    split_days = set(splits) | {r.day for r in bookings if r.split is not None}
    day = min(by_day)
    # A dividend, sale or broker split before the first purchase implies an
    # unknown opening position. A later purchase cannot establish its basis.
    quantity: Decimal | None = ZERO if any(r.kind == "BUY" for r in by_day[day]) else None
    cash: Decimal | None = ZERO
    purchases: Decimal | None = ZERO
    at_anchor: Decimal | None = ZERO
    while day <= through:
        rows = by_day.get(day, [])
        ratios = [r.split for r in rows if r.kind == "SPLIT"]
        action = splits.get(day)
        if quantity and (action or ratios):
            ratio = ratios[0] if len(ratios) == 1 else None
            if not ratios and action and action.verified:
                ratio = action.ratio
            quantity = quantity * ratio if ratio and (not action or ratio == action.ratio) else None
        dividends: Decimal | None = ZERO
        for r in rows:
            if r.kind == "SPLIT":
                continue
            quantity = _add(quantity, r.quantity)
            fx = _rate(rates, r.currency, day)
            amount = r.cash * fx if r.cash is not None and fx is not None else None
            cash = _add(cash, amount)
            if r.kind == "DIVIDEND":
                dividends = _add(dividends, amount)
            if r.kind == "BUY":
                purchases = _add(purchases, -amount if amount is not None else None)
        if quantity is not None and quantity < 0:
            quantity = None
        if day == anchor:
            at_anchor = quantity
        market: Decimal | None = ZERO
        if quantity != ZERO:
            session = closing_session(venue, day)
            price = closes.get(session)
            if session < day and (
                bisect_right(close_days, session) != bisect_right(close_days, day)
                or any(session < d <= day for d in split_days)
            ):
                # A bar on a reported closure, or a change of share basis,
                # makes the previous session price unsafe to carry forward.
                price = None
            fx = _rate(rates, currency, day)
            market = (
                quantity * price * fx
                if quantity is not None and price is not None and fx is not None
                else None
            )
        total = totals.setdefault(day, DailyTotals())
        total.dividends = _add(total.dividends, dividends)
        total.market = _add(total.market, market)
        total.net_cash = _add(total.net_cash, cash)
        total.purchases = _add(total.purchases, purchases)
        day += DAY
    return quantity, at_anchor


def transaction_securities(
    db: Session,
    portfolio_id: UUID,
    known: datetime,
    rows: Sequence[journal.TransactionRead],
    provisional: list[str],
    anchor: date | None,
    confirmed: dict[UUID, tuple[str, Decimal | None]],
) -> s.GainHistory | None:
    through = latest_closed_weekday(known)
    listings, events = _settlements(rows, through)
    if not events:
        return None
    first = min(r.day for bookings in events.values() for r in bookings)
    if (through - first).days >= MAX_PERFORMANCE_DAYS:
        from portfolio_api.domain.services import DomainError

        raise DomainError(
            "Recorded securities history exceeds the supported date range", status=422
        )
    start = min(ecb_session(first), *(closing_session(v.venue, first) for v in listings.values()))
    currencies = {listing.currency for listing in listings.values()} | {
        r.currency for bookings in events.values() for r in bookings
    }
    actions = _splits(db, set(listings), known)
    # A broker split establishes the quantity change. Adjusted historical prices
    # also need compatible provider evidence for their observation's share basis.
    price_actions = {lid: dict(actions.get(lid, {})) for lid in listings}
    for lid, bookings in events.items():
        for booking in bookings:
            if booking.split is not None:
                action = price_actions[lid].get(booking.day)
                if action is None or action.ratio != booking.split:
                    price_actions[lid][booking.day] = Split(None, False)
    prices = _prices(db, listings, start, through, known, price_actions)
    rates = _rates(db, currencies, start, through, known)
    totals: dict[date, DailyTotals] = {}
    open_count = closed_count = 0
    mismatches = {
        ticker for lid, (ticker, qty) in confirmed.items() if lid not in listings and qty != ZERO
    }
    for lid, listing in listings.items():
        quantity, at_anchor = _accumulate(
            totals,
            events[lid],
            prices.get(lid, {}),
            listing.currency,
            listing.venue,
            rates,
            actions.get(lid, {}),
            through,
            anchor,
        )
        if quantity is None or (
            anchor is not None and at_anchor != confirmed.get(lid, ("", ZERO))[1]
        ):
            mismatches.add(listing.ticker)
        if quantity is not None and quantity > 0:
            open_count += 1
        elif quantity == 0:
            closed_count += 1
    tickers = {listing.ticker for listing in listings.values()}
    history = s.GainHistory(
        portfolio_id=portfolio_id,
        open_positions=open_count,
        closed_positions=closed_count,
        securities_source="TRANSACTIONS",
        quantity_differences=sorted(mismatches),
        provisional=sorted(set(provisional) & tickers),
        excluded=[],
        points=[],
    )
    settlement_days = {r.day for bookings in events.values() for r in bookings if r.kind != "SPLIT"}
    append_security_points(history, totals, settlement_days)
    return history


def append_security_points(
    history: s.GainHistory, totals: dict[date, DailyTotals], settlement_days: set[date]
) -> None:
    from portfolio_api.portfolio_performance import SecurityCapitalMark, apply_security_marks

    marks = []
    peak = ZERO
    for day, t in sorted(totals.items()):
        gain = _add(t.market, t.net_cash)
        point = s.GainPoint(day=day, gain=round(gain, 2) if gain is not None else None)
        point.net_dividends = round(t.dividends, 2) if t.dividends is not None else None
        if point.gain is not None:
            peak = max(peak, point.gain)
            point.gain_drawdown = point.gain - peak
        history.points.append(point)
        marks.append(
            SecurityCapitalMark(
                day=day,
                covered_market_value=round(t.market, 2) if t.market is not None else None,
                cumulative_purchases=round(t.purchases, 2) if t.purchases is not None else None,
            )
        )
    apply_security_marks(history, marks, settlement_days=settlement_days)
