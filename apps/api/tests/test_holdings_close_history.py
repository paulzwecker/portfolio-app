from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.domain.models import (
    CashPosition,
    ExternalIngestionRun,
    FxObservation,
    HoldingPosition,
    HoldingSnapshot,
    Listing,
    MarketDataBatch,
    Portfolio,
    PriceObservation,
    Security,
)
from portfolio_api.holdings_close_dates import latest_closed_weekday
from portfolio_api.holdings_close_history import (
    RECEIPTS,
    CloseQuotes,
    estimated_close_quotes,
    paired_close_quotes,
    projected_values,
    provider_report,
    record_close_inputs,
)
from portfolio_api.market_sessions import listing_close_session
from portfolio_api.portfolio_performance import performance_history


def test_before_market_close_and_weekend_use_previous_completed_weekday() -> None:
    assert latest_closed_weekday(datetime(2026, 12, 2, 13, tzinfo=UTC)).isoformat() == "2026-12-01"
    assert latest_closed_weekday(datetime(2026, 12, 2, 23, tzinfo=UTC)).isoformat() == "2026-12-02"
    assert latest_closed_weekday(datetime(2026, 12, 7, 1, tzinfo=UTC)).isoformat() == "2026-12-04"


def test_all_venue_aliases_use_the_reviewed_local_holiday_calendar() -> None:
    known = datetime(2026, 12, 24, 23, tzinfo=UTC)
    expected = known.date() - timedelta(days=1)
    for venue in ("ETR", "XETR", "XETRA", "CPH", "XCSE"):
        assert listing_close_session(known.date(), venue, known) == expected
    for venue in ("NYSE", "NASDAQ", "AMS", "XAMS", "UNKNOWN"):
        assert listing_close_session(known.date(), venue, known) == known.date()


@pytest.mark.integration
def test_market_receipts_pair_by_run_and_frozen_snapshot_without_creating_performance(
    postgres_engine: Engine,
) -> None:
    known = datetime(2026, 12, 1, 23, tzinfo=UTC)
    date_price = known.replace(hour=0)
    stamp = known - timedelta(days=1)
    with Session(postgres_engine) as db:
        portfolio = Portfolio(name="History fixture", base_currency="EUR")
        security = Security(name="Fund", security_type="ETF")
        db.add_all([portfolio, security])
        db.flush()
        listed = Listing(security_id=security.id, ticker="FIX", venue="NASDAQ", currency="USD")
        snap = HoldingSnapshot(
            portfolio_id=portfolio.id,
            effective_at=stamp,
            recorded_at=stamp,
            completeness="COMPLETE",
            actor="LOCAL_USER",
            reason="Confirmation",
        )
        batches = [
            MarketDataBatch(
                source_digest="1" * 64,
                source_kind="PROVIDER_RESPONSE",
                recorded_at=known,
                provider_id="YAHOO_FINANCE",
                provider_summary={},
                reconciliation={},
            ),
            MarketDataBatch(
                source_digest="2" * 64,
                source_kind="PROVIDER_RESPONSE",
                recorded_at=known,
                provider_id="ECB_REFERENCE",
                provider_summary={},
                reconciliation={},
            ),
        ]
        db.add_all([listed, snap, *batches])
        db.flush()
        db.info["new_snapshot_ids"] = {snap.id}
        db.add_all(
            [
                HoldingPosition(snapshot_id=snap.id, listing_id=listed.id, quantity=3),
                CashPosition(snapshot_id=snap.id, currency="EUR", balance=4),
            ]
        )
        db.add(
            PriceObservation(
                listing_id=listed.id,
                market_date=date_price,
                recorded_at=known,
                observed_at=known,
                batch_id=batches[0].id,
                provider_close=Decimal(12),
                currency="USD",
                provider="YAHOO_FINANCE",
                provider_symbol="FIX",
                adjustment_basis="UNADJUSTED_NATIVE_CLOSE",
                data_quality="PASS",
                source_ref=f"fixture:{uuid4()}",
            )
        )
        db.add(
            FxObservation(
                base_currency="USD",
                quote_currency="EUR",
                rate=Decimal("0.8"),
                effective_at=date_price,
                observed_at=known,
                recorded_at=known,
                batch_id=batches[1].id,
                data_quality="PASS",
                actor="IMPORT",
                provider="ECB_REFERENCE",
                source="fixture",
                reason="Fixture",
                source_ref=f"fixture:{uuid4()}",
            )
        )
        market = ExternalIngestionRun(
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
        fx = ExternalIngestionRun(
            domain="FX",
            provider_id="ECB_REFERENCE",
            idempotency_key=str(uuid4()),
            started_at=known,
            requested_at=known,
            finished_at=known,
            status="COMPLETE",
            request_scope={},
            report={"status": "COMPLETE"},
        )
        db.add_all([market, fx])
        db.commit()
        db.info.pop("new_snapshot_ids", None)
        snapmap = {snap.id: snap}
        market_result = {
            "status": "PARTIAL",
            "domains": [
                {"domain": "CORPORATE_ACTIONS", "status": "PARTIAL"},
                {"domain": "MARKET_DATA", "status": "COMPLETE", "run_id": str(market.id)},
            ],
        }
        fx_result = {"domains": [{"domain": "FX", "status": "COMPLETE", "run_id": str(fx.id)}]}
        assert (
            record_close_inputs(db, market_result, snap, 800, "MARKET_DATA", known, known)
            == "READY"
        )
        assert (
            projected_values(db, snapmap, paired_close_quotes(db, portfolio.id, snapmap, known))
            == {}
        )
        assert record_close_inputs(db, fx_result, snap, 900, "FX", known, known) == "READY"
        assert (
            projected_values(db, snapmap, paired_close_quotes(db, portfolio.id, snapmap, known))
            == {}
        )
        assert record_close_inputs(db, fx_result, snap, 800, "FX", known, known) == "READY"
        assert (
            record_close_inputs(db, fx_result, snap, 800, "FX", known, known) == "ALREADY_RECORDED"
        )
        assert projected_values(
            db, snapmap, paired_close_quotes(db, portfolio.id, snapmap, known)
        ) == {date_price.date(): (Decimal("32.80"), stamp.date())}
        assert projected_values(db, snapmap, paired_close_quotes(db, uuid4(), snapmap, known)) == {}
        # A booking can introduce a listing and currency outside the frozen snapshot.
        day = known.date()
        original = {day: CloseQuotes(snap.id, known, {}, {"EUR": Decimal(1)})}
        supplemental = estimated_close_quotes(
            db, original, {listed.id: day}, {"USD": day, "GBP": day}, snapmap
        )
        assert supplemental[day].prices == {listed.id: Decimal(12)}
        assert supplemental[day].rates == {"EUR": Decimal(1), "USD": Decimal("0.8")}
        assert original[day].prices == {} and set(original[day].rates) == {"EUR"}
        assert (
            estimated_close_quotes(db, original, {listed.id: day + timedelta(days=1)}, {}, snapmap)
            == original
        )
        # Evidence first recorded after the qualifying receipt is ineligible.
        earlier = {day: CloseQuotes(snap.id, known - timedelta(seconds=1), {}, {})}
        assert (
            estimated_close_quotes(db, earlier, {listed.id: day}, {"USD": day}, snapmap) == earlier
        )
        from portfolio_api.domain.queries import market_refresh_status

        assert all(RECEIPTS not in run.report for run in market_refresh_status(db).runs)
        assert provider_report(market.report) == {"status": "COMPLETE"}
        assert RECEIPTS not in provider_report(fx.report)
        history = performance_history(db, portfolio.id, "EUR")
        assert history is not None
        point = history.account_points[-1]
        assert (
            point.confirmed_holdings_value == Decimal("32.80")
            and point.holdings_confirmed_day == stamp.date()
        )
        assert (
            point.portfolio_value is None
            and point.cumulative_return is None
            and point.net_gain is None
            and point.drawdown is None
        )
        # A complete workflow cannot manufacture a close or rate if the day is absent.
        later = known + timedelta(days=1)
        assert (
            record_close_inputs(db, market_result, snap, 901, "MARKET_DATA", later, later)
            == "MISSING_HELD_CLOSE"
        )
        assert (
            record_close_inputs(db, fx_result, snap, 901, "FX", later, later)
            == "MISSING_HELD_ECB_RATE"
        )
        assert later.date() not in projected_values(
            db, snapmap, paired_close_quotes(db, portfolio.id, snapmap, known)
        )


@pytest.mark.integration
def test_eur_only_holdings_project_from_the_required_market_domain(postgres_engine: Engine) -> None:
    known = datetime(2026, 12, 1, 23, tzinfo=UTC)
    with Session(postgres_engine) as db:
        portfolio = Portfolio(name="EUR only", base_currency="EUR")
        fund = Security(name="EUR fund", security_type="ETF")
        db.add_all([portfolio, fund])
        db.flush()
        listed = Listing(security_id=fund.id, ticker="EUR", venue="XETR", currency="EUR")
        snap = HoldingSnapshot(
            portfolio_id=portfolio.id,
            effective_at=known - timedelta(days=1),
            recorded_at=known - timedelta(days=1),
            actor="LOCAL_USER",
            reason="Confirmed",
            completeness="COMPLETE",
        )
        batch = MarketDataBatch(
            source_digest="3" * 64,
            source_kind="PROVIDER_RESPONSE",
            recorded_at=known,
            provider_id="YAHOO_FINANCE",
            provider_summary={},
            reconciliation={},
        )
        market = ExternalIngestionRun(
            domain="MARKET_DATA",
            provider_id="YAHOO_FINANCE",
            idempotency_key=str(uuid4()),
            started_at=known,
            requested_at=known,
            finished_at=known,
            status="COMPLETE",
            request_scope={},
            report={},
        )
        db.add_all([listed, snap, batch, market])
        db.flush()
        db.info["new_snapshot_ids"] = {snap.id}
        db.add(HoldingPosition(snapshot_id=snap.id, listing_id=listed.id, quantity=2))
        db.add(
            PriceObservation(
                listing_id=listed.id,
                market_date=known.replace(hour=0),
                observed_at=None,
                recorded_at=known,
                batch_id=batch.id,
                currency="EUR",
                provider="YAHOO_FINANCE",
                provider_symbol="EUR",
                split_adjusted_close=Decimal(10),
                adjustment_basis="SPLIT_ADJUSTED",
                data_quality="PASS",
                source_ref=f"fixture:{uuid4()}",
            )
        )
        db.commit()
        db.info.pop("new_snapshot_ids", None)
        snapmap = {snap.id: snap}
        result = {
            "domains": [{"domain": "MARKET_DATA", "status": "COMPLETE", "run_id": str(market.id)}]
        }
        assert (
            record_close_inputs(db, {}, snap, 701, "MARKET_DATA", known, known)
            == "DOMAIN_INCOMPLETE"
        )
        assert record_close_inputs(db, result, snap, 701, "MARKET_DATA", known, known) == "READY"
        assert paired_close_quotes(db, portfolio.id, snapmap, known - timedelta(seconds=1)) == {}
        pair = paired_close_quotes(db, portfolio.id, snapmap, known)
        assert projected_values(db, snapmap, pair)[known.date()] == (
            Decimal(20),
            snap.effective_at.date(),
        )
        # A corrupt receipt in an otherwise valid run is isolated from other dates and scopes.
        receipts = dict(market.report[RECEIPTS])  # type: ignore[call-overload]
        receipts[str(portfolio.id)] = {
            **receipts[str(portfolio.id)],
            "broken": {"status": "READY", "day": "invalid"},
        }
        market.report = {**market.report, RECEIPTS: receipts}
        db.commit()
        assert paired_close_quotes(db, portfolio.id, snapmap, known) == pair


@pytest.mark.integration
@pytest.mark.parametrize("quality", ["INVALID", "DATA_CHECK"])
def test_fx_withheld_when_known_correction_supersedes_verified_rate(
    postgres_engine: Engine, quality: str
) -> None:
    from portfolio_api.domain.queries import _fx_rate_details
    from portfolio_api.holdings_close_history import _fx_inputs

    day = datetime(2026, 12, 1, tzinfo=UTC)
    first, correction, receipt_time = (day + timedelta(hours=h) for h in (16, 17, 18))
    with Session(postgres_engine) as db:
        batches = [
            MarketDataBatch(
                source_digest=digest * 64,
                source_kind="PROVIDER_RESPONSE",
                provider_id="ECB_REFERENCE",
                recorded_at=at,
                provider_summary={},
                reconciliation={},
            )
            for digest, at in [("1", first), ("2", receipt_time)]
        ]
        db.add_all(batches)
        db.flush()

        def rate(batch: MarketDataBatch, observed: datetime, status: str) -> FxObservation:
            return FxObservation(
                base_currency="USD",
                quote_currency="EUR",
                rate=Decimal("0.8"),
                effective_at=day,
                observed_at=observed,
                recorded_at=observed,
                batch_id=batch.id,
                data_quality=status,
                actor="IMPORT",
                provider="ECB_REFERENCE",
                source="fixture",
                reason="Fixture",
                source_ref=f"fixture:{uuid4()}",
            )

        good = rate(batches[0], first, "PASS")
        db.add(good)
        db.flush()
        issue = rate(batches[1], correction, quality)
        issue.supersedes_observation_id = good.id
        db.add(issue)
        db.flush()
        assert _fx_inputs(db, {"USD"}, day.date(), correction) == ("READY", [str(good.id)])
        assert _fx_inputs(db, {"USD"}, day.date(), receipt_time) == ("UNVERIFIED_ECB_RATE", [])
        assert _fx_rate_details(db, "USD", "EUR", correction, known_at=correction)[0] == Decimal(
            "0.8"
        )
        assert _fx_rate_details(db, "USD", "EUR", receipt_time, known_at=receipt_time)[0] is None
        assert _fx_inputs(
            db, {"USD"}, day.date() + timedelta(days=1), receipt_time + timedelta(days=1)
        ) == ("MISSING_HELD_ECB_RATE", [])


@pytest.mark.integration
@pytest.mark.parametrize("invalidate", [False, True])
def test_same_session_observations_with_distinct_instants_preserve_corrections_and_conflicts(
    postgres_engine: Engine, invalidate: bool
) -> None:
    from portfolio_api.holdings_close_history import _price_inputs
    from portfolio_api.portfolio_performance import _snapshot_value

    day = datetime(2026, 12, 1, tzinfo=UTC)
    first = day + timedelta(hours=19)
    correction = first + timedelta(minutes=30)
    with Session(postgres_engine) as db:
        portfolio = Portfolio(name="Corrections", base_currency="EUR")
        fund = Security(name="Fund", security_type="ETF")
        db.add_all([portfolio, fund])
        db.flush()
        listed = Listing(security_id=fund.id, ticker="FIX", venue="XETR", currency="EUR")
        db.add(listed)
        db.flush()
        snaps = []
        for cutoff in (first, correction):
            snap = HoldingSnapshot(
                portfolio_id=portfolio.id,
                effective_at=cutoff,
                recorded_at=cutoff,
                actor="LOCAL_USER",
                reason="Confirmation",
                completeness="COMPLETE",
            )
            db.add(snap)
            db.flush()
            db.info["new_snapshot_ids"] = {snap.id}
            db.add(HoldingPosition(snapshot_id=snap.id, listing_id=listed.id, quantity=2))
            db.flush()
            snaps.append(snap)

        def price(
            market: datetime, observed: datetime, value: str, quality: str
        ) -> PriceObservation:
            return PriceObservation(
                listing_id=listed.id,
                market_date=market,
                recorded_at=observed,
                observed_at=observed,
                currency="EUR",
                data_quality=quality,
                provider="YAHOO_FINANCE",
                provider_symbol="FIX",
                provider_close=Decimal(value),
                adjustment_basis="UNADJUSTED_NATIVE_CLOSE" if invalidate else "SPLIT_ADJUSTED",
                split_adjusted_close=None if invalidate else Decimal(value),
                source_ref=f"fixture:{uuid4()}",
            )

        batch = MarketDataBatch(
            source_digest="4" * 64,
            source_kind="PROVIDER_RESPONSE",
            provider_id="YAHOO_FINANCE",
            recorded_at=first,
            provider_summary={},
            reconciliation={},
        )
        db.add(batch)
        db.flush()
        good = price(day + timedelta(hours=16), first, "10", "PASS")
        good.batch_id = batch.id
        db.add(good)
        db.flush()
        revision = price(day, correction, "7", "INVALID" if invalidate else "PASS")
        if invalidate:
            revision.supersedes_observation_id = good.id
        db.add(revision)
        db.flush()
        assert _snapshot_value(db, snaps[0]) == Decimal(20)
        assert _snapshot_value(db, snaps[1]) is None
        borrowed = {day.date(): CloseQuotes(snaps[0].id, correction, {}, {"EUR": Decimal(1)})}
        assert not estimated_close_quotes(
            db, borrowed, {listed.id: day.date()}, {}, {snaps[0].id: snaps[0]}
        )[day.date()].prices
        assert _price_inputs(db, snaps[0], [listed], day.date(), first) == ("READY", [str(good.id)])
        assert _price_inputs(db, snaps[1], [listed], day.date(), correction) == (
            "UNVERIFIED_HELD_CLOSE",
            [],
        )
