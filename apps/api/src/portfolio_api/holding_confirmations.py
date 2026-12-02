"""Append owner-confirmed current positions against the exact snapshot the investor reviewed."""

import json
from datetime import datetime
from typing import Self
from uuid import UUID, uuid5

from pydantic import Field, model_validator
from sqlalchemy.orm import Session

from portfolio_api.domain import queries, schemas, services
from portfolio_api.domain.models import Actor, HoldingSnapshot, now


class HoldingsConfirmation(schemas.Contract):
    expected_snapshot_id: UUID
    reason: str = Field(min_length=1, max_length=1000)
    positions: list[schemas.PositionInput] = Field(max_length=1000)
    cash_positions: list[schemas.CashInput] = Field(max_length=100)

    def observation(self, effective_at: datetime) -> schemas.SnapshotCreate:
        return schemas.SnapshotCreate(
            actor=Actor.LOCAL_USER,
            reason=self.reason,
            source="web-holdings-confirmation",
            effective_at=effective_at,
            completeness="COMPLETE",
            positions=self.positions,
            cash_positions=self.cash_positions,
        )

    @model_validator(mode="after")
    def require_complete_observation(self) -> Self:
        self.observation(now())
        return self

    def receipt_id(self, portfolio_id: UUID) -> UUID:
        # Use the reviewed base, exact numbers and reason. A retry of the same
        # edit gets its original receipt even after the response was lost.
        positions = sorted(
            (str(p.listing_id), format(p.quantity.normalize(), "f"))
            for p in self.positions
            if p.quantity is not None
        )
        cash = sorted(
            (p.currency, format(p.balance.normalize(), "f"))
            for p in self.cash_positions
            if p.balance is not None
        )
        return uuid5(
            portfolio_id, json.dumps([str(self.expected_snapshot_id), self.reason, positions, cash])
        )


def confirm(
    session: Session, portfolio_id: UUID, value: HoldingsConfirmation
) -> schemas.SnapshotRead:
    services.portfolio(session, portfolio_id, lock=True)
    services.require_observed_holdings_authority(session, portfolio_id)
    receipt_id = value.receipt_id(portfolio_id)
    existing = session.get(HoldingSnapshot, receipt_id)
    if existing is not None and existing.portfolio_id == portfolio_id:
        return queries.snapshot_read(session, existing)
    cutoff = now()
    latest = queries.current_holdings_snapshot(session, portfolio_id, cutoff)
    if (
        latest is None
        or latest.id != value.expected_snapshot_id
        or latest.completeness != "COMPLETE"
    ):
        raise services.DomainError(
            "Holdings changed. Refresh and review the current snapshot.", 409
        )
    previous = queries.snapshot_read(session, latest)
    if not {p.listing_id for p in previous.positions}.issubset(
        p.listing_id for p in value.positions
    ) or not {p.currency for p in previous.cash_positions}.issubset(
        p.currency for p in value.cash_positions
    ):
        raise services.DomainError(
            "Confirm every recorded position and cash balance, including zero.", 422
        )
    row = services._record_holdings(
        session, portfolio_id, value.observation(cutoff), snapshot_id=receipt_id
    )
    return queries.snapshot_read(session, row)
