"""Price the last reported holdings from paired, dated observations of the existing close run."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time
from decimal import Decimal
from itertools import batched
from typing import Any, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ValidationError
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from portfolio_api.domain import queries
from portfolio_api.domain.models import (
    CashPosition,
    CorporateAction,
    ExternalIngestionRun,
    FxObservation,
    HoldingPosition,
    HoldingSnapshot,
    Listing,
    MarketDataBatch,
    Portfolio,
    PriceObservation,
)
from portfolio_api.holdings_close_dates import NEW_YORK as NEW_YORK
from portfolio_api.holdings_close_dates import latest_closed_weekday
from portfolio_api.market_sessions import listing_close_session

RECEIPTS = "held_close_inputs_v1"


class _ReadyInputs(BaseModel):
    day: date
    snapshot: UUID
    known: AwareDatetime
    status: Literal["READY"]
    needed: list[Literal["MARKET_DATA", "FX"]]
    inputs: list[UUID]


@dataclass(frozen=True)
class CloseQuotes:
    snapshot_id: UUID
    known_at: datetime
    prices: dict[UUID, Decimal]
    rates: dict[str, Decimal]
    price_ids: dict[UUID, UUID] = field(default_factory=dict)
    fx_ids: dict[str, UUID] = field(default_factory=dict)


def selected_close(
    candidates: list[PriceObservation], currency: str | None, known: datetime
) -> tuple[PriceObservation, Decimal] | None:
    superseded = {m.supersedes_observation_id for m in candidates}
    current = [m for m in candidates if m.id not in superseded]
    if not current or currency is None:
        return None
    mark = current[0]
    if mark.currency != currency or mark.data_quality not in {"PASS", "PASS_VERIFIED_FALLBACK"}:
        return None
    value = mark.split_adjusted_close
    if value is not None and any(
        candidate.data_quality == mark.data_quality
        and candidate.split_adjusted_close is not None
        and (candidate.currency, candidate.split_adjusted_close) != (currency, value)
        for candidate in current
    ):
        return None
    if value is None:
        native = [m for m in current if m.adjustment_basis == "UNADJUSTED_NATIVE_CLOSE"]
        values = {
            (m.provider, m.provider_symbol, queries._native_close(m, currency, known))
            for m in native
        }
        if mark not in native or len(values) != 1:
            return None
        value = next(iter(values))[2]
    return (mark, value) if value is not None else None


def provider_report(report: dict[str, object]) -> dict[str, object]:
    """The operational view does not expose a portfolio's private choice of instruments."""
    return {key: value for key, value in report.items() if key != RECEIPTS}


def _price_inputs(
    db: Session, snapshot: HoldingSnapshot, listings: list[Listing], day: date, known: datetime
) -> tuple[str, list[str]]:
    required = {
        listing.id: listing_close_session(day, listing.venue, known) for listing in listings
    }
    first = datetime.combine(min(required.values(), default=day), time.min, UTC)
    end = datetime.combine(day, time.max, UTC)
    splits = db.scalar(
        select(CorporateAction.id)
        .join(MarketDataBatch, MarketDataBatch.id == CorporateAction.batch_id)
        .where(
            CorporateAction.listing_id.in_(required),
            CorporateAction.action_type.in_(("SPLIT", "STOCK_SPLIT", "REVERSE_SPLIT")),
            CorporateAction.effective_date > snapshot.effective_at,
            CorporateAction.effective_date <= end,
            MarketDataBatch.recorded_at <= known,
            or_(CorporateAction.observed_at.is_(None), CorporateAction.observed_at <= known),
        )
        .limit(1)
    )
    if splits:
        return "CONFIRM_POST_SPLIT_HOLDINGS", []
    rows = db.execute(
        select(PriceObservation, MarketDataBatch.provider_id, MarketDataBatch.source_kind)
        .outerjoin(MarketDataBatch, MarketDataBatch.id == PriceObservation.batch_id)
        .where(
            PriceObservation.listing_id.in_(required),
            PriceObservation.price_kind == "DAILY_CLOSE",
            PriceObservation.provider == "YAHOO_FINANCE",
            PriceObservation.market_date.between(first, min(known, end)),
            PriceObservation.recorded_at <= known,
            or_(PriceObservation.observed_at.is_(None), PriceObservation.observed_at <= known),
            or_(PriceObservation.batch_id.is_(None), MarketDataBatch.recorded_at <= known),
        )
        .order_by(*queries._price_ordering())
    )
    candidates: dict[UUID, list[PriceObservation]] = defaultdict(list)
    source_linked = set()
    for row, batch_provider, source_kind in rows:
        if row.market_date.astimezone(UTC).date() == required[row.listing_id]:
            candidates[row.listing_id].append(row)
            if batch_provider == row.provider and source_kind == "PROVIDER_RESPONSE":
                source_linked.add(row.id)
    inputs: list[str] = []
    for listing in listings:
        marks = candidates[listing.id]
        chosen = selected_close(marks, listing.currency, known)
        if chosen is None or chosen[0].id not in source_linked:
            return ("UNVERIFIED_HELD_CLOSE" if marks else "MISSING_HELD_CLOSE"), []
        inputs.append(str(chosen[0].id))
    return "READY", inputs


def _fx_inputs(
    db: Session, currencies: set[str], day: date, known: datetime
) -> tuple[str, list[str]]:
    inputs: list[str] = []
    for currency in currencies - {"EUR"}:
        observations = db.execute(
            select(FxObservation, MarketDataBatch.provider_id, MarketDataBatch.source_kind)
            .outerjoin(MarketDataBatch, MarketDataBatch.id == FxObservation.batch_id)
            .where(
                FxObservation.provider == "ECB_REFERENCE",
                FxObservation.base_currency == currency,
                FxObservation.quote_currency == "EUR",
                FxObservation.effective_at.between(
                    datetime.combine(day, time.min, UTC), datetime.combine(day, time.max, UTC)
                ),
                or_(FxObservation.observed_at.is_(None), FxObservation.observed_at <= known),
                FxObservation.recorded_at <= known,
                or_(FxObservation.batch_id.is_(None), MarketDataBatch.recorded_at <= known),
            )
            .order_by(FxObservation.recorded_at.desc(), FxObservation.id.desc())
        ).all()
        linked = {
            obs.id
            for obs, provider, kind in observations
            if provider == obs.provider and kind == "PROVIDER_RESPONSE"
        }
        status, rate = _review_ecb_rate([obs for obs, _, _ in observations], linked)
        if rate is None:
            return status, []
        inputs.append(str(rate.id))
    return "READY", inputs


def _review_ecb_rate(
    candidates: list[FxObservation], linked: set[UUID]
) -> tuple[str, FxObservation | None]:
    superseded = {obs.supersedes_observation_id for obs in candidates}
    current = [obs for obs in candidates if obs.id not in superseded]
    if not current:
        return "MISSING_HELD_ECB_RATE", None
    if any(
        obs.data_quality != "PASS" or obs.id not in linked or obs.observed_at is None
        for obs in current
    ):
        return "UNVERIFIED_ECB_RATE", None
    if len({obs.rate for obs in current}) != 1:
        return "CONFLICTING_ECB_RATES", None
    return "READY", current[0]


def record_close_inputs(
    db: Session,
    result: dict[str, Any],
    snapshot: HoldingSnapshot,
    cycle: int,
    domain: str,
    requested_at: datetime,
    known: datetime,
    *,
    close_date: date | None = None,
) -> str:
    """Bind this invocation's successful domain to a snapshot, preserving provider receipts."""
    domain_row: dict[str, Any] = next(
        (r for r in result.get("domains", []) if isinstance(r, dict) and r.get("domain") == domain),
        {},
    )
    if domain == "MARKET_DATA" and domain_row.get("status") == "PARTIAL":
        details = domain_row.get("report", {}).get("domain_report", {})
        coverage = details.get("held_close_coverage", {})
        if coverage.get("received", 0) < coverage.get("required", 0):
            return "MISSING_HELD_CLOSE"
    if domain not in {"MARKET_DATA", "FX"} or domain_row.get("status") != "COMPLETE":
        return "DOMAIN_INCOMPLETE"
    try:
        run_id = UUID(str(domain_row.get("run_id")))
    except ValueError:
        return "DOMAIN_INCOMPLETE"
    run = db.scalar(
        select(ExternalIngestionRun)
        .where(
            ExternalIngestionRun.id == run_id,
            ExternalIngestionRun.domain == domain,
            ExternalIngestionRun.provider_id
            == ("YAHOO_FINANCE" if domain == "MARKET_DATA" else "ECB_REFERENCE"),
            ExternalIngestionRun.status == "COMPLETE",
        )
        .with_for_update()
    )
    if run is None:
        return "DOMAIN_INCOMPLETE"
    day = close_date or latest_closed_weekday(requested_at)
    if day > latest_closed_weekday(requested_at) or day.weekday() > 4:
        return "INVALID_CLOSE_DATE"
    close_at = datetime.combine(day, time(16), NEW_YORK)
    if snapshot.completeness != "COMPLETE" or snapshot.recorded_at > known:
        return "INCOMPLETE_BALANCES"
    if snapshot.actor != "LOCAL_USER":
        return "HOLDINGS_CONFIRMATION_REQUIRED"
    if snapshot.effective_at > close_at:
        return "SNAPSHOT_AFTER_MARKET_CLOSE"
    if db.get_one(Portfolio, snapshot.portfolio_id).base_currency != "EUR":
        return "UNSUPPORTED_BASE_CURRENCY"
    stored = run.report.get(RECEIPTS, {})
    if not isinstance(stored, dict):
        return "INVALID_CLOSE_RECEIPT"
    previous = stored.get(str(snapshot.portfolio_id), {})
    if not isinstance(previous, dict):
        return "INVALID_CLOSE_RECEIPT"
    receipts = dict(previous)
    key = str(cycle)
    existing = receipts.get(key)
    if existing is not None and not isinstance(existing, dict):
        return "INVALID_CLOSE_RECEIPT"
    if existing and existing.get("status") == "READY":
        if existing.get("day") != day.isoformat():
            return "CLOSE_DATE_CHANGED"
        if existing.get("snapshot") != str(snapshot.id):
            return "SNAPSHOT_CHANGED"
    listings = list(
        db.scalars(
            select(Listing)
            .join(HoldingPosition, HoldingPosition.listing_id == Listing.id)
            .where(HoldingPosition.snapshot_id == snapshot.id, HoldingPosition.quantity > 0)
        )
    )
    cash = db.scalars(select(CashPosition).where(CashPosition.snapshot_id == snapshot.id)).all()
    unknown = db.scalar(
        select(HoldingPosition.id)
        .where(HoldingPosition.snapshot_id == snapshot.id, HoldingPosition.quantity.is_(None))
        .limit(1)
    )
    if (
        unknown
        or any(row.balance is None for row in cash)
        or any(row.currency is None for row in listings)
    ):
        return "INCOMPLETE_BALANCES"
    currencies = {row.currency for row in listings if row.currency is not None}
    currencies.update(row.currency for row in cash if row.balance)
    needed = []
    if listings:
        needed.append("MARKET_DATA")
    if currencies - {"EUR"}:
        needed.append("FX")
    if domain == "MARKET_DATA":
        status, inputs = _price_inputs(db, snapshot, listings, day, known)
    else:
        status, inputs = _fx_inputs(db, currencies, day, known)
    if existing and existing.get("status") == "READY":
        if status != "READY":
            return status
        prior_inputs = existing.get("inputs")
        if not isinstance(prior_inputs, list) or not all(isinstance(i, str) for i in prior_inputs):
            return "INVALID_CLOSE_RECEIPT"
        if sorted(inputs) != sorted(prior_inputs):
            return "CLOSE_INPUTS_CHANGED"
        return "ALREADY_RECORDED"
    receipts[key] = {
        "day": day.isoformat(),
        "snapshot": str(snapshot.id),
        "known": known.isoformat(),
        "status": status,
        "needed": needed,
        "inputs": inputs,
    }
    run.report = {**run.report, RECEIPTS: {**stored, str(snapshot.portfolio_id): receipts}}
    db.commit()
    return status


def reuse_close_inputs(
    db: Session,
    snapshot: HoldingSnapshot,
    cycle: int,
    domain: str,
    day: date,
    at: datetime,
) -> dict[str, Any] | None:
    """Attach previously collected inputs to this cycle after checking the exact session again."""
    receipts = ExternalIngestionRun.report[RECEIPTS][str(snapshot.portfolio_id)]
    runs = db.execute(
        select(ExternalIngestionRun.id, receipts)
        .where(
            ExternalIngestionRun.domain == domain,
            ExternalIngestionRun.provider_id
            == ("YAHOO_FINANCE" if domain == "MARKET_DATA" else "ECB_REFERENCE"),
            ExternalIngestionRun.status == "COMPLETE",
            ExternalIngestionRun.request_scope["end_date"].as_string() == day.isoformat(),
            receipts.as_string().is_not(None),
        )
        .order_by(ExternalIngestionRun.finished_at.desc(), ExternalIngestionRun.id.desc())
    ).all()
    for run_id, prior in runs:
        if not isinstance(prior, dict) or not any(
            isinstance(receipt, dict)
            and receipt.get("day") == day.isoformat()
            and receipt.get("snapshot") == str(snapshot.id)
            and receipt.get("status") == "READY"
            for receipt in prior.values()
        ):
            continue
        result: dict[str, Any] = {
            "status": "COMPLETE",
            "domains": [{"domain": domain, "status": "COMPLETE", "run_id": str(run_id)}],
        }
        status = record_close_inputs(db, result, snapshot, cycle, domain, at, at, close_date=day)
        if status in {"READY", "ALREADY_RECORDED"}:
            return {**result, "close_history": status, "reused_provider_run": True}
        break
    return None


def _value(
    positions: dict[UUID, tuple[Decimal | None, str | None]],
    balances: dict[str, Decimal | None],
    prices: dict[UUID, Decimal],
    rates: dict[str, Decimal],
) -> Decimal | None:
    if set(prices) != set(positions):
        return None
    total = Decimal(0)
    for listing, (quantity, currency) in positions.items():
        if quantity is None or quantity < 0 or currency is None or currency not in rates:
            return None
        total += quantity * prices[listing] * rates[currency]
    for currency, balance in balances.items():
        if balance is None or currency not in rates:
            return None
        total += balance * rates[currency]
    return round(total, 2)


def _source_values(
    db: Session, groups: dict[str, dict[str, _ReadyInputs]]
) -> tuple[dict[UUID, tuple[UUID, Decimal]], dict[UUID, tuple[str, Decimal]]]:
    """Resolve immutable source IDs in batches, without copying market data into run JSON."""
    prices = {}
    rates = {}
    for domain in ("MARKET_DATA", "FX"):
        ids = {ref for pair in groups.values() if domain in pair for ref in pair[domain].inputs}
        for batch in batched(ids, 2000):
            if domain == "MARKET_DATA":
                for price in db.scalars(
                    select(PriceObservation).where(PriceObservation.id.in_(batch))
                ):
                    value = price.split_adjusted_close
                    if value is None and price.provider_close is not None:
                        value = price.provider_close * price.source_price_multiplier
                    if value is not None:
                        prices[price.id] = (price.listing_id, value)
            else:
                for rate in db.scalars(select(FxObservation).where(FxObservation.id.in_(batch))):
                    rates[rate.id] = (rate.base_currency, rate.rate)
    return prices, rates


def paired_close_quotes(
    db: Session,
    portfolio_id: UUID,
    snapshots: dict[UUID, HoldingSnapshot],
    known_at: datetime,
    *,
    for_day: date | None = None,
) -> dict[date, CloseQuotes]:
    """One bulk read of public unit marks; quantities, balances and totals stay private."""
    if not snapshots:
        return {}
    scoped = ExternalIngestionRun.report[RECEIPTS][str(portfolio_id)]
    pairs: dict[str, dict[str, _ReadyInputs]] = defaultdict(dict)
    for domain, receipts in db.execute(
        select(ExternalIngestionRun.domain, scoped).where(
            ExternalIngestionRun.domain.in_(("MARKET_DATA", "FX")),
            ExternalIngestionRun.status == "COMPLETE",
            scoped.as_string().is_not(None),
        )
    ):
        if not isinstance(domain, str) or not isinstance(receipts, dict):
            continue
        for key, receipt in receipts.items():
            try:
                inputs = _ReadyInputs.model_validate(receipt)
            except ValidationError:
                continue
            if (
                inputs.snapshot in snapshots
                and (for_day is None or inputs.day == for_day)
                and snapshots[inputs.snapshot].recorded_at <= inputs.known <= known_at
                and snapshots[inputs.snapshot].effective_at
                <= datetime.combine(inputs.day, time(16), NEW_YORK)
                and inputs.day <= latest_closed_weekday(inputs.known)
            ):
                previous = pairs[key].get(domain)
                if previous is None or inputs.known > previous.known:
                    pairs[key][domain] = inputs
    if not pairs:
        return {}
    price_facts, fx_facts = _source_values(db, pairs)
    quotes: dict[date, CloseQuotes] = {}
    for receipts in pairs.values():
        reference = receipts.get("MARKET_DATA") or next(iter(receipts.values()))
        needed = set(reference.needed)
        if (
            not needed
            or not needed.issubset(receipts)
            or any(
                (r.day, r.snapshot, set(r.needed)) != (reference.day, reference.snapshot, needed)
                for name, r in receipts.items()
                if name in needed
            )
        ):
            continue
        if any(
            len(receipts[name].inputs) != len(set(receipts[name].inputs))
            or not set(receipts[name].inputs).issubset(
                price_facts if name == "MARKET_DATA" else fx_facts
            )
            for name in needed
        ):
            continue
        sid = reference.snapshot
        if snapshots[sid].portfolio_id != portfolio_id or snapshots[sid].completeness != "COMPLETE":
            continue
        prices = (
            dict(price_facts[ref] for ref in receipts["MARKET_DATA"].inputs if ref in price_facts)
            if "MARKET_DATA" in needed
            else {}
        )
        rates = (
            dict(fx_facts[ref] for ref in receipts["FX"].inputs if ref in fx_facts)
            if "FX" in needed
            else {}
        )
        rates["EUR"] = Decimal(1)
        day = reference.day
        known = max(receipts[name].known for name in needed)
        if day not in quotes or known > quotes[day].known_at:
            price_ids = (
                {price_facts[ref][0]: ref for ref in receipts["MARKET_DATA"].inputs}
                if "MARKET_DATA" in needed
                else {}
            )
            fx_ids = (
                {fx_facts[ref][0]: ref for ref in receipts["FX"].inputs} if "FX" in needed else {}
            )
            quotes[day] = CloseQuotes(sid, known, prices, rates, price_ids, fx_ids)
    return quotes


def estimated_close_quotes(
    db: Session,
    quotes: dict[date, CloseQuotes],
    required_prices: dict[UUID, date],
    required_rates: dict[str, date],
    snapshots: dict[UUID, HoldingSnapshot],
) -> dict[date, CloseQuotes]:
    """Supplement a receipt for journal-only assets using facts known at that close run."""
    price_needs = {
        (day, listing_id)
        for day, close in quotes.items()
        for listing_id, first in required_prices.items()
        if first <= day and listing_id not in close.prices
    }
    rate_needs = {
        (day, currency)
        for day, close in quotes.items()
        for currency, first in required_rates.items()
        if first <= day and currency not in close.rates and currency != "EUR"
    }
    if not price_needs and not rate_needs:
        return quotes
    result = {
        day: CloseQuotes(close.snapshot_id, close.known_at, dict(close.prices), dict(close.rates))
        for day, close in quotes.items()
    }
    if price_needs:
        _add_journal_prices(db, result, price_needs, snapshots)
    if rate_needs:
        _add_journal_rates(db, result, rate_needs)
    return result


def _add_journal_prices(
    db: Session,
    quotes: dict[date, CloseQuotes],
    needs: set[tuple[date, UUID]],
    snapshots: dict[UUID, HoldingSnapshot],
) -> None:
    listings = {
        row.id: row
        for row in db.scalars(select(Listing).where(Listing.id.in_({i for _, i in needs})))
    }
    sessions = {
        (day, ident): listing_close_session(day, listings[ident].venue, quotes[day].known_at)
        for day, ident in needs
        if ident in listings
    }
    if not sessions:
        return
    first = datetime.combine(min(sessions.values()), time.min, UTC)
    last = datetime.combine(max(sessions.values()), time.max, UTC)
    observations = db.execute(
        select(
            PriceObservation,
            MarketDataBatch.recorded_at,
            MarketDataBatch.provider_id,
            MarketDataBatch.source_kind,
        )
        .outerjoin(MarketDataBatch, MarketDataBatch.id == PriceObservation.batch_id)
        .where(
            PriceObservation.listing_id.in_(listings),
            PriceObservation.price_kind == "DAILY_CLOSE",
            PriceObservation.provider == "YAHOO_FINANCE",
            PriceObservation.market_date.between(first, last),
        )
        .order_by(*queries._price_ordering())
    )
    by_session: dict[tuple[UUID, date], list[tuple[PriceObservation, datetime]]] = defaultdict(list)
    linked: set[UUID] = set()
    for row, batch_at, provider, kind in observations:
        visible = max(
            row.market_date,
            row.recorded_at,
            row.observed_at or row.recorded_at,
            batch_at or row.recorded_at,
        )
        by_session[row.listing_id, row.market_date.astimezone(UTC).date()].append((row, visible))
        if provider == row.provider and kind == "PROVIDER_RESPONSE":
            linked.add(row.id)
    splits: dict[UUID, list[tuple[datetime, datetime]]] = defaultdict(list)
    for ident, effective, observed, recorded in db.execute(
        select(
            CorporateAction.listing_id,
            CorporateAction.effective_date,
            CorporateAction.observed_at,
            MarketDataBatch.recorded_at,
        )
        .join(MarketDataBatch, MarketDataBatch.id == CorporateAction.batch_id)
        .where(
            CorporateAction.listing_id.in_(listings),
            CorporateAction.action_type.in_(("SPLIT", "STOCK_SPLIT", "REVERSE_SPLIT")),
            CorporateAction.effective_date > min(s.effective_at for s in snapshots.values()),
            CorporateAction.effective_date
            <= datetime.combine(max(d for d, _ in needs), time.max, UTC),
        )
    ):
        splits[ident].append((effective, max(observed or recorded, recorded)))
    for (day, ident), session_day in sessions.items():
        close = quotes[day]
        anchor = snapshots[close.snapshot_id]
        if any(
            anchor.effective_at < effective
            and effective.astimezone(UTC).date() <= day
            and visible <= close.known_at
            for effective, visible in splits[ident]
        ):
            continue
        candidates = [
            row for row, visible in by_session[ident, session_day] if visible <= close.known_at
        ]
        selected = selected_close(candidates, listings[ident].currency, close.known_at)
        if selected is not None and selected[0].id in linked:
            close.prices[ident] = selected[1]


def _add_journal_rates(
    db: Session, quotes: dict[date, CloseQuotes], needs: set[tuple[date, str]]
) -> None:
    days = [day for day, _ in needs]
    observations = db.execute(
        select(
            FxObservation,
            MarketDataBatch.recorded_at,
            MarketDataBatch.provider_id,
            MarketDataBatch.source_kind,
        )
        .outerjoin(MarketDataBatch, MarketDataBatch.id == FxObservation.batch_id)
        .where(
            FxObservation.provider == "ECB_REFERENCE",
            FxObservation.quote_currency == "EUR",
            FxObservation.base_currency.in_({currency for _, currency in needs}),
            FxObservation.effective_at.between(
                datetime.combine(min(days), time.min, UTC),
                datetime.combine(max(days), time.max, UTC),
            ),
        )
        .order_by(FxObservation.recorded_at.desc(), FxObservation.id.desc())
    )
    by_day: dict[tuple[date, str], list[tuple[FxObservation, datetime]]] = defaultdict(list)
    linked: set[UUID] = set()
    for obs, batch_at, provider, kind in observations:
        visible = max(
            obs.effective_at,
            obs.recorded_at,
            obs.observed_at or obs.recorded_at,
            batch_at or obs.recorded_at,
        )
        by_day[obs.effective_at.astimezone(UTC).date(), obs.base_currency].append((obs, visible))
        if provider == obs.provider and kind == "PROVIDER_RESPONSE":
            linked.add(obs.id)
    for day, currency in needs:
        close = quotes[day]
        rows = [obs for obs, visible in by_day[day, currency] if visible <= close.known_at]
        _, rate = _review_ecb_rate(rows, linked)
        if rate is not None:
            close.rates[currency] = rate.rate


def snapshot_balances(
    db: Session, snapshots: dict[UUID, HoldingSnapshot]
) -> tuple[
    dict[UUID, dict[UUID, tuple[Decimal | None, str | None]]],
    dict[UUID, dict[str, Decimal | None]],
]:
    quantities: dict[UUID, dict[UUID, tuple[Decimal | None, str | None]]] = defaultdict(dict)
    cash: dict[UUID, dict[str, Decimal | None]] = defaultdict(dict)
    for sid, lid, quantity, currency in db.execute(
        select(HoldingPosition.snapshot_id, Listing.id, HoldingPosition.quantity, Listing.currency)
        .join(Listing, Listing.id == HoldingPosition.listing_id)
        .where(HoldingPosition.snapshot_id.in_(snapshots))
    ):
        if quantity != 0:
            quantities[sid][lid] = (quantity, currency)
    for sid, currency, balance in db.execute(
        select(CashPosition.snapshot_id, CashPosition.currency, CashPosition.balance).where(
            CashPosition.snapshot_id.in_(snapshots)
        )
    ):
        if balance != 0:
            cash[sid][currency] = balance
    return quantities, cash


def projected_values(
    db: Session, snapshots: dict[UUID, HoldingSnapshot], quotes: dict[date, CloseQuotes]
) -> dict[date, tuple[Decimal, date]]:
    if not quotes:
        return {}
    quantities, cash = snapshot_balances(db, snapshots)
    result = {}
    for day, close in quotes.items():
        value = _value(
            quantities[close.snapshot_id], cash[close.snapshot_id], close.prices, close.rates
        )
        if value is not None:
            result[day] = (value, snapshots[close.snapshot_id].effective_at.date())
    return result
