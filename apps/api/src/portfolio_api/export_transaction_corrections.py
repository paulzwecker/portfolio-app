"""Reviewed replacements of Parqet economics. The imported file and rows remain immutable."""

from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, localcontext
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BeforeValidator, Field, model_validator

from portfolio_api.domain.models import PortfolioExportActivity
from portfolio_api.domain.schemas import Contract, Currency, FixedDecimal, exact
from portfolio_api.portfolio_ledger_contracts import Digest, LedgerListingRead

ExportNumber = Annotated[
    FixedDecimal, BeforeValidator(exact), Field(ge=0, max_digits=38, decimal_places=18)
]


class ExportBooking(Contract):
    export_row: Annotated[int, Field(gt=0)]
    kind: Literal["BUY", "SELL", "DIVIDEND", "INTEREST", "DEPOSIT", "WITHDRAWAL"]
    booking_date: date
    currency: Currency
    isin: str | None
    listing_id: UUID | None
    gross_cash: ExportNumber
    fees: ExportNumber
    taxes: ExportNumber
    quantity: ExportNumber | None
    price: ExportNumber | None

    @model_validator(mode="after")
    def applicable_fields(self) -> Self:
        if self.kind in ("BUY", "SELL"):
            if not self.quantity or self.price is None:
                raise ValueError("A trade requires a positive share quantity and a price.")
        elif self.quantity is not None or self.price is not None:
            raise ValueError("Only trades carry quantity and unit price.")
        if self.kind in ("BUY", "SELL", "DIVIDEND"):
            if self.isin is None:
                raise ValueError("A security booking requires its original security identity.")
        elif self.isin is not None or self.listing_id is not None:
            raise ValueError("Cash activity cannot identify a security.")
        return self

    @property
    def cash_effect(self) -> Decimal:
        with localcontext() as ctx:
            ctx.prec = 80
            gross = -self.gross_cash if self.kind in ("BUY", "WITHDRAWAL") else self.gross_cash
            return gross - self.fees - self.taxes

    @property
    def quantity_effect(self) -> Decimal | None:
        if self.quantity is None:
            return None
        return self.quantity.copy_negate() if self.kind == "SELL" else self.quantity

    @classmethod
    def from_row(cls, row: PortfolioExportActivity) -> Self:
        trade = row.kind in ("BUY", "SELL")
        return cls.model_validate(
            {
                "export_row": row.row_number,
                "kind": row.kind,
                "booking_date": row.booking_date,
                "currency": row.currency,
                "isin": row.identifier,
                "listing_id": row.listing_id,
                "gross_cash": row.amount,
                "fees": row.fee,
                "taxes": row.tax,
                "quantity": row.shares if trade else None,
                "price": row.price if trade else None,
            }
        )


class ExportCorrectionReview(Contract):
    draft: ExportBooking
    review_sha256: Digest
    listing: LedgerListingRead | None
    cash_effect: FixedDecimal
    quantity_effect: FixedDecimal | None
    existing_id: None = None
    possible_duplicate_id: None = None


@dataclass(frozen=True)
class AdjustedExportActivity:
    row_number: int
    booking_date: date
    effective_at: datetime | None
    kind: str
    asset_type: str
    identifier: str | None
    listing_id: UUID | None
    currency: str
    shares: Decimal
    price: Decimal
    amount: Decimal
    fee: Decimal
    tax: Decimal
    cash_effect: Decimal
