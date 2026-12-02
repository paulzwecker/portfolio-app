from datetime import date, datetime, time
from decimal import Decimal
from uuid import UUID, uuid4

from portfolio_api.estimated_account_performance import Anchor, Balances, Booking, _segments
from portfolio_api.holdings_close_history import NEW_YORK, CloseQuotes
from portfolio_api.portfolio_performance import account_performance


def at(day: int, hour: int = 12) -> datetime:
    return datetime.combine(date(2026, 12, day), time(hour), NEW_YORK)


def close(anchor: Anchor, day: int, prices: dict[UUID, int]) -> CloseQuotes:
    return CloseQuotes(
        anchor.id,
        at(day, 18),
        {lid: Decimal(p) for lid, p in prices.items()},
        {"EUR": Decimal(1), "USD": Decimal("0.8")},
    )


def test_estimated_replay_preserves_flow_neutrality_and_carries_silent_days() -> None:
    lid = uuid4()
    opening = Anchor(uuid4(), at(1), Balances({lid: Decimal(2)}, {"EUR": Decimal(100)}))
    funding = Booking(at(2).date(), "DEPOSIT", "EUR", Decimal(60), None, Decimal(0))
    trade = Booking(at(2).date(), "BUY", "EUR", Decimal(-40), lid, Decimal(1))
    # The USD listing was paid in EUR. This later confirmation already includes both entries.
    confirmed = Anchor(uuid4(), at(2), Balances({lid: Decimal(3)}, {"EUR": Decimal(120)}))
    quotes = {
        at(1).date(): close(opening, 1, {lid: 50}),
        at(2).date(): close(confirmed, 2, {lid: 50}),
        at(3).date(): close(confirmed, 3, {lid: 45}),
    }
    # Receipt order is immaterial for cash movements and ordinary trades.
    segments = _segments([opening, confirmed], [trade, funding], {lid: "USD"}, quotes)
    assert len(segments) == 1
    points = account_performance(segments[0])
    assert [p.portfolio_value for p in points.values()] == [180, 240, 228]
    assert [p.net_gain for p in points.values()] == [0, 0, -12]
    assert [p.drawdown for p in points.values()] == [0, 0, Decimal("-0.05")]
    assert points[at(3).date()].cumulative_return == Decimal("-0.05")

    # A corrected fee now conflicts with the confirmation on that date.
    revised = Booking(at(2).date(), "BUY", "EUR", Decimal(-41), lid, Decimal(1))
    changed = _segments([opening, confirmed], [funding, revised], {lid: "USD"}, quotes)
    assert len(changed) == 1
    assert [p.day for p in changed[0] if p.closing_nav is not None] == [at(1).date()]


def test_two_intraday_confirmations_cover_a_late_booking_without_reapplying_it() -> None:
    lid = uuid4()
    initial = Anchor(uuid4(), at(2, 9), Balances({lid: Decimal(2)}, {"EUR": Decimal(30)}))
    changed = Anchor(uuid4(), at(2, 10), Balances({lid: Decimal(3)}, {"EUR": Decimal(75)}))
    other = Anchor(uuid4(), at(3), Balances({lid: Decimal(3)}, {"EUR": Decimal(80)}))
    buy = Booking(at(2).date(), "BUY", "EUR", Decimal(-15), lid, Decimal(1))
    deposit = Booking(at(2).date(), "DEPOSIT", "EUR", Decimal(60), None, Decimal(0))
    quotes = {
        at(2).date(): close(changed, 2, {lid: 15}),
        at(3).date(): close(other, 3, {lid: 15}),
    }
    result = _segments([changed, initial, other], [buy, deposit], {lid: "EUR"}, quotes)
    assert [[m.closing_nav for m in s] for s in result] == [[120], [125]]
    assert [next(iter(account_performance(s).values())).net_gain for s in result] == [0, 0]


def test_sale_removes_price_requirement_and_external_flow_on_an_unvalued_day_restarts() -> None:
    lid = uuid4()
    opening = Anchor(uuid4(), at(1), Balances({lid: Decimal(2)}, {"EUR": Decimal(5)}))
    sale = Booking(at(2).date(), "SELL", "EUR", Decimal(20), lid, Decimal(-2))
    cash = Booking(at(3).date(), "DEPOSIT", "USD", Decimal(10), None, Decimal(0))
    quotes = {
        at(1).date(): close(opening, 1, {lid: 10}),
        at(2).date(): close(opening, 2, {}),
        at(4).date(): close(opening, 4, {}),
    }
    result = _segments([opening], [cash, sale], {lid: "EUR"}, quotes)
    assert [[m.closing_nav for m in s] for s in result] == [[25, 25], [33]]
    assert result[1][0].day == at(4).date()


def test_zero_balance_and_new_funding_begin_a_new_return_series() -> None:
    anchor = Anchor(uuid4(), at(1), Balances(cash={"EUR": Decimal(100)}))
    rows = [
        Booking(at(2).date(), "WITHDRAWAL", "EUR", Decimal(-100), None, Decimal(0)),
        Booking(at(3).date(), "DEPOSIT", "EUR", Decimal(200), None, Decimal(0)),
        Booking(at(4).date(), "FEE", "EUR", Decimal(-20), None, Decimal(0)),
    ]
    quotes = {at(i).date(): close(anchor, i, {}) for i in range(1, 5)}
    result = _segments([anchor], rows, {}, quotes)
    assert [[m.closing_nav for m in s] for s in result] == [[100, 0], [200, 180]]
    assert account_performance(result[1])[at(4).date()].cumulative_return == Decimal("-0.1")


def test_foreign_cash_flow_uses_booking_day_fx_and_split_trade_order_is_unknown() -> None:
    lid = uuid4()
    anchor = Anchor(uuid4(), at(1), Balances({lid: Decimal(2)}, {"EUR": Decimal(5)}))
    rows = [
        Booking(at(2).date(), "DEPOSIT", "USD", Decimal(50), None, Decimal(0)),
        Booking(at(3).date(), "SPLIT", "EUR", Decimal(0), lid, Decimal(0), split=Decimal(2)),
        Booking(at(3).date(), "SELL", "EUR", Decimal(5), lid, Decimal(-1)),
    ]
    quotes = {at(i).date(): close(anchor, i, {lid: 10}) for i in range(1, 5)}
    result = _segments([anchor], rows, {lid: "EUR"}, quotes)
    assert len(result) == 1
    assert [m.closing_nav for m in result[0]] == [25, 65]
    assert account_performance(result[0])[at(2).date()].net_gain == 0


def test_single_date_only_activity_after_matching_confirmation_is_counted_once() -> None:
    first = Anchor(uuid4(), at(1), Balances(cash={"EUR": Decimal(100)}))
    confirmed = Anchor(uuid4(), at(2), Balances(cash={"EUR": Decimal(100)}))
    deposit = Booking(at(2).date(), "DEPOSIT", "EUR", Decimal(10), None, Decimal(0))
    quotes = {at(1).date(): close(first, 1, {}), at(2).date(): close(confirmed, 2, {})}
    segments = _segments([first, confirmed], [deposit], {}, quotes)
    points = account_performance(segments[0])
    assert [p.portfolio_value for p in points.values()] == [100, 110]
    assert points[at(2).date()].cumulative_return == 0


def test_impossible_negative_balance_breaks_return_chain() -> None:
    lid = uuid4()
    opening = Anchor(uuid4(), at(1), Balances(cash={"EUR": Decimal(50)}))
    rows = [
        Booking(at(2).date(), "BUY", "EUR", Decimal(-100), lid, Decimal(1)),
        Booking(at(3).date(), "SELL", "EUR", Decimal(150), lid, Decimal(-1)),
    ]
    quotes = {at(i).date(): close(opening, i, {lid: 100}) for i in range(1, 4)}
    result = _segments([opening], rows, {lid: "EUR"}, quotes)
    assert [[m.closing_nav for m in s] for s in result] == [[50], [100]]
    assert account_performance(result[1])[at(3).date()].net_gain == 0


def test_historical_reporting_currency_does_not_create_a_native_cash_booking() -> None:
    lid = uuid4()
    initial = Anchor(uuid4(), at(1), Balances(cash={"USD": Decimal(100)}))
    confirmed = Anchor(uuid4(), at(3), Balances({lid: Decimal(2)}, {"USD": Decimal(70)}))
    historic = Booking(at(2).date(), "BUY", "EUR", None, lid, Decimal(2))
    quotes = {
        at(1).date(): close(initial, 1, {lid: 15}),
        at(2).date(): close(initial, 2, {lid: 15}),
        at(3).date(): close(confirmed, 3, {lid: 15}),
    }
    result = _segments([initial, confirmed], [historic], {lid: "USD"}, quotes)
    assert [[m.closing_nav for m in s] for s in result] == [[80], [80]]
