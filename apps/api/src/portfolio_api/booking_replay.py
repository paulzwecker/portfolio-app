"""Read-only reproduction of one dated issuer comparison, never a live capture."""

from collections.abc import Sequence
from datetime import date
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.domain.models import SourceDocument
from portfolio_api.domain.schemas import Contract

OUTLOOK = "0001075531-26-000036"
RELEASE = "0001075531-26-000044"
REPORT = "0001075531-26-000045"
DATES = {OUTLOOK: date(2026, 8, 4), RELEASE: date(2026, 11, 3), REPORT: date(2026, 11, 3)}
LOW, HIGH = 30, 50  # tenths of a percentage point, as is reported growth


class BookingReplay(Contract):
    company_id: UUID
    report_id: UUID
    state: Literal["REVIEW", "IN_RANGE", "MISSING", "CORRECTION"]
    low_tenths: int
    high_tenths: int
    actual_tenths: int | None
    gap_tenths: int | None
    correction_ids: list[UUID]


def room_nights_review(
    company_id: UUID, report_id: UUID, actual: int | None, corrections: list[UUID]
) -> BookingReplay:
    gap = None if actual is None else actual - max(LOW, min(HIGH, actual))
    return BookingReplay(
        company_id=company_id,
        report_id=report_id,
        low_tenths=LOW,
        high_tenths=HIGH,
        actual_tenths=actual,
        gap_tenths=gap,
        correction_ids=corrections,
        state="CORRECTION"
        if corrections
        else "MISSING"
        if actual is None
        else "REVIEW"
        if gap
        else "IN_RANGE",
    )


def booking_replay(session: Session, documents: Sequence[SourceDocument]) -> BookingReplay | None:
    report = next(
        (
            d
            for d in documents
            if d.provider_id == "sec_edgar"
            and d.external_identifier == REPORT
            and d.source_form == "10-Q"
            and d.period_end == date(2026, 9, 30)
        ),
        None,
    )
    if report is None:
        return None
    d = SourceDocument
    sources = session.scalars(
        select(d).where(
            d.company_id == report.company_id,
            d.provider_id == "sec_edgar",
            d.external_identifier.in_(DATES.keys()),
            d.data_quality == "PASS",
        )
    ).all()
    ids = [doc.id for doc in sources]
    corrections = list(
        session.scalars(
            select(d.id)
            .where(
                d.company_id == report.company_id,
                (
                    d.amends_document_id.in_(ids)
                    | d.supersedes_document_id.in_(ids)
                    | ((d.source_form == "10-Q/A") & (d.period_end == report.period_end))
                ),
            )
            .order_by(d.id)
        )
    )
    valid = {
        doc.external_identifier
        for doc in sources
        if doc.filed_at == DATES[doc.external_identifier]
        and doc.source_form == ("10-Q" if doc.external_identifier == REPORT else "8-K")
        and not doc.is_amendment
    }
    # Manually transcribed supplemental Units Sold table. Rounded volumes cannot
    # reproduce issuer-reported YoY growth. Do not infer it or use today's DCF.
    return room_nights_review(
        report.company_id,
        report.id,
        67 if valid == DATES.keys() and not corrections else None,
        corrections,
    )
