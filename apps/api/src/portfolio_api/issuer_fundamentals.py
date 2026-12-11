"""Preview and import reviewed IFRS statements from official non-SEC filings."""

import argparse
import hashlib
import json
import re
import sys
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, time
from decimal import Decimal
from pathlib import Path
from typing import Any, Literal, cast
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from portfolio_api.bootstrap_preflight import (
    verify_database_preflight,
    verify_database_read_only_preflight,
)
from portfolio_api.database import create_database_engine
from portfolio_api.domain.models import (
    Company,
    Listing,
    Security,
)
from portfolio_api.domain.models import (
    FundamentalMetric as Metric,
)
from portfolio_api.domain.models import (
    FundamentalPeriodType as Period,
)
from portfolio_api.esef import MAX_CONTAINER_BYTES, extract_esef
from portfolio_api.external_data import ExternalDataDomain, RawProviderRecord
from portfolio_api.issuer_interim_statements import extract_interim
from portfolio_api.reported_fundamentals import (
    CONCEPT_MAP,
    ESEF_PROVIDER_ID,
    ISSUER_STATEMENT_PROVIDER_ID,
    METRIC_DEFINITIONS,
    CanonicalReportedFundamental,
    append_reported_fundamental_batch,
)
from portfolio_api.settings import Settings

NORMALIZER = "issuer-reported-ifrs-v1"
SCHEMA_VERSION = "issuer-filing-evidence-v1"
SOURCE_PRIORITY = 10
CATALOG = Path(__file__).with_name("issuer_statement_sources.json")
ESEF_INDEX = "https://filings.xbrl.org"
FORMATS = {"ESEF": ESEF_PROVIDER_ID, "PDF": ISSUER_STATEMENT_PROVIDER_ID}
DEFINITIONS = {definition.metric: definition for definition in METRIC_DEFINITIONS}


@dataclass(frozen=True)
class Issuer:
    lei: str
    name: str
    venue: str
    ticker: str
    host: str
    layout: str


ISSUERS = {
    "ADYEN": Issuer("724500973ODKK3IFQ447", "Adyen", "AMS", "ADYEN", "brand.adyen.com", "adyen"),
    "SYENS": Issuer(
        "549300060XNJ90PLNS10", "Syensqo SA", "XBRU", "SYENS", "www.syensqo.com", "syensqo"
    ),
}
PERIODS = {
    "FY": (Period.ANNUAL, (1, 1), (12, 31)),
    "H1": (Period.HALF_YEAR, (1, 1), (6, 30)),
    "H2": (Period.HALF_YEAR, (7, 1), (12, 31)),
    "Q1": (Period.QUARTERLY, (1, 1), (3, 31)),
    "Q2": (Period.QUARTERLY, (4, 1), (6, 30)),
    "Q3": (Period.QUARTERLY, (7, 1), (9, 30)),
}
CORE_FACTS = {
    Metric.REVENUE,
    Metric.OPERATING_INCOME,
    Metric.OPERATING_CASH_FLOW,
    Metric.CASH_AND_CASH_EQUIVALENTS,
}
SYENSQO_DEBT_CONCEPTS = {
    "OtherCurrentBorrowingsAndCurrentPortionOfOtherNoncurrentBorrowings": Metric.CURRENT_DEBT,
    "NoncurrentPortionOfOtherNoncurrentBorrowings": Metric.NONCURRENT_DEBT,
}


class Filing(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    ticker: str
    year: int = Field(ge=2020, le=2100)
    period: Literal["FY", "H1", "H2", "Q1", "Q2", "Q3"]
    kind: Literal["ESEF", "PDF"]
    published_on: date
    url: str = Field(max_length=1000)
    sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    package_from_index: bool = False

    @property
    def issuer(self) -> Issuer:
        return ISSUERS[self.ticker]

    @property
    def key(self) -> str:
        return f"{self.ticker}-{self.period}-{self.year}"

    @property
    def start(self) -> date:
        return date(self.year, *PERIODS[self.period][1])

    @property
    def end(self) -> date:
        return date(self.year, *PERIODS[self.period][2])

    @property
    def local_filename(self) -> str:
        return f"{self.key}.{'zip' if self.kind == 'ESEF' else 'pdf'}"

    @model_validator(mode="after")
    def verify_source(self) -> "Filing":
        if self.ticker not in ISSUERS:
            raise ValueError("The filing issuer has no reviewed LEI mapping")
        if (self.kind == "ESEF") != (self.period == "FY"):
            raise ValueError("ESEF packages apply to annual filings only")
        if not self.end < self.published_on <= datetime.now(UTC).date():
            raise ValueError("Invalid filing publication date")
        if (self.published_on - self.end).days > 180:
            raise ValueError("Publication date is outside the reviewed filing window")
        origin = "filings.xbrl.org" if self.package_from_index else self.issuer.host
        _verify_url(self.url, origin)
        if self.package_from_index and (
            self.kind != "ESEF"
            or not urlsplit(self.url).path.startswith(f"/{self.issuer.lei}/{self.end}/ESEF/")
        ):
            raise ValueError("The indexed package URL does not identify this LEI and period")
        return self


def _verify_url(url: str, host: str) -> None:
    parts = urlsplit(url)
    if (
        parts.scheme != "https"
        or parts.netloc != host
        or parts.fragment
        or parts.username
        or parts.password
    ):
        raise ValueError("Statement source must use the reviewed HTTPS origin")


class _SameOriginRedirect(HTTPRedirectHandler):
    def redirect_request(
        self,
        req: Request,
        fp: Any,
        code: int,
        msg: str,
        headers: Any,
        newurl: str,
    ) -> Request | None:
        _verify_url(newurl, urlsplit(req.full_url).netloc)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _download(url: str, max_bytes: int = MAX_CONTAINER_BYTES) -> bytes:
    opener = build_opener(_SameOriginRedirect())
    request = Request(url, headers={"User-Agent": "Portfolio Research / public filings"})
    with opener.open(request, timeout=30) as response:
        payload = cast(bytes, response.read(max_bytes + 1))
    if len(payload) > max_bytes:
        raise ValueError("Issuer response exceeds the source size limit")
    return payload


def load_catalog(path: Path = CATALOG) -> tuple[Filing, ...]:
    filings = tuple(Filing.model_validate(item) for item in json.loads(path.read_bytes()))
    if len({filing.key for filing in filings}) != len(filings):
        raise ValueError("The issuer filing catalog contains repeated report identities")
    return filings


def discover_index_filings(payload: bytes, year: int, tickers: set[str]) -> list[Filing]:
    """Create review candidates from published, checksum-bearing LEI matches."""
    index = json.loads(payload)
    if (
        not isinstance(index, dict)
        or not isinstance(index.get("data"), list)
        or not isinstance(index.get("included"), list)
    ):
        raise ValueError("Unexpected ESEF bulk index response")
    lei_to_ticker = {ISSUERS[ticker].lei: ticker for ticker in tickers}
    entities = {
        row["id"]: row.get("attributes", {}).get("identifier")
        for row in index["included"]
        if row.get("type") == "entity"
    }
    candidates: list[Filing] = []
    for row in index["data"]:
        attrs = row.get("attributes", {})
        entity = row.get("relationships", {}).get("entity", {}).get("data") or {}
        lei = entities.get(entity.get("id"))
        ticker = lei_to_ticker.get(lei) if isinstance(lei, str) else None
        package_url = attrs.get("package_url")
        report_url = attrs.get("report_url")
        if (
            not ticker
            or attrs.get("period_end") != f"{year}-12-31"
            or not attrs.get("published")
            or not attrs.get("sha256")
            or not isinstance(package_url, str)
        ):
            continue
        if package_url.startswith("/"):
            package_url = ESEF_INDEX + package_url
        package_path = urlsplit(package_url).path
        if not package_path.startswith(f"/{lei}/{year}-12-31/ESEF/"):
            continue
        names = [package_path, urlsplit(report_url).path if isinstance(report_url, str) else ""]
        if not any(re.search(r"-en\.(?:html?|xhtml|xbri|zip)$", name, re.I) for name in names):
            continue
        candidates.append(
            Filing(
                ticker=ticker,
                year=year,
                period="FY",
                kind="ESEF",
                published_on=date.fromisoformat(attrs["published"]),
                url=package_url,
                sha256=attrs["sha256"],
                package_from_index=True,
            )
        )
    return sorted(candidates, key=lambda filing: (filing.ticker, filing.url))


@dataclass(frozen=True)
class EvidenceValue:
    metric: Metric
    value: Decimal
    taxonomy: str
    concept: str
    unit: str
    instant: bool
    locator: str
    raw: dict[str, object]


@dataclass(frozen=True)
class PreparedFiling:
    filing: Filing
    record: RawProviderRecord
    facts: tuple[CanonicalReportedFundamental, ...]

    def summary(self) -> dict[str, object]:
        return {
            "filing": self.filing.key,
            "lei": self.filing.issuer.lei,
            "period_start": str(self.filing.start),
            "period_end": str(self.filing.end),
            "published_on": str(self.filing.published_on),
            "url": self.filing.url,
            "source_sha256": self.filing.sha256,
            "evidence_sha256": self.record.payload_sha256,
            "facts": {fact.metric.value: str(fact.value) for fact in self.facts},
        }


def _annual_values(filing: Filing, payload: bytes) -> list[EvidenceValue]:
    mappings = {
        tag: concept.metric
        for (taxonomy, tag), concept in CONCEPT_MAP.items()
        if taxonomy == "ifrs-full"
    }
    if filing.ticker == "SYENS":
        mappings.update(SYENSQO_DEBT_CONCEPTS)
    member, occurrences = extract_esef(
        payload, filing.issuer.lei, filing.start, filing.end, set(mappings)
    )
    return [
        EvidenceValue(
            mappings[fact.concept],
            fact.numeric_value(),
            "ifrs-full",
            fact.concept,
            fact.unit,
            fact.is_instant,
            f"{member}#{fact.fact_id or fact.context_id}",
            asdict(fact),
        )
        for fact in occurrences
    ]


def _interim_values(filing: Filing, payload: bytes) -> list[EvidenceValue]:
    return [
        EvidenceValue(
            cell.metric,
            cell.value,
            "issuer-ifrs-statement",
            cell.label,
            cell.unit,
            cell.is_instant,
            f"page={cell.page}",
            {"row": cell.row, "page": cell.page},
        )
        for cell in extract_interim(payload, filing.issuer.layout, filing.end, filing.period)
    ]


def _json(value: object) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def _same_metric_values(values: list[EvidenceValue]) -> list[EvidenceValue]:
    by_metric: dict[Metric, EvidenceValue] = {}
    for value in values:
        definition = DEFINITIONS[value.metric]
        expect_instant = definition.statement.value == "BALANCE_SHEET"
        expect_unit = "shares" if definition.canonical_unit == "shares" else "EUR"
        if value.instant != expect_instant or value.unit != expect_unit:
            continue
        if not value.value.is_finite() or abs(value.value) >= Decimal("1e26"):
            raise ValueError("The reported statement amount cannot be stored exactly")
        previous = by_metric.setdefault(value.metric, value)
        if previous.value != value.value:
            raise ValueError(f"Conflicting consolidated values for {value.metric}")
    missing = CORE_FACTS - by_metric.keys()
    if missing:
        raise ValueError(f"Missing primary statement concepts: {', '.join(sorted(missing))}")
    return sorted(by_metric.values(), key=lambda value: value.metric)


def _fact(filing: Filing, source: EvidenceValue) -> CanonicalReportedFundamental:
    period = Period.INSTANT if source.instant else PERIODS[filing.period][0]
    source_id = f"{filing.issuer.lei}:{filing.period}:{filing.year}:{source.metric.value}"
    fingerprint = hashlib.sha256(
        _json(
            {
                "source": source_id,
                "filing_sha256": filing.sha256,
                "value": str(source.value),
                "unit": source.unit,
                "concept": source.concept,
            }
        )
    ).hexdigest()
    return CanonicalReportedFundamental(
        provider_entity_id=filing.issuer.lei,
        metric=source.metric,
        statement=DEFINITIONS[source.metric].statement,
        period_type=period,
        period_start=None if source.instant else datetime.combine(filing.start, time.min, UTC),
        period_end=datetime.combine(filing.end, time.min, UTC),
        fiscal_year=filing.year,
        fiscal_period=filing.period,
        filed_at=datetime.combine(filing.published_on, time.min, UTC),
        value=source.value,
        currency=None if source.unit == "shares" else source.unit,
        unit="shares" if source.unit == "shares" else "currency",
        source_taxonomy=source.taxonomy,
        source_concept=source.concept,
        source_unit=source.unit,
        accession_number=None,
        form="ESEF_ANNUAL" if filing.kind == "ESEF" else "ISSUER_INTERIM",
        frame=None,
        source_record_id=source_id,
        source_url=f"{filing.url}#{source.locator}" if filing.kind == "PDF" else filing.url,
        source_ref=f"{filing.key}:{source.locator}",
        observation_fingerprint=fingerprint,
        mapping_priority=0,
    )


def prepare_filing(filing: Filing, source_bytes: bytes, retrieved_at: datetime) -> PreparedFiling:
    if hashlib.sha256(source_bytes).hexdigest() != filing.sha256:
        raise ValueError(f"The original source hash changed for {filing.key}")
    values = (_annual_values if filing.kind == "ESEF" else _interim_values)(filing, source_bytes)
    selected = _same_metric_values(values)
    evidence = _json(
        {
            "filing": filing.model_dump(mode="json"),
            "entity": {"lei": filing.issuer.lei, "name": filing.issuer.name},
            "source_values": [asdict(value) | {"value": str(value.value)} for value in values],
        }
    )
    record = RawProviderRecord(
        domain=ExternalDataDomain.REPORTED_FUNDAMENTALS,
        provider_id=FORMATS[filing.kind],
        provider_schema_version=SCHEMA_VERSION,
        source_record_id=f"{filing.issuer.lei}:{filing.period}:{filing.year}",
        source_url=filing.url,
        media_type="application/json",
        retrieved_at=retrieved_at,
        payload=evidence,
        payload_sha256=hashlib.sha256(evidence).hexdigest(),
    )
    return PreparedFiling(filing, record, tuple(_fact(filing, value) for value in selected))


def _bind_company(session: Session, issuer: Issuer) -> UUID:
    rows = session.execute(
        select(Company.id, Company.name)
        .join(Security, Security.company_id == Company.id)
        .join(Listing, Listing.security_id == Security.id)
        .where(
            Listing.venue == issuer.venue,
            Listing.ticker == issuer.ticker,
            Company.is_demo.is_(False),
            Security.is_demo.is_(False),
            Listing.is_demo.is_(False),
        )
    ).all()
    if len(rows) != 1 or rows[0].name != issuer.name:
        raise ValueError(f"No exact company binding for {issuer.venue}:{issuer.ticker}")
    return cast(UUID, rows[0].id)


def bind_plan(
    session: Session, prepared: Sequence[PreparedFiling]
) -> tuple[dict[str, UUID], list[dict[str, object]]]:
    identity = {
        ticker: _bind_company(session, ISSUERS[ticker])
        for ticker in sorted({item.filing.ticker for item in prepared})
    }
    plans = [
        {"company_id": str(identity[item.filing.ticker]), **item.summary()} for item in prepared
    ]
    return identity, plans


def apply_plan(
    session: Session, prepared: Sequence[PreparedFiling], company_ids: dict[str, UUID]
) -> list[dict[str, object]]:
    if not session.scalar(text("select pg_try_advisory_xact_lock(917305, 164012710)")):
        raise ValueError("Another issuer filing import is in progress")
    if bind_plan(session, prepared)[0] != company_ids:
        raise ValueError("A canonical issuer binding changed after review")
    return [
        append_reported_fundamental_batch(
            session,
            company_ids[item.filing.ticker],
            item.filing.issuer.lei,
            item.record,
            item.facts,
            provider_entity_name=item.filing.issuer.name,
            normalizer_version=NORMALIZER,
            source_priority=SOURCE_PRIORITY,
            query_scope={
                "company_id": str(company_ids[item.filing.ticker]),
                "lei": item.filing.issuer.lei,
                "period_end": str(item.filing.end),
                "source_pdf_or_package_sha256": item.filing.sha256,
                "retained": "source_cells_and_original_file_digest",
            },
            counters={"mapped_facts": len(item.facts)},
        )
        for item in prepared
    ]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target-environment", choices=("development", "rehearsal", "production"))
    parser.add_argument("--issuer", action="append", choices=sorted(ISSUERS))
    parser.add_argument("--catalog", type=Path, default=CATALOG)
    parser.add_argument("--discover-year", type=int, help="Find annual filing candidates by LEI")
    parser.add_argument(
        "--source-dir", type=Path, help="Reuse exact, hash-verified downloaded files"
    )
    parser.add_argument("--sources-only", action="store_true", help="Validate sources without a DB")
    parser.add_argument("--apply-reviewed", metavar="SHA256")
    args = parser.parse_args()
    if args.discover_year is not None:
        if (
            not 2020 <= args.discover_year <= datetime.now(UTC).year
            or args.target_environment
            or args.apply_reviewed
            or args.sources_only
        ):
            parser.error("--discover-year is a standalone read-only lookup")
        tickers = set(args.issuer or ISSUERS)
        try:
            year = args.discover_year
            verified = [
                f
                for f in load_catalog(args.catalog)
                if f.ticker in tickers and f.year == year and f.period == "FY"
            ]
            status = "AVAILABLE"
            try:
                indexed = discover_index_filings(
                    _download(f"{ESEF_INDEX}/indexes/filings-{year}.json", 64 * 1024 * 1024),
                    year,
                    tickers,
                )
            except (URLError, TimeoutError):
                indexed = []
                status = "INDEX_UNAVAILABLE"
            print(
                json.dumps(
                    {
                        "status": status,
                        "index_candidates": [f.model_dump(mode="json") for f in indexed],
                        "reviewed_issuer_packages": [f.model_dump(mode="json") for f in verified],
                    }
                )
            )
            return 0
        except (OSError, RuntimeError, ValueError) as error:
            print(f"Filing discovery stopped. {error}", file=sys.stderr)
            return 1
    if args.sources_only == bool(args.target_environment) or (
        args.sources_only and args.apply_reviewed is not None
    ):
        parser.error("Choose --sources-only or an explicit --target-environment for preview/apply")
    if args.apply_reviewed is not None and not re.fullmatch(r"[a-f0-9]{64}", args.apply_reviewed):
        parser.error("--apply-reviewed requires the SHA-256 from the target-bound preview")

    try:
        filings = [
            filing
            for filing in load_catalog(args.catalog)
            if not args.issuer or filing.ticker in args.issuer
        ]
        if not filings:
            raise ValueError("No reviewed issuer filings were selected")
        prepared = [
            prepare_filing(
                filing,
                (
                    (args.source_dir / filing.local_filename).read_bytes()
                    if args.source_dir
                    else _download(filing.url)
                ),
                datetime.now(UTC),
            )
            for filing in filings
        ]
        if args.sources_only:
            print(
                json.dumps(
                    {"status": "SOURCE_VERIFIED", "filings": [item.summary() for item in prepared]}
                )
            )
            return 0
        settings = Settings()
        target_args = {
            "configured_target_environment": settings.database_target_environment,
            "requested_target_environment": args.target_environment,
        }
        reader = create_database_engine(settings, read_only=True)
        if reader is None:
            raise ValueError("A database connection is required for target-bound review")
        try:
            head = verify_database_read_only_preflight(reader, **target_args)
            with Session(reader) as session:
                company_ids, plans = bind_plan(session, prepared)
        finally:
            reader.dispose()
        review = {
            "migration_heads": sorted(head),
            "environment": args.target_environment,
            "database": settings.database_target_database,
            "neon_project": settings.neon_project_id,
            "neon_branch": settings.neon_branch_id,
            "neon_endpoint": settings.neon_endpoint_id,
            "normalizer": NORMALIZER,
            "filings": plans,
        }
        digest = hashlib.sha256(_json(review)).hexdigest()
        if args.apply_reviewed is None:
            print(json.dumps({"status": "PREVIEWED", "review_sha256": digest, **review}))
            return 0
        if args.apply_reviewed != digest:
            raise ValueError("Issuer filing preview changed; obtain a fresh review digest")
        writer = create_database_engine(
            settings,
            write_operation="issuer_reported_fundamentals",
            write_operation_kind="ingestion",
        )
        if writer is None:
            raise ValueError("The guarded database writer is unavailable")
        try:
            verify_database_preflight(writer, **target_args)
            with Session(writer) as session, session.begin():
                results = apply_plan(session, prepared, company_ids)
            print(json.dumps({"status": "APPLIED", "review_sha256": digest, "results": results}))
            return 0
        finally:
            writer.dispose()
    except (OSError, RuntimeError, ValueError) as error:
        print(f"Issuer statement import stopped. {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
