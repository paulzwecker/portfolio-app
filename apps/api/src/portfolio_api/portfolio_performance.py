"""Private published performance and individually evidenced EUR account values."""

import hashlib
import json
from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Literal, Self
from uuid import UUID

from pydantic import Field, model_validator
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from portfolio_api import transaction_history as journal
from portfolio_api.domain import queries
from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import (
    CashPosition,
    CorporateAction,
    HoldingPosition,
    HoldingSnapshot,
    Listing,
    MarketDataBatch,
    PortfolioGainHistory,
    PriceObservation,
    now,
)
from portfolio_api.estimated_account_performance import estimated_segments
from portfolio_api.export_performance import export_history
from portfolio_api.holdings_close_dates import latest_closed_weekday
from portfolio_api.holdings_close_history import (
    paired_close_quotes,
    projected_values,
    selected_close,
)
from portfolio_api.ledger_account_performance import join_marks, ledger_marks
from portfolio_api.performance_inputs import DailyAccountMark as DailyAccountMark
from portfolio_api.performance_inputs import Money
from portfolio_api.transaction_performance import transaction_securities


class PublishedAccountMarks(s.Contract):
    methodology: Literal["whole-account-eur-eod-v1"]
    source_ref: str = Field(min_length=1)
    marks: list[DailyAccountMark] = Field(min_length=1)

    @model_validator(mode="after")
    def ordered(self) -> Self:
        days = [p.day for p in self.marks]
        if days != sorted(set(days)):
            raise ValueError("Expected unique chronological whole-account marks")
        return self


class SecurityCapitalMark(s.Contract):
    day: date
    covered_market_value: Money | None = Field(ge=0)
    cumulative_purchases: Money | None = Field(ge=0)


class PublishedSecurityCapital(s.Contract):
    methodology: Literal["covered-securities-eur-purchases-v1"]
    source_ref: str = Field(min_length=1)
    gain_points_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    marks: list[SecurityCapitalMark] = Field(min_length=1)


def gain_points_digest(points: list[s.GainPoint]) -> str:
    values = [
        [p.day.isoformat(), format(p.gain, "f") if p.gain is not None else None] for p in points
    ]
    return hashlib.sha256(json.dumps(values, separators=(",", ":")).encode()).hexdigest()


def _security_growth(
    prior: SecurityCapitalMark,
    current: SecurityCapitalMark,
    gain_change: Decimal,
    *,
    bridge: bool = False,
) -> Decimal | None:
    # Purchases enter at the start of the day; sale proceeds and dividends leave
    # at its end. Δgain is already net of fees, and realized gains persist after exit.
    if (
        prior.cumulative_purchases is None
        or current.cumulative_purchases is None
        or prior.covered_market_value is None
        or current.covered_market_value is None
        or (not bridge and current.day - prior.day != timedelta(days=1))
    ):
        return None
    invested = (
        prior.covered_market_value + current.cumulative_purchases - prior.cumulative_purchases
    )
    ending_with_payouts = invested + gain_change
    # The published EUR gains and market values are rounded to cents individually.
    if ending_with_payouts < 0 or current.covered_market_value - ending_with_payouts > Decimal(
        "0.02"
    ):
        return None
    if invested == 0:
        return Decimal(1) if gain_change == 0 and current.covered_market_value == 0 else None
    return ending_with_payouts / invested


def apply_security_capital(history: s.GainHistory, capital: PublishedSecurityCapital) -> None:
    if gain_points_digest(history.points) != capital.gain_points_sha256:
        raise ValueError("Security capital belongs to a different gain history")
    apply_security_marks(history, capital.marks)


def apply_security_marks(
    history: s.GainHistory,
    marks: list[SecurityCapitalMark],
    *,
    settlement_days: set[date] | None = None,
) -> None:
    by_day = {p.day: p for p in history.points}
    previous_mark: SecurityCapitalMark | None = None
    previous_gain: Decimal | None = None
    index: Decimal | None = None
    peak = Decimal(1)
    started = False
    previous_purchases: Decimal | None = None
    for mark in marks:
        point = by_day.get(mark.day)
        if point is None or (previous_mark is not None and mark.day <= previous_mark.day):
            raise ValueError(
                "Expected chronological capital marks within the covered gain calendar"
            )
        purchases = mark.cumulative_purchases
        if purchases is not None:
            if previous_purchases is not None and purchases < previous_purchases:
                raise ValueError("Cumulative gross purchases cannot decrease")
            previous_purchases = purchases
        point.covered_market_value = mark.covered_market_value
        if point.gain is not None and purchases is not None and purchases > 0:
            point.return_on_purchases = round(point.gain / purchases, 10)
        # A missing valuation can be bridged at the next close when the journal
        # confirms the holdings and settled cash were unchanged throughout the gap.
        if settlement_days is not None and point.gain is None and mark.day not in settlement_days:
            continue
        if not started:
            if point.gain is not None and purchases and mark.covered_market_value:
                index = Decimal(1)
                started = True
        elif index is not None and previous_mark is not None:
            factor = (
                _security_growth(
                    previous_mark,
                    mark,
                    point.gain - previous_gain,
                    # A purchase enters at the start of its booking day. It
                    # cannot earn the earlier part of an unobserved interval.
                    bridge=settlement_days is not None
                    and purchases == previous_mark.cumulative_purchases,
                )
                if point.gain is not None and previous_gain is not None
                else None
            )
            index = index * factor if factor is not None else None
        if index is not None:
            peak = max(index, peak)
            point.covered_cumulative_return = round(index - 1, 10)
            point.covered_drawdown = round(index / peak - 1, 10)
        previous_gain = point.gain
        previous_mark = mark


def account_performance(marks: list[DailyAccountMark]) -> dict[date, s.AccountPerformancePoint]:
    """Approximate daily TWR with external flows settled after the day's return.

    Each explicit zero is a reconciled zero-flow day. A missing flow or a flow
    at an unvalued boundary breaks the linked index.
    """
    if not marks:
        return {}
    opening = marks[0].closing_nav
    flows: Decimal | None = Decimal(0)
    index: Decimal | None = Decimal(1) if opening is not None and opening > 0 else None
    peak = Decimal(1)
    result = {}
    previous_day = marks[0].day
    previous_nav = opening
    for i, current in enumerate(marks):
        nav = current.closing_nav
        if i:
            consecutive = current.day - previous_day == timedelta(days=1)
            flow = current.net_external_flow
            flows = flows + flow if consecutive and flows is not None and flow is not None else None
            if not consecutive or flow is None or previous_nav is None or previous_nav <= 0:
                index = None
            elif nav is None:
                # A confirmed no-flow day can be bridged at the next observed NAV.
                # A flow at an unvalued boundary makes the since-opening chain unknown.
                if flow != 0:
                    index = None
            elif index is not None:
                index = index * (nav - flow) / previous_nav if nav >= flow else None
        observed_index = index if nav is not None else None
        if observed_index is not None:
            peak = max(peak, observed_index)
        result[current.day] = s.AccountPerformancePoint(
            day=current.day,
            portfolio_value=nav,
            net_gain=nav - opening - flows
            if nav is not None and opening is not None and flows is not None
            else None,
            cumulative_return=round(observed_index - 1, 10) if observed_index is not None else None,
            drawdown=round(observed_index / peak - 1, 10) if observed_index is not None else None,
        )
        previous_day = current.day
        if nav is not None:
            previous_nav = nav
    return result


def _unlinked_value(day: date, value: Decimal | None) -> s.AccountPerformancePoint:
    return s.AccountPerformancePoint(
        day=day, portfolio_value=value, net_gain=None, cumulative_return=None, drawdown=None
    )


def _snapshot_value(db: Session, snapshot: HoldingSnapshot) -> Decimal | None:
    """Value this observed snapshot using only daily marks available by its effective instant."""
    cutoff = snapshot.effective_at.astimezone(UTC)
    positions = db.execute(
        select(HoldingPosition.quantity, Listing)
        .join(Listing, Listing.id == HoldingPosition.listing_id)
        .where(HoldingPosition.snapshot_id == snapshot.id)
    ).all()
    if any(quantity is None for quantity, _ in positions):
        return None
    positions = [position for position in positions if position.quantity != 0]
    cash = db.scalars(select(CashPosition).where(CashPosition.snapshot_id == snapshot.id)).all()
    by_currency: dict[str, Decimal] = defaultdict(Decimal)
    for balance in cash:
        if balance.balance is None:
            return None
        by_currency[balance.currency] += balance.balance
    if positions:
        recent = db.scalars(
            select(PriceObservation)
            .where(
                PriceObservation.listing_id.in_([listing.id for _, listing in positions]),
                PriceObservation.price_kind == "DAILY_CLOSE",
                PriceObservation.market_date.between(
                    datetime.combine(
                        cutoff.date() - timedelta(days=queries.FRESH_DAYS), datetime.min.time(), UTC
                    ),
                    cutoff,
                ),
                PriceObservation.recorded_at <= cutoff,
                or_(PriceObservation.observed_at.is_(None), PriceObservation.observed_at <= cutoff),
            )
            .order_by(PriceObservation.market_date.desc(), *queries._price_ordering())
        )
        by_listing: dict[UUID, list[PriceObservation]] = defaultdict(list)
        for mark in recent:
            latest = by_listing[mark.listing_id]
            if (
                not latest
                or latest[0].market_date.astimezone(UTC).date()
                == mark.market_date.astimezone(UTC).date()
            ):
                latest.append(mark)
        # A pre-split close cannot value a post-split quantity. Withhold until
        # a compatible close has been observed, including for native-only prices.
        split_rows = db.execute(
            select(CorporateAction.listing_id, CorporateAction.effective_date)
            .join(MarketDataBatch, MarketDataBatch.id == CorporateAction.batch_id)
            .where(
                CorporateAction.listing_id.in_(by_listing),
                CorporateAction.action_type.in_(("SPLIT", "STOCK_SPLIT", "REVERSE_SPLIT")),
                CorporateAction.effective_date <= cutoff,
                MarketDataBatch.recorded_at <= cutoff,
                or_(CorporateAction.observed_at.is_(None), CorporateAction.observed_at <= cutoff),
            )
            .order_by(CorporateAction.effective_date)
        )
        splits = {listing_id: effective for listing_id, effective in split_rows}
        for quantity, listing in positions:
            candidates = by_listing[listing.id]
            chosen = selected_close(candidates, listing.currency, cutoff)
            if chosen is None or quantity is None or listing.currency is None:
                return None
            mark, value = chosen
            split = splits.get(listing.id)
            if split is not None and split.date() > mark.market_date.date():
                return None
            by_currency[listing.currency] += quantity * value
    total = Decimal(0)
    for currency, subtotal in by_currency.items():
        if subtotal:
            rate, _ = queries._fx_rate_details(db, currency, "EUR", cutoff, known_at=cutoff)
            if rate is None:
                return None
            total += subtotal * rate
    return round(total, 2)


def performance_history(
    db: Session,
    portfolio_id: UUID,
    base_currency: str,
    securities_basis: Literal["transactions", "published"] = "transactions",
    *,
    known_at: datetime | None = None,
    account_only: bool = False,
) -> s.GainHistory | None:
    cutoff = known_at or now()
    publication = select(PortfolioGainHistory).where(
        PortfolioGainHistory.portfolio_id == portfolio_id
    )
    if known_at is not None:
        publication = publication.where(PortfolioGainHistory.recorded_at <= known_at)
    row = db.scalar(publication.order_by(PortfolioGainHistory.recorded_at.desc()).limit(1))
    if base_currency == "EUR" and securities_basis == "transactions":
        exported = export_history(db, portfolio_id, cutoff, account_only=account_only)
        if exported is not None:
            exported.has_published_securities = bool(row and row.report.get("points"))
            return exported
    account: dict[date, s.AccountPerformancePoint] = {}
    published_marks: list[DailyAccountMark] = []
    bookings = None
    snapshots: Sequence[HoldingSnapshot] = []
    daily = {}
    if base_currency == "EUR":
        snapshots = db.scalars(
            select(HoldingSnapshot)
            .where(
                HoldingSnapshot.portfolio_id == portfolio_id,
                HoldingSnapshot.effective_at <= cutoff,
                HoldingSnapshot.recorded_at <= cutoff,
            )
            .order_by(HoldingSnapshot.effective_at)
        ).all()
        daily = {snap.effective_at.astimezone(UTC).date(): snap for snap in snapshots}
    history = None
    if base_currency == "EUR" and securities_basis == "transactions" and not account_only:
        bookings = journal.transactions(db, portfolio_id)
        through = latest_closed_weekday(cutoff)
        snapshot_anchor = next(
            (
                snap
                for day, snap in reversed(daily.items())
                if day <= through and snap.completeness == "COMPLETE"
            ),
            None,
        )
        confirmed = {}
        if snapshot_anchor is not None and bookings:
            confirmed = {
                lid: (ticker, qty)
                for lid, ticker, qty in db.execute(
                    select(HoldingPosition.listing_id, Listing.ticker, HoldingPosition.quantity)
                    .join(Listing, Listing.id == HoldingPosition.listing_id)
                    .where(HoldingPosition.snapshot_id == snapshot_anchor.id)
                )
            }
        provisional = row.report.get("provisional") if row else None
        history = transaction_securities(
            db,
            portfolio_id,
            cutoff,
            bookings,
            [ticker for ticker in provisional if isinstance(ticker, str)]
            if isinstance(provisional, list)
            else [],
            snapshot_anchor.effective_at.astimezone(UTC).date() if snapshot_anchor else None,
            confirmed,
        )
    if row:
        report = dict(row.report)
        if UUID(str(report.get("portfolio_id"))) != portfolio_id:
            raise ValueError("Published history identity mismatch")
        published = report.pop("account_history", None)
        capital = report.pop("security_capital_history", None)
        if report.pop("account_points", []):
            raise ValueError("Publish sourced whole-account marks, not calculated returns")
        if history is None and not account_only:
            history = s.GainHistory.model_validate(report)
            peak = Decimal(0)
            for point in history.points:
                point.gain_drawdown = None
                point.return_on_purchases = None
                point.covered_market_value = None
                point.covered_cumulative_return = None
                point.covered_drawdown = None
                if point.gain is not None:
                    peak = max(peak, point.gain)
                    point.gain_drawdown = point.gain - peak
            if capital is not None:
                apply_security_capital(history, PublishedSecurityCapital.model_validate(capital))
        if published is not None:
            published_marks = PublishedAccountMarks.model_validate(published).marks
            account = account_performance(published_marks)
    if history is None:
        history = s.GainHistory(
            portfolio_id=portfolio_id,
            open_positions=0,
            closed_positions=0,
            provisional=[],
            excluded=[],
            points=[],
        )
    if base_currency == "EUR":
        for day, snapshot in daily.items():
            if day not in account:
                value = (
                    _snapshot_value(db, snapshot) if snapshot.completeness == "COMPLETE" else None
                )
                account[day] = _unlinked_value(day, value)
        snapshot_map = {snap.id: snap for snap in snapshots}
        close_quotes = paired_close_quotes(db, portfolio_id, snapshot_map, cutoff)
        statement_marks = ledger_marks(db, portfolio_id, snapshot_map, close_quotes)
        if statement_marks:
            linked, isolated = join_marks(published_marks, statement_marks)
            for day, account_point in account_performance(linked).items():
                if account_point.portfolio_value is None and day in account:
                    account_point.portfolio_value = account[day].portfolio_value
                account[day] = account_point
            for mark in isolated:
                if mark.day not in account or account[mark.day].portfolio_value is None:
                    account[mark.day] = _unlinked_value(mark.day, mark.closing_nav)
        for day, (value, anchor) in projected_values(db, snapshot_map, close_quotes).items():
            daily_point = account.setdefault(day, _unlinked_value(day, None))
            daily_point.confirmed_holdings_value = value
            daily_point.holdings_confirmed_day = anchor
        for segment in estimated_segments(
            db, portfolio_id, snapshot_map, close_quotes, journal_rows=bookings
        ):
            for day, estimate in account_performance(segment).items():
                if estimate.portfolio_value is None:
                    continue
                daily_point = account.setdefault(day, _unlinked_value(day, None))
                daily_point.estimated_portfolio_value = estimate.portfolio_value
                daily_point.estimated_net_gain = estimate.net_gain
                daily_point.estimated_cumulative_return = estimate.cumulative_return
                daily_point.estimated_drawdown = estimate.drawdown
                daily_point.estimated_since = segment[0].day
    history.has_published_securities = bool(row and row.report.get("points"))
    for day in sorted(account):
        if history.account_points and day - history.account_points[-1].day > timedelta(days=1):
            history.account_points.append(
                _unlinked_value(history.account_points[-1].day + timedelta(days=1), None)
            )
        history.account_points.append(account[day])
    return history if history.points or history.account_points else None
