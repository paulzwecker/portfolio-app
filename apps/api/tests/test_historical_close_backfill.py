"""A historical price import must cover the exact calendar interval before any write."""

import hashlib
import json
from datetime import UTC, date, datetime
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5
from zipfile import ZipFile

import pytest
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.domain.models import ExternalRawPayload, Listing, PriceObservation
from portfolio_api.external_data import ExternalDataDomain, RawProviderRecord
from portfolio_api.historical_close_backfill import RetainedArchiveMember, archive_record, backfill
from portfolio_api.yahoo_finance import YahooFinanceProvider


@pytest.mark.integration
def test_history_preview_apply_replay_and_gap(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(
        "portfolio_api.historical_close_backfill.CROSSWALK_PATH", tmp_path / "absent.json"
    )
    key = ("ETR", "XEON")
    lid = uuid5(NAMESPACE_URL, "isin:LU0290358497:listing:ETR:XEON")
    day = date(2024, 6, 14)
    ticks = [int(datetime(2024, 6, 14, 10, tzinfo=UTC).timestamp())]
    prices = [100.12345678905]  # PostgreSQL rounds the final half away from zero.

    async def fetch(*args: object) -> list[RawProviderRecord]:
        payload = json.dumps(
            {
                "chart": {
                    "result": [
                        {
                            "meta": {
                                "symbol": "XEON.DE",
                                "currency": "EUR",
                                "exchangeName": "GER",
                                "instrumentType": "ETF",
                                "exchangeTimezoneName": "Europe/Berlin",
                                "regularMarketTime": ticks[0],
                                "regularMarketPrice": 99,
                            },
                            "timestamp": ticks,
                            "indicators": {"quote": [{"close": prices}]},
                        }
                    ]
                }
            }
        ).encode()
        return [
            RawProviderRecord(
                domain=ExternalDataDomain.MARKET_DATA,
                provider_id="YAHOO_FINANCE",
                provider_schema_version="yahoo-chart-v8",
                source_record_id=f"LISTING:{lid}",
                source_url="https://query1.finance.yahoo.com/v8/finance/chart/XEON.DE",
                media_type="application/json",
                retrieved_at=datetime(2024, 6, 20, tzinfo=UTC),
                payload=payload,
                payload_sha256=hashlib.sha256(payload).hexdigest(),
            )
        ]

    monkeypatch.setattr(YahooFinanceProvider, "fetch", fetch)
    with Session(postgres_engine) as db, db.begin():
        with pytest.raises(ValueError, match="Incomplete"):
            backfill(db, key, date(2024, 6, 13), day, identity_only=False, reviewed=None)
        with pytest.raises(ValueError, match="Preview changed"):
            backfill(db, key, day, day, identity_only=False, reviewed="incorrect")
        assert db.get(Listing, lid) is None
        preview = backfill(db, key, day, day, identity_only=False, reviewed=None)
        assert preview["expected"] == preview["verified"] == 1 and preview["already_covered"] == 0
        applied = backfill(
            db, key, day, day, identity_only=False, reviewed=preview["review_sha256"]
        )
        assert applied["status"] == "APPLIED"
        replay = backfill(db, key, day, day, identity_only=False, reviewed=preview["review_sha256"])
        assert replay["status"] == "ALREADY_COVERED"
        mark = db.scalars(select(PriceObservation)).one()
        assert mark.listing_id == lid and mark.price_kind == "DAILY_CLOSE" and mark.batch_id
        assert db.scalar(select(func.count()).select_from(ExternalRawPayload)) == 1
        prices[0] += 1
        with pytest.raises(ValueError, match="Existing close requires review"):
            backfill(db, key, day, day, identity_only=False, reviewed=None)


@pytest.mark.integration
def test_historical_venue_is_bounded_and_catalog_is_idempotent(postgres_engine: Engine) -> None:
    key = ("ARCX", "SGOV")
    with Session(postgres_engine) as db, db.begin():
        with pytest.raises(ValueError, match="last session"):
            backfill(
                db, key, date(2026, 2, 20), date(2026, 2, 23), identity_only=False, reviewed=None
            )
        preview = backfill(db, key, None, None, identity_only=True, reviewed=None)
        before = db.scalars(select(func.count()).select_from(Listing)).one()
        for _ in range(2):
            assert (
                backfill(
                    db, key, None, None, identity_only=True, reviewed=preview["review_sha256"]
                )["status"]
                == "CATALOG_READY"
            )
        assert db.scalar(select(func.count()).select_from(Listing)) == before + 1


def test_archive_keeps_original_member_bytes_and_source_identity(tmp_path: Path) -> None:
    raw = b'{"chart":{"result":[{"meta":{"dataGranularity":"1d"}}]}}'
    archive = tmp_path / "history.zip"
    with ZipFile(archive, "w") as package:
        package.writestr("source/EXAMPLE.json", raw)
    lid = uuid5(NAMESPACE_URL, "test:public-fund")
    record, receipt = archive_record(archive, lid, "EXAMPLE", None)
    assert record.payload == raw and record.source_url is None
    assert receipt["archive_member_sha256"] == hashlib.sha256(raw).hexdigest()
    assert receipt["archive_sha256"] == hashlib.sha256(archive.read_bytes()).hexdigest()
    (tmp_path / "source").mkdir()
    (tmp_path / "source/EXAMPLE.json").write_bytes(raw)
    manifest = tmp_path / "provenance.json"
    manifest.write_text(json.dumps(receipt))
    retained = RetainedArchiveMember(
        tmp_path, receipt["archive_sha256"], receipt["archive_member_sha256"]
    )
    same, same_receipt = retained.record(lid, "EXAMPLE")
    assert same.payload == raw and same.source_url is None and same_receipt == receipt
    with pytest.raises(ValueError, match="provenance differs"):
        RetainedArchiveMember(tmp_path, "0" * 64, receipt["archive_member_sha256"]).record(
            lid, "EXAMPLE"
        )
    with pytest.raises(ValueError, match="reviewed bytes"):
        RetainedArchiveMember(tmp_path, receipt["archive_sha256"], "0" * 64).record(lid, "EXAMPLE")
    manifest.write_text(json.dumps({**receipt, "archive_member": "source/OTHER.json"}))
    with pytest.raises(ValueError, match="provenance differs"):
        retained.record(lid, "EXAMPLE")
    with pytest.raises(ValueError, match="one exact"):
        archive_record(archive, lid, "DIFFERENT", None)
    with ZipFile(archive, "w") as package:
        package.writestr(
            "source/EXAMPLE.json", '{"chart":{"result":[{"meta":{"dataGranularity":"5m"}}]}}'
        )
    with pytest.raises(ValueError, match="daily chart"):
        archive_record(archive, lid, "EXAMPLE", None)


@pytest.mark.integration
def test_retained_member_accepts_original_archive_review(
    postgres_engine: Engine, tmp_path: Path
) -> None:
    key = ("ETR", "XEON")
    day = date(2024, 6, 14)
    tick = int(datetime(2024, 6, 14, 10, tzinfo=UTC).timestamp())
    body = {
        "meta": {
            "symbol": "XEON.DE",
            "currency": "EUR",
            "exchangeName": "GER",
            "instrumentType": "ETF",
            "exchangeTimezoneName": "Europe/Berlin",
            "regularMarketTime": tick,
            "regularMarketPrice": 100,
            "dataGranularity": "1d",
        },
        "timestamp": [tick],
        "indicators": {"quote": [{"close": [100]}]},
    }
    raw = json.dumps({"chart": {"result": [body]}}).encode()
    archive = tmp_path / "historical.zip"
    origin = "https://example.test/retained.zip"
    member = "source/XEON.DE.json"
    with ZipFile(archive, "w") as package:
        package.writestr(member, raw)
    with Session(postgres_engine) as db, db.begin():
        preview = backfill(
            db,
            key,
            day,
            day,
            archive=archive,
            archive_origin=origin,
            identity_only=False,
            reviewed=None,
        )
        (tmp_path / "source").mkdir()
        (tmp_path / member).write_bytes(raw)
        (tmp_path / "provenance.json").write_text(json.dumps(preview["archive"]))
        retained = RetainedArchiveMember(
            tmp_path,
            hashlib.sha256(archive.read_bytes()).hexdigest(),
            hashlib.sha256(raw).hexdigest(),
        )
        assert (
            backfill(
                db, key, day, day, retained_source=retained, identity_only=False, reviewed=None
            )
            == preview
        )
        for expected_status in ("APPLIED", "ALREADY_COVERED"):
            result = backfill(
                db,
                key,
                day,
                day,
                retained_source=retained,
                identity_only=False,
                reviewed=preview["review_sha256"],
            )
            assert result["status"] == expected_status
        assert db.scalar(select(func.count()).select_from(ExternalRawPayload)) == 1
