from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import (
    CashPosition,
    FxObservation,
    HoldingPosition,
    HoldingSnapshot,
    Listing,
    Portfolio,
    PortfolioGainHistory,
    PriceObservation,
    Security,
)
from portfolio_api.domain.routes import get_gain_history
from portfolio_api.portfolio_performance import (
    DailyAccountMark,
    PublishedSecurityCapital,
    SecurityCapitalMark,
    account_performance,
    apply_security_capital,
    gain_points_digest,
)


def test_contributions_and_withdrawals_never_create_return_or_drawdown() -> None:
    start = date(2024, 1, 1)
    amounts = [(100, 100), (160, 50), (112, -32), (122, 10), (0, -122)]
    points = list(
        account_performance(
            [
                DailyAccountMark(
                    day=start + timedelta(days=i),
                    closing_nav=Decimal(nav),
                    net_external_flow=Decimal(flow),
                )
                for i, (nav, flow) in enumerate(amounts)
            ]
        ).values()
    )
    assert [p.net_gain for p in points] == [0, 10, -6, -6, -6]
    assert [p.cumulative_return for p in points] == [
        0,
        Decimal("0.1"),
        Decimal("-0.01"),
        Decimal("-0.01"),
        Decimal("-0.01"),
    ]
    assert [p.drawdown for p in points] == [0, 0, Decimal("-0.1"), Decimal("-0.1"), Decimal("-0.1")]


@pytest.mark.parametrize(
    "flow,net_gain,linked",
    [
        (None, None, None),
        (Decimal(10), Decimal(-20), None),
        (Decimal(0), Decimal(-10), Decimal("-0.1")),
    ],
)
def test_unvalued_flow_boundary_and_bridge_over_known_zero_flow(
    flow: Decimal | None,
    net_gain: Decimal | None,
    linked: Decimal | None,
) -> None:
    dates = [date(2024, 3, n) for n in (1, 2, 3, 5)]
    points = account_performance(
        [
            DailyAccountMark(day=day, closing_nav=nav, net_external_flow=external)
            for day, nav, external in zip(
                dates,
                [Decimal(100), None, Decimal(90), Decimal(120)],
                [None, flow, Decimal(0), Decimal(0)],
                strict=True,
            )
        ]
    )
    assert points[dates[1]].cumulative_return is None
    assert points[dates[2]].net_gain == net_gain
    assert points[dates[2]].cumulative_return == points[dates[2]].drawdown == linked
    assert points[dates[3]].net_gain is None and points[dates[3]].drawdown is None
    assert points[dates[3]].portfolio_value == 120


def test_covered_security_returns_bind_exact_dates_gains_and_reinvested_purchase_capital() -> None:
    days = [date(2024, 1, n) for n in range(1, 5)]
    points = [
        s.GainPoint(day=d, gain=gain)
        for d, gain in zip(days, [Decimal(0), Decimal(10), None, Decimal(50)], strict=True)
    ]
    history = s.GainHistory(
        portfolio_id=uuid4(),
        open_positions=1,
        closed_positions=1,
        provisional=[],
        excluded=["OUT"],
        points=points,
    )
    marks = [
        SecurityCapitalMark(day=d, covered_market_value=market, cumulative_purchases=cost)
        for d, market, cost in zip(days, [0, 110, None, 70], [0, 100, 100, 200], strict=True)
    ]
    publication = PublishedSecurityCapital(
        methodology="covered-securities-eur-purchases-v1",
        source_ref="private:reviewed-synthetic-capital",
        gain_points_sha256=gain_points_digest(points),
        marks=marks,
    )
    apply_security_capital(history, publication)
    assert [p.return_on_purchases for p in points] == [None, Decimal("0.1"), None, Decimal("0.25")]
    assert [p.covered_market_value for p in points] == [0, 110, None, 70]
    assert not history.account_points
    with pytest.raises(ValueError, match="different gain history"):
        apply_security_capital(
            history, publication.model_copy(update={"gain_points_sha256": "0" * 64})
        )
    with pytest.raises(ValueError, match="chronological capital marks"):
        apply_security_capital(
            history, publication.model_copy(update={"marks": [marks[0], marks[0]]})
        )
    bad_cost = marks[-1].model_copy(update={"cumulative_purchases": Decimal(80)})
    with pytest.raises(ValueError, match="purchases cannot decrease"):
        apply_security_capital(
            history, publication.model_copy(update={"marks": [*marks[:-1], bad_cost]})
        )


def test_linked_covered_securities_return_and_drawdown_remove_buys_and_distributions() -> None:
    days = [date(2024, 4, n) for n in (1, 2, 3, 4, 5, 6, 8, 9)]
    # Open, double invested capital, sell part, sell the balance, sit out a
    # day, reinvest, then skip a day of coverage. Neither sale is a drawdown.
    gains = [0, 20, -2, -2, -2, 8, 8, 8]
    values = [100, 220, 98, 0, 0, 110, 110, 110]
    purchases = [100, 200, 200, 200, 200, 300, 300, 300]
    points = [s.GainPoint(day=d, gain=Decimal(g)) for d, g in zip(days, gains, strict=True)]
    history = s.GainHistory(
        portfolio_id=uuid4(),
        open_positions=1,
        closed_positions=0,
        provisional=[],
        excluded=[],
        points=points,
    )
    publication = PublishedSecurityCapital(
        methodology="covered-securities-eur-purchases-v1",
        source_ref="private:reviewed-synthetic-capital",
        gain_points_sha256=gain_points_digest(points),
        marks=[
            SecurityCapitalMark(
                day=d, covered_market_value=Decimal(v), cumulative_purchases=Decimal(c)
            )
            for d, v, c in zip(days, values, purchases, strict=True)
        ],
    )
    apply_security_capital(history, publication)
    assert [p.covered_cumulative_return for p in points] == [
        0,
        Decimal("0.1"),
        Decimal("-0.01"),
        Decimal("-0.01"),
        Decimal("-0.01"),
        Decimal("0.089"),
        None,
        None,
    ]
    assert [p.covered_drawdown for p in points] == [
        0,
        0,
        Decimal("-0.1"),
        Decimal("-0.1"),
        Decimal("-0.1"),
        Decimal("-0.01"),
        None,
        None,
    ]
    assert points[1].return_on_purchases == Decimal("0.1")
    assert points[3].covered_market_value == 0
    assert not history.account_points


@pytest.mark.integration
def test_eur_snapshot_value_uses_exact_listing_cash_and_marks_known_at_the_time(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db, db.begin():
        portfolio = Portfolio(name="History fixture", base_currency="EUR")
        security = Security(name="Listed fund", security_type="ETF")
        db.add_all([portfolio, security])
        db.flush()
        listed = Listing(security_id=security.id, ticker="FND", venue="TEST", currency="USD")
        db.add(listed)
        db.flush()
        days = [datetime(2025, 1, n, 20, tzinfo=UTC) for n in (2, 3, 4, 7)]
        for stamp, quantity in zip(days, [Decimal(2), Decimal(2), None, Decimal(0)], strict=True):
            snapshot = HoldingSnapshot(
                portfolio_id=portfolio.id,
                recorded_at=stamp,
                effective_at=stamp,
                completeness="COMPLETE",
                actor="IMPORT",
                reason="Reviewed",
            )
            db.add(snapshot)
            db.flush()
            db.info["new_snapshot_ids"] = {snapshot.id}
            db.add(
                HoldingPosition(snapshot_id=snapshot.id, listing_id=listed.id, quantity=quantity)
            )
            db.add(CashPosition(snapshot_id=snapshot.id, currency="EUR", balance=Decimal(10)))
            db.flush()
            db.info.pop("new_snapshot_ids")
        db.add(
            PriceObservation(
                listing_id=listed.id,
                market_date=days[0],
                observed_at=None,
                recorded_at=days[1],
                currency="USD",
                split_adjusted_close=Decimal(20),
                provider="TEST",
                provider_symbol="FND",
                adjustment_basis="SPLIT_ADJUSTED",
                data_quality="PASS",
                source_ref=f"test:{uuid4()}",
            )
        )
        db.add(
            FxObservation(
                base_currency="USD",
                quote_currency="EUR",
                rate=Decimal("0.8"),
                effective_at=days[0],
                recorded_at=days[0],
                actor="IMPORT",
                source="synthetic",
                reason="Test fixture",
                provider="TEST",
                data_quality="PASS",
                source_ref=f"test:{uuid4()}",
            )
        )
        db.flush()
        history = get_gain_history(portfolio.id, db)
        assert history and not history.points
        points = {p.day.day: p for p in history.account_points}
        assert list(points) == [2, 3, 4, 5, 7]
        assert [p.portfolio_value for p in points.values()] == [None, 42, None, None, 10]
        assert all(
            p.net_gain is None and p.drawdown is None and p.cumulative_return is None
            for p in points.values()
        )


@pytest.mark.integration
def test_published_account_history_and_legacy_eur_gain_drawdown_scoped_by_portfolio(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db, db.begin():
        portfolio = Portfolio(name="Foreign-base fixture", base_currency="USD")
        db.add(portfolio)
        db.flush()
        days = ["2025-03-01", "2025-03-02", "2025-03-03", "2025-03-04"]
        report = dict(
            portfolio_id=str(portfolio.id),
            open_positions=1,
            closed_positions=0,
            excluded=[],
            provisional=[],
            points=[
                dict(day=day, gain=gain)
                for day, gain in zip(days, ["-2", "8", None, "3"], strict=True)
            ],
            account_history=dict(
                methodology="whole-account-eur-eod-v1",
                source_ref="private:fixture",
                marks=[
                    dict(day=day, closing_nav=nav, net_external_flow=flow)
                    for day, nav, flow in zip(
                        days, ["100", "130", "104", "110"], [None, "30", "0", "6"], strict=True
                    )
                ],
            ),
        )
        db.add(PortfolioGainHistory(portfolio_id=portfolio.id, report=report))
        db.flush()
        history = get_gain_history(portfolio.id, db)
        assert history and [p.gain_drawdown for p in history.points] == [-2, 0, None, -5]
        assert history.account_points[-1].net_gain == -26
        assert (
            history.account_points[-1].cumulative_return
            == history.account_points[-1].drawdown
            == Decimal("-0.2")
        )
