"""Import frozen SEC inputs through the native domain writers in one transaction."""

import argparse
import gzip
import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

from portfolio_api.database import create_database_engine
from portfolio_api.domain.models import (
    CompanyProviderIdentifier,
    FilingInspection,
    SourceDocument,
)
from portfolio_api.external_data import (
    CanonicalSubjectKind,
    CanonicalSubjectRef,
    ExternalDataDomain,
    ProviderQuery,
    RawProviderRecord,
)
from portfolio_api.reported_fundamentals import ingest_sec_company_facts
from portfolio_api.sec_identity import lock_sec_mapping_writes, reviewed_cik
from portfolio_api.settings import Settings
from portfolio_api.source_documents import _raw_record, ingest_sec_submissions
from preview import filing_url, inspect_filing
from pydantic import AnyHttpUrl
from sqlalchemy import select
from sqlalchemy.orm import Session


def import_companyfacts(session, company, cik, companyfacts, observed):
    return ingest_sec_company_facts(
        session,
        company,
        cik,
        RawProviderRecord(
            domain=ExternalDataDomain.REPORTED_FUNDAMENTALS,
            provider_id="sec_edgar",
            provider_schema_version="companyfacts-v1",
            source_record_id=f"CIK{cik}",
            source_url=AnyHttpUrl(
                f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"
            ),
            media_type="application/json",
            retrieved_at=observed,
            payload=companyfacts,
            payload_sha256=hashlib.sha256(companyfacts).hexdigest(),
        ),
    )


def import_history(session, company, manifest, directory, submissions, companyfacts):
    cik = manifest["cik"]
    lock_sec_mapping_writes(session)
    mapping = session.scalars(
        select(CompanyProviderIdentifier).where(
            CompanyProviderIdentifier.company_id == company,
            CompanyProviderIdentifier.provider_id == "sec_edgar",
            CompanyProviderIdentifier.identifier_type == "SEC_CIK",
        )
    ).one()
    if reviewed_cik(mapping) != cik:
        raise ValueError("Manifest differs from reviewed SEC identity")
    observed = datetime.now(UTC)
    record = _raw_record(
        submissions,
        f"CIK{cik}",
        f"https://data.sec.gov/submissions/CIK{cik}.json",
        observed,
    )
    query = ProviderQuery(
        domain=record.domain,
        requested_at=observed,
        subjects=(CanonicalSubjectRef(kind=CanonicalSubjectKind.COMPANY, id=company),),
    )
    ingest_sec_submissions(session, query, [record], {company: cik})
    result = import_companyfacts(session, company, cik, companyfacts, observed)
    recent = json.loads(submissions)["filings"]["recent"]
    counts = []
    for filing in manifest["filings"]:
        doc = session.scalars(
            select(SourceDocument).where(
                SourceDocument.company_id == company,
                SourceDocument.provider_id == "sec_edgar",
                SourceDocument.external_identifier == filing["accession"],
            )
        ).one()
        index = recent["accessionNumber"].index(filing["accession"])
        if (
            doc.source_form != "10-Q"
            or str(doc.period_end) != filing["period"]
            or str(doc.filed_at) != filing["filed"]
            or recent["primaryDocument"][index] != filing["document"]
        ):
            raise ValueError("Primary filing differs from retained SEC index")
        payload = (directory / filing["document"]).read_bytes()
        facts = list(inspect_filing(cik, filing, payload))
        statements = [
            {"topic": key, "summary": filing[key], "excerpt": filing[key + "_excerpt"]}
            for key in ("outlook", "risk")
        ]
        old = session.get(FilingInspection, doc.id)
        if old is None:
            session.add(
                FilingInspection(
                    source_document_id=doc.id,
                    sha256=filing["sha256"],
                    source_url=filing_url(cik, filing),
                    facts=facts,
                    statements=statements,
                    primary_html_gzip=gzip.compress(payload, mtime=0),
                )
            )
        elif (old.sha256, old.facts, old.statements) != (
            filing["sha256"],
            facts,
            statements,
        ):
            raise ValueError("Stored filing inspection differs from reviewed inputs")
        counts.append(len(facts))
    session.flush()
    return {"companyfacts": result["status"], "numeric_occurrences": counts}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("company", type=UUID)
    for name in ("manifest", "source_dir", "submissions", "companyfacts"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    engine = create_database_engine(
        Settings(),
        write_operation="filing_history_import",
        write_operation_kind="ingestion",
    )
    if engine is None:
        parser.error("Set DATABASE_URL before running the import")
    with Session(engine) as session:
        result = import_history(
            session,
            args.company,
            json.loads(args.manifest.read_text()),
            args.source_dir,
            args.submissions.read_bytes(),
            args.companyfacts.read_bytes(),
        )
        if args.apply:
            session.commit()
        else:
            session.rollback()
        print(json.dumps({**result, "committed": args.apply}))


if __name__ == "__main__":
    main()
