"""Recompute the signed-in securities chart after a source correction."""

from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api import portfolio_performance, transaction_history
from portfolio_api.domain.models import (
    HoldingReturnReview,
    Listing,
    MarketDataBatch,
    Portfolio,
    PortfolioGainHistory,
    PriceObservation,
    Security,
)
from portfolio_api.domain.routes import get_gain_history
from portfolio_api.transaction_performance import DailyTotals, Settlement, Split, _accumulate


@pytest.mark.integration
def test_read_replays_corrected_booking_and_replacement_close(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    known = datetime(2024, 12, 5, 10, tzinfo=UTC)
    monkeypatch.setattr(portfolio_performance, "now", lambda: known)
    with Session(postgres_engine) as db, db.begin():
        portfolio = Portfolio(name="Securities fixture", base_currency="EUR")
        fund = Security(name="Fixture", security_type="ETF")
        batch = MarketDataBatch(
            source_digest="1" * 64,
            source_kind="PROVIDER_RESPONSE",
            recorded_at=known,
            provider_id="TEST",
            provider_summary={},
            reconciliation={},
        )
        db.add_all([portfolio, fund, batch])
        db.flush()
        listed = Listing(security_id=fund.id, ticker="FIX", venue="XETRA", currency="EUR")
        db.add(listed)
        db.flush()
        buy = {"kind": "BUY", "day": "2024-12-02", "shares": "2", "amount": "100"}
        evidence = {
            "currency": "EUR",
            "quote_currency": "EUR",
            "close": "55",
            "quote_units_per_base": "1",
            "broker_ref": "fixture",
            "price_ref": "fixture",
            "fx_ref": "fixture",
            "split_refs": [],
            "activities": [buy],
        }
        db.add(
            HoldingReturnReview(
                portfolio_id=portfolio.id,
                listing_id=listed.id,
                through=date(2024, 12, 4),
                recorded_at=known,
                evidence=evidence,
            )
        )

        def price(day: date, value: str, kind: str = "DAILY_CLOSE") -> PriceObservation:
            return PriceObservation(
                listing_id=listed.id,
                batch_id=batch.id,
                market_date=datetime.combine(day, datetime.min.time(), UTC),
                observed_at=known,
                recorded_at=known,
                currency="EUR",
                provider="TEST",
                provider_symbol="FIX",
                price_kind=kind,
                split_adjusted_close=Decimal(value),
                adjustment_basis="SPLIT_ONLY",
                data_quality="PASS",
                source_ref=f"fixture:{uuid4()}",
            )

        end = date(2024, 12, 4)
        original = price(end, "59")
        db.add_all(
            [
                price(date(2024, 12, 2), "55"),
                price(date(2024, 12, 3), "999", "CURRENT_QUOTE"),
                original,
            ]
        )
        db.flush()
        history = get_gain_history(portfolio.id, db)
        assert history and history.securities_source == "TRANSACTIONS"
        assert [p.gain for p in history.points] == [10, None, 18]
        assert history.points[-1].covered_market_value == 118
        assert history.points[-1].covered_cumulative_return == round(Decimal(118) / 110 - 1, 10)
        booking = transaction_history.transactions(db, portfolio.id)[0]
        assert isinstance(booking.draft, transaction_history.HistoricBooking)
        transaction_history.correct(
            db,
            portfolio.id,
            booking.id,
            transaction_history.CorrectionCreate(
                expected_version_sha256=booking.version_sha256,
                reason="Verified settlement",
                draft=booking.draft.model_copy(update={"amount": Decimal(101)}),
            ),
        )
        revised = price(end, "60")
        revised.supersedes_observation_id = original.id
        db.add(revised)
        db.flush()
        updated = get_gain_history(portfolio.id, db)
        assert updated and [p.gain for p in updated.points] == [9, None, 19]
        assert updated.points[-1].covered_market_value == 120
        assert get_gain_history(portfolio.id, db, "published") is None
        assert db.scalar(select(func.count()).select_from(PortfolioGainHistory)) == 0
        db.add(
            PortfolioGainHistory(
                portfolio_id=portfolio.id,
                report={
                    "portfolio_id": str(portfolio.id),
                    "open_positions": 1,
                    "closed_positions": 2,
                    "provisional": [],
                    "excluded": [],
                    "points": [{"day": "2024-12-02", "gain": "6"}],
                },
            )
        )
        db.flush()
        live = get_gain_history(portfolio.id, db)
        archive = get_gain_history(portfolio.id, db, "published")
        assert live and live.has_published_securities and live.points[-1].gain == 19
        assert archive and archive.securities_source == "PUBLISHED" and archive.points[-1].gain == 6


def test_split_cash_fx_exit_and_unverified_session() -> None:
    first, split, end = date(2026, 11, 30), date(2026, 12, 1), date(2026, 12, 2)
    D = Decimal
    events = [
        Settlement(first, "BUY", "USD", D("-100"), D(2), None),
        Settlement(split, "SPLIT", "EUR", None, D(0), D(2)),
        Settlement(end, "SELL", "EUR", D(125), D(-4), None),
        Settlement(end, "DIVIDEND", "EUR", D(3), D(0), None),
    ]
    totals: dict[date, DailyTotals] = {}
    qty, anchor = _accumulate(
        totals,
        events,
        {first: D(55), split: D(30)},
        "USD",
        frozenset(),
        {"USD": {first: D("0.8"), split: D("0.9")}},
        {split: Split(D(2), True)},
        end,
        split,
    )
    assert (qty, anchor) == (D(0), D(4))
    assert totals[first] == DailyTotals(D(88), D(-80), D(80))
    assert totals[split] == DailyTotals(D(108), D(-80), D(80))
    assert totals[end] == DailyTotals(D(0), D(48), D(80))
    missing: dict[date, DailyTotals] = {}
    _accumulate(
        missing,
        events,
        {first: D(55)},
        "USD",
        frozenset(),
        {},
        {split: Split(D(2), True)},
        end,
        None,
    )
    assert missing[split].market is None and missing[end].net_cash is None


def test_dividend_before_first_purchase_requires_an_opening_position() -> None:
    first, end = date(2026, 12, 1), date(2026, 12, 2)
    totals: dict[date, DailyTotals] = {}
    qty, _ = _accumulate(
        totals,
        [
            Settlement(first, "DIVIDEND", "EUR", Decimal(3), Decimal(0), None),
            Settlement(end, "BUY", "EUR", Decimal(-50), Decimal(1), None),
        ],
        {first: Decimal(49), end: Decimal(51)},
        "EUR",
        frozenset(),
        {},
        {},
        end,
        None,
    )
    assert qty is None and totals[first].market is None and totals[end].market is None
