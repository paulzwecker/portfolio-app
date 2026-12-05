from datetime import date
from decimal import Decimal as D

from portfolio_api.performance_sessions import DAY
from portfolio_api.shadow_benchmark import ShadowOrder, simulate_shadow
from portfolio_api.transaction_performance import Split

MON = date(2026, 3, 2)
TUE = MON + DAY
WED = TUE + DAY
THU = WED + DAY
FRI = THU + DAY
SAT = FRI + DAY


def test_capped_purchase_and_fifo_sell_use_only_units_actually_filled() -> None:
    result = simulate_shadow(
        [
            ShadowOrder(MON, "DEPOSIT", euro_amount=D(200)),
            ShadowOrder(MON, "BUY", "A", D(2), D(150)),
            ShadowOrder(TUE, "BUY", "A", D(2), D(100)),
            ShadowOrder(WED, "SELL", "A", D(3)),
            ShadowOrder(THU, "BUY", "B", D(3), D(600)),
            ShadowOrder(FRI, "DEPOSIT", euro_amount=D(200)),
        ],
        {MON: D(10), TUE: D(20), WED: D(30), THU: D(25), FRI: D(25)},
        {},
        MON,
        FRI,
    )
    monday, tuesday, wednesday, thursday, friday = result.points
    assert result.issues == []
    assert monday.cash_balance == D(50)
    assert tuesday.cash_balance == D(0)
    assert tuesday.purchase_shortfall == D(50)
    # First real lot contributes all 15 units. Half the capped second lot contributes 1.25.
    assert wednesday.cash_balance == D("487.50")
    assert wednesday.portfolio_value == D(525)
    assert wednesday.cumulative_return == D("1.625")
    assert thursday.purchase_shortfall == D("112.50")
    assert thursday.cash_balance == D(0)
    assert friday.purchase_shortfall == D(0)
    assert friday.cash_balance == D(200)


def test_skipped_buy_preserves_original_lot_for_later_fifo_match() -> None:
    result = simulate_shadow(
        [
            ShadowOrder(MON, "BUY", "A", D(1), D(100)),
            ShadowOrder(TUE, "DEPOSIT", euro_amount=D(10)),
            ShadowOrder(TUE, "BUY", "A", D(1), D(10)),
            ShadowOrder(WED, "SELL", "A", D(1)),
        ],
        {TUE: D(10), WED: D(20)},
        {},
        MON,
        WED,
    )
    assert result.issues == []
    assert result.points[0].purchase_shortfall == D(100)
    assert result.points[-1].cash_balance == D(0)
    assert result.points[-1].portfolio_value == D(20)


def test_withdrawal_funding_sale_reduces_all_open_lots_proportionally() -> None:
    result = simulate_shadow(
        [
            ShadowOrder(MON, "DEPOSIT", euro_amount=D(180)),
            ShadowOrder(MON, "BUY", "A", D(1), D(100)),
            ShadowOrder(MON, "BUY", "B", D(1), D(60)),
            ShadowOrder(TUE, "WITHDRAWAL", euro_amount=D(100)),
            ShadowOrder(WED, "SELL", "A", D(1)),
        ],
        {MON: D(10), TUE: D(10), WED: D(12)},
        {},
        MON,
        WED,
    )
    _, funded, sold = result.points
    assert result.issues == []
    assert funded.withdrawal_funding_sale == D(80)
    assert funded.cash_balance == D(0)
    assert funded.portfolio_value == D(80)
    assert funded.cumulative_return == D(0)
    assert sold.cash_balance == D(60)
    assert sold.portfolio_value == D(96)
    assert sold.cumulative_return == D("0.20")


def test_closed_day_trades_queue_in_order_while_cash_funds_dated_withdrawals() -> None:
    next_monday = SAT + 2 * DAY
    result = simulate_shadow(
        [
            ShadowOrder(FRI, "DEPOSIT", euro_amount=D(200)),
            ShadowOrder(FRI, "BUY", "C", D(1), D(50)),
            ShadowOrder(SAT, "BUY", "A", D(2), D(70)),
            ShadowOrder(SAT, "WITHDRAWAL", euro_amount=D(50)),
            ShadowOrder(next_monday, "BUY", "B", D(1), D(60)),
            ShadowOrder(next_monday, "SELL", "A", D(1)),
        ],
        {FRI: D(10), next_monday: D(20)},
        {},
        FRI,
        next_monday,
    )
    _, saturday, _, monday = result.points
    assert result.issues == []
    assert saturday.cash_balance == D(100)
    assert saturday.portfolio_value == D(150)
    assert saturday.withdrawal_funding_sale == D(0)
    assert monday.purchase_shortfall == D(30)
    assert monday.cash_balance == D(35)
    assert monday.portfolio_value == D(200)


def test_closed_day_withdrawal_shortfall_withholds_later_path() -> None:
    result = simulate_shadow(
        [
            ShadowOrder(FRI, "DEPOSIT", euro_amount=D(100)),
            ShadowOrder(FRI, "BUY", "A", D(1), D(100)),
            ShadowOrder(SAT, "WITHDRAWAL", euro_amount=D(20)),
        ],
        {FRI: D(10), SAT + 2 * DAY: D(12)},
        {},
        FRI,
        SAT + 2 * DAY,
    )
    assert "2026-03-07" in result.issues[0]
    assert "withdrawal funding sale" in result.issues[0]
    assert result.points[0].cash_balance == D(0)
    assert all(point.cash_balance is None for point in result.points[1:])
    assert all(point.portfolio_value is None for point in result.points[1:])


def test_open_session_missing_execution_close_does_not_move_the_trade() -> None:
    result = simulate_shadow(
        [
            ShadowOrder(MON, "DEPOSIT", euro_amount=D(100)),
            ShadowOrder(TUE, "BUY", "A", D(1), D(100)),
        ],
        {MON: D(10), WED: D(12)},
        {},
        MON,
        WED,
    )
    assert "2026-03-03" in result.issues[0]
    assert "mirrored buy" in result.issues[0]
    assert result.points[0].portfolio_value == D(100)
    assert result.points[-1].portfolio_value is None


def test_withdrawal_beyond_shadow_nav_withholds_the_path() -> None:
    result = simulate_shadow(
        [
            ShadowOrder(MON, "DEPOSIT", euro_amount=D(100)),
            ShadowOrder(MON, "BUY", "A", D(1), D(90)),
            ShadowOrder(TUE, "WITHDRAWAL", euro_amount=D(100)),
        ],
        {MON: D(10), TUE: D(8)},
        {},
        MON,
        TUE,
    )
    assert result.points[-1].cash_balance is None
    assert result.points[-1].withdrawal_funding_sale is None
    assert "cannot cover the full mirrored withdrawal" in result.issues[0]


def test_full_withdrawal_funds_exactly_with_fractional_units() -> None:
    result = simulate_shadow(
        [
            ShadowOrder(MON, "DEPOSIT", euro_amount=D(100)),
            ShadowOrder(MON, "BUY", "A", D(1), D(100)),
            ShadowOrder(TUE, "WITHDRAWAL", euro_amount=D(100)),
        ],
        {MON: D(43), TUE: D(43)},
        {},
        MON,
        TUE,
    )
    assert result.issues == []
    assert result.points[-1].withdrawal_funding_sale == D(100)
    assert result.points[-1].portfolio_value == D(0)
    assert result.points[-1].cumulative_return == D(0)


def test_benchmark_split_preserves_lot_value_and_sale_proceeds() -> None:
    result = simulate_shadow(
        [
            ShadowOrder(MON, "DEPOSIT", euro_amount=D(100)),
            ShadowOrder(MON, "BUY", "A", D(2), D(100)),
            ShadowOrder(WED, "SELL", "A", D(1)),
        ],
        {MON: D(10), TUE: D(5), WED: D(6)},
        {TUE: Split(D(2), True)},
        MON,
        WED,
    )
    assert result.issues == []
    assert result.points[1].portfolio_value == D(100)
    assert result.points[1].cumulative_return == D(0)
    assert result.points[-1].cash_balance == D(60)
    assert result.points[-1].portfolio_value == D(120)


def test_gap_in_value_can_bridge_only_without_mirrored_external_cash_flow() -> None:
    orders = [
        ShadowOrder(MON, "DEPOSIT", euro_amount=D(100)),
        ShadowOrder(MON, "BUY", "A", D(1), D(100)),
    ]
    prices = {MON: D(10), WED: D(12)}
    gap = simulate_shadow(orders, prices, {}, MON, WED)
    assert gap.points[1].portfolio_value is None
    assert gap.points[-1].cumulative_return == D("0.20")
    assert "missing on 1" in gap.issues[0]

    orders.append(ShadowOrder(WED, "DEPOSIT", euro_amount=D(50)))
    flowed = simulate_shadow(orders, prices, {}, MON, WED)
    assert flowed.points[-1].portfolio_value == D(170)
    assert flowed.points[-1].cumulative_return is None
    assert "external cash-flow boundaries" in flowed.issues[-1]
