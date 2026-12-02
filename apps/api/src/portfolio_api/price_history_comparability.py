"""Recognize reviewed fallback closes that can share the primary split-only return basis."""

from __future__ import annotations

from collections import defaultdict
from datetime import UTC, date, datetime, time
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from portfolio_api.domain.models import ExternalRawPayload, MarketDataBatch, PriceObservation


class _Review(BaseModel):
    quality: Literal["PASS_VERIFIED_FALLBACK"]
    adjacent_yahoo_closes: Annotated[dict[date, Decimal], Field(min_length=2, max_length=2)]
    source_sha256: Annotated[
        list[Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]], Field(min_length=2, max_length=2)
    ]


def _validate_pair(
    session: Session, fallback: PriceObservation, at: datetime
) -> tuple[str, str, str, str] | None:
    if (
        fallback.batch_id is None
        or fallback.price_kind != "DAILY_CLOSE"
        or (
            fallback.adjustment_basis != "NATIVE_AND_SPLIT_ONLY_CLOSE"
            or fallback.provider_close != fallback.split_adjusted_close
            or fallback.source_price_multiplier != 1
            or fallback.provider_currency != fallback.currency
        )
    ):
        return None
    batch = session.get(MarketDataBatch, fallback.batch_id)
    day = fallback.market_date.astimezone(UTC).date()
    if (
        batch is None
        or batch.provider_id != fallback.provider
        or batch.source_kind != "PROVIDER_RESPONSE"
        or batch.recorded_at > at
    ):
        return None
    scope = batch.query_scope or {}
    subjects = scope.get("subjects")
    if (
        not isinstance(subjects, list)
        or len(subjects) != 1
        or not isinstance(subjects[0], dict)
        or (
            subjects[0].get("kind") != "LISTING"
            or subjects[0].get("id") != str(fallback.listing_id)
            or scope.get("start_date") != day.isoformat()
            or scope.get("end_date") != day.isoformat()
        )
    ):
        return None
    try:
        review = _Review.model_validate(batch.reconciliation.get("review"))
    except ValidationError:
        return None
    source_hashes = set(
        session.scalars(
            select(ExternalRawPayload.payload_sha256).where(
                ExternalRawPayload.batch_id == batch.id,
                ExternalRawPayload.provider_id == fallback.provider,
                ExternalRawPayload.domain == "MARKET_DATA",
                ExternalRawPayload.source_url.is_not(None),
                ExternalRawPayload.retrieved_at <= at,
            )
        )
    )
    if len(source_hashes) != 2 or source_hashes != set(review.source_sha256):
        return None
    dates = sorted(review.adjacent_yahoo_closes)
    if not dates[0] < day < dates[1] or (dates[1] - dates[0]).days > 10:
        return None
    timestamps = [datetime.combine(d, time.min, UTC) for d in dates]
    neighbors = list(
        session.scalars(
            select(PriceObservation)
            .join(
                MarketDataBatch,
                MarketDataBatch.id == PriceObservation.batch_id,
            )
            .where(
                PriceObservation.listing_id == fallback.listing_id,
                PriceObservation.provider == "YAHOO_FINANCE",
                MarketDataBatch.source_kind == "PROVIDER_RESPONSE",
                MarketDataBatch.provider_id == "YAHOO_FINANCE",
                MarketDataBatch.recorded_at <= at,
                PriceObservation.recorded_at <= at,
                or_(PriceObservation.observed_at.is_(None), PriceObservation.observed_at <= at),
                PriceObservation.price_kind == "DAILY_CLOSE",
                PriceObservation.market_date.in_(timestamps),
            )
        )
    )
    superseded = {row.supersedes_observation_id for row in neighbors}
    current = [row for row in neighbors if row.id not in superseded]
    if {r.market_date.astimezone(UTC).date() for r in current} != set(dates):
        return None
    expected_basis = (
        f"Yahoo chart close ({fallback.currency} x 1 to canonical currency; split adjusted, "
        "dividend unadjusted); adjclose retained as Yahoo total-return-adjusted series"
    )
    streams = set()
    for primary in current:
        expected = review.adjacent_yahoo_closes[primary.market_date.astimezone(UTC).date()]
        if (
            primary.data_quality != "PASS"
            or primary.currency != fallback.currency
            or primary.source_price_multiplier != 1
            or primary.adjustment_basis != expected_basis
            or primary.provider_close is None
            or primary.split_adjusted_close != primary.provider_close
            or abs(primary.provider_close - expected) >= Decimal("0.005")
        ):
            return None
        streams.add(
            (primary.provider, primary.provider_symbol, primary.currency, primary.adjustment_basis)
        )
    return next(iter(streams)) if len(streams) == 1 else None


def comparable_streams(
    session: Session, rows: list[PriceObservation], at: datetime
) -> tuple[set[tuple[str, str, str]], set[str], bool]:
    """Resolve comparability, retaining every original source for investor-facing history."""
    groups: dict[tuple[str, str, str, str], list[PriceObservation]] = defaultdict(list)
    for row in rows:
        groups[(row.provider, row.provider_symbol, row.currency, row.adjustment_basis)].append(row)
    keys = set(groups)
    reviewed = False
    if len(keys) > 1:
        for key, group in groups.items():
            if all(row.data_quality == "PASS_VERIFIED_FALLBACK" for row in group):
                primary_streams = {_validate_pair(session, row, at) for row in group}
                if len(primary_streams) == 1 and next(iter(primary_streams)) in groups:
                    keys.remove(key)
                    reviewed = True
    return (
        {key[:3] for key in keys},
        {key[3] for key in keys if key[3] and key[3].strip()},
        reviewed,
    )
