"""Read-only account balances projected from a confirmed snapshot and the effective journal."""

from datetime import date, datetime
from decimal import Decimal, localcontext
from uuid import UUID

from sqlalchemy.orm import Session

from portfolio_api import activity_captures as captures
from portfolio_api import transaction_history as journal
from portfolio_api.domain import schemas as s


def projected_balances(
    session: Session, snapshot: s.SnapshotRead, cutoff: datetime
) -> tuple[dict[UUID, Decimal | None], dict[str, Decimal | None], int, list[s.ValuationGap]]:
    positions = {row.listing_id: row.quantity for row in snapshot.positions}
    cash = {row.currency: row.balance for row in snapshot.cash_positions}
    count = 0
    gaps: list[s.ValuationGap] = []
    if snapshot.completeness != "COMPLETE":
        return positions, cash, count, gaps
    anchor = snapshot.effective_at
    # Export EUR amounts are reporting values. Project native cash only from an
    # approved settlement or accepted ledger leg; both share the same booking UUID.
    events = []
    for row in journal.native_transactions(
        session, snapshot.portfolio_id, cutoff, balances_since=anchor.date()
    ):
        at = None
        if row.source_superseded:
            continue
        draft = row.draft
        if isinstance(draft, journal.HistoricBooking) and draft.kind != "SPLIT":
            continue
        if isinstance(draft, dict):
            day = date.fromisoformat(str(draft["booking_date"]))
            if row.source == "LEDGER":
                at = datetime.fromisoformat(str(draft["effective_at"]))
            kind = str(draft["kind"])
            currency = str(draft.get("currency", ""))
        else:
            day, kind, currency = draft.booking_date, draft.kind, draft.currency
        same_day_posted = (
            isinstance(draft, captures.Booking) and draft.balance_snapshot_id == snapshot.id
        )
        after = (
            at > anchor
            if at is not None
            else (day > anchor.date() or (day == anchor.date() and same_day_posted))
        )
        if not after or day > cutoff.date() or (at is not None and at > cutoff):
            continue
        events.append((day, row, kind, currency))
    with localcontext() as ctx:
        ctx.prec = 80
        for day, row, kind, currency in sorted(events, key=lambda item: item[0]):
            if row.cash_effect:
                balance = cash.get(currency, Decimal(0))
                cash[currency] = balance + row.cash_effect if balance is not None else None
            if row.quantity_effect or kind == "SPLIT":
                if row.listing is None:
                    gaps.append(
                        s.ValuationGap(identity=str(row.id), reason="UNMAPPED_BOOKED_SECURITY")
                    )
                else:
                    ident = row.listing.listing_id
                    qty = positions.get(ident, Decimal(0))
                    if qty is not None:
                        if isinstance(row.draft, journal.HistoricBooking) and kind == "SPLIT":
                            if any(
                                d == day
                                and r.listing
                                and r.listing.listing_id == ident
                                and r.quantity_effect
                                for d, r, _, _ in events
                            ):
                                qty = None
                            else:
                                qty *= row.draft.amount
                        elif row.quantity_effect:
                            qty += row.quantity_effect
                        if qty == 0:
                            positions.pop(ident, None)
                        else:
                            positions[ident] = qty
            if row.cash_effect or row.quantity_effect or kind == "SPLIT":
                count += 1
    # The portfolio models long positions. Keep the settlement cash observable
    # when signed trade quantities conflict with the latest known inventory.
    for ident, quantity in positions.items():
        if quantity is not None and quantity < 0:
            positions[ident] = None
    return positions, cash, count, gaps
