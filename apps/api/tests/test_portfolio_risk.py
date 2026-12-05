from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal as D
from uuid import uuid4

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api import portfolio_risk
from portfolio_api.domain import routes
from portfolio_api.domain.models import (
    CashPosition,
    HoldingPosition,
    HoldingSnapshot,
    Listing,
    MarketDataBatch,
    Portfolio,
    PortfolioActivityExport,
    PortfolioExportActivity,
    PriceObservation,
    Security,
)
from portfolio_api.ecb_short_term_index import SERIES, parse_index
from portfolio_api.performance_sessions import closing_session, ecb_session
from portfolio_api.portfolio_risk import ReturnClose, RiskPoint, listing_returns, point_metrics


def test_beta_alpha_and_risk_free_gap_have_independent_coverage() -> None:
    weeks = [date(2026, 1, 2) + timedelta(weeks=i) for i in range(4)]
    benchmark = dict(zip(weeks, map(D, (".01", "-.02", ".03", "-.01")), strict=True))
    returns = {day: 2 * result + D(".002") for day, result in benchmark.items()}
    cash = dict.fromkeys(weeks, D(".001"))
    point = point_metrics(RiskPoint(label="Portfolio"), returns, benchmark, cash, 4)
    assert point.beta == D(2)
    assert point.annual_alpha == D("0.156")
    assert point.annual_volatility is not None and point.annual_volatility > 0
    assert point.sharpe is not None and point.annual_return is not None
    assert point.observations == 4
    cash.pop(weeks[-1])
    missing = point_metrics(RiskPoint(label="Portfolio"), returns, benchmark, cash, 4)
    assert missing.beta == point.beta and missing.annual_return == point.annual_return
    assert missing.sharpe is None and missing.annual_alpha is None
    del returns[weeks[1]]
    insufficient = point_metrics(RiskPoint(label="Portfolio"), returns, benchmark, cash, 4)
    assert insufficient.observations == 3 and insufficient.annual_volatility is None


def test_exact_week_requires_both_closes_and_source_consistency() -> None:
    first, end, last = (date(2026, 10, d) for d in (2, 9, 16))
    batch = uuid4()
    stream = ("EXAMPLE", "ADJUSTED")
    closes = {
        first: ReturnClose(D(100), stream, batch, end),
        end: ReturnClose(D(110), stream, batch, end),
        last: ReturnClose(D(120), stream, uuid4(), last),
    }
    weeks = [first, end, last]
    rates: dict[str, dict[date, D | None]] = {
        "USD": {first: D(".90"), end: D(".85"), last: D(".91")}
    }
    expected = D(110) * D(".85") / (D(100) * D(".90")) - 1
    actual = listing_returns(closes, weeks, weeks, "USD", rates, {last})
    assert actual == {end: expected}
    del closes[end]
    assert listing_returns(closes, weeks, weeks, "USD", rates, set()) == {}


def test_ecb_index_accepts_exact_daily_series_and_rejects_conflicts() -> None:
    start, end = date(2026, 1, 2), date(2026, 1, 9)
    header = "KEY,TIME_PERIOD,OBS_VALUE,OBS_STATUS\n"
    body = f"{header}{SERIES},{start},104.213514,A\n{SERIES},{end},104.25,A\n"
    assert parse_index(body.encode(), start, end) == {start: D("104.213514"), end: D("104.25")}
    with pytest.raises(ValueError, match="Unexpected ECB series"):
        parse_index(body.replace(SERIES, "EST.B.UNRELATED.CI").encode(), start, end)
    with pytest.raises(ValueError, match="Conflicting"):
        parse_index((body + f"{SERIES},{start},104.5,A\n").encode(), start, end)


@pytest.mark.integration
def test_risk_reads_cash_flow_adjusted_account_and_exact_held_listings(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    known = datetime(2026, 7, 24, 23, tzinfo=UTC)
    weeks = portfolio_risk._week_ends(known, 26)
    monkeypatch.setattr(routes, "now", lambda: known)
    monkeypatch.setattr(
        portfolio_risk,
        "compounded_estr",
        lambda _: {ecb_session(day): D(100) + D(i) / 30 for i, day in enumerate(weeks)},
    )
    with Session(postgres_engine) as db, db.begin():
        account = Portfolio(name="Risk fixture", base_currency="EUR")
        security = Security(name="Held fixture", security_type="ETF")
        fund = Security(name="Benchmark fixture", security_type="ETF")
        db.add_all([account, security, fund])
        db.flush()
        held = Listing(security_id=security.id, ticker="RISK", venue="ETR", currency="EUR")
        benchmark = Listing(security_id=fund.id, ticker="SPYY", venue="ETR", currency="EUR")
        other_listing = Listing(security_id=security.id, ticker="ZERO", venue="AMS", currency="EUR")
        snapshot = HoldingSnapshot(
            portfolio_id=account.id,
            effective_at=known,
            recorded_at=known,
            completeness="COMPLETE",
            actor="IMPORT",
            reason="Risk fixture",
            source="test",
        )
        source = PortfolioActivityExport(
            portfolio_id=account.id,
            revision=1,
            through=weeks[-1],
            recorded_at=known,
            source_sha256="7" * 64,
            mapping_sha256="5" * 64,
            raw_data=b"fixture",
        )
        batch = MarketDataBatch(
            source_digest="1" * 64,
            provider_id="YAHOO_FINANCE",
            source_kind="PROVIDER_RESPONSE",
            provider_summary={},
            reconciliation={},
            recorded_at=known,
            source_as_of=known,
        )
        db.add_all([held, benchmark, other_listing, snapshot, source, batch])
        db.flush()
        db.info["new_snapshot_ids"] = {snapshot.id}
        try:
            db.add_all(
                [
                    HoldingPosition(snapshot_id=snapshot.id, listing_id=held.id, quantity=D(1)),
                    HoldingPosition(
                        snapshot_id=snapshot.id, listing_id=other_listing.id, quantity=D(0)
                    ),
                    CashPosition(snapshot_id=snapshot.id, currency="EUR", balance=D(100)),
                ]
            )
            db.flush()
        finally:
            db.info.pop("new_snapshot_ids")
        for i, kind in enumerate(("DEPOSIT", "BUY"), 1):
            opening = kind == "DEPOSIT"
            db.add(
                PortfolioExportActivity(
                    export_id=source.id,
                    row_number=i,
                    booking_date=weeks[0],
                    effective_at=datetime.combine(weeks[0], time.min, UTC),
                    kind=kind,
                    asset_type="CASH" if opening else "SECURITY",
                    identifier=None if opening else "XX0000000001",
                    listing_id=None if opening else held.id,
                    currency="EUR",
                    price=D(0),
                    shares=D(0 if opening else 1),
                    amount=D(200 if opening else 100),
                    fee=D(0),
                    tax=D(0),
                    cash_effect=D(200 if opening else -100),
                )
            )
        for i, day in enumerate(weeks):
            for listing in (held, benchmark):
                session_day = closing_session(listing.venue, day)
                value = D(100 + (2 if listing == held else 1) * i + (0 if i % 2 == 0 else 3))
                db.add(
                    PriceObservation(
                        listing_id=listing.id,
                        batch_id=batch.id,
                        market_date=datetime.combine(session_day, time.min, UTC),
                        recorded_at=known,
                        currency="EUR",
                        provider="YAHOO_FINANCE",
                        provider_symbol=listing.ticker,
                        price_kind="DAILY_CLOSE",
                        split_adjusted_close=value,
                        total_return_close=value,
                        adjustment_basis="ADJUSTED_TEST",
                        data_quality="PASS",
                        source_ref=f"test:{uuid4()}",
                    )
                )
        # A conflicting intraday quote never enters a weekly total-return pair.
        db.add(
            PriceObservation(
                listing_id=held.id,
                batch_id=batch.id,
                market_date=known,
                recorded_at=known,
                currency="EUR",
                provider="YAHOO_FINANCE",
                provider_symbol=held.ticker,
                price_kind="CURRENT_QUOTE",
                split_adjusted_close=D(999),
                total_return_close=D(999),
                adjustment_basis="ADJUSTED_TEST",
                data_quality="PASS",
                source_ref="test:intraday",
            )
        )
        db.flush()

        result = routes.get_portfolio_risk(account.id, db, "6M")
        assert result.through == weeks[-1] and result.risk_free_weeks == 26
        assert [point.listing_id for point in result.holdings] == [held.id]
        assert result.benchmark.listing_id == benchmark.id and result.benchmark.beta == D(1)
        assert result.portfolio.observations == result.benchmark.observations == 26
        assert result.portfolio.sharpe is not None and result.portfolio.annual_alpha is not None
        # The account contained €100 in cash. The held security grew from €100 to €152.
        assert result.portfolio.annual_return == D("0.5876000000")
        assert result.holdings[0].annual_return == D("1.3104000000")
