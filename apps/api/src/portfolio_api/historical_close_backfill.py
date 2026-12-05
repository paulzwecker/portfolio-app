"""Preview or apply complete close histories for an exact listing and exchange interval."""

import argparse
import asyncio
import hashlib
import json
import re
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any
from urllib.parse import quote
from uuid import NAMESPACE_URL, UUID, uuid5
from zipfile import ZipFile

from sqlalchemy import select, text
from sqlalchemy.orm import Session, aliased

from portfolio_api.database import create_database_engine
from portfolio_api.domain.models import Listing, MarketDataBatch, PriceObservation, Security
from portfolio_api.external_data import (
    CanonicalSubjectKind,
    CanonicalSubjectRef,
    ExternalDataDomain,
    NormalizationResult,
    ProviderQuery,
    RawProviderRecord,
)
from portfolio_api.market_data_ingestion import (
    CROSSWALK_PATH,
    apply_provider_import,
    market_provider_batch_plan,
)
from portfolio_api.performance_sessions import VENUES, closing_session
from portfolio_api.settings import Settings
from portfolio_api.yahoo_finance import (
    YahooChartNormalizer,
    YahooFinanceProvider,
    YahooListingCrosswalk,
    YahooListingFacts,
    YahooListingMapping,
    load_yahoo_crosswalk,
    yahoo_mapping_for_listing,
    yahoo_mapping_matches_identity,
)


@dataclass(frozen=True)
class HistoricalFund:
    isin: str
    name: str
    currency: str
    provider_symbol: str
    provider_exchange: str
    provider_exchange_name: str
    source: str
    last_session: date | None = None


# SGOV retained the same security and symbol when its primary listing transferred.
# Yahoo's current metadata identifies NYSE. Only pre-transfer bars belong to ARCX.
FUNDS = {
    ("ETR", "XEON"): HistoricalFund(
        "LU0290358497",
        "Xtrackers II EUR Overnight Rate Swap UCITS ETF 1C",
        "EUR",
        "XEON.DE",
        "GER",
        "XETRA",
        "https://live.deutsche-boerse.com/en/etf/xtrackers-ii-eur-overnight-rate-swap-ucits-etf-1c?mic=XETR",
    ),
    ("ARCX", "SGOV"): HistoricalFund(
        "US46436E7186",
        "iShares 0-3 Month Treasury Bond ETF",
        "USD",
        "SGOV",
        "NYQ",
        "NYSE",
        "https://www.ishares.com/us/literature/press-release/blackrock-exchange-transition-pr-stamped.pdf",
        date(2026, 2, 20),
    ),
}


def lookup(
    db: Session, crosswalk: YahooListingCrosswalk | None, venue: str, ticker: str, *, create: bool
) -> tuple[UUID, YahooListingMapping]:
    listing = db.scalar(select(Listing).where(Listing.venue == venue, Listing.ticker == ticker))
    fund = FUNDS.get((venue, ticker))
    if fund:
        security_id = uuid5(NAMESPACE_URL, f"isin:{fund.isin}")
        lid = uuid5(NAMESPACE_URL, f"isin:{fund.isin}:listing:{venue}:{ticker}")
        security = db.get(Security, security_id)
        if security and (
            security.company_id or security.security_type != "ETF" or security.name != fund.name
        ):
            raise ValueError("Reviewed ETF security identity is already owned by another record")
        by_id = db.get(Listing, lid)
        if by_id != listing or (
            listing
            and (listing.id, listing.security_id, listing.currency, listing.identity_source_ref)
            != (lid, security_id, fund.currency, fund.source)
        ):
            raise ValueError("Reviewed ETF listing conflicts with the target catalog")
        if create and listing is None:
            if security is None:
                db.add(Security(id=security_id, security_type="ETF", name=fund.name))
                db.flush()
            db.add(
                Listing(
                    id=lid,
                    security_id=security_id,
                    venue=venue,
                    ticker=ticker,
                    currency=fund.currency,
                    identity_source_ref=fund.source,
                )
            )
            db.flush()
        return lid, YahooListingMapping(
            venue=venue,
            ticker=ticker,
            currency=fund.currency,
            security_type="ETF",
            provider_symbol=fund.provider_symbol,
            provider_exchange_code=fund.provider_exchange,
            provider_exchange_name=fund.provider_exchange_name,
            provider_instrument_type="ETF",
            mapping_basis="REVIEWED_FUND_IDENTITY",
            identity_source_ref=fund.source,
            mapping_source_symbol=fund.isin,
            verification_status="VERIFIED",
            canonical_security_id=security_id,
            canonical_listing_id=lid,
        )
    if listing is None:
        raise ValueError("Unknown listing")
    security = db.get(Security, listing.security_id)
    if security is None or listing.currency is None:
        raise ValueError("Incomplete listing identity")
    if crosswalk is None:
        raise ValueError("A reviewed listing mapping is required")
    mapping = yahoo_mapping_for_listing(
        crosswalk,
        venue=venue,
        ticker=ticker,
        currency=listing.currency,
        security_type=security.security_type,
    )
    if not mapping or not yahoo_mapping_matches_identity(
        mapping, listing_id=listing.id, security_id=security.id, company_id=security.company_id
    ):
        raise ValueError("No matching reviewed provider mapping")
    return listing.id, mapping


class DailyCloseNormalizer(YahooChartNormalizer):
    version = YahooChartNormalizer.version + "-historical-close-v1"

    def normalize(self, record: RawProviderRecord) -> NormalizationResult[YahooListingFacts]:
        result = super().normalize(record)
        if result.observation is None:
            return result
        facts = result.observation
        if any(
            a.action_type in {"SPLIT", "REVERSE_SPLIT", "STOCK_SPLIT"}
            for a in facts.corporate_actions
        ):
            raise ValueError("Review split evidence before importing this historical interval")
        return result.model_copy(
            update={"observation": replace(facts, current_quote=None, corporate_actions=())}
        )


def exchange_days(mapping: YahooListingMapping, start: date, end: date) -> set[date]:
    if start > end or end >= datetime.now(UTC).date() or (end - start).days > 3660:
        raise ValueError("Choose a completed historical interval no longer than ten years")
    fund = FUNDS.get((mapping.venue, mapping.ticker))
    if fund and fund.last_session and end > fund.last_session:
        raise ValueError("Interval exceeds the historical listing's last session")
    if mapping.venue not in VENUES:
        raise ValueError("No supported exchange calendar for this listing")
    return {
        day
        for i in range((end - start).days + 1)
        if closing_session(mapping.venue, day := start + timedelta(days=i)) == day
    }


def missing_closes(db: Session, lid: UUID, plan: dict[str, Any]) -> list[dict[str, Any]]:
    """Compare native closes to independently retained daily facts; never replace a conflict."""
    facts = {row["market_date"]: row for row in plan["prices"]}
    p, b, newer = PriceObservation, MarketDataBatch, aliased(PriceObservation)
    known = db.execute(
        select(p, b.provider_id, b.source_kind)
        .outerjoin(b, p.batch_id == b.id)
        .where(
            p.listing_id == lid,
            p.market_date.between(min(facts), max(facts)),
            p.price_kind == "DAILY_CLOSE",
            p.provider == "YAHOO_FINANCE",
            ~select(newer.id).where(newer.supersedes_observation_id == p.id).exists(),
        )
    )
    covered = set()
    for mark, provider, source_kind in known:
        row = facts.get(mark.market_date)
        if row is None:
            continue
        if (
            provider != mark.provider
            or source_kind != "PROVIDER_RESPONSE"
            or mark.currency != row["currency"]
            or mark.provider_symbol != row["provider_symbol"]
            or mark.data_quality not in {"PASS", "PASS_VERIFIED_FALLBACK"}
            or mark.split_adjusted_close
            != row["split_adjusted_close"].quantize(Decimal("1e-10"), rounding=ROUND_HALF_UP)
        ):
            raise ValueError(f"Existing close requires review on {mark.market_date.date()}")
        covered.add(mark.market_date)
    return [row for day, row in facts.items() if day not in covered]


def archive_record(
    archive: Path,
    lid: UUID,
    symbol: str,
    origin: str | None,
) -> tuple[RawProviderRecord, dict[str, str]]:
    """Read the exact provider bytes. ZIP timestamps have no original timezone."""
    member = f"source/{symbol}.json"
    with archive.open("rb") as stream:
        archive_sha = hashlib.file_digest(stream, "sha256").hexdigest()
        stream.seek(0)
        with ZipFile(stream) as package:
            if package.namelist().count(member) != 1:
                raise ValueError("Expected one exact provider response in the source archive")
            raw = package.read(member)
    return _archive_member_record(raw, lid, symbol, archive_sha, origin)


def _archive_member_record(
    raw: bytes, lid: UUID, symbol: str, archive_sha: str, origin: str | None
) -> tuple[RawProviderRecord, dict[str, str]]:
    body = json.loads(raw)
    chart = body.get("chart", {}).get("result") if isinstance(body, dict) else None
    if (
        not isinstance(chart, list)
        or len(chart) != 1
        or chart[0].get("meta", {}).get("dataGranularity") != "1d"
    ):
        raise ValueError("Source archive lacks the original daily chart metadata")
    record = RawProviderRecord(
        domain=ExternalDataDomain.MARKET_DATA,
        provider_id="YAHOO_FINANCE",
        provider_schema_version="yahoo-chart-v8",
        source_record_id=f"LISTING:{lid}",
        source_url=origin,
        retrieved_at=datetime.now(UTC),
        media_type="application/json",
        payload=raw,
        payload_sha256=hashlib.sha256(raw).hexdigest(),
    )
    return record, {
        "archive_sha256": archive_sha,
        "archive_member": f"source/{symbol}.json",
        "archive_member_sha256": record.payload_sha256,
        "archive_origin": origin or "",
        "provider_resource": "https://query1.finance.yahoo.com/v8/finance/chart/" + quote(symbol),
        "time_basis": "Retrieved from retained archive; original download instant unspecified",
    }


@dataclass(frozen=True)
class RetainedArchiveMember:
    directory: Path
    expected_archive_sha256: str
    expected_member_sha256: str

    def record(self, lid: UUID, symbol: str) -> tuple[RawProviderRecord, dict[str, str]]:
        """Verify retained bytes against independently reviewed archive and member digests."""
        if not re.fullmatch(r"[a-zA-Z0-9.^=_-]+", symbol):
            raise ValueError("Invalid archive member symbol")
        if not re.fullmatch(r"[0-9a-f]{64}", self.expected_archive_sha256):
            raise ValueError("Invalid reviewed archive digest")
        raw = (self.directory / "source" / f"{symbol}.json").read_bytes()
        if hashlib.sha256(raw).hexdigest() != self.expected_member_sha256:
            raise ValueError("Retained member differs from the reviewed bytes")
        provenance = json.loads((self.directory / "provenance.json").read_bytes())
        if not isinstance(provenance, dict) or not isinstance(
            provenance.get("archive_origin"), str
        ):
            raise ValueError("Invalid retained archive provenance")
        record, expected = _archive_member_record(
            raw, lid, symbol, self.expected_archive_sha256, provenance["archive_origin"] or None
        )
        if provenance != expected:
            raise ValueError("Retained archive provenance differs from the reviewed source")
        return record, expected


def backfill(
    db: Session,
    key: tuple[str, str],
    start: date | None,
    end: date | None,
    *,
    identity_only: bool,
    reviewed: str | None,
    archive: Path | None = None,
    archive_origin: str | None = None,
    retained_source: RetainedArchiveMember | None = None,
) -> dict[str, Any]:
    if retained_source and (identity_only or archive is not None or archive_origin is not None):
        raise ValueError("Use one archive source for a dated backfill")
    crosswalk = None if key in FUNDS else load_yahoo_crosswalk(CROSSWALK_PATH)
    lid, mapping = lookup(db, crosswalk, *key, create=False)
    report: dict[str, Any] = {
        "listing": ":".join(key),
        "listing_id": str(lid),
        "currency": mapping.currency,
        "source": mapping.identity_source_ref,
    }
    plan = None
    marks: list[tuple[str, str]] = []
    if identity_only:
        if start or end or archive or key not in FUNDS:
            raise ValueError("Identity-only requires one reviewed ETF and no dates")
    else:
        if not start or not end:
            raise ValueError("Supply the historical start and end dates")
        expected = exchange_days(mapping, start, end)
        if not expected:
            raise ValueError("Interval contains no exchange sessions")
        query = ProviderQuery(
            domain=ExternalDataDomain.MARKET_DATA,
            subjects=(CanonicalSubjectRef(kind=CanonicalSubjectKind.LISTING, id=lid),),
            start_date=start,
            end_date=end,
            requested_at=datetime.now(UTC),
        )
        archived = None
        if archive:
            archived = archive_record(archive, lid, mapping.provider_symbol, archive_origin)
        elif retained_source:
            archived = retained_source.record(lid, mapping.provider_symbol)
        if archived is not None:
            record, provenance = archived
            records = [record]
            report["archive"] = provenance
        else:
            provider = YahooFinanceProvider(crosswalk)
            provider.bind_listing_ids({lid: mapping})
            records = list(asyncio.run(provider.fetch(query)))
        normalizer = DailyCloseNormalizer(
            {f"LISTING:{lid}": (lid, mapping)}, requested_start=start, requested_end=end
        )
        plan = market_provider_batch_plan(query, records, normalizer)
        if not plan or plan["report"]["accepted_subjects"] != 1:
            raise ValueError("No identity-validated daily close response")
        if archived is not None:
            plan["report"]["source_archive"] = report["archive"]
        else:
            plan["batch"]["source_as_of"] = records[0].retrieved_at
        observations = {p["market_date"].date(): p for p in plan["prices"]}
        missing = sorted(expected - observations.keys())
        outside = sorted(observations.keys() - expected)
        if missing or outside or plan["report"]["normalization_warnings"]:
            raise ValueError(
                f"Incomplete or ambiguous exchange coverage: missing={missing}, extra={outside}"
            )
        marks = [
            (day.isoformat(), str(p["split_adjusted_close"]))
            for day, p in sorted(observations.items())
        ]
        report.update(start=str(start), end=str(end), expected=len(expected), verified=len(marks))
    if plan:
        report["already_covered"] = len(marks) - len(missing_closes(db, lid, plan))
    digest = hashlib.sha256(
        json.dumps(
            [{k: v for k, v in report.items() if k != "already_covered"}, marks], sort_keys=True
        ).encode()
    ).hexdigest()
    report["review_sha256"] = digest
    if reviewed is None:
        return {**report, "status": "PREVIEW"}
    if digest != reviewed:
        raise ValueError("Preview changed. Review the current historical inputs again.")
    # Serialize catalog creation and all backfills for this listing.
    db.execute(text("select pg_advisory_xact_lock(hashtextextended(:key,0))"), {"key": str(lid)})
    db.expire_all()
    lookup(db, crosswalk, *key, create=True)
    if plan:
        requested = missing_closes(db, lid, plan)
        if not requested:
            return {**report, "status": "ALREADY_COVERED"}
        plan["prices"] = requested
        plan["report"]["existing_closes"] = len(marks) - len(requested)
        return apply_provider_import(db, {**report, "plans": [plan]})
    return {**report, "status": "CATALOG_READY"}


def run_cli() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--listing", required=True, metavar="VENUE:TICKER")
    parser.add_argument("--identity-only", action="store_true")
    parser.add_argument("--start-date", type=date.fromisoformat)
    parser.add_argument("--end-date", type=date.fromisoformat)
    sources = parser.add_mutually_exclusive_group()
    sources.add_argument(
        "--source-archive", type=Path, help="ZIP containing original Yahoo responses"
    )
    sources.add_argument(
        "--retained-source", type=Path, help="Private directory with original bytes and provenance"
    )
    parser.add_argument("--expected-archive-sha256", help="Reviewed ZIP digest for retained input")
    parser.add_argument(
        "--expected-member-sha256", help="Reviewed member digest for retained input"
    )
    parser.add_argument("--archive-origin", help="Private source URI of the original archive")
    parser.add_argument("--apply-reviewed", metavar="REVIEW_SHA256")
    args = parser.parse_args()
    retained = None
    if args.retained_source:
        if not args.expected_archive_sha256 or not args.expected_member_sha256:
            parser.error(
                "Retained input requires independently reviewed archive and member digests"
            )
        retained = RetainedArchiveMember(
            args.retained_source, args.expected_archive_sha256, args.expected_member_sha256
        )
    elif args.expected_archive_sha256 or args.expected_member_sha256:
        parser.error("Retained input digests require --retained-source")
    key = args.listing.upper().split(":")
    if len(key) != 2 or not all(key):
        parser.error("Use VENUE:TICKER")
    engine = create_database_engine(
        Settings(),
        write_operation="historical_close_backfill",
        write_operation_kind="ingestion",
        read_only=args.apply_reviewed is None,
    )
    if engine is None:
        parser.error("DATABASE_URL is required")
    try:
        with Session(engine) as db, db.begin():
            result = backfill(
                db,
                (key[0], key[1]),
                args.start_date,
                args.end_date,
                identity_only=args.identity_only,
                reviewed=args.apply_reviewed,
                archive=args.source_archive,
                archive_origin=args.archive_origin,
                retained_source=retained,
            )
        print(json.dumps(result, indent=2, default=str))
    except ValueError as exc:
        parser.error(str(exc))
    finally:
        engine.dispose()


if __name__ == "__main__":
    run_cli()
