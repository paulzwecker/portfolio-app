from datetime import date
from decimal import Decimal as D

from portfolio_api.performance_periods import PeriodMark, dated_irr, period_kpis
from portfolio_api.performance_sessions import DAY
from portfolio_api.shadow_benchmark import ShadowOrder, simulate_shadow


def test_dated_irr_supports_dated_investments_withdrawals_and_nonunique_roots() -> None:
    begin = date(2021, 1, 1)
    dates = [begin + 365 * i * DAY for i in range(4)]
    assert dated_irr({dates[0]: D(-200), dates[1]: D(220)}) == D("0.1")
    assert dated_irr({dates[0]: D(-200), dates[1]: D(100)}) == D("-0.5")
    # At 10%: 100 grows to 110, withdraw 10; reinvest 100 a year later;
    # all remaining capital then earns one more year of 10%.
    assert dated_irr(dict(zip(dates, map(D, [-100, 10, -100, 231]), strict=True))) == D("0.1")
    # 0.9, 1.0, and 1.8 each solve the same terminal-value polynomial.
    assert dated_irr(dict(zip(dates, map(D, [-100, 370, -432, 162]), strict=True))) is None
    assert dated_irr({begin: D(-200)}) is None
    assert dated_irr({begin: D(-200), dates[1]: D(-200)}) is None
    assert dated_irr({begin: D(-50), dates[2]: D(50)}) == D(0)


def test_period_kpis_anchor_at_prior_close_and_keep_dividends_separate() -> None:
    first = date(2025, 1, 1)
    marks = [
        PeriodMark(first, D(100), D(100), D(0), D(5)),
        PeriodMark(first + DAY, None, D(0), D(5), D(0)),
        PeriodMark(first + 2 * DAY, D(80), D(0), D(0), D(1)),
        PeriodMark(first + 3 * DAY, D(160), D(80), D(0), D(2)),
    ]
    for i, nav in enumerate([200, 150, 150, 155, 160, 160], 4):
        marks.append(PeriodMark(first + i * DAY, D(nav), D(0), D(0), D(0)))
    result = {k.period: k for k in period_kpis(marks, [])}
    assert len(result) == 9
    week = result["Week"]
    assert week.shadow is None
    assert week.start == first + 3 * DAY and week.end == marks[-1].day
    assert week.actual.ttwror == D(0)
    assert week.actual.annualized_irr == D(0)
    assert week.actual.max_drawdown == D("-0.25")
    assert week.actual.net_dividends == 2
    assert week.actual_curve is not None
    assert len(week.actual_curve) == 7
    assert week.actual_curve[0] == (D(0), D(0))
    assert week.actual_curve[2] == (D("-0.0625"), D("-0.25"))
    assert week.actual_curve[-1][0] == week.actual.ttwror
    assert result["All"].actual_curve is None
    assert result["All"].actual.ttwror is None
    assert result["All"].actual.max_drawdown is None
    assert result["All"].actual.annualized_irr is not None
    assert result["All"].actual.net_dividends == 8
    assert result["YTD"].start == first


def test_shadow_investment_performance_matches_its_own_cash_flows_and_marks() -> None:
    mon = date(2026, 3, 2)
    tue, wed, thu = (mon + i * DAY for i in range(1, 4))
    shadow: list[PeriodMark] = []
    compared = simulate_shadow(
        [
            ShadowOrder(mon, "DEPOSIT", euro_amount=D(100)),
            ShadowOrder(mon, "BUY", "A", D(2), D(100)),
            ShadowOrder(wed, "WITHDRAWAL", euro_amount=D(20)),
        ],
        {mon: D(25), tue: D(30), wed: D(20), thu: D(25)},
        {},
        mon,
        thu,
        marks=shadow,
    )
    assert [p.net_gain for p in compared.points] == [D(0), D(20), D(-20), D(-5)]
    assert [p.portfolio_value for p in compared.points] == [D(100), D(120), D(60), D(75)]
    assert [p.net_dividends for p in compared.points] == [D(0)] * 4
    assert compared.points[2].drawdown == round(D(2) / 3 - 1, 10)
    actual = [
        PeriodMark(m.day, D(100), D(100) if m.day == mon else D(0), D(0), D("0.125"))
        for m in shadow
    ]
    period = period_kpis(actual, shadow)[-1]
    assert period.shadow
    assert period.actual.ttwror == 0 and period.actual.net_dividends == D("0.5")
    assert period.shadow.ttwror == compared.points[-1].cumulative_return
    assert period.shadow.max_drawdown == compared.points[2].drawdown
    assert period.shadow.net_dividends == 0


def test_kpis_preserve_uncovered_boundaries_and_partial_dividends() -> None:
    first = date(2024, 2, 29)
    missing = [PeriodMark(first, None, None, None, None)]
    actual = [PeriodMark(first, None, D(0), D(0), D(0))]
    for kpi in period_kpis(actual, missing):
        assert kpi.start == kpi.end == first
        assert kpi.actual.ttwror is None and kpi.actual.annualized_irr is None
        assert kpi.actual.max_drawdown is None and kpi.actual.net_dividends == 0
        assert kpi.shadow is not None and kpi.shadow.net_dividends is None


def test_period_needs_opening_value_and_can_bridge_an_interior_no_flow_gap() -> None:
    first = date(2026, 1, 1)
    prices = [100, None, 100, None, 110, 108, 108, 108, 108]
    marks = [
        PeriodMark(
            first + i * DAY,
            D(value) if value is not None else None,
            D(100) if i == 0 else D(0),
            D(0),
            D(0),
        )
        for i, value in enumerate(prices)
    ]
    # Week begins at index two; its opening close is missing. Inception still links.
    week = period_kpis(marks, [])[0]
    assert week.actual.ttwror is week.actual.max_drawdown is week.actual.annualized_irr is None
    assert week.actual_curve == [(None, None)] * 7
    marks[1] = PeriodMark(first + DAY, D(100), D(0), D(0), D(0))
    repaired = period_kpis(marks, [])[0]
    assert repaired.actual.ttwror == D("0.08") and repaired.actual_curve is not None
    assert repaired.actual.max_drawdown == round(D(108) / 110 - 1, 10)
    assert repaired.actual_curve[1] == (None, None)
    assert repaired.actual_curve[2] == (D("0.1"), D(0))
