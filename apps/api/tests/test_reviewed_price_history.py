"""Reviewed fallback prices can fill an observed session without changing their source."""

import gzip
import hashlib
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.domain.models import (
    ExternalRawPayload,
    Listing,
    MarketDataBatch,
    PriceObservation,
    Security,
)
from portfolio_api.domain.queries import listing_market_data


@pytest.mark.integration
@pytest.mark.parametrize("case", ["reviewed", "missing_raw", "disagreeing_neighbor", "native_only"])
def test_reviewed_gap_in_primary_stream(postgres_engine: Engine, case: str) -> None:
    base = datetime(2026, 3, 10, tzinfo=UTC)
    verified = base + timedelta(days=4)
    native = case == "native_only"
    payloads = [b"native-reviewed-fixture", b"split-only-reviewed-fixture"]
    digests = [hashlib.sha256(blob).hexdigest() for blob in payloads]
    basis = (
        "Yahoo chart close (USD x 1 to canonical currency; split adjusted, dividend "
        "unadjusted); adjclose retained as Yahoo total-return-adjusted series"
    )
    with Session(postgres_engine) as db, db.begin():
        security = Security(name="Fixture ETF", security_type="ETF")
        db.add(security)
        db.flush()
        listed = Listing(security_id=security.id, ticker="FIX", venue="NASDAQ", currency="USD")
        db.add(listed)
        db.flush()
        target_day = (base + timedelta(days=1)).date()
        primary = MarketDataBatch(
            source_digest="b" * 64,
            source_kind="PROVIDER_RESPONSE",
            provider_id="YAHOO_FINANCE",
            recorded_at=base,
            provider_summary={},
            reconciliation={},
        )
        alternate = MarketDataBatch(
            source_digest="a" * 64,
            source_kind="PROVIDER_RESPONSE",
            provider_id="OTHER",
            recorded_at=verified,
            provider_summary={},
            query_scope={
                "subjects": [{"kind": "LISTING", "id": str(listed.id)}],
                "start_date": str(target_day),
                "end_date": str(target_day),
            },
            reconciliation={
                "review": {
                    "quality": "PASS_VERIFIED_FALLBACK",
                    "source_sha256": digests,
                    "adjacent_yahoo_closes": {
                        str(base.date()): "10.00",
                        str((base + timedelta(days=2)).date()): "30.00",
                    },
                }
            },
        )
        db.add_all([primary, alternate])
        db.flush()
        for index, blob in enumerate(payloads):
            if case == "missing_raw" and index == 1:
                continue
            db.add(
                ExternalRawPayload(
                    batch_id=alternate.id,
                    provider_id="OTHER",
                    domain="MARKET_DATA",
                    source_record_id=f"fixture-{index}",
                    source_url=f"https://example.org/{index}",
                    media_type="text/html",
                    content_encoding="gzip",
                    payload_sha256=digests[index],
                    retrieved_at=verified,
                    payload_bytes=gzip.compress(blob, mtime=0),
                )
            )

        def price(offset: int, value: str, *, fallback: bool, at: datetime) -> PriceObservation:
            return PriceObservation(
                listing_id=listed.id,
                batch_id=alternate.id if fallback else primary.id,
                market_date=base + timedelta(days=offset),
                observed_at=at,
                recorded_at=at,
                provider="OTHER" if fallback else "YAHOO_FINANCE",
                provider_symbol="FIX.N" if fallback else "FIX",
                price_kind="DAILY_CLOSE",
                data_quality="PASS_VERIFIED_FALLBACK" if fallback else "PASS",
                adjustment_basis=(
                    ("UNADJUSTED_NATIVE_CLOSE" if native else "NATIVE_AND_SPLIT_ONLY_CLOSE")
                    if fallback
                    else basis
                ),
                currency="USD",
                provider_currency="USD",
                source_price_multiplier=1,
                provider_close=Decimal(value),
                split_adjusted_close=None if native and fallback else Decimal(value),
                source_ref=f"fixture:{uuid4()}",
            )

        db.add_all(
            [
                price(0, "9" if case == "disagreeing_neighbor" else "10", fallback=False, at=base),
                price(2, "30", fallback=False, at=base + timedelta(days=2)),
                price(1, "20", fallback=True, at=verified),
            ]
        )
        db.flush()
        before = listing_market_data(db, listed, known_at=verified - timedelta(seconds=1))
        assert before.analytics.observation_count == 2
        after = listing_market_data(db, listed, known_at=verified)
        if native:
            assert after.analytics.observation_count == 2 and not after.analytics.input_issues
            assert after.native_history[0].native_close == 20
            assert after.native_history[0].split_adjusted_close is None
        elif case == "reviewed":
            assert after.analytics.status == "PARTIAL" and not after.analytics.input_issues
            assert after.analytics.daily_return == Decimal("0.5")
            assert {stream.provider for stream in after.analytics.source_streams} == {
                "OTHER",
                "YAHOO_FINANCE",
            }
        else:
            assert "MULTIPLE_SOURCE_STREAMS" in after.analytics.input_issues
            assert after.analytics.daily_return is None
        if not native:
            assert after.history[1].provider == "OTHER"
        confirmed = verified + timedelta(days=1)
        db.add(price(1, "24", fallback=False, at=confirmed))
        db.flush()
        replacement = listing_market_data(db, listed, known_at=confirmed)
        assert not replacement.analytics.input_issues
        assert replacement.analytics.daily_return == Decimal("0.25")
        assert replacement.history[1].provider == "YAHOO_FINANCE"
        assert db.scalar(
            select(PriceObservation.id).where(PriceObservation.batch_id == alternate.id)
        )
