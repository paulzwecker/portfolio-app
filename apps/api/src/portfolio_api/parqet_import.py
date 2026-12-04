"""Preview or append an owner's complete Parqet activity export. Preview is read-only."""

import argparse
import csv
import hashlib
import io
import json
import re
from collections import Counter
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal, localcontext
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from portfolio_api.database import create_database_engine
from portfolio_api.database_write_target import (
    DatabaseWriteTargetError,
    verify_database_read_target,
    verify_database_write_target,
)
from portfolio_api.domain.models import (
    Listing,
    Portfolio,
    PortfolioActivityExport,
    PortfolioExportActivity,
)
from portfolio_api.health import check_readiness
from portfolio_api.migrations import expected_heads
from portfolio_api.settings import Settings

COLUMNS = frozenset(
    [
        "datetime",
        "date",
        "time",
        "price",
        "shares",
        "amount",
        "tax",
        "fee",
        "realizedgains",
        "type",
        "broker",
        "assettype",
        "identifier",
        "wkn",
        "originalcurrency",
        "currency",
        "fxrate",
        "holding",
        "holdingname",
        "holdingnickname",
        "exchange",
        "avgholdingperiod",
        "notes",
    ]
)
KINDS = {
    ("Buy", "Security"): "BUY",
    ("Sell", "Security"): "SELL",
    ("Dividend", "Security"): "DIVIDEND",
    ("Interest", "Cash"): "INTEREST",
    ("TransferIn", "Cash"): "DEPOSIT",
    ("TransferOut", "Cash"): "WITHDRAWAL",
}
ISIN = re.compile(r"[A-Z]{2}[A-Z0-9]{9}[0-9]")
CURRENCY = re.compile(r"[A-Z]{3}")
UNSIGNED = re.compile(r"[0-9]{1,20}(?:[,.][0-9]{1,18})?")
MAX_BYTES = 16 * 1024 * 1024
READ_TABLES = (
    "portfolios",
    "listings",
    "portfolio_activity_exports",
    "portfolio_export_activities",
)


class ExportError(ValueError):
    """Sanitized operator-facing rejection."""


@dataclass(frozen=True)
class Activity:
    row_number: int = field(compare=False)
    booking_date: date
    effective_at: datetime
    kind: str
    asset_type: str
    identifier: str | None
    holding_ref: str | None
    currency: str
    original_currency: str | None
    fx_rate: Decimal | None
    shares: Decimal
    price: Decimal
    amount: Decimal
    fee: Decimal
    tax: Decimal
    cash_effect: Decimal


@dataclass(frozen=True)
class ListingTarget:
    id: UUID
    ticker: str
    venue: str
    currency: str


def _unsigned(value: str) -> Decimal:
    if not UNSIGNED.fullmatch(value):
        raise ExportError("Expected an unsigned decimal with an explicit value.")
    return Decimal(value.replace(",", "."))


def _activity(row: dict[str, str], row_number: int, through: date) -> Activity:
    kind = KINDS.get((row["type"], row["assettype"]))
    if kind is None:
        raise ExportError("Unsupported activity or asset type.")
    effective_at = datetime.fromisoformat(row["datetime"])
    booking_date = datetime.strptime(row["date"], "%d.%m.%Y").date()
    if effective_at.utcoffset() is None or booking_date > through:
        raise ExportError("Missing timezone or activity beyond the declared coverage.")
    # Keep Parqet's local booking day, including activities at midnight local time.
    if abs((booking_date - effective_at.astimezone(UTC).date()).days) > 1:
        raise ExportError("Booking day conflicts with timestamp.")
    isin = row["identifier"] or None
    account = row["holding"] or None
    if row["assettype"] == "Security" and (isin is None or not ISIN.fullmatch(isin)):
        raise ExportError("Security activity lacks a supported ISIN.")
    if row["assettype"] == "Cash" and (isin is not None or not account):
        raise ExportError("Cash activity lacks a distinct cash account.")
    if account is not None and len(account) > 128:
        raise ExportError("Unsupported account reference.")
    currency = row["currency"]
    original = row["originalcurrency"] or None
    fx = _unsigned(row["fxrate"]) if row["fxrate"] else None
    if currency != "EUR" or (original and not CURRENCY.fullmatch(original)):
        raise ExportError("Expected a reported EUR amount and a valid original currency.")
    if (original is None) != (fx is None) or (fx is not None and fx <= 0):
        raise ExportError("Incomplete original-currency exchange information.")
    shares, price, amount, fee, tax = (
        _unsigned(row[key]) for key in ("shares", "price", "amount", "fee", "tax")
    )
    if kind in {"BUY", "SELL"} and shares <= 0:
        raise ExportError("Trade quantities must be positive.")
    # Parqet exports a gross settlement-currency amount; original FX is provenance.
    # This file has one row per economic activity, not the mirrored cash legs in its UI.
    with localcontext() as ctx:
        ctx.prec = 48
        net = (-amount if kind in {"BUY", "WITHDRAWAL"} else amount) - fee - tax
    if abs(net) >= Decimal(10) ** 20:
        raise ExportError("Cash effect exceeds storage precision.")
    return Activity(
        row_number,
        booking_date,
        effective_at.astimezone(UTC),
        kind,
        row["assettype"].upper(),
        isin,
        account,
        currency,
        original,
        fx,
        shares,
        price,
        amount,
        fee,
        tax,
        net,
    )


def parse_export(source: bytes, through: date) -> list[Activity]:
    if len(source) > MAX_BYTES:
        raise ExportError("Export exceeds the supported size.")
    try:
        reader = csv.DictReader(
            io.StringIO(source.decode("utf-8-sig"), newline=""), delimiter=";", strict=True
        )
        headers = reader.fieldnames or []
        if set(headers) != COLUMNS or len(headers) != len(COLUMNS):
            raise ExportError("Unexpected Parqet export columns.")
        rows = []
        for number, row in enumerate(reader, 1):
            if None in row or None in row.values():
                raise ExportError(f"Incomplete fields in export record {number}.")
            try:
                rows.append(_activity(row, number, through))
            except (ExportError, ValueError, OverflowError) as exc:
                reason = str(exc) if isinstance(exc, ExportError) else "Invalid date or timestamp."
                raise ExportError(f"Export record {number}: {reason}") from None
    except (csv.Error, UnicodeError):
        raise ExportError("Invalid UTF-8 semicolon-delimited CSV.") from None
    if not rows:
        raise ExportError("The export contains no activities.")
    return rows


def parse_mapping(document: object) -> dict[str, ListingTarget | None]:
    """Accept an explicit reviewed disposition for every exported security identifier."""
    if not isinstance(document, list):
        raise ExportError("Expected a list of ISIN-to-listing mappings.")
    targets: dict[str, ListingTarget | None] = {}
    seen_ids: set[UUID] = set()
    for entry in document:
        if not isinstance(entry, dict):
            raise ExportError("Malformed listing mapping.")
        isin = entry.get("isin")
        if not isinstance(isin, str) or not ISIN.fullmatch(isin) or isin in targets:
            raise ExportError("Invalid or repeated mapped ISIN.")
        if "listing_id" not in entry:
            raise ExportError("Missing listing disposition.")
        if entry["listing_id"] is None:
            targets[isin] = None
            continue
        try:
            target = ListingTarget(
                UUID(str(entry["listing_id"])), entry["ticker"], entry["venue"], entry["currency"]
            )
        except (KeyError, ValueError):
            raise ExportError("Malformed listing mapping.") from None
        if not all(
            isinstance(s, str) and s for s in (target.ticker, target.venue, target.currency)
        ):
            raise ExportError("Each mapped listing requires a ticker, venue and currency.")
        if target.id in seen_ids:
            raise ExportError("Multiple ISINs mapped to one listing.")
        targets[isin] = target
        seen_ids.add(target.id)
    return targets


def latest_export(
    db: Session, portfolio_id: UUID, known: datetime | None = None
) -> PortfolioActivityExport | None:
    query = select(PortfolioActivityExport).where(
        PortfolioActivityExport.portfolio_id == portfolio_id
    )
    if known is not None:
        query = query.where(PortfolioActivityExport.recorded_at <= known)
    return db.scalar(query.order_by(PortfolioActivityExport.revision.desc()).limit(1))


def export_activities(db: Session, export_id: UUID) -> list[PortfolioExportActivity]:
    return list(
        db.scalars(
            select(PortfolioExportActivity)
            .where(PortfolioExportActivity.export_id == export_id)
            .order_by(
                PortfolioExportActivity.booking_date,
                PortfolioExportActivity.effective_at,
                PortfolioExportActivity.row_number,
            )
        )
    )


def _digest(data: object) -> str:
    return hashlib.sha256(
        json.dumps(data, sort_keys=True, default=str, separators=(",", ":")).encode()
    ).hexdigest()


@dataclass(frozen=True)
class PreparedExport:
    rows: list[Activity]
    source_sha256: str
    mapping_sha256: str
    targets: dict[UUID, ListingTarget]
    mapping: dict[str, ListingTarget | None]

    def normalized_rows(self) -> list[dict[str, object]]:
        result = []
        for row in self.rows:
            listing = self.mapping[row.identifier] if row.identifier else None
            result.append(dict(asdict(row), listing_id=listing.id if listing else None))
        return result


def prepare_export(
    source: bytes, mapping: dict[str, ListingTarget | None], through: date
) -> PreparedExport:
    rows = parse_export(source, through)
    if set(mapping) != {r.identifier for r in rows if r.identifier is not None}:
        raise ExportError(
            "Mappings must cover precisely the source ISINs, including unresolved ones."
        )
    return PreparedExport(
        rows,
        hashlib.sha256(source).hexdigest(),
        _digest({isin: asdict(v) if v else None for isin, v in mapping.items()}),
        {v.id: v for v in mapping.values() if v},
        mapping,
    )


def import_export(
    db: Session,
    portfolio_id: UUID,
    source: bytes,
    mapping: dict[str, ListingTarget | None],
    through: date,
    *,
    expected_sha256: str | None = None,
) -> dict[str, object]:
    """Append atomically in caller's transaction; previously recorded versions stay queryable."""
    prepared = prepare_export(source, mapping, through)
    rows = prepared.rows
    portfolio_query = select(Portfolio).where(Portfolio.id == portfolio_id)
    if expected_sha256 is not None:
        portfolio_query = portfolio_query.with_for_update()
    portfolio = db.scalar(portfolio_query)
    if portfolio is None or portfolio.base_currency != "EUR":
        raise ExportError("Expected the selected EUR portfolio.")
    targets = prepared.targets
    listings = db.scalars(select(Listing).where(Listing.id.in_(targets))).all()
    if len(listings) != len(targets) or any(
        v.is_demo != portfolio.is_demo
        or ListingTarget(v.id, v.ticker, v.venue, v.currency or "") != targets[v.id]
        for v in listings
    ):
        raise ExportError("A mapped listing differs from the target catalog.")
    latest = latest_export(db, portfolio_id)
    if latest and through < latest.through:
        raise ExportError("The supplied coverage date predates the current export.")
    source_hash, map_hash = prepared.source_sha256, prepared.mapping_sha256
    same = latest is not None and (latest.source_sha256, latest.mapping_sha256, latest.through) == (
        source_hash,
        map_hash,
        through,
    )
    prior = Counter(parse_export(latest.raw_data, latest.through)) if latest else Counter()
    current = Counter(rows)
    review = _digest(
        ["parqet-v1", portfolio_id, latest.id if latest else None, source_hash, map_hash, through]
    )
    receipt: dict[str, object] = {
        "source_sha256": source_hash,
        "mapping_sha256": map_hash,
        "through": through.isoformat(),
        "review_sha256": review,
        "rows": len(rows),
        "added": (current - prior).total(),
        "removed": (prior - current).total(),
        "types": dict(Counter(r.kind for r in rows)),
        "mapped": len(targets),
        "unmapped": len(mapping) - len(targets),
    }
    if same and latest:
        return dict(
            receipt, outcome="already_imported", revision=latest.revision, export_id=str(latest.id)
        )
    revision = latest.revision + 1 if latest else 1
    if expected_sha256 is None:
        return dict(receipt, outcome="ready", revision=revision)
    if review != expected_sha256:
        raise ExportError(
            "Preview changed. Review the current source, mapping and portfolio again."
        )
    batch = PortfolioActivityExport(
        portfolio_id=portfolio_id,
        revision=revision,
        through=through,
        raw_data=source,
        source_sha256=source_hash,
        mapping_sha256=map_hash,
    )
    db.add(batch)
    db.flush()
    db.add_all(
        PortfolioExportActivity(export_id=batch.id, **row) for row in prepared.normalized_rows()
    )
    db.flush()
    return dict(receipt, outcome="imported", revision=revision, export_id=str(batch.id))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, required=True)
    parser.add_argument("--mapping", type=Path, required=True)
    parser.add_argument("--portfolio-id", type=UUID, required=True)
    parser.add_argument(
        "--through",
        type=date.fromisoformat,
        required=True,
        help="Last complete local booking day included by this export.",
    )
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--expected-sha256")
    args = parser.parse_args(argv)
    if args.apply != (args.expected_sha256 is not None):
        parser.error("--apply and --expected-sha256 must be supplied together")
    try:
        with args.csv.open("rb") as file:
            source = file.read(MAX_BYTES + 1)
        mapping = parse_mapping(json.loads(args.mapping.read_bytes()))
        engine = create_database_engine(
            Settings(),
            write_operation="parqet_activity_export_import",
            write_operation_kind="import",
            read_only=not args.apply,
        )
        if engine is None:
            raise ExportError("Database connection unavailable.")
        try:
            if args.apply:
                verify_database_write_target(engine)
            else:
                verify_database_read_target(engine, required_tables=READ_TABLES)
            if check_readiness(engine, expected_heads()).status != "ok":
                raise ExportError("The target database schema is not current.")
            with Session(engine) as db, db.begin():
                receipt = import_export(
                    db,
                    args.portfolio_id,
                    source,
                    mapping,
                    args.through,
                    expected_sha256=args.expected_sha256,
                )
        finally:
            engine.dispose()
    except ExportError as exc:
        parser.exit(1, f"{exc}\n")
    except (OSError, ValueError, SQLAlchemyError, DatabaseWriteTargetError) as exc:
        parser.exit(1, f"Activity import failed ({type(exc).__name__}).\n")
    print(json.dumps(receipt, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
