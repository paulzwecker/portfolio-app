"""Reconstruct EUR marks only inside a published, statement-certified settled ledger interval."""

from collections import defaultdict
from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal, localcontext
from itertools import groupby
from uuid import UUID

from sqlalchemy import DateTime, String, and_, column, or_, select, values
from sqlalchemy.orm import Session, aliased

from portfolio_api import portfolio_ledger_contracts as c
from portfolio_api import portfolio_ledger_publication as publication
from portfolio_api.domain import queries
from portfolio_api.domain.models import (
    FxObservation,
    HoldingSnapshot,
    MarketDataBatch,
    PortfolioLedgerPublication,
)
from portfolio_api.holdings_close_history import NEW_YORK, CloseQuotes
from portfolio_api.performance_inputs import DailyAccountMark
from portfolio_api.portfolio_ledger import booked_cash_delta, canonical_ledger_packet

MAX_PERFORMANCE_DAYS = 36_600


def _external_flow_rates(
    db: Session, requested: set[tuple[str, datetime]]
) -> dict[tuple[str, datetime], Decimal]:
    """Batch all point-in-time FX lookups, retaining corrections and ambiguous rate gaps."""
    rates = {key: Decimal(1) for key in requested if key[0] == "EUR"}
    foreign = [
        (
            ccy,
            at,
            datetime.combine(
                at.astimezone(UTC).date() - timedelta(days=queries.FRESH_DAYS), time.min, UTC
            ),
        )
        for ccy, at in requested
        if ccy != "EUR"
    ]
    if not foreign:
        return rates
    flows = (
        values(
            column("currency", String),
            column("at", DateTime(timezone=True)),
            column("oldest", DateTime(timezone=True)),
        )
        .data(foreign)
        .cte("flow_instants")
    )
    fx, batch = FxObservation, MarketDataBatch
    rev, rev_batch = aliased(FxObservation), aliased(MarketDataBatch)
    revised = (
        select(rev.id)
        .outerjoin(rev_batch, rev_batch.id == rev.batch_id)
        .where(
            rev.supersedes_observation_id == fx.id,
            rev.effective_at <= flows.c.at,
            rev.recorded_at <= flows.c.at,
            or_(rev.observed_at.is_(None), rev.observed_at <= flows.c.at),
            or_(rev.batch_id.is_(None), rev_batch.recorded_at <= flows.c.at),
        )
        .correlate(fx, flows)
        .exists()
    )
    candidates = db.execute(
        select(
            flows.c.currency,
            flows.c.at,
            fx.base_currency,
            fx.rate,
            fx.data_quality,
            fx.effective_at,
        )
        .select_from(flows)
        .join(
            fx,
            or_(
                and_(fx.base_currency == flows.c.currency, fx.quote_currency == "EUR"),
                and_(fx.quote_currency == flows.c.currency, fx.base_currency == "EUR"),
            ),
        )
        .outerjoin(batch, batch.id == fx.batch_id)
        .where(
            fx.effective_at.between(flows.c.oldest, flows.c.at),
            fx.recorded_at <= flows.c.at,
            or_(fx.observed_at.is_(None), fx.observed_at <= flows.c.at),
            or_(fx.batch_id.is_(None), batch.recorded_at <= flows.c.at),
            ~revised,
        )
        .order_by(flows.c.currency, flows.c.at, fx.effective_at.desc())
    )
    with localcontext() as precision:
        precision.prec = 80
        for key, observations in groupby(candidates, lambda row: (row.currency, row.at)):
            # An invalid or conflicting current vintage blocks this boundary. Do not silently
            # select an older PASS rate, or choose from contradictory independent observations.
            _, newest = next(groupby(observations, lambda row: row.effective_at))
            current = list(newest)
            if all(row.data_quality == "PASS" for row in current):
                equivalent = {
                    row.rate if row.base_currency == key[0] else Decimal(1) / row.rate
                    for row in current
                }
                if len(equivalent) == 1:
                    rates[key] = equivalent.pop()
    return rates


def _value(
    quantities: Mapping[UUID, Decimal],
    cash: Mapping[str, Decimal],
    currencies: Mapping[UUID, str],
    quote: CloseQuotes | None,
) -> Decimal | None:
    rates = quote.rates if quote else {"EUR": Decimal(1)}
    total = Decimal(0)
    for listing, quantity in quantities.items():
        if quantity:
            if not quote or listing not in quote.prices or currencies[listing] not in rates:
                return None
            total += quantity * quote.prices[listing] * rates[currencies[listing]]
    for currency, balance in cash.items():
        if balance:
            if currency not in rates:
                return None
            total += balance * rates[currency]
    return round(total, 2)


def _reconstruct(
    candidate: c.LedgerCandidateRead,
    opening_at: datetime,
    quotes: Mapping[date, CloseQuotes],
    flow_rate: Callable[[str, datetime], Decimal | None],
) -> list[DailyAccountMark]:
    packet = candidate.packet
    currencies = {v.listing_id: v.currency for v in candidate.preview.consumed_listings}
    quantities: dict[UUID, Decimal] = defaultdict(Decimal)
    cash: dict[str, Decimal] = defaultdict(Decimal)
    for account in packet.accounts:
        for position in account.positions:
            quantities[position.listing_id] += position.quantity
        for balance in account.cash:
            cash[balance.currency] += balance.balance
    # Economic dates follow the same UTC convention as other account marks. Trades
    # enter on their evidenced settlement booking. Internal transfers net to zero.
    bookings = defaultdict(list)
    for item in sorted(packet.activity, key=lambda a: (a.effective_at, a.sequence)):
        bookings[item.effective_at.astimezone(UTC).date()].append(item)
    first, last = opening_at.astimezone(UTC).date(), packet.as_of.astimezone(UTC).date()
    result = []
    day = first
    with localcontext() as precision:
        precision.prec = 80
        while day <= last:
            flow: Decimal | None = Decimal(0)
            for item in bookings[day]:
                if isinstance(item, (c.LedgerCashTransfer, c.LedgerSecurityTransfer)):
                    continue
                amount = booked_cash_delta(item)
                cash[item.currency] += amount
                if isinstance(item, c.LedgerTrade):
                    quantities[item.listing_id] += (
                        item.quantity if item.kind == "BUY" else -item.quantity
                    )
                if item.kind in ("DEPOSIT", "WITHDRAWAL") and flow is not None:
                    rate = flow_rate(item.currency, item.effective_at)
                    flow = None if rate is None else flow + amount * rate
            close_at = datetime.combine(day, time(16), NEW_YORK)
            nav = None
            # A change after the close cannot be valued using a price from before that change.
            # The opening/closing statement must also cover the pricing instant for this date.
            if opening_at <= close_at <= packet.as_of and all(
                item.effective_at <= close_at for item in bookings[day]
            ):
                nav = _value(quantities, cash, currencies, quotes.get(day))
            result.append(
                DailyAccountMark(
                    day=day,
                    closing_nav=nav,
                    net_external_flow=round(flow, 2) if flow is not None else None,
                )
            )
            day += timedelta(days=1)
    return result


def ledger_marks(
    db: Session,
    portfolio_id: UUID,
    snapshots: Mapping[UUID, HoldingSnapshot],
    quotes: Mapping[date, CloseQuotes],
) -> list[DailyAccountMark]:
    if not snapshots:
        return []
    latest = db.scalar(
        select(PortfolioLedgerPublication)
        .where(PortfolioLedgerPublication.portfolio_id == portfolio_id)
        .order_by(PortfolioLedgerPublication.sequence.desc())
        .limit(1)
    )
    if latest is None:
        return []
    row = latest
    if row.command_data.get("statement_activity_complete") is not True:
        previous = db.scalar(
            select(PortfolioLedgerPublication)
            .where(
                PortfolioLedgerPublication.portfolio_id == portfolio_id,
                PortfolioLedgerPublication.sequence < row.sequence,
                PortfolioLedgerPublication.command_data["statement_activity_complete"]
                .as_boolean()
                .is_(True),
            )
            .order_by(PortfolioLedgerPublication.sequence.desc())
            .limit(1)
        )
        if previous is None:
            return []
        row = previous
    receipt, candidate = publication.verified_publication(db, row)
    if row.id != latest.id:
        # Keep a previously certified prefix only if the active replacement agrees on
        # its entire opening and booking history. A changed receipt invalidates the prefix.
        _, current = publication.verified_publication(db, latest)
        prior_packet = canonical_ledger_packet(candidate.packet)
        prefix = current.packet.model_copy(
            update={
                "activity": [
                    a for a in current.packet.activity if a.effective_at <= candidate.as_of
                ]
            }
        )
        current_packet = canonical_ledger_packet(prefix)
        if any(
            prior_packet[k] != current_packet[k]
            for k in ("anchor_snapshot_id", "anchor_sha256", "accounts", "activity")
        ):
            return []
    opening, ending = snapshots.get(row.anchor_snapshot_id), snapshots.get(row.holding_snapshot_id)
    if (
        opening is None
        or ending is None
        or receipt.command.statement_activity_complete is not True
        or candidate.packet.ending_statement is None
        or candidate.preview.status != "ENDING_RECONCILED"
        or candidate.preview.ending_status != "MATCH"
        or candidate.preview.issues
        or (candidate.as_of.date() - opening.effective_at.date()).days >= MAX_PERFORMANCE_DAYS
    ):
        return []
    rates = _external_flow_rates(
        db,
        {
            (item.currency, item.effective_at)
            for item in candidate.packet.activity
            if isinstance(item, c.LedgerCashActivity) and item.kind in ("DEPOSIT", "WITHDRAWAL")
        },
    )
    return _reconstruct(
        candidate, opening.effective_at, quotes, lambda ccy, at: rates.get((ccy, at))
    )


def join_marks(
    published: list[DailyAccountMark], statement: list[DailyAccountMark]
) -> tuple[list[DailyAccountMark], list[DailyAccountMark]]:
    """Extend an existing return chain only across a reconciled overlapping NAV."""
    if not published:
        first = next(
            (i for i, p in enumerate(statement) if p.closing_nav is not None), len(statement)
        )
        return statement[first:], statement[:first]
    boundary = published[-1]
    overlap = {p.day: p for p in statement}
    matching = overlap.get(boundary.day)
    later = [p for p in statement if p.day > boundary.day]
    if (
        matching is None
        or boundary.closing_nav is None
        or matching.closing_nav != boundary.closing_nav
    ):
        return published, later
    for p in published:
        other = overlap.get(p.day)
        if other is None:
            continue
        if (
            p.closing_nav is not None
            and other.closing_nav is not None
            and p.closing_nav != other.closing_nav
        ):
            return published, later
        if (
            other.day != statement[0].day
            and p.net_external_flow is not None
            and other.net_external_flow is not None
            and p.net_external_flow != other.net_external_flow
        ):
            return published, later
    return published + later, []
