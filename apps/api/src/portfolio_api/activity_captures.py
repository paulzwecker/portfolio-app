"""Private, explicitly approved broker booking receipts. Balances have separate ownership."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, localcontext
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import StringConstraints, TypeAdapter, ValidationError, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api import portfolio_ledger as ledger
from portfolio_api import portfolio_ledger_contracts as c
from portfolio_api.domain import services
from portfolio_api.domain.models import Listing, PortfolioActivityCapture, Security
from portfolio_api.domain.schemas import Contract, Currency, FixedDecimal, Quantity
from portfolio_api.portfolio_ledger_contracts import Digest, LedgerListingRead, PositiveQuantity

Label = Annotated[
    str, StringConstraints(min_length=1, max_length=120, pattern=r"^[^\x00-\x1f\x7f]+$")
]


class Booking(Contract):
    source_sha256: Digest
    account_label: Label
    broker_reference: Label | None = None
    booking_date: date
    currency: Currency


class CashBooking(Booking):
    kind: Literal["DEPOSIT", "WITHDRAWAL", "FEE", "TAX"]
    amount: PositiveQuantity


class SecurityBooking(Booking):
    listing_id: UUID
    gross_cash: PositiveQuantity
    fees: Quantity
    taxes: Quantity


class DividendBooking(SecurityBooking):
    kind: Literal["DIVIDEND"]

    @model_validator(mode="after")
    def net_receipt(self) -> Self:
        with localcontext() as ctx:
            ctx.prec = 80
            if self.fees + self.taxes > self.gross_cash:
                raise ValueError("Dividend charges exceed the gross receipt")
        return self


class NetDividendBooking(Booking):
    kind: Literal["DIVIDEND"]
    listing_id: UUID
    net_cash: Quantity


class TradeBooking(SecurityBooking):
    kind: Literal["BUY", "SELL"]
    quantity: PositiveQuantity
    trade_date: date | None = None
    settlement_date: date | None = None

    @model_validator(mode="after")
    def settled_dates(self) -> Self:
        if self.settlement_date and self.settlement_date > self.booking_date:
            raise ValueError("Settlement follows the settled booking date")
        if self.trade_date and self.trade_date > (self.settlement_date or self.booking_date):
            raise ValueError("Trade date follows settlement or booking")
        return self


ActivityDraft = CashBooking | DividendBooking | NetDividendBooking | TradeBooking


_DRAFT: TypeAdapter[ActivityDraft] = TypeAdapter(ActivityDraft)


class CaptureReview(Contract):
    draft: ActivityDraft
    review_sha256: Digest
    cash_effect: FixedDecimal
    quantity_effect: FixedDecimal | None
    listing: LedgerListingRead | None


class CapturePreview(CaptureReview):
    existing_id: UUID | None
    possible_duplicate_id: UUID | None


class CaptureApproval(Contract):
    draft: ActivityDraft
    expected_review_sha256: Digest
    acknowledged_duplicate_id: UUID | None = None


class CaptureReceipt(CaptureReview):
    id: UUID
    portfolio_id: UUID
    approved_at: datetime


class CaptureHistory(Contract):
    items: list[CaptureReceipt]
    has_more: bool


def _canonical(draft: ActivityDraft) -> dict[str, object]:
    result = draft.model_dump(mode="json")
    # Equivalent printed precision does not distinguish two broker bookings.
    for field, value in draft:
        if isinstance(value, Decimal):
            fixed = format(value, "f")
            if "." in fixed:
                fixed = fixed.rstrip("0").rstrip(".")
            result[field] = fixed if value else "0"
    return result


def _normalized_label(value: str) -> str:
    return " ".join(value.casefold().split())


def _booking_digest(draft: ActivityDraft) -> str:
    fields = _canonical(draft)
    for key in ("source_sha256", "broker_reference", "trade_date", "settlement_date"):
        fields.pop(key, None)
    if isinstance(draft, (DividendBooking, NetDividendBooking)):
        with localcontext() as ctx:
            ctx.prec = 80
            net = (
                draft.net_cash
                if isinstance(draft, NetDividendBooking)
                else draft.gross_cash - draft.fees - draft.taxes
            )
            for key in ("gross_cash", "fees", "taxes"):
                fields.pop(key, None)
            fields["net_cash"] = format(net.normalize(), "f") if net else "0"
    fields["account_label"] = _normalized_label(draft.account_label)
    return ledger._digest(fields)


def _reference_digest(draft: ActivityDraft) -> str | None:
    if draft.broker_reference is None:
        return None
    return ledger._digest(
        [_normalized_label(draft.account_label), _normalized_label(draft.broker_reference)]
    )


def _review(
    portfolio_id: UUID, draft: ActivityDraft, listing: LedgerListingRead | None
) -> CaptureReview:
    with localcontext() as ctx:
        ctx.prec = 80
        quantity = None
        if isinstance(draft, CashBooking):
            cash = draft.amount if draft.kind == "DEPOSIT" else -draft.amount
        elif isinstance(draft, NetDividendBooking):
            cash = draft.net_cash
        else:
            gross = -draft.gross_cash if draft.kind == "BUY" else draft.gross_cash
            cash = gross - draft.fees - draft.taxes
            if isinstance(draft, TradeBooking):
                quantity = draft.quantity if draft.kind == "BUY" else -draft.quantity
        digest = ledger._digest(
            {
                "version": "broker-booking-v1",
                "portfolio_id": str(portfolio_id),
                "draft": _canonical(draft),
                "listing": listing.model_dump(mode="json") if listing else None,
            }
        )
        return CaptureReview(
            draft=draft,
            review_sha256=digest,
            cash_effect=cash,
            quantity_effect=quantity,
            listing=listing,
        )


def _receipt(row: PortfolioActivityCapture) -> CaptureReceipt:
    try:
        draft = _DRAFT.validate_python(row.draft)
        listing = LedgerListingRead.model_validate(row.listing) if row.listing else None
    except ValidationError:
        raise services.DomainError(
            "Stored booking receipt failed integrity validation", status=409
        ) from None
    review = _review(row.portfolio_id, draft, listing)
    if (
        row.review_sha256 != review.review_sha256
        or row.source_sha256 != draft.source_sha256
        or row.booking_sha256 != _booking_digest(draft)
        or row.reference_sha256 != _reference_digest(draft)
        or row.listing_id != (listing.listing_id if listing else None)
    ):
        raise services.DomainError("Stored booking receipt failed integrity validation", status=409)
    return CaptureReceipt(
        **review.model_dump(), id=row.id, portfolio_id=row.portfolio_id, approved_at=row.approved_at
    )


def preview_capture(
    session: Session, portfolio_id: UUID, draft: ActivityDraft, *, lock: bool = False
) -> CapturePreview:
    services.portfolio(session, portfolio_id, lock=lock)
    base = select(PortfolioActivityCapture).where(
        PortfolioActivityCapture.portfolio_id == portfolio_id
    )
    exact = session.scalar(
        base.where(PortfolioActivityCapture.source_sha256 == draft.source_sha256)
    )
    if exact:
        receipt = _receipt(exact)
        if _canonical(draft) != _canonical(receipt.draft):
            raise services.DomainError(
                "This screenshot already has a different approved booking", status=409
            )
        return CapturePreview(
            **receipt.model_dump(include=set(CaptureReview.model_fields)),
            existing_id=receipt.id,
            possible_duplicate_id=None,
        )

    if draft.booking_date > datetime.now(timezone(timedelta(hours=14))).date():
        raise services.DomainError("A future booking cannot be confirmed as settled", status=422)
    listing = None
    if isinstance(draft, (SecurityBooking, NetDividendBooking)):
        if lock:
            # Keep the reviewed security, listing and settlement currency stable through commit.
            session.execute(
                select(Listing.id, Security.id)
                .join(Security, Listing.security_id == Security.id)
                .where(Listing.id == draft.listing_id)
                .with_for_update(read=True)
            ).all()
        listing = ledger._listing_identities(session, {draft.listing_id})[draft.listing_id]
        if isinstance(draft, TradeBooking) and draft.currency != listing.currency:
            raise services.DomainError(
                "Trade amounts must be in the exact listing currency", status=422
            )
    review = _review(portfolio_id, draft, listing)
    booking_key = _booking_digest(draft)
    reference = _reference_digest(draft)
    same_reference = (
        session.scalar(base.where(PortfolioActivityCapture.reference_sha256 == reference))
        if reference
        else None
    )
    if same_reference:
        original = _receipt(same_reference)
        reviewed = _canonical(draft)
        stored = _canonical(original.draft)
        for key in ("account_label", "source_sha256", "broker_reference"):
            reviewed.pop(key)
            stored.pop(key)
        if reviewed != stored:
            raise services.DomainError(
                "This broker reference already has a different approved booking", status=409
            )
    similar_id = None
    if same_reference is None:
        similar = session.scalar(
            base.where(PortfolioActivityCapture.booking_sha256 == booking_key)
            .order_by(
                PortfolioActivityCapture.approved_at.desc(), PortfolioActivityCapture.id.desc()
            )
            .limit(1)
        )
        similar_id = similar.id if similar else None
    return CapturePreview(
        **review.model_dump(),
        existing_id=same_reference.id if same_reference else None,
        possible_duplicate_id=similar_id,
    )


def approve_capture(session: Session, portfolio_id: UUID, value: CaptureApproval) -> CaptureReceipt:
    preview = preview_capture(session, portfolio_id, value.draft, lock=True)
    if preview.review_sha256 != value.expected_review_sha256:
        raise services.DomainError(
            "Booking or listing details changed. Review the current preview", status=409
        )
    if preview.existing_id:
        row = session.get(PortfolioActivityCapture, preview.existing_id)
        assert row is not None
        if row.source_sha256 != value.draft.source_sha256:
            raise services.DomainError(
                "This broker booking already has a receipt. Open the original import", status=409
            )
        return _receipt(row)
    if value.acknowledged_duplicate_id != preview.possible_duplicate_id:
        raise services.DomainError(
            "Review the matching booking before approving this import", status=409
        )
    draft = value.draft
    row = PortfolioActivityCapture(
        portfolio_id=portfolio_id,
        listing_id=preview.listing.listing_id if preview.listing else None,
        review_sha256=preview.review_sha256,
        source_sha256=draft.source_sha256,
        booking_sha256=_booking_digest(draft),
        reference_sha256=_reference_digest(draft),
        draft=_canonical(draft),
        listing=preview.listing.model_dump(mode="json") if preview.listing else None,
    )
    session.add(row)
    session.flush()
    return _receipt(row)


def get_receipt(session: Session, portfolio_id: UUID, receipt_id: UUID) -> CaptureReceipt:
    row = session.scalar(
        select(PortfolioActivityCapture).where(
            PortfolioActivityCapture.id == receipt_id,
            PortfolioActivityCapture.portfolio_id == portfolio_id,
        )
    )
    if row is None:
        raise services.DomainError("Booking receipt not found", status=404)
    return _receipt(row)


def validate_ledger_sources(
    session: Session, portfolio_id: UUID, packet: c.PortfolioLedgerPreviewCreate
) -> None:
    if not packet.activity:
        return
    ids = {item.id for item in packet.activity}
    # Only a receipt UUID opts a packet into this binding. A later capture of a
    # historical source must not change the replay of an already accepted ledger.
    rows = session.scalars(
        select(PortfolioActivityCapture).where(PortfolioActivityCapture.id.in_(ids))
    ).all()
    if any(row.portfolio_id != portfolio_id for row in rows):
        raise services.DomainError(
            "Booking receipt does not match the reviewed portfolio", status=422
        )
    if not rows:
        return
    by_id = {row.id: row for row in rows}
    by_source = {row.source_sha256: row for row in rows}
    for item in packet.activity:
        row = by_id.get(item.id)
        source = by_source.get(item.evidence.source_sha256)
        if isinstance(item, (c.LedgerCashTransfer, c.LedgerSecurityTransfer)):
            if source or row or item.destination.evidence.source_sha256 in by_source:
                raise services.DomainError(
                    "A captured booking cannot be used as a transfer leg", status=422
                )
            continue
        if not source and not row:
            continue
        if (
            not row
            or (source and row.id != source.id)
            or not _matches_ledger_item(_receipt(row), item)
        ):
            raise services.DomainError(
                "Ledger booking differs from its approved screenshot receipt", status=422
            )


def _matches_ledger_item(
    receipt: CaptureReceipt, item: c.LedgerCashActivity | c.LedgerTrade | c.LedgerDividend
) -> bool:
    draft = receipt.draft
    if (
        item.kind != draft.kind
        or item.currency != draft.currency
        or item.effective_at.date() != draft.booking_date
    ):
        return False
    if isinstance(draft, NetDividendBooking) and isinstance(item, c.LedgerDividend):
        with localcontext() as ctx:
            ctx.prec = 80
            return (
                item.listing_id == draft.listing_id
                and item.gross_cash - item.fees - item.taxes == draft.net_cash
                and item.evidence.source_record_id
                == (draft.broker_reference or f"booking:{receipt.id}")
            )
    if (
        item.evidence.source_sha256 != draft.source_sha256
        or item.evidence.source_record_id != "booking"
    ):
        return False
    if isinstance(draft, CashBooking) and isinstance(item, c.LedgerCashActivity):
        return draft.amount == item.amount
    if not isinstance(draft, SecurityBooking) or not isinstance(
        item, (c.LedgerTrade, c.LedgerDividend)
    ):
        return False
    if (draft.listing_id, draft.gross_cash, draft.fees, draft.taxes) != (
        item.listing_id,
        item.gross_cash,
        item.fees,
        item.taxes,
    ):
        return False
    if isinstance(draft, TradeBooking) and isinstance(item, c.LedgerTrade):
        return (
            draft.quantity == item.quantity
            and draft.trade_date in (None, item.trade_date)
            and draft.settlement_date in (None, item.settlement_date)
        )
    return isinstance(draft, DividendBooking) and isinstance(item, c.LedgerDividend)


def history(session: Session, portfolio_id: UUID, limit: int, offset: int) -> CaptureHistory:
    services.portfolio(session, portfolio_id)
    rows = session.scalars(
        select(PortfolioActivityCapture)
        .where(PortfolioActivityCapture.portfolio_id == portfolio_id)
        .order_by(PortfolioActivityCapture.approved_at.desc(), PortfolioActivityCapture.id.desc())
        .limit(limit + 1)
        .offset(offset)
    ).all()
    return CaptureHistory(items=[_receipt(row) for row in rows[:limit]], has_more=len(rows) > limit)
