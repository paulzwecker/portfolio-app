"""Capture or import the reviewed portfolio filing history. Imports default to rollback."""

import argparse
import gzip
import hashlib
import json
import os
import re
import subprocess
import time
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlsplit

from fetch import fetch
from import_history import import_companyfacts
from portfolio_api.data_universe_public_evidence import filing_html_text
from portfolio_api.database import create_database_engine
from portfolio_api.domain.models import (
    CompanyProviderIdentifier,
    FilingInspection,
    Listing,
    Security,
    SourceDocument,
)
from portfolio_api.external_data import (
    CanonicalSubjectKind,
    CanonicalSubjectRef,
    ProviderQuery,
)
from portfolio_api.operating_kpi_pilot import build_pack
from portfolio_api.sec_identity import lock_sec_mapping_writes, reviewed_cik
from portfolio_api.settings import Settings
from portfolio_api.source_documents import _raw_record, ingest_sec_submissions
from preview import filing_url, inspect_filing
from sqlalchemy import select
from sqlalchemy.orm import Session

CATALOG = Path(__file__).with_name("issuers")


def checked(directory, item, capture):
    path = directory / item["file"]
    if path.parent != directory:
        raise ValueError("Invalid capture filename")
    url = item["url"]
    if urlsplit(url).hostname not in {
        "www.sec.gov",
        "www.adyen.com",
        "brand.adyen.com",
        "data.sec.gov",
    } or not url.startswith("https://"):
        raise ValueError("Unexpected filing source")
    if capture and not path.exists():
        time.sleep(0.2)
        raw = fetch(url, os.environ["SEC_USER_AGENT"])
        if item.get("sha256") and hashlib.sha256(raw).hexdigest() != item["sha256"]:
            raise ValueError(f"Checksum mismatch: {url}")
        directory.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=directory, delete=False) as tmp:
            tmp.write(raw)
        Path(tmp.name).replace(path)
    raw = path.read_bytes()
    if item.get("sha256") and hashlib.sha256(raw).hexdigest() != item["sha256"]:
        raise ValueError(f"Checksum mismatch: {path}")
    return raw


def report_text(item, raw):
    if item.get("format") == "pdf":
        pages = (
            subprocess.run(
                ["pdftotext", "-layout", "-", "-"],
                input=raw,
                capture_output=True,
                check=True,
            )
            .stdout.decode()
            .split("\f")
        )
        sections = [p.strip("\n") for p in pages if p.strip()]
        return " ".join(" ".join(sections).split()), sections
    return filing_html_text(raw)


def untagged_facts(ticker, f, raw, texts):
    if ticker == "ADYEN":
        source = f["url"]
        text = texts[source]
        series = []
        for key, prefix, scale in [
            ("adyen.net_revenue", r"Net revenue\d*", 10**6),
            ("adyen.processed_volume", "Processed volume", 10**9),
        ]:
            match = re.search(
                prefix + r" (?:was|reached|totaled) €([\d.,]+) (million|billion)",
                text,
                re.IGNORECASE,
            )
            if not match or match[2] != {10**6: "million", 10**9: "billion"}[scale]:
                raise ValueError("Missing Adyen reported value")
            series.append((key, f["period_start"], "EUR", match[1], scale, source))
    else:
        pack = build_pack(ticker, f["url"], raw, datetime.now(UTC))
        series = [
            (
                o.metric_key,
                str(o.period_start),
                o.currency or o.unit,
                str(o.value),
                o.scale,
                f["url"],
            )
            for o in pack.kpi_observations
        ]
    for key, start, unit, display, scale, source in series:
        yield {
            "accession": f["accession"],
            "filing_period": f["period"],
            "concept": key,
            "start": start,
            "end": f["period"],
            "dimensions": "",
            "context_id": key,
            "unit": unit,
            "value": format(Decimal(display.replace(",", "")) * Decimal(scale), "f"),
            "displayed": display,
            "decimals": "",
            "source": source,
        }


def prepare(m, directory, capture=False):
    cik = m["cik"]
    recent = None
    if cik:
        index = json.loads(
            checked(
                directory,
                {
                    "file": "submissions.json",
                    "url": f"https://data.sec.gov/submissions/CIK{cik}.json",
                },
                capture,
            )
        )
        if (
            str(index["cik"]).zfill(10) != cik
            or m.get("sec_ticker", m["ticker"]) not in index["tickers"]
        ):
            raise ValueError("SEC submissions issuer differs from reviewed listing")
        recent = index["filings"]["recent"]
        # Company Facts is an evolving provider feed. Replay the same capture for a stable receipt.
        companyfacts = checked(
            directory,
            {
                "file": "companyfacts.json",
                "url": f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json",
            },
            capture,
        )
        if str(json.loads(companyfacts)["cik"]).zfill(10) != cik:
            raise ValueError("SEC Company Facts identifies a different issuer")
    for f in m["filings"]:
        canonical = f.get("landing_url", f["url"])
        if recent:
            i = recent["accessionNumber"].index(f["accession"])
            primary = recent["primaryDocument"][i]
            canonical = filing_url(
                cik, dict(f, document=f["accession"] + "-index.html")
            )
            if (recent["form"][i], recent["filingDate"][i]) != (
                f["form"],
                f["filed"],
            ) or f["url"] != filing_url(cik, f):
                raise ValueError("SEC accession, form, filing date or exhibit differs")
            if f["kind"] == "xbrl" and (
                primary != f["document"] or recent["reportDate"][i] != f["period"]
            ):
                raise ValueError("SEC primary filing or reporting period differs")
        raw = checked(directory, f, capture)
        materials, texts = [], {}
        if f["kind"] == "xbrl":
            facts = list(inspect_filing(cik, f, raw))
        else:
            tagged = []
            for item in [f, *f.get("supplements", [])]:
                source = item["url"]
                data = raw if item is f else checked(directory, item, capture)
                if b"<ix:nonFraction" in data and item is not f:
                    supplemental = dict(
                        f, document=source.rsplit("/", 1)[1], sha256=item["sha256"]
                    )
                    if filing_url(cik, supplemental) != source:
                        raise ValueError(
                            "Tagged supplement outside the reviewed accession"
                        )
                    tagged.extend(
                        inspect_filing(cik, supplemental, data, passages=False)
                    )
                txt, sections = report_text(item, data)
                texts[source] = txt
                materials.append(
                    {
                        "label": item.get("label", "Results release"),
                        "source": source,
                        "published": item.get("published", f["filed"]),
                        "sha256": item["sha256"],
                        "sections": sections,
                    }
                )
            facts = tagged + list(untagged_facts(m["ticker"], f, raw, texts))
        statements = []
        for key in ["outlook", "risk"]:
            url = f.get(key + "_source", f["url"])
            excerpt = f[key + "_excerpt"]
            if texts and excerpt not in texts[url]:
                raise ValueError(f"{m['ticker']} {f['period']} missing {key} passage")
            entry = {"topic": key, "summary": f[key], "excerpt": excerpt}
            if url != f["url"]:
                entry["source"] = url
            statements.append(entry)
        yield f, canonical, raw, facts, statements, materials


def store(session, m, prepared, directory):
    company = session.scalars(
        select(Security.company_id)
        .join(Listing, Listing.security_id == Security.id)
        .where(Listing.venue == m["venue"], Listing.ticker == m["ticker"])
    ).one()
    if not company:
        raise ValueError("Listing has no issuer")
    cik = m["cik"]
    if cik:
        lock_sec_mapping_writes(session)
        mapping = session.scalars(
            select(CompanyProviderIdentifier).where(
                CompanyProviderIdentifier.company_id == company,
                CompanyProviderIdentifier.provider_id == "sec_edgar",
                CompanyProviderIdentifier.identifier_type == "SEC_CIK",
            )
        ).one_or_none()
        if mapping is None or reviewed_cik(mapping) != cik:
            raise ValueError(
                "Apply the reviewed SEC issuer mapping before importing history"
            )
        observed = datetime.now(UTC)
        record = _raw_record(
            (directory / "submissions.json").read_bytes(),
            f"CIK{cik}",
            f"https://data.sec.gov/submissions/CIK{cik}.json",
            observed,
        )
        query = ProviderQuery(
            domain=record.domain,
            requested_at=observed,
            subjects=(
                CanonicalSubjectRef(kind=CanonicalSubjectKind.COMPANY, id=company),
            ),
        )
        ingest_sec_submissions(session, query, [record], {company: cik})
        import_companyfacts(
            session,
            company,
            cik,
            (directory / "companyfacts.json").read_bytes(),
            observed,
        )
    for f, canonical, raw, facts, statements, materials in prepared:
        provider = "sec_edgar" if cik else "adyen_ir"
        doc = session.scalars(
            select(SourceDocument).where(
                SourceDocument.company_id == company,
                SourceDocument.provider_id == provider,
                SourceDocument.external_identifier == f["accession"],
            )
        ).one_or_none()
        filed = date.fromisoformat(f["filed"])
        period = date.fromisoformat(f["period"])
        form = (
            f["form"]
            if cik
            else (
                "Half-year report" if period.month == 6 else "Quarterly business update"
            )
        )
        if doc is None and cik:
            raise ValueError("SEC catalog did not register this accession")
        if doc is None:
            doc = SourceDocument(
                company_id=company,
                provider_id=provider,
                source_name="SEC EDGAR" if cik else "Adyen Investor Relations",
                external_identifier=f["accession"],
                document_type=f["form"],
                source_form=form,
                title=f"{m['ticker']} {form} {period}",
                period_end=period,
                filed_at=filed,
                published_at=filed,
                canonical_url=canonical,
            )
            session.add(doc)
            session.flush()
        elif (
            doc.filed_at != filed
            or doc.document_type != f["form"]
            or doc.canonical_url != canonical
        ):
            raise ValueError(f"Conflicting stored source document: {f['accession']}")
        old = session.get(FilingInspection, doc.id)
        if old is None:
            session.add(
                FilingInspection(
                    source_document_id=doc.id,
                    source_url=f["url"],
                    sha256=f["sha256"],
                    facts=facts,
                    statements=statements,
                    primary_html_gzip=gzip.compress(raw, mtime=0),
                    report_materials=materials,
                    reporting_end=period,
                )
            )
        elif (
            old.sha256,
            old.source_url,
            old.facts,
            old.statements,
            old.report_materials or [],
            old.reporting_end or doc.period_end,
        ) != (f["sha256"], f["url"], facts, statements, materials, period):
            raise ValueError(f"Conflicting stored inspection: {f['accession']}")
    session.flush()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("capture_dir", type=Path)
    parser.add_argument(
        "--capture", action="store_true", help="Download missing source files"
    )
    parser.add_argument(
        "--database",
        action="store_true",
        help="Rehearse all issuers against PostgreSQL",
    )
    parser.add_argument(
        "--apply", action="store_true", help="Commit the complete database transaction"
    )
    args = parser.parse_args()
    if args.capture and "@" not in os.getenv("SEC_USER_AGENT", ""):
        parser.error("Set SEC_USER_AGENT with an application name and contact email")
    if args.apply and not args.database:
        parser.error("--apply requires --database")
    engine = (
        create_database_engine(
            Settings(),
            write_operation="filing_history_import",
            write_operation_kind="ingestion",
        )
        if args.database
        else None
    )
    if args.database and engine is None:
        parser.error("Set DATABASE_URL for the staging or target branch")
    with Session(engine) as session:
        for manifest in sorted(CATALOG.glob("*.json")):
            m = json.loads(manifest.read_text())
            rows = list(prepare(m, args.capture_dir / m["ticker"], args.capture))
            if engine is not None:
                store(session, m, rows, args.capture_dir / m["ticker"])
            print(
                m["ticker"],
                len(rows),
                sum(len(r[3]) for r in rows),
                "numeric observations",
                flush=True,
            )
        if args.apply:
            session.commit()


if __name__ == "__main__":
    main()
