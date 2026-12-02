"""Saved trade, cash movements and amendments flow through the normal performance API."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from browser_server import fixture_application, fixture_settings
from fastapi.testclient import TestClient
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_activity_captures import BASE

from portfolio_api.domain.models import (
    CashPosition,
    ExternalIngestionRun,
    HoldingPosition,
    HoldingSnapshot,
    Listing,
    MarketDataBatch,
    Portfolio,
    PriceObservation,
    Security,
)
from portfolio_api.domain.schemas import GainHistory
from portfolio_api.holdings_close_history import record_close_inputs


def _confirmed_closes(engine: Engine) -> tuple[UUID, UUID]:
    start = datetime(2024, 1, 2, 12, tzinfo=UTC)
    with Session(engine) as db:
        portfolio = Portfolio(name="Journal estimates", base_currency="EUR")
        fund = Security(name="EUR test fund", security_type="ETF")
        db.add_all([portfolio, fund])
        db.flush()
        listed = Listing(security_id=fund.id, ticker="FIX", venue="XETRA", currency="EUR")
        snap = HoldingSnapshot(
            portfolio_id=portfolio.id,
            effective_at=start,
            recorded_at=start,
            actor="LOCAL_USER",
            reason="Confirmed balances",
            completeness="COMPLETE",
        )
        db.add_all([listed, snap])
        db.flush()
        db.info["new_snapshot_ids"] = {snap.id}
        db.add_all(
            [
                CashPosition(snapshot_id=snap.id, currency="EUR", balance=100),
                HoldingPosition(snapshot_id=snap.id, listing_id=listed.id, quantity=2),
            ]
        )
        for i, price in enumerate((10, 10, 11)):
            known = (start + timedelta(days=i)).replace(hour=23)
            batch = MarketDataBatch(
                source_digest=str(i + 1) * 64,
                source_kind="PROVIDER_RESPONSE",
                recorded_at=known,
                provider_id="YAHOO_FINANCE",
                provider_summary={},
                reconciliation={},
            )
            run = ExternalIngestionRun(
                domain="MARKET_DATA",
                provider_id="YAHOO_FINANCE",
                idempotency_key=str(uuid4()),
                started_at=known,
                requested_at=known,
                finished_at=known,
                status="COMPLETE",
                request_scope={},
                report={"status": "COMPLETE"},
            )
            db.add_all([batch, run])
            db.flush()
            db.add(
                PriceObservation(
                    listing_id=listed.id,
                    market_date=known.replace(hour=0),
                    recorded_at=known,
                    observed_at=known,
                    batch_id=batch.id,
                    currency="EUR",
                    provider="YAHOO_FINANCE",
                    provider_symbol="FIX",
                    provider_close=price,
                    adjustment_basis="UNADJUSTED_NATIVE_CLOSE",
                    data_quality="PASS",
                    source_ref=f"fixture:{uuid4()}",
                )
            )
            db.flush()
            report = {
                "domains": [{"domain": "MARKET_DATA", "status": "COMPLETE", "run_id": str(run.id)}]
            }
            assert (
                record_close_inputs(db, report, snap, i + 1, "MARKET_DATA", known, known) == "READY"
            )
        return portfolio.id, listed.id


@pytest.mark.integration
def test_saved_activity_and_late_correction_replay_through_gain_history(
    postgres_engine: Engine,
) -> None:
    pid, listing = _confirmed_closes(postgres_engine)
    base = f"/v1/portfolios/{pid}"
    with TestClient(fixture_application(postgres_engine, fixture_settings())) as client:

        def save(draft: dict[str, str]) -> str:
            preview = client.post(base + "/activity-captures/preview", json=draft)
            assert preview.status_code == 200
            command = {"draft": draft, "expected_review_sha256": preview.json()["review_sha256"]}
            result = client.post(base + "/activity-captures", json=command)
            assert result.status_code == 200
            return str(result.json()["id"])

        def chart() -> GainHistory:
            result = client.get(base + "/gain-history")
            assert result.status_code == 200
            return GainHistory.model_validate(result.json())

        common = {**BASE, "source_method": "MANUAL"}
        trade = {
            **common,
            "kind": "BUY",
            "listing_id": str(listing),
            "quantity": "1",
            "gross_cash": "10",
            "fees": "0",
            "taxes": "0",
        }
        transaction = save(trade)
        save({**common, "kind": "DEPOSIT", "amount": "20", "source_sha256": "2" * 64})
        initial = chart()
        day1, day2, day3 = initial.account_points
        assert [p.estimated_portfolio_value for p in (day1, day2, day3)] == [120, 140, 143]
        assert day2.estimated_net_gain == 0 and day2.estimated_cumulative_return == 0
        assert day3.estimated_net_gain == 3 and day3.confirmed_holdings_value == 122

        path = base + "/transactions/" + transaction
        correction = {
            "draft": {**trade, "quantity": "2", "gross_cash": "20"},
            "expected_version_sha256": client.get(path).json()["version_sha256"],
        }
        review = client.post(path + "/corrections/preview", json=correction)
        assert review.status_code == 200
        command = {
            **correction,
            "reason": "Corrected filled quantity",
            "expected_review_sha256": review.json()["review_sha256"],
        }
        amended = client.post(path + "/corrections", json=command)
        assert amended.status_code == 200
        updated = chart()
        assert client.post(path + "/corrections", json=command).json() == amended.json()
        assert chart() == updated
        first, second, last = updated.account_points
        assert first == day1 and second == day2
        assert last.estimated_portfolio_value == 144 and last.estimated_net_gain == 4
        assert last.estimated_cumulative_return == Decimal("0.0285714286")
        assert last.confirmed_holdings_value == day3.confirmed_holdings_value
        assert all(
            p.net_gain is None and p.cumulative_return is None and p.drawdown is None
            for p in updated.account_points
        )
