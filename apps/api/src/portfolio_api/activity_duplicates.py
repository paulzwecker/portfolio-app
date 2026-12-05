"""Cross-check a proposed booking against effective transactions in this portfolio."""

from decimal import Decimal
from typing import TYPE_CHECKING, Literal, NamedTuple
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api import activity_captures as cap
from portfolio_api.domain.models import PortfolioActivityCapture
from portfolio_api.domain.services import DomainError

if TYPE_CHECKING:
    from portfolio_api.export_transaction_corrections import ExportBooking
    from portfolio_api.transaction_history import HistoricBooking, TransactionRead

DuplicateOrigin = Literal["ACCEPTED_LEDGER", "BROKER_HISTORY", "AMENDED_CAPTURE"]


class _Economics(NamedTuple):
    kind: str
    day: str
    listing: str | None
    currency: str | None
    cash: Decimal | None
    quantity: Decimal | None
    split_ratio: Decimal | None


def _identity(
    fields: dict[str, object], cash: Decimal | None, quantity: Decimal | None
) -> _Economics:
    # A split is a ratio, never a cash delta.
    ratio = Decimal(str(fields["amount"])) if fields["kind"] == "SPLIT" else None
    return _Economics(
        str(fields["kind"]),
        str(fields["booking_date"]),
        str(fields["listing_id"]) if fields.get("listing_id") is not None else None,
        str(fields["currency"]) if fields.get("currency") is not None else None,
        cash,
        quantity,
        ratio,
    )


def _row_identity(row: "TransactionRead") -> _Economics:
    fields = row.draft if isinstance(row.draft, dict) else row.draft.model_dump(mode="json")
    return _identity(fields, row.cash_effect, row.quantity_effect)


def _imported_trade_match(original: _Economics, proposed: _Economics) -> bool:
    # Older broker exports record net cash in the portfolio currency. Flag a matching share
    # movement for human review; no FX rate or cash equivalence is inferred.
    return (
        proposed.kind in ("BUY", "SELL")
        and proposed.kind == original.kind
        and proposed.quantity is not None
        and proposed.quantity == original.quantity
        and proposed.listing == original.listing
        and proposed.day == original.day
        and proposed.currency != original.currency
    )


def _same_reference(row: "TransactionRead", reference: str | None) -> bool:
    return (
        reference is not None
        and isinstance(row.draft, cap.Booking)
        and cap._reference_digest(row.draft) == reference
    )


def possible_duplicate(
    session: Session, portfolio_id: UUID, review: cap.CaptureReview
) -> tuple[UUID | None, DuplicateOrigin | None]:
    from portfolio_api.transaction_history import transactions

    identity = _identity(
        review.draft.model_dump(mode="json"), review.cash_effect, review.quantity_effect
    )
    reference = cap._reference_digest(review.draft)
    rows = [row for row in transactions(session, portfolio_id) if not row.source_superseded]
    if any(_same_reference(row, reference) for row in rows):
        # Original receipt references were already handled, including exact replay.
        raise DomainError(
            "This broker reference belongs to a corrected transaction. Open transaction history",
            status=409,
        )
    matches: dict[UUID, TransactionRead] = {}
    for row in rows:
        original = _row_identity(row)
        if original == identity or (
            row.source in ("IMPORTED", "PARQET_EXPORT")
            and _imported_trade_match(original, identity)
        ):
            matches[row.id] = row
    if not matches:
        return None, None
    match = matches[min(matches)]
    if len(matches) > 1:
        # Prefer the last approved receipt. A second save with an acknowledgement from before a
        # concurrently created matching booking must re-open the fresh match before proceeding.
        newest_capture = session.scalar(
            select(PortfolioActivityCapture.id)
            .where(
                PortfolioActivityCapture.portfolio_id == portfolio_id,
                PortfolioActivityCapture.id.in_(matches.keys()),
            )
            .order_by(
                PortfolioActivityCapture.approved_at.desc(), PortfolioActivityCapture.id.desc()
            )
            .limit(1)
        )
        if newest_capture is not None:
            match = matches[newest_capture]
    if match.source == "LEDGER":
        return match.id, "ACCEPTED_LEDGER"
    if match.source in ("IMPORTED", "PARQET_EXPORT"):
        return match.id, "BROKER_HISTORY"
    return match.id, "AMENDED_CAPTURE" if match.revision else None


def ensure_no_correction_duplicate(
    session: Session,
    portfolio_id: UUID,
    transaction_id: UUID,
    draft: "cap.ActivityDraft | HistoricBooking | ExportBooking",
    rows: list["TransactionRead"],
) -> None:
    from portfolio_api.transaction_history import _editable_row

    if isinstance(draft, cap.Booking):
        reference = cap._reference_digest(draft)
        if reference and session.scalar(
            select(PortfolioActivityCapture.id).where(
                PortfolioActivityCapture.portfolio_id == portfolio_id,
                PortfolioActivityCapture.id != transaction_id,
                PortfolioActivityCapture.reference_sha256 == reference,
            )
        ):
            raise DomainError(
                "This broker reference already belongs to another transaction", status=409
            )
    else:
        reference = None
    identity = _row_identity(_editable_row(portfolio_id, transaction_id, 0, draft, None))
    for row in rows:
        if row.id == transaction_id or row.source_superseded:
            continue
        if _same_reference(row, reference) or _row_identity(row) == identity:
            raise DomainError(
                "This correction matches another transaction. Review transaction history",
                status=409,
            )
