"""Private transaction journal over original bookings and their append-only amendments."""

from collections import Counter
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta, timezone
from decimal import Decimal, localcontext
from typing import Annotated, Literal, Self
from uuid import UUID, uuid5

from pydantic import BeforeValidator, Field, TypeAdapter, ValidationError, model_validator
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from portfolio_api import activity_captures as captures
from portfolio_api import holding_return, parqet_import
from portfolio_api import portfolio_ledger as ledger
from portfolio_api import portfolio_ledger_contracts as c
from portfolio_api import portfolio_ledger_reviews as reviews
from portfolio_api.domain import services
from portfolio_api.domain.models import (
    HoldingReturnReview,
    PortfolioActivityCapture,
    PortfolioActivityExport,
    PortfolioExportActivity,
    PortfolioTransactionCorrection,
)
from portfolio_api.domain.schemas import Contract, Currency, FixedDecimal, exact
from portfolio_api.export_transaction_corrections import (
    AdjustedExportActivity,
    ExportBooking,
    ExportCorrectionReview,
)


class HistoricBooking(Contract):
    """Net settled base-currency cash; splits instead report new shares per old share."""

    kind: Literal["BUY", "SELL", "DIVIDEND", "SPLIT"]
    booking_date: date
    currency: Currency
    listing_id: UUID
    amount: Annotated[
        FixedDecimal, BeforeValidator(exact), Field(gt=0, max_digits=30, decimal_places=16)
    ]
    quantity: c.PositiveQuantity | None = None

    @model_validator(mode="after")
    def trade_quantity(self) -> Self:
        if (self.kind in ("BUY", "SELL")) != (self.quantity is not None):
            raise ValueError("Only a buy or sell includes a share quantity")
        return self


EditableDraft = captures.ActivityDraft | HistoricBooking | ExportBooking
JournalDraft = captures.ActivityDraft | HistoricBooking | dict[str, object]
_EDITABLE: TypeAdapter[EditableDraft] = TypeAdapter(EditableDraft)


TransactionSource = Literal["CAPTURE", "IMPORTED", "LEDGER", "PARQET_EXPORT"]


class TransactionRead(Contract):
    portfolio_id: UUID
    id: UUID
    source: TransactionSource
    source_superseded: bool = False
    revision: int
    version_sha256: c.Digest
    draft: JournalDraft
    listing: c.LedgerListingRead | None
    cash_effect: FixedDecimal | None
    quantity_effect: FixedDecimal | None
    effective_at: datetime | None = None


class RevisionRead(Contract):
    revision: int
    recorded_at: datetime
    reason: str
    draft: EditableDraft


class CaptureAudit(Contract):
    original: captures.ActivityDraft
    revisions: list[RevisionRead]


class TransactionDetail(TransactionRead):
    capture_history: CaptureAudit | None = None
    original: JournalDraft
    revisions: list[RevisionRead]


class TransactionPage(Contract):
    items: list[TransactionRead]
    has_more: bool
    history_sha256: c.Digest


class CorrectionPreview(Contract):
    expected_version_sha256: c.Digest
    draft: EditableDraft


class CorrectionCreate(CorrectionPreview):
    expected_review_sha256: c.Digest | None = None
    reason: Annotated[str, Field(min_length=1, max_length=500, pattern=r"^[^\x00-\x1f\x7f]+$")]


def _canonical(draft: EditableDraft) -> dict[str, object]:
    if isinstance(draft, captures.Booking):
        return captures._canonical(draft)
    data = draft.model_dump(mode="json")
    for field in ("amount", "quantity", "price", "gross_cash", "fees", "taxes"):
        number = data.get(field)
        if isinstance(number, str) and "." in number:
            data[field] = number.rstrip("0").rstrip(".")
    return data


def _version(pid: UUID, ident: UUID, source: str, revision: int, draft: JournalDraft) -> str:
    fields = draft if isinstance(draft, dict) else _canonical(draft)
    return ledger._digest([str(pid), str(ident), source, revision, fields])


def _row(
    pid: UUID,
    ident: UUID,
    source: TransactionSource,
    revision: int,
    draft: JournalDraft,
    listing: c.LedgerListingRead | None,
    cash: Decimal | None,
    quantity: Decimal | None,
) -> TransactionRead:
    return TransactionRead(
        portfolio_id=pid,
        id=ident,
        source=source,
        revision=revision,
        version_sha256=_version(pid, ident, source, revision, draft),
        draft=draft,
        listing=listing,
        cash_effect=cash,
        quantity_effect=quantity,
    )


def _editable_row(
    pid: UUID, ident: UUID, revision: int, draft: EditableDraft, listing: c.LedgerListingRead | None
) -> TransactionRead:
    if isinstance(draft, ExportBooking):
        return _row(
            pid,
            ident,
            "PARQET_EXPORT",
            revision,
            draft.model_dump(mode="json"),
            listing,
            draft.cash_effect,
            draft.quantity_effect,
        )
    if isinstance(draft, HistoricBooking):
        cash = None if draft.kind == "SPLIT" else draft.amount
        if cash is not None and draft.kind == "BUY":
            cash = cash.copy_negate()
        quantity = draft.quantity
        if quantity is not None and draft.kind == "SELL":
            quantity = quantity.copy_negate()
        return _row(pid, ident, "IMPORTED", revision, draft, listing, cash, quantity)
    review = captures._review(pid, draft, listing)
    return _row(
        pid, ident, "CAPTURE", revision, draft, listing, review.cash_effect, review.quantity_effect
    )


def _imported(
    session: Session, pid: UUID, known: datetime, *, splits_since: date | None = None
) -> list[TransactionRead]:
    # Reviews repeat cumulative history. Only the latest eligible review per listing is material.
    latest = (
        select(
            HoldingReturnReview.listing_id, func.max(HoldingReturnReview.through).label("through")
        )
        .where(
            HoldingReturnReview.portfolio_id == pid,
            HoldingReturnReview.through <= known.date(),
            *((HoldingReturnReview.through >= splits_since,) if splits_since else ()),
            HoldingReturnReview.recorded_at <= known,
        )
        .group_by(HoldingReturnReview.listing_id)
        .subquery()
    )
    rows = session.scalars(
        select(HoldingReturnReview)
        .join(
            latest,
            and_(
                HoldingReturnReview.listing_id == latest.c.listing_id,
                HoldingReturnReview.through == latest.c.through,
            ),
        )
        .where(HoldingReturnReview.portfolio_id == pid, HoldingReturnReview.recorded_at <= known)
    ).all()
    if not rows:
        return []
    listings = ledger._listing_identities(session, {r.listing_id for r in rows})
    result = []
    for row in rows:
        try:
            evidence = holding_return.Evidence.model_validate(row.evidence)
            ordinals: Counter[str] = Counter()
            for item in evidence.activities:
                if splits_since and (item.kind != "SPLIT" or item.day < splits_since):
                    continue
                draft = HistoricBooking(
                    kind=item.kind,
                    booking_date=item.day,
                    currency=evidence.currency,
                    listing_id=row.listing_id,
                    amount=item.amount,
                    quantity=item.shares,
                )
                # Source exports have no row IDs. Keep repeated identical bookings distinct
                # while retaining keys across cumulative reviews and precision changes.
                key = ledger._digest(_canonical(draft))
                ordinals[key] += 1
                ident = uuid5(pid, f"holding-return:{key}:{ordinals[key]}")
                result.append(_editable_row(pid, ident, 0, draft, listings[row.listing_id]))
        except ValidationError:
            raise services.DomainError(
                "A historical broker review contains incomplete transaction evidence. "
                "Check the original review before recording activity.",
                status=409,
            ) from None
    return result


def _accepted(session: Session, pid: UUID, known: datetime) -> list[TransactionRead]:
    current = reviews._current(session, pid, known=known)
    if current is None:
        return []
    candidate = reviews._candidate(session, pid, current.candidate_id)
    reviews._review_read(candidate, current)
    packet, preview = reviews._stored(candidate)
    listings = {listing.listing_id: listing for listing in preview.consumed_listings}
    result = []
    with localcontext() as ctx:
        ctx.prec = 80
        for item in packet.activity:
            draft = item.model_dump(mode="json")
            draft["booking_date"] = item.effective_at.date().isoformat()
            listing = listings.get(item.listing_id) if hasattr(item, "listing_id") else None
            cash: Decimal | None = None
            qty: Decimal | None = None
            if isinstance(item, (c.LedgerTrade, c.LedgerDividend)):
                gross = -item.gross_cash if item.kind == "BUY" else item.gross_cash
                cash = gross - item.fees - item.taxes
                if isinstance(item, c.LedgerTrade):
                    qty = item.quantity if item.kind == "BUY" else -item.quantity
            elif isinstance(item, c.LedgerCashActivity):
                cash = item.amount if item.kind == "DEPOSIT" else -item.amount
            elif isinstance(item, c.LedgerCashTransfer):
                cash = Decimal(0)
            else:
                qty = Decimal(0)
            row = _row(pid, item.id, "LEDGER", 0, draft, listing, cash, qty)
            row.effective_at = item.effective_at
            result.append(row)
    return result


def _originals(
    session: Session, pid: UUID, known: datetime, *, splits_since: date | None = None
) -> dict[UUID, TransactionRead]:
    rows = {r.id: r for r in _imported(session, pid, known, splits_since=splits_since)}
    for capture in session.scalars(
        select(PortfolioActivityCapture).where(
            PortfolioActivityCapture.portfolio_id == pid,
            PortfolioActivityCapture.approved_at <= known,
        )
    ):
        receipt = captures._receipt(capture)
        rows[receipt.id] = _row(
            pid,
            receipt.id,
            "CAPTURE",
            0,
            receipt.draft,
            receipt.listing,
            receipt.cash_effect,
            receipt.quantity_effect,
        )
    # Once a capture has been reconciled, its accepted packet is the authoritative activity.
    rows.update({r.id: r for r in _accepted(session, pid, known)})
    return rows


def _amend(current: TransactionRead, edit: PortfolioTransactionCorrection) -> TransactionRead:
    if (
        current.revision + 1 != edit.revision
        or current.version_sha256 != edit.previous_version_sha256
    ):
        raise services.DomainError("Transaction amendment history is inconsistent", status=409)
    try:
        draft = _EDITABLE.validate_python(edit.draft)
        listing = c.LedgerListingRead.model_validate(edit.listing) if edit.listing else None
    except ValidationError:
        raise services.DomainError(
            "Transaction amendment failed integrity validation", status=409
        ) from None
    amended = _editable_row(current.portfolio_id, current.id, edit.revision, draft, listing)
    if amended.source != current.source or (
        current.source == "CAPTURE"
        and (listing.listing_id if listing else None) != getattr(draft, "listing_id", None)
    ):
        raise services.DomainError(
            "Transaction amendment source does not match the booking", status=409
        )
    return amended.model_copy(update={"source_superseded": current.source_superseded})


def _archived_import(edit: PortfolioTransactionCorrection) -> TransactionRead:
    # A later cumulative broker review can remove an original booking. Its reviewed amendment
    # remains available for audit without treating the removed transaction as current.
    try:
        draft = HistoricBooking.model_validate(edit.original_draft)
        listing = c.LedgerListingRead.model_validate(edit.listing)
    except ValidationError:
        raise services.DomainError(
            "Missing original transaction for a saved amendment", status=409
        ) from None
    original = _editable_row(edit.portfolio_id, edit.transaction_id, 0, draft, listing)
    return original.model_copy(update={"source_superseded": True})


def native_transactions(
    session: Session, portfolio_id: UUID, known: datetime, *, balances_since: date | None = None
) -> list[TransactionRead]:
    edits = session.scalars(
        select(PortfolioTransactionCorrection)
        .where(
            PortfolioTransactionCorrection.portfolio_id == portfolio_id,
            PortfolioTransactionCorrection.recorded_at <= known,
        )
        .order_by(
            PortfolioTransactionCorrection.transaction_id, PortfolioTransactionCorrection.revision
        )
    ).all()
    # A correction can move an older source row into the current split interval.
    edited_split = any(edit.draft.get("kind") == "SPLIT" for edit in edits)
    rows = _originals(
        session, portfolio_id, known, splits_since=None if edited_split else balances_since
    )
    for edit in edits:
        current = rows.get(edit.transaction_id)
        if current is None and (balances_since is not None or "export_row" in edit.original_draft):
            continue
        if current is None:
            current = _archived_import(edit)
        if current.source != "LEDGER":
            rows[edit.transaction_id] = _amend(current, edit)
    return list(rows.values())


def native_additions(
    session: Session, pid: UUID, receipt: PortfolioActivityExport, *, known: datetime | None = None
) -> list[TransactionRead]:
    """The full export owns its covered interval; new owner bookings may fill gaps."""
    known = known or datetime.now(UTC)
    newer_captures = set(
        session.scalars(
            select(PortfolioActivityCapture.id).where(
                PortfolioActivityCapture.portfolio_id == pid,
                PortfolioActivityCapture.approved_at > receipt.recorded_at,
                PortfolioActivityCapture.approved_at <= known,
            )
        )
    )
    result = []
    for row in native_transactions(session, pid, known):
        if row.source_superseded:
            continue
        draft = row.draft
        kind = draft["kind"] if isinstance(draft, dict) else draft.kind
        day = (
            date.fromisoformat(str(draft["booking_date"]))
            if isinstance(draft, dict)
            else draft.booking_date
        )
        if kind == "SPLIT" or (
            row.source in ("CAPTURE", "LEDGER")
            and (row.id in newer_captures or day > receipt.through)
        ):
            result.append(row)
    return result


def _export_history(
    session: Session,
    receipt: PortfolioActivityExport,
    known: datetime,
    tid: UUID | None = None,
) -> list[tuple[PortfolioExportActivity, TransactionRead, TransactionRead, list[RevisionRead]]]:
    query = select(PortfolioExportActivity).where(PortfolioExportActivity.export_id == receipt.id)
    if tid is not None:
        query = query.where(PortfolioExportActivity.id == tid)
    activities = session.scalars(query).all()
    if not activities:
        return []
    listings = ledger._listing_identities(
        session, {r.listing_id for r in activities if r.listing_id}
    )
    edits = session.scalars(
        select(PortfolioTransactionCorrection)
        .join(
            PortfolioExportActivity,
            PortfolioExportActivity.id == PortfolioTransactionCorrection.transaction_id,
        )
        .where(
            PortfolioExportActivity.export_id == receipt.id,
            PortfolioTransactionCorrection.portfolio_id == receipt.portfolio_id,
            PortfolioTransactionCorrection.recorded_at <= known,
            *((PortfolioExportActivity.id == tid,) if tid is not None else ()),
        )
        .order_by(PortfolioTransactionCorrection.revision)
    )
    by_id: dict[UUID, list[PortfolioTransactionCorrection]] = {}
    for edit in edits:
        by_id.setdefault(edit.transaction_id, []).append(edit)
    result = []
    for item in activities:
        original = _editable_row(
            receipt.portfolio_id,
            item.id,
            0,
            ExportBooking.from_row(item),
            listings.get(item.listing_id) if item.listing_id else None,
        )
        original.effective_at = item.effective_at
        current = original
        revisions = []
        for edit in by_id.get(item.id, []):
            current = _amend(current, edit)
            revisions.append(
                RevisionRead(
                    revision=edit.revision,
                    recorded_at=edit.recorded_at,
                    reason=edit.reason,
                    draft=ExportBooking.model_validate(current.draft),
                )
            )
        if not revisions or revisions[-1].draft.booking_date == item.booking_date:
            current.effective_at = item.effective_at
        result.append((item, original, current, revisions))
    return result


def effective_export_activities(
    session: Session, receipt: PortfolioActivityExport, known: datetime
) -> Sequence[PortfolioExportActivity | AdjustedExportActivity]:
    """Project reviewed changes for accounting without mutating an attached source row."""
    changed = session.scalar(
        select(PortfolioTransactionCorrection.id)
        .join(
            PortfolioExportActivity,
            PortfolioExportActivity.id == PortfolioTransactionCorrection.transaction_id,
        )
        .where(
            PortfolioExportActivity.export_id == receipt.id,
            PortfolioTransactionCorrection.portfolio_id == receipt.portfolio_id,
            PortfolioTransactionCorrection.recorded_at <= known,
        )
        .limit(1)
    )
    if changed is None:
        return parqet_import.export_activities(session, receipt.id)
    result: list[PortfolioExportActivity | AdjustedExportActivity] = []
    for item, _, row, _ in _export_history(session, receipt, known):
        if not row.revision:
            result.append(item)
            continue
        draft = ExportBooking.model_validate(row.draft)
        result.append(
            AdjustedExportActivity(
                row_number=item.row_number,
                booking_date=draft.booking_date,
                effective_at=item.effective_at if draft.booking_date == item.booking_date else None,
                kind=draft.kind,
                asset_type=item.asset_type,
                identifier=item.identifier,
                listing_id=draft.listing_id,
                currency=draft.currency,
                shares=draft.quantity or Decimal(0),
                price=draft.price or Decimal(0),
                amount=draft.gross_cash,
                fee=draft.fees,
                tax=draft.taxes,
                cash_effect=draft.cash_effect,
            )
        )
    return sorted(
        result,
        key=lambda row: (
            row.booking_date,
            row.effective_at or datetime.max.replace(tzinfo=UTC),
            row.row_number,
        ),
    )


def transactions(session: Session, portfolio_id: UUID) -> list[TransactionRead]:
    known = datetime.now(UTC)
    receipt = parqet_import.latest_export(session, portfolio_id, known)
    if receipt is None:
        return native_transactions(session, portfolio_id, known)
    return [
        current for _, _, current, _ in _export_history(session, receipt, known)
    ] + native_additions(session, portfolio_id, receipt, known=known)


def page(session: Session, pid: UUID, limit: int, offset: int, kind: str | None) -> TransactionPage:
    services.portfolio(session, pid)
    rows = transactions(session, pid)

    def field(row: TransactionRead, name: str) -> str:
        return str(row.draft[name] if isinstance(row.draft, dict) else getattr(row.draft, name))

    if kind:
        rows = [r for r in rows if field(r, "kind") == kind]
    rows.sort(key=lambda r: (field(r, "booking_date"), str(r.id)), reverse=True)
    return TransactionPage(
        items=rows[offset : offset + limit],
        has_more=len(rows) > offset + limit,
        history_sha256=ledger._digest([[str(row.id), row.version_sha256] for row in rows]),
    )


def detail(session: Session, pid: UUID, tid: UUID) -> TransactionDetail:
    services.portfolio(session, pid)
    known = datetime.now(UTC)
    receipt = parqet_import.latest_export(session, pid, known)
    if receipt is not None:
        owner = session.scalar(
            select(PortfolioActivityExport)
            .join(
                PortfolioExportActivity,
                PortfolioExportActivity.export_id == PortfolioActivityExport.id,
            )
            .where(PortfolioActivityExport.portfolio_id == pid, PortfolioExportActivity.id == tid)
        )
        if owner is not None:
            [(_, original_row, row, history)] = _export_history(session, owner, known, tid)
            row.source_superseded = owner.id != receipt.id
            return TransactionDetail(
                **row.model_dump(), original=original_row.draft, revisions=history
            )
    original = _originals(session, pid, known).get(tid)
    edits = session.scalars(
        select(PortfolioTransactionCorrection)
        .where(
            PortfolioTransactionCorrection.portfolio_id == pid,
            PortfolioTransactionCorrection.transaction_id == tid,
        )
        .order_by(PortfolioTransactionCorrection.revision)
    ).all()
    if original is None and edits:
        original = _archived_import(edits[0])
    if original is None:
        raise services.DomainError("Transaction not found", status=404)
    current = original
    capture_history = None
    revisions: list[RevisionRead] = []
    if original.source == "LEDGER" and edits:
        linked = session.get(PortfolioActivityCapture, tid)
        if linked is None or linked.portfolio_id != pid:
            raise services.DomainError(
                "The reconciled activity is missing its original receipt", status=409
            )
        captured = captures._receipt(linked)
        current = _editable_row(pid, tid, 0, captured.draft, captured.listing)
        capture_history = CaptureAudit(original=captured.draft, revisions=[])
    for edit in edits:
        current = _amend(current, edit)
        assert not isinstance(current.draft, dict)
        revisions.append(
            RevisionRead(
                revision=edit.revision,
                recorded_at=edit.recorded_at,
                reason=edit.reason,
                draft=current.draft,
            )
        )
    if capture_history is not None:
        capture_history.revisions = revisions
        current = original
        revisions = []
    if receipt is not None and not any(
        item.id == tid for item in native_additions(session, pid, receipt, known=known)
    ):
        current = current.model_copy(update={"source_superseded": True})
    return TransactionDetail(
        **current.model_dump(),
        original=original.draft,
        revisions=revisions,
        capture_history=capture_history,
    )


def _check(
    session: Session, current: TransactionDetail, value: CorrectionPreview, *, lock: bool
) -> captures.CaptureReview | ExportCorrectionReview | None:
    from portfolio_api.activity_duplicates import ensure_no_correction_duplicate

    if current.source_superseded:
        raise services.DomainError(
            "This transaction was removed from the latest broker review", status=409
        )
    if current.source == "LEDGER":
        raise services.DomainError(
            "Amend this accepted activity through a replacement ledger and review", status=409
        )
    if value.expected_version_sha256 != current.version_sha256:
        raise services.DomainError(
            "This transaction was edited. Reopen its current version", status=409
        )
    draft = value.draft
    if isinstance(draft, ExportBooking):
        if current.source != "PARQET_EXPORT":
            raise services.DomainError("Keep the original booking source", status=409)
        prior = ExportBooking.model_validate(current.draft)
        if (draft.export_row, draft.isin, draft.listing_id) != (
            prior.export_row,
            prior.isin,
            prior.listing_id,
        ):
            raise services.DomainError("Keep the export row and security identity", status=422)
        if draft.booking_date > datetime.now(timezone(timedelta(hours=14))).date():
            raise services.DomainError("A future booking cannot be recorded as settled", status=422)
        if _canonical(draft) == _canonical(prior):
            raise services.DomainError(
                "Change at least one booking field before saving", status=422
            )
        ensure_no_correction_duplicate(
            session,
            current.portfolio_id,
            current.id,
            draft,
            transactions(session, current.portfolio_id),
        )
        return ExportCorrectionReview(
            draft=draft,
            review_sha256=ledger._digest([current.version_sha256, _canonical(draft)]),
            listing=current.listing,
            cash_effect=draft.cash_effect,
            quantity_effect=draft.quantity_effect,
        )
    if current.source == "PARQET_EXPORT":
        raise services.DomainError(
            "Use the original export row to review this correction", status=409
        )
    if current.source == "CAPTURE":
        active = parqet_import.latest_export(session, current.portfolio_id)
        if active is not None and draft.booking_date <= active.through:
            capture = session.get(PortfolioActivityCapture, current.id)
            if capture is not None and capture.approved_at <= active.recorded_at:
                raise services.DomainError(
                    "This date is covered by the accepted export. Correct the source export.",
                    status=409,
                )
    if isinstance(draft, HistoricBooking):
        if not isinstance(current.draft, HistoricBooking) or (draft.listing_id, draft.currency) != (
            current.draft.listing_id,
            current.draft.currency,
        ):
            raise services.DomainError(
                "Keep the historical listing and net reporting currency", status=422
            )
        if draft.booking_date > datetime.now(timezone(timedelta(hours=14))).date():
            raise services.DomainError("A future booking cannot be recorded as settled", status=422)
        review = None
    else:
        if isinstance(current.draft, (dict, HistoricBooking)) or (
            draft.source_sha256,
            draft.source_method,
            draft.balance_snapshot_id,
        ) != (
            current.draft.source_sha256,
            current.draft.source_method,
            current.draft.balance_snapshot_id,
        ):
            raise services.DomainError("Keep the original booking source and method", status=422)
        if draft.balance_snapshot_id is not None and draft.currency != current.draft.currency:
            captures.require_settlement_account(session, draft.balance_snapshot_id, draft.currency)
        review = captures.review_draft(session, current.portfolio_id, draft, lock=lock)
    if not isinstance(current.draft, dict) and _canonical(draft) == _canonical(current.draft):
        raise services.DomainError("Change at least one booking field before saving", status=422)
    ensure_no_correction_duplicate(
        session,
        current.portfolio_id,
        current.id,
        draft,
        transactions(session, current.portfolio_id),
    )
    return review


def preview_correction(
    session: Session, pid: UUID, tid: UUID, value: CorrectionPreview
) -> captures.CapturePreview | ExportCorrectionReview:
    current = detail(session, pid, tid)
    review = _check(session, current, value, lock=False)
    if isinstance(review, ExportCorrectionReview):
        return review
    if review is None:
        raise services.DomainError(
            "Only capture corrections use a broker booking preview", status=422
        )
    return captures.CapturePreview(
        **review.model_dump(), existing_id=None, possible_duplicate_id=None
    )


def correct(session: Session, pid: UUID, tid: UUID, value: CorrectionCreate) -> TransactionDetail:
    services.portfolio(session, pid, lock=True)
    current = detail(session, pid, tid)
    if current.revisions and value.expected_version_sha256 != current.version_sha256:
        previous: JournalDraft = current.original
        if len(current.revisions) > 1:
            prior = current.revisions[-2].draft
            previous = prior.model_dump(mode="json") if isinstance(prior, ExportBooking) else prior
        if (
            _version(pid, tid, current.source, current.revision - 1, previous)
            == value.expected_version_sha256
            and current.revisions[-1].reason == value.reason
            and _canonical(current.revisions[-1].draft) == _canonical(value.draft)
            and value.expected_review_sha256
            == (
                None
                if isinstance(value.draft, HistoricBooking)
                else ledger._digest([value.expected_version_sha256, _canonical(value.draft)])
                if isinstance(value.draft, ExportBooking)
                else captures._review(pid, value.draft, current.listing).review_sha256
            )
        ):
            return current
    review = _check(session, current, value, lock=True)
    if (review.review_sha256 if review else None) != value.expected_review_sha256:
        raise services.DomainError(
            "The reviewed booking changed. Preview the correction again", status=409
        )
    listing = review.listing if review else current.listing
    session.add(
        PortfolioTransactionCorrection(
            portfolio_id=pid,
            transaction_id=tid,
            revision=current.revision + 1,
            previous_version_sha256=current.version_sha256,
            reason=value.reason,
            original_draft=current.original.model_dump(mode="json")
            if not isinstance(current.original, dict)
            else current.original,
            draft=value.draft.model_dump(mode="json"),
            listing=listing.model_dump(mode="json") if listing else None,
        )
    )
    session.flush()
    return detail(session, pid, tid)
