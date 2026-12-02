"""Rebuild a private securities performance candidate from broker and reference-market evidence."""

import argparse
import csv
import hashlib
import io
import json
import os
import tempfile
from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Annotated, Any, Literal
from uuid import UUID
from zipfile import BadZipFile, ZipFile

from pydantic import Field

from portfolio_api.domain.schemas import Contract
from portfolio_api.gain_history import cumulative_points, listing_gains
from portfolio_api.holding_return import Activity
from portfolio_api.performance_inputs import Money
from portfolio_api.performance_publication import PublicationError, prepare_publication
from portfolio_api.portfolio_performance import gain_points_digest

Ref = Annotated[str, Field(min_length=1)]


class EndPosition(Contract):
    symbol: Ref
    quote_unit: Ref
    shares: Money = Field(ge=0)
    gain_eur: Money
    last_close: date | None  # Required for positions still owned at the cutoff.


class SupplementalDividend(Contract):
    isin: Ref
    day: date
    net_eur: Money = Field(gt=0)
    source_ref: Ref


class StatementReview(Contract):
    portfolio_id: UUID
    through: date
    statement_ref: Ref
    positions: dict[str, EndPosition] = Field(min_length=1)
    excluded: dict[str, str]  # Broker identifiers mapped to the published exclusions.
    provisional: list[str]
    last_fx: dict[str, date]  # Foreign currency units per EUR for open positions.
    supplemental_dividends: list[SupplementalDividend] = Field(default_factory=list)


def _decimal(value: str) -> Decimal:
    number = Decimal(value.replace(",", "."))
    if not number.is_finite():
        raise PublicationError("Non-finite source amount.")
    return number


def _activities(path: Path, review: StatementReview) -> dict[str, list[Activity]]:
    events: dict[str, list[Activity]] = defaultdict(list)
    if set(review.positions) & set(review.excluded):
        raise PublicationError("Overlapping included and excluded instruments.")
    with path.open(encoding="utf-8-sig", newline="") as stream:
        # Broker exports can be newest first, including multiple trades on the same day.
        def booked_at(row: dict[str, str]) -> datetime:
            return datetime.strptime(
                row["date"] + " " + (row["time"] or "00:00:00"), "%d.%m.%Y %H:%M:%S"
            )

        for record in sorted(csv.DictReader(stream, delimiter=";"), key=booked_at):
            day = datetime.strptime(record["date"], "%d.%m.%Y").date()
            if day > review.through:
                continue
            isin, kind = record["identifier"], record["type"]
            if not isin and kind in {"TransferIn", "TransferOut", "Interest"}:
                continue
            if isin in review.excluded:
                continue
            if isin not in review.positions or record["currency"] != "EUR":
                raise PublicationError("A broker instrument or settlement currency is unreviewed.")
            amount, fee, tax = (_decimal(record[k]) for k in ("amount", "fee", "tax"))
            activity_kind: Literal["BUY", "SELL", "DIVIDEND"]
            if kind == "Buy":
                activity_kind, net = "BUY", amount + fee + tax
            elif kind in {"Sell", "Dividend"}:
                activity_kind = "SELL" if kind == "Sell" else "DIVIDEND"
                net = amount - fee - tax
            else:
                raise PublicationError("An activity needs explicit classification.")
            shares = _decimal(record["shares"]) if kind in {"Buy", "Sell"} else None
            events[isin].append(Activity(day=day, kind=activity_kind, amount=net, shares=shares))
    if set(events) != set(review.positions):
        raise PublicationError("The included broker roster and statement roster differ.")
    for extra in review.supplemental_dividends:
        if extra.isin not in events or extra.day > review.through:
            raise PublicationError("Supplemental dividend falls outside the review.")
        activity = Activity(day=extra.day, kind="DIVIDEND", amount=extra.net_eur)
        if activity in events[extra.isin]:
            raise PublicationError("Duplicate supplemental dividend.")
        events[extra.isin].append(activity)
    return events


def _series(
    file: ZipFile,
    name: str,
    review: StatementReview,
) -> dict[str, dict[date, Decimal]]:
    observations: dict[str, dict[date, Decimal]] = defaultdict(dict)
    with file.open(name) as raw, io.TextIOWrapper(raw, encoding="utf-8-sig", newline="") as stream:
        for item in csv.DictReader(stream):
            if name == "daily_fx.csv":
                key = item["quote_currency"]
                if item["base_currency"] != "EUR":
                    raise PublicationError("Expected foreign currency units per EUR.")
                day = date.fromisoformat(item["date"])
                amount = _decimal(item["units_per_euro"])
            else:
                key = item["isin"]
                if key not in review.positions:
                    continue
                pos = review.positions[key]
                if name == "daily_prices.csv":
                    if (item["provider_symbol"], item["quote_unit"]) != (
                        pos.symbol,
                        pos.quote_unit,
                    ):
                        raise PublicationError("Reference listing or quote unit differs.")
                    day = date.fromisoformat(item["session_date"])
                    if not item["close"]:
                        continue
                    amount = _decimal(item["close"]) / (100 if pos.quote_unit == "GBp" else 1)
                else:
                    if item["event"] != "splits":
                        continue  # Dividends come from settled EUR broker evidence.
                    if item["symbol"] != pos.symbol:
                        raise PublicationError("Split listing differs.")
                    day = date.fromisoformat(item["date"])
                    numerator, denominator = map(_decimal, item["amount_or_split_ratio"].split(":"))
                    amount = numerator / denominator
            if amount <= 0 or observations[key].get(day, amount) != amount:
                raise PublicationError("Invalid or conflicting reference observation.")
            observations[key][day] = amount
    return observations


def _cutoff(dates: dict[date, Decimal], through: date) -> date | None:
    return max((day for day in dates if day <= through), default=None)


def rebuild(
    broker: Path, archive: Path, review_file: Path, previous: dict[str, Any]
) -> tuple[dict[str, Any], dict[str, Any]]:
    review = StatementReview.model_validate_json(review_file.read_bytes())
    if sorted(review.excluded.values()) != sorted(previous["excluded"]):
        raise PublicationError("The exclusion scope differs from the baseline.")
    events = _activities(broker, review)
    with ZipFile(archive) as market:
        closes = _series(market, "daily_prices.csv", review)
        fx = _series(market, "daily_fx.csv", review)
        splits = _series(market, "corporate_actions.csv", review)

    all_gains = []
    market_values: defaultdict[date, Decimal] = defaultdict(Decimal)
    purchases: defaultdict[date, Decimal] = defaultdict(Decimal)
    for isin, position in review.positions.items():
        owned = position.shares > 0
        currency = "GBP" if position.quote_unit == "GBp" else position.quote_unit
        rates = None if currency == "EUR" else fx[currency]
        if owned and (
            position.last_close is None
            or _cutoff(closes[isin], review.through) != position.last_close
            or (
                rates is not None
                and (
                    currency not in review.last_fx
                    or _cutoff(rates, review.through) != review.last_fx[currency]
                )
            )
        ):
            raise PublicationError("An open listing's terminal close or FX date differs.")
        timeline = events[isin]
        first_activity = min(a.day for a in timeline)
        timeline.extend(
            Activity(day=d, kind="SPLIT", amount=ratio)
            for d, ratio in splits[isin].items()
            if first_activity <= d <= review.through
        )
        timeline.sort(key=lambda a: (a.day, a.kind != "SPLIT"))
        gains = listing_gains(timeline, closes[isin], rates, splits[isin], review.through)
        shares = bought = cash = Decimal(0)
        index = 0
        for day, gain in gains.items():
            while index < len(timeline) and timeline[index].day == day:
                event = timeline[index]
                if event.kind == "SPLIT":
                    shares *= event.amount
                elif event.kind == "BUY" and event.shares is not None:
                    shares += event.shares
                    bought += event.amount
                    cash -= event.amount
                else:
                    cash += event.amount
                    if event.kind == "SELL" and event.shares is not None:
                        shares -= event.shares
                index += 1
            if gain is None:
                raise PublicationError("A held listing lacks eligible daily prices or FX.")
            market_values[day] += gain - cash
            purchases[day] += bought
        final_gain = gains[review.through]
        if (
            final_gain is None
            or round(final_gain, 2) != position.gain_eur
            or shares != position.shares
        ):
            raise PublicationError("Ending shares or per-listing EUR gains disagree with review.")
        all_gains.append(gains)

    points = cumulative_points(all_gains)
    hashes = []
    for path in (broker, archive, review_file):
        with path.open("rb") as stream:
            hashes.append(hashlib.file_digest(stream, "sha256").hexdigest())
    # Preserve the reviewed prior source when the publisher merges the two reports.
    candidate = {
        "portfolio_id": str(review.portfolio_id),
        "open_positions": sum(p.shares > 0 for p in review.positions.values()),
        "closed_positions": sum(p.shares == 0 for p in review.positions.values()),
        "excluded": previous["excluded"],
        "provisional": review.provisional,
        "points": [p.model_dump(mode="json", include={"day", "gain"}) for p in points],
        "security_capital_history": {
            "methodology": "covered-securities-eur-purchases-v1",
            "source_ref": f"{review.statement_ref}; broker, archive, review SHA-256: "
            + ", ".join(hashes),
            "gain_points_sha256": gain_points_digest(points),
            "marks": [
                {
                    "day": p.day.isoformat(),
                    "covered_market_value": str(round(market_values[p.day], 2)),
                    "cumulative_purchases": str(purchases[p.day]),
                }
                for p in points
            ],
        },
    }
    if previous["points"] and points[-1].day < date.fromisoformat(previous["points"][-1]["day"]):
        raise PublicationError("Statement ends before the published cutoff.")
    return prepare_publication(previous, candidate, review.portfolio_id)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("broker", "archive", "review", "previous", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        candidate, counts = rebuild(
            args.broker, args.archive, args.review, json.loads(args.previous.read_bytes())
        )
        data = json.dumps(candidate, separators=(",", ":"), allow_nan=False).encode()
        with tempfile.NamedTemporaryFile(dir=args.output.parent, delete=False) as stream:
            temp = Path(stream.name)
        try:
            temp.write_bytes(data)
            os.link(temp, args.output)
        finally:
            temp.unlink(missing_ok=True)
    except PublicationError as exc:
        parser.exit(1, f"{exc}\n")
    except (ValueError, KeyError, ArithmeticError, OSError, BadZipFile) as exc:
        parser.exit(1, f"Private reconstruction failed ({type(exc).__name__}).\n")
    print(json.dumps(counts, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
