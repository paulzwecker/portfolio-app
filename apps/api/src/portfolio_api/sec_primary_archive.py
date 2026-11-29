"""Archive SEC primary documents for the tracked issuer scope, using retained submissions."""

import argparse
import gzip
import hashlib
import json
import re
import time
from datetime import UTC, date, datetime
from uuid import UUID

from sqlalchemy import Engine, exists, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from portfolio_api.bootstrap_preflight import verify_database_preflight
from portfolio_api.database import create_database_engine
from portfolio_api.domain.models import ExternalRawPayload, SourceDocument
from portfolio_api.earnings_release_source import fetch
from portfolio_api.sec_refresh_scope import capture_sec_refresh_scope
from portfolio_api.settings import Settings
from portfolio_api.source_documents import SEC_ARCHIVES_BASE, SEC_PROVIDER_ID


def primary_url(index: bytes, cik: str, accession: str, form: str, filed: date) -> str:
    data = json.loads(index)
    if int(data["cik"]) != int(cik) or not re.fullmatch(r"\d{10}-\d{2}-\d{6}", accession):
        raise ValueError("Invalid issuer or accession")
    recent = data["filings"]["recent"]
    columns = (
        recent["accessionNumber"],
        recent["form"],
        recent["filingDate"],
        recent["primaryDocument"],
    )
    if not all(isinstance(col, list) for col in columns) or len({len(col) for col in columns}) != 1:
        raise ValueError("Misaligned SEC submissions columns")
    for acc, kind, day, filename in zip(
        recent["accessionNumber"],
        recent["form"],
        recent["filingDate"],
        recent["primaryDocument"],
        strict=True,
    ):
        if acc != accession:
            continue
        if (kind, day) != (form, filed.isoformat()) or not re.fullmatch(
            r"[A-Za-z0-9_-][A-Za-z0-9_.-]*\.html?", filename, re.IGNORECASE
        ):
            raise ValueError("Primary document differs from retained filing identity")
        return f"{SEC_ARCHIVES_BASE}/{int(cik)}/{acc.replace('-', '')}/{filename}"
    raise ValueError("Accession missing from retained submissions")


def archive(engine: Engine, user_agent: str, since: date, limit: int = 50) -> dict[str, int]:
    if "@" not in user_agent or not 1 <= limit <= 200:
        raise ValueError("A SEC contact and bounded document budget are required")
    with Session(engine) as db:
        scope = capture_sec_refresh_scope(
            db, company_ids=None, run_date=date.today(), request_id=None
        )
        if not scope or not scope["verified_cik_mappings"]:
            raise ValueError("No verified tracked SEC identifiers")
        mappings = {UUID(v["company_id"]): v["cik"] for v in scope["verified_cik_mappings"]}
        missing = ~exists().where(
            ExternalRawPayload.source_document_batch_id == SourceDocument.batch_id,
            ExternalRawPayload.source_record_id == "primary:" + SourceDocument.external_identifier,
        )
        docs = db.scalars(
            select(SourceDocument)
            .where(
                SourceDocument.company_id.in_(mappings),
                SourceDocument.provider_id == SEC_PROVIDER_ID,
                SourceDocument.filed_at >= since,
                missing,
            )
            .order_by(SourceDocument.filed_at.desc(), SourceDocument.id)
            .limit(limit + 1)
        ).all()
    counts = {
        "mapped_issuers": len(mappings),
        "stored": 0,
        "reused": 0,
        "failed": 0,
        "backlog": int(len(docs) > limit),
    }
    for doc in docs[:limit]:
        try:
            cik = mappings[doc.company_id]
            with Session(engine) as db:
                index = db.execute(
                    select(
                        ExternalRawPayload.payload_bytes, ExternalRawPayload.payload_sha256
                    ).where(
                        ExternalRawPayload.source_document_batch_id == doc.batch_id,
                        ExternalRawPayload.source_record_id == f"CIK{cik}",
                        ExternalRawPayload.content_encoding == "gzip",
                    )
                ).one_or_none()
            if index is None or doc.filed_at is None or doc.source_form is None:
                raise ValueError("Filing lacks retained submissions provenance")
            submissions = gzip.decompress(index.payload_bytes)
            if hashlib.sha256(submissions).hexdigest() != index.payload_sha256:
                raise ValueError("Retained SEC submissions checksum mismatch")
            url = primary_url(
                submissions, cik, doc.external_identifier, doc.source_form, doc.filed_at
            )
            time.sleep(0.2)
            raw = fetch(url, user_agent, max_bytes=48_000_000)
            if not raw or b"<html" not in raw[:16384].lower():
                raise ValueError("Primary document is not HTML")
            digest = hashlib.sha256(raw).hexdigest()
            key = "primary:" + doc.external_identifier
            with Session(engine) as db, db.begin():
                saved = db.scalar(
                    insert(ExternalRawPayload)
                    .values(
                        source_document_batch_id=doc.batch_id,
                        provider_id=SEC_PROVIDER_ID,
                        domain="SOURCE_DOCUMENTS",
                        source_record_id=key,
                        source_url=url,
                        media_type="text/html",
                        content_encoding="gzip",
                        payload_sha256=digest,
                        retrieved_at=datetime.now(UTC),
                        payload_bytes=gzip.compress(raw, mtime=0),
                    )
                    .on_conflict_do_nothing(
                        index_elements=["source_document_batch_id", "source_record_id"]
                    )
                    .returning(ExternalRawPayload.id)
                )
                if (
                    saved is None
                    and db.scalar(
                        select(ExternalRawPayload.payload_sha256).where(
                            ExternalRawPayload.source_document_batch_id == doc.batch_id,
                            ExternalRawPayload.source_record_id == key,
                        )
                    )
                    != digest
                ):
                    raise ValueError("Concurrent archive content differs")
            counts["reused" if saved is None else "stored"] += 1
        except Exception as error:
            print(f"Filing {doc.external_identifier}: {type(error).__name__}", flush=True)
            counts["failed"] += 1
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--since", required=True, type=date.fromisoformat)
    args = parser.parse_args()
    settings = Settings()
    if not settings.cloud_ingestion_enabled or not settings.recurring_operations_enabled:
        parser.error("Recurring ingestion must be enabled")
    engine = create_database_engine(
        settings, write_operation="scheduled_sec_archive", write_operation_kind="ingestion"
    )
    if engine is None or not settings.sec_user_agent:
        parser.error("Configure the database and SEC contact")
    try:
        verify_database_preflight(
            engine,
            configured_target_environment=settings.database_target_environment,
            requested_target_environment="production",
        )
        counts = archive(engine, settings.sec_user_agent, args.since)
        print(json.dumps(counts), flush=True)
        if counts["failed"] or counts["backlog"]:
            raise SystemExit(1)
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
