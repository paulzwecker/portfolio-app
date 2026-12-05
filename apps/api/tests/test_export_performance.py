from datetime import UTC, date, datetime, time
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import event, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api import activity_captures as captures
from portfolio_api import portfolio_performance, transaction_history
from portfolio_api.domain.models import (
    FxObservation,
    Listing,
    MarketDataBatch,
    Portfolio,
    PortfolioActivityCapture,
    PortfolioActivityExport,
    PortfolioExportActivity,
    PortfolioTransactionCorrection,
    PriceObservation,
    Security,
)
from portfolio_api.domain.routes import get_gain_history
from portfolio_api.export_performance import AccountBooking, account_points
from portfolio_api.export_shadow_benchmark import _quantity_bases
from portfolio_api.export_transaction_corrections import ExportBooking
from portfolio_api.performance_periods import ReturnChain
from portfolio_api.transaction_performance import DailyTotals, Settlement, Split

D = Decimal


def test_cash_replay_and_account_return_with_same_day_trades_and_external_flows() -> None:
    mon, tue, wed = (date(2024, 12, day) for day in (2, 3, 4))
    lid = uuid4()

    def row(day: date, kind: str, cash: str, qty: int = 0, external: str = "0") -> AccountBooking:
        return AccountBooking(
            Settlement(day, kind, "EUR", D(cash), D(qty), None),
            lid if kind in {"BUY", "SELL", "DIVIDEND"} else None,
            D(external),
        )

    rows = [
        row(mon, "DEPOSIT", "100", external="100"),
        row(mon, "BUY", "-81", 2),
        row(tue, "DEPOSIT", "30", external="30"),
        row(tue, "SELL", "54", -1),
        row(tue, "DIVIDEND", "1.345"),
        row(tue, "WITHDRAWAL", "-20", external="-20"),
        row(wed, "INTEREST", "2"),
        row(wed, "FEE", "-1"),
        row(wed, "TAX", "-1"),
    ]
    market = {
        mon: DailyTotals(market=D(84)),
        tue: DailyTotals(market=D(50)),
        wed: DailyTotals(market=D(45)),
    }
    opening, middle, end = account_points(rows, market, {}, mon, wed)
    assert (opening.portfolio_value, opening.cash_balance, opening.net_gain) == (
        D(103),
        D(19),
        D(3),
    )
    assert opening.cumulative_return == D("0.03")  # Includes day-one mark and trading costs.
    assert middle.cash_balance == D("84.34") and middle.portfolio_value == D("134.34")
    assert middle.net_contributed_capital == 110 and middle.net_gain == D("24.34")
    assert middle.net_dividends == D("1.345")
    middle_index = D("1.03") * D("154.345") / D("133")
    assert middle.cumulative_return == round(middle_index - 1, 10)
    assert end.cash_balance == middle.cash_balance and end.portfolio_value == D("129.34")
    assert end.drawdown == round(D("129.345") / D("134.345") - 1, 10)
    revised = account_points(
        [*rows, row(wed, "DEPOSIT", "1000", external="1000")], market, {}, mon, wed
    )
    assert revised[-1].net_gain == end.net_gain
    assert revised[-1].portfolio_value == D("1129.34")
    assert revised[:2] == [opening, middle]


def test_no_flow_gap_bridges_but_missing_external_flow_boundary_does_not() -> None:
    chain = ReturnChain()
    assert chain.close(None, D(100), D(0)) == (None, None)
    assert chain.close(D(120), D(0), D(0)) == (D("0.2"), D(0))
    assert chain.close(None, D(30), D(0)) == (None, None)
    assert chain.close(D(140), D(0), D(10)) == (D("0.2"), D(0))
    assert chain.close(None, D(0), D(10)) == (None, None)
    assert chain.close(D(150), D(0), D(0)) == (None, None)

    chain = ReturnChain()
    chain.close(D(100), D(100), D(0))
    chain.close(None, D(0), D(0))
    assert chain.close(D(150), D(20), D(0)) == (None, None)


def test_closed_market_and_fx_dates_cash_is_valued_at_each_close() -> None:
    fri, sat, mon = (date(2024, 12, day) for day in (6, 7, 9))
    rows = [AccountBooking(Settlement(fri, "DEPOSIT", "USD", D("200"), D(0), None), None, D(200))]
    rates = {"USD": {fri: D("0.8"), mon: None}}
    points = account_points(rows, {}, rates, fri, mon)
    assert [p.cash_balance for p in points] == [160, 160, 160, None]
    assert points[1].day == sat and points[1].cumulative_return == 0
    assert points[-1].portfolio_value is None and points[-1].net_contributed_capital == 160
    rates["USD"][mon] = D("0.9")
    current = account_points(rows, {}, rates, fri, mon)[-1]
    assert (current.portfolio_value, current.net_gain, current.cumulative_return) == (
        D(180),
        D(20),
        D("0.125"),
    )


def test_zero_balance_after_full_withdrawal_and_new_investment() -> None:
    chain = ReturnChain()
    assert chain.close(D(50), D(50), D(0)) == (D(0), D(0))
    assert chain.close(D(0), D(0), D(55)) == (D("0.1"), D(0))
    assert chain.close(D(0), D(0), D(0)) == (D("0.1"), D(0))
    assert chain.close(D(50), D(50), D(0)) == (D("0.1"), D(0))


def test_shadow_lot_shares_match_across_verified_actual_splits() -> None:
    mon, tue, wed, thu = (date(2024, 12, day) for day in (2, 3, 4, 5))
    lid = uuid4()
    rows = [
        AccountBooking(Settlement(mon, "BUY", "EUR", D(-100), D(2), None), lid),
        AccountBooking(Settlement(tue, "SPLIT", "EUR", None, D(0), D(5)), lid),
        AccountBooking(Settlement(wed, "SELL", "EUR", D(60), D(-5), None), lid),
        AccountBooking(Settlement(thu, "SELL", "EUR", D(75), D(-5), None), lid),
    ]
    assert _quantity_bases(rows, {lid: {tue: Split(D(5), True)}}) == {0: 2, 2: 1, 3: 1}
    assert _quantity_bases(rows, {}) == {0: 2, 2: 1, 3: 1}
    assert _quantity_bases(rows, {lid: {tue: Split(D(4), True)}}) == {0: 2, 2: None, 3: None}


@pytest.mark.integration
def test_live_endpoint_replays_complete_export_and_only_subsequent_captures(
    postgres_engine: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    mon, tue, wed, thu = (date(2024, 12, day) for day in (2, 3, 4, 5))
    known = datetime(2024, 12, 5, 23, tzinfo=UTC)
    monkeypatch.setattr(portfolio_performance, "now", lambda: known)
    with Session(postgres_engine) as db, db.begin():
        portfolio = Portfolio(name="Synthetic account", base_currency="EUR")
        security = Security(name="Synthetic security", security_type="ETF")
        db.add_all([portfolio, security])
        db.flush()
        listed = Listing(security_id=security.id, ticker="FIX", venue="XETRA", currency="EUR")
        receipt = PortfolioActivityExport(
            portfolio_id=portfolio.id,
            revision=1,
            through=tue,
            recorded_at=known.replace(hour=10),
            source_sha256="7" * 64,
            mapping_sha256="5" * 64,
            raw_data=b"fixture",
        )
        batch = MarketDataBatch(
            source_digest="1" * 64,
            source_kind="PROVIDER_RESPONSE",
            recorded_at=known,
            provider_id="TEST",
            provider_summary={},
            reconciliation={},
        )
        db.add_all([listed, receipt, batch])
        db.flush()

        def stored(
            num: int, kind: str, day: date, amount: int, qty: int = 0, unmapped: bool = False
        ) -> None:
            trade = kind in {"BUY", "SELL"}
            db.add(
                PortfolioExportActivity(
                    export_id=receipt.id,
                    row_number=num,
                    booking_date=day,
                    effective_at=datetime.combine(day, time.min, UTC),
                    kind=kind,
                    asset_type="SECURITY" if trade else "CASH",
                    identifier=("XX0000000002" if unmapped else "XX0000000001") if trade else None,
                    listing_id=listed.id if trade and not unmapped else None,
                    currency="EUR",
                    price=D(0),
                    shares=D(qty),
                    amount=D(amount),
                    fee=D(0),
                    tax=D(0),
                    cash_effect=D(-amount if kind == "BUY" else amount),
                )
            )

        stored(1, "DEPOSIT", mon, 200)
        stored(2, "BUY", mon, 100, 2)
        stored(3, "BUY", mon, 40, 1, True)
        stored(4, "SELL", tue, 45, 1, True)

        def price(day: date, value: int, kind: str = "DAILY_CLOSE") -> None:
            db.add(
                PriceObservation(
                    listing_id=listed.id,
                    batch_id=batch.id,
                    market_date=datetime.combine(day, time.min, UTC),
                    observed_at=known,
                    recorded_at=known,
                    currency="EUR",
                    provider="TEST",
                    provider_symbol="FIX",
                    price_kind=kind,
                    split_adjusted_close=D(value),
                    adjustment_basis="SPLIT_ONLY",
                    data_quality="PASS",
                    source_ref=f"fixture:{uuid4()}",
                )
            )

        price(mon, 53)
        price(tue, 55)
        price(wed, 999, "CURRENT_QUOTE")
        price(thu, 60)

        def capture(draft: captures.ActivityDraft, authorized_at: datetime) -> None:
            def stamp(_mapper: object, _conn: object, row: PortfolioActivityCapture) -> None:
                row.approved_at = authorized_at

            event.listen(PortfolioActivityCapture, "before_insert", stamp)
            try:
                preview = captures.preview_capture(db, portfolio.id, draft)
                captures.approve_capture(
                    db,
                    portfolio.id,
                    captures.CaptureApproval(
                        draft=draft,
                        expected_review_sha256=preview.review_sha256,
                        acknowledged_duplicate_id=preview.possible_duplicate_id,
                    ),
                )
            finally:
                event.remove(PortfolioActivityCapture, "before_insert", stamp)

        for day, amount in [(mon, 200), (thu, 50)]:
            cash = captures.CashBooking(
                source_sha256=str(amount)[0] * 64,
                account_label="Test",
                kind="DEPOSIT",
                currency="EUR",
                booking_date=day,
                amount=D(amount),
            )
            capture(cash, known.replace(hour=8))
        db.flush()
        history = get_gain_history(portfolio.id, db)
        assert history and history.account_source == "PARQET_EXPORT"
        assert history.account_export_through == tue and history.open_positions == 1
        assert history.closed_positions == 1
        pts = history.account_points
        assert [p.portfolio_value for p in pts] == [None, 215, None, 275]
        assert [p.net_contributed_capital for p in pts] == [200, 200, 200, 250]
        assert [p.cash_balance for p in pts] == [60, 105, 105, 155]
        assert [p.cumulative_return for p in pts] == [None, D(".075"), None, None]
        assert pts[-1].net_gain == 25
        assert any("XX0000000002" in issue for issue in history.account_coverage_issues)
        # Replacing the missing close on Wednesday repairs the flow boundary.
        price(wed, 57)
        db.flush()
        repaired = get_gain_history(portfolio.id, db)
        assert repaired and repaired.account_points[-1].cumulative_return == round(
            D(219) / 200 * D(275) / 269 - 1, 10
        )

        # An explicitly approved historical trade added after the import changes
        # holdings and cash from its actual date. The next full export absorbs it.
        buy = captures.TradeBooking(
            kind="BUY",
            currency="EUR",
            booking_date=tue,
            listing_id=listed.id,
            quantity=D(1),
            gross_cash=D(50),
            fees=D(0),
            taxes=D(0),
            account_label="Test",
            source_sha256="b" * 64,
        )
        capture(buy, known.replace(hour=11))
        with_capture = get_gain_history(portfolio.id, db)
        assert with_capture
        assert [p.portfolio_value for p in with_capture.account_points] == [None, 220, 226, 285]
        receipt = PortfolioActivityExport(
            portfolio_id=portfolio.id,
            revision=2,
            through=tue,
            recorded_at=known.replace(hour=12),
            source_sha256="8" * 64,
            mapping_sha256="5" * 64,
            raw_data=b"new fixture",
        )
        db.add(receipt)
        db.flush()
        stored(1, "DEPOSIT", mon, 200)
        stored(2, "BUY", mon, 100, 2)
        stored(3, "BUY", mon, 40, 1, True)
        stored(4, "SELL", tue, 45, 1, True)
        stored(5, "BUY", tue, 50, 1)
        db.flush()
        absorbed = get_gain_history(portfolio.id, db)
        assert absorbed and absorbed.account_points == with_capture.account_points


@pytest.mark.integration
def test_export_endpoint_keeps_shadow_cash_funded_and_accounts_independent(
    postgres_engine: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    mon, tue, wed = (date(2024, 12, day) for day in (2, 3, 4))
    known = datetime(2024, 12, 4, 23, tzinfo=UTC)
    monkeypatch.setattr(portfolio_performance, "now", lambda: known)
    with Session(postgres_engine) as db, db.begin():
        portfolio = Portfolio(name="Synthetic comparison", base_currency="EUR")
        real_security = Security(name="Synthetic holding", security_type="ETF")
        benchmark_security = Security(name="Synthetic benchmark", security_type="ETF")
        db.add_all([portfolio, real_security, benchmark_security])
        db.flush()
        held = Listing(security_id=real_security.id, ticker="FIX", venue="ETR", currency="EUR")
        benchmark = Listing(
            security_id=benchmark_security.id, ticker="SPYY", venue="ETR", currency="EUR"
        )
        receipt = PortfolioActivityExport(
            portfolio_id=portfolio.id,
            revision=1,
            through=wed,
            recorded_at=known,
            source_sha256="7" * 64,
            mapping_sha256="5" * 64,
            raw_data=b"comparison fixture",
        )
        source = MarketDataBatch(
            source_digest="9" * 64,
            source_kind="PROVIDER_RESPONSE",
            recorded_at=known,
            provider_id="TEST",
            provider_summary={},
            reconciliation={},
        )
        db.add_all([held, benchmark, receipt, source])
        db.flush()
        for row, (day, kind, cash, shares, hour, fee) in enumerate(
            (
                (mon, "DEPOSIT", 100, 0, 7, 0),
                (mon, "BUY", -100, 10, 10, 0),
                (tue, "BUY", -80, 4, 17, 1),
                (tue, "SELL", 100, 5, 8, 0),
                (wed, "WITHDRAWAL", -18, 0, 11, 0),
            ),
            start=1,
        ):
            trade = kind in {"BUY", "SELL"}
            db.add(
                PortfolioExportActivity(
                    export_id=receipt.id,
                    row_number=row,
                    booking_date=day,
                    effective_at=datetime.combine(day, time(hour), UTC),
                    kind=kind,
                    asset_type="SECURITY" if trade else "CASH",
                    identifier="XX0000000001" if trade else None,
                    listing_id=held.id if trade else None,
                    currency="EUR",
                    price=D(0),
                    shares=D(shares),
                    amount=D(abs(cash) - fee),
                    fee=D(fee),
                    tax=D(0),
                    cash_effect=D(cash),
                )
            )
        for listing, value in ((held, 10), (benchmark, 20)):
            for day in (mon, tue, wed):
                db.add(
                    PriceObservation(
                        listing_id=listing.id,
                        batch_id=source.id,
                        market_date=datetime.combine(day, time.min, UTC),
                        observed_at=known,
                        recorded_at=known,
                        currency="EUR",
                        provider="TEST",
                        provider_symbol=listing.ticker,
                        price_kind="DAILY_CLOSE",
                        split_adjusted_close=D(20 if day != mon else value),
                        adjustment_basis="SPLIT_ONLY",
                        data_quality="PASS",
                        source_ref=f"fixture:{uuid4()}",
                    )
                )
        db.flush()
        history = get_gain_history(portfolio.id, db)
        assert history and history.shadow_benchmark
        shadow = history.shadow_benchmark
        assert shadow.ticker == "SPYY" and not shadow.issues
        assert [p.portfolio_value for p in history.account_points] == [100, 200, 182]
        assert [p.cash_balance for p in history.account_points] == [0, 20, 2]
        assert [p.cash_balance for p in shadow.points] == [0, 0, 0]
        assert [p.purchase_shortfall for p in shadow.points] == [0, 30, 0]
        assert [p.withdrawal_funding_sale for p in shadow.points] == [0, 0, 18]
        assert [p.portfolio_value for p in shadow.points] == [100, 100, 82]
        assert [p.cumulative_return for p in shadow.points] == [0, 0, 0]
        all_history = next(row for row in history.period_kpis if row.period == "All")
        assert all_history.actual.ttwror == history.account_points[-1].cumulative_return
        assert all_history.shadow and all_history.shadow.ttwror == D(0)
        assert all_history.shadow.annualized_irr == D(0)
        assert all_history.shadow.net_dividends == D(0)
        assert all_history.actual.max_drawdown == all_history.shadow.max_drawdown == D(0)
        assert [p.net_gain for p in shadow.points] == [D(0), D(0), D(0)]
        assert [p.drawdown for p in shadow.points] == [D(0), D(0), D(0)]

        # An amended deposit denominated in USD revises real daily FX exposure.
        # The cash-funded EUR benchmark converts the same deposit once on its day.
        fx_source = MarketDataBatch(
            source_digest="a" * 64,
            source_kind="PROVIDER_RESPONSE",
            recorded_at=known,
            provider_id="ECB_REFERENCE",
            provider_summary={},
            reconciliation={},
        )
        db.add(fx_source)
        db.flush()
        for day, rate in ((mon, "0.8"), (tue, "0.9"), (wed, "0.7")):
            db.add(
                FxObservation(
                    base_currency="USD",
                    quote_currency="EUR",
                    rate=D(rate),
                    batch_id=fx_source.id,
                    effective_at=datetime.combine(day, time.min, UTC),
                    recorded_at=known,
                    provider="ECB_REFERENCE",
                    source="fixture",
                    actor="IMPORT",
                    reason="synthetic rate",
                )
            )
        deposit = db.scalars(
            select(PortfolioExportActivity).where(
                PortfolioExportActivity.export_id == receipt.id,
                PortfolioExportActivity.kind == "DEPOSIT",
            )
        ).one()
        current = transaction_history.detail(db, portfolio.id, deposit.id)
        draft = ExportBooking.from_row(deposit).model_copy(update={"currency": "USD"})
        preview = transaction_history.preview_correction(
            db,
            portfolio.id,
            deposit.id,
            transaction_history.CorrectionPreview(
                expected_version_sha256=current.version_sha256, draft=draft
            ),
        )

        def mark_known(
            _mapper: object, _conn: object, edit: PortfolioTransactionCorrection
        ) -> None:
            edit.recorded_at = known

        event.listen(PortfolioTransactionCorrection, "before_insert", mark_known)
        try:
            transaction_history.correct(
                db,
                portfolio.id,
                deposit.id,
                transaction_history.CorrectionCreate(
                    expected_review_sha256=preview.review_sha256,
                    expected_version_sha256=current.version_sha256,
                    draft=draft,
                    reason="Reviewed settlement currency",
                ),
            )
        finally:
            event.remove(PortfolioTransactionCorrection, "before_insert", mark_known)
        corrected = get_gain_history(portfolio.id, db)
        assert corrected and corrected.shadow_benchmark
        assert [p.portfolio_value for p in corrected.account_points] == [80, 190, 152]
        assert [p.portfolio_value for p in corrected.shadow_benchmark.points] == [80, 80, 62]
        period = next(p for p in corrected.period_kpis if p.period == "All")
        assert period.actual.ttwror == D("1.125") and period.shadow and period.shadow.ttwror == 0
        assert deposit.currency == "EUR"


def test_securities_only_file_has_no_opening_cash_or_account_nav() -> None:
    day = date(2024, 12, 2)
    activity = AccountBooking(Settlement(day, "BUY", "EUR", D(-100), D(1), None), uuid4())
    market = {day: DailyTotals(market=D(110))}
    point = account_points([activity], market, {}, day, day, cash_account_tracked=False)[0]
    assert point.cash_balance is point.portfolio_value is point.net_contributed_capital is None
    assert point.net_gain is point.cumulative_return is None


def test_tracked_cash_preserves_signed_balances() -> None:
    day = date(2024, 12, 2)
    rows = [
        AccountBooking(Settlement(day, "DEPOSIT", "EUR", D(50), D(0), None), None, D(50)),
        AccountBooking(Settlement(day, "BUY", "EUR", D(-100), D(1), None), uuid4()),
    ]
    point = account_points(rows, {day: DailyTotals(market=D(110))}, {}, day, day)[0]
    assert (point.cash_balance, point.portfolio_value, point.net_gain) == (D(-50), D(60), D(10))
