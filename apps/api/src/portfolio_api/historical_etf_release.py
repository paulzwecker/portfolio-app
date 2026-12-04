"""Release both reviewed ETF histories from retained provider bytes on a private rehearsal."""

import gzip
import hashlib
import io
import json
import os
import re
import subprocess
from contextlib import ExitStack
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

from sqlalchemy import Engine, make_url, text
from sqlalchemy.orm import Session

from portfolio_api.database import create_database_engine
from portfolio_api.database_write_target import (
    NeonControlPlaneClient,
    verify_database_read_target,
    verify_database_write_target,
)
from portfolio_api.external_data import ProviderQuery, raw_batch_fingerprint
from portfolio_api.historical_close_backfill import (
    DailyCloseNormalizer,
    RetainedArchiveMember,
    backfill,
    lookup,
)
from portfolio_api.production_migration_preflight import (
    DATABASE_NAME,
    PRIMARY_BRANCH_ID,
    PRIMARY_ENDPOINT_ID,
    PROJECT_ID,
    RELEASE_HEAD,
    _checkout_sha,
    _read_settings_for_recovery,
    validate_read_settings,
)
from portfolio_api.settings import Settings

_KEYS = (("ARCX", "SGOV"), ("ETR", "XEON"))
_TABLES = (
    "listings",
    "securities",
    "market_data_batches",
    "external_raw_payloads",
    "price_observations",
)
_LIMIT = 8 * 1024 * 1024


def _input(key: str, pattern: str = r"[0-9a-f]{64}") -> str:
    value = os.environ.get(key, "")
    if not re.fullmatch(pattern, value):
        raise ValueError(f"Invalid {key}")
    return value


def review_digest(checkout_sha: str, target: dict[str, str], previews: list[str]) -> str:
    proof = dict(
        operation="historical_close_backfill",
        checkout_sha=checkout_sha,
        target=target,
        previews=sorted(previews),
    )
    return hashlib.sha256(
        json.dumps(proof, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def _source_engine(primary: Settings, branch: str, endpoint: str) -> Engine:
    assert primary.neon_api_key
    target = NeonControlPlaneClient(primary.neon_api_key.get_secret_value()).read_target(
        PROJECT_ID, branch, endpoint
    )
    if (
        target.branch_is_primary
        or target.primary_branch_id != PRIMARY_BRANCH_ID
        or target.branch_parent_id != PRIMARY_BRANCH_ID
        or target.branch_state != "ready"
        or target.endpoint_branch_id != branch
        or not target.endpoint_host.endswith(".neon.tech")
        or target.endpoint_host.split(".")[0] != endpoint
    ):
        raise ValueError("Invalid source branch")
    # Use the inherited login only on the exact direct child host returned by Neon.
    login = make_url(os.environ["RECOVERY_DATABASE_URL"]).set(host=target.endpoint_host)
    if (
        not login.username
        or login.database != DATABASE_NAME
        or login.query.get("sslmode") != "verify-full"
    ):
        raise ValueError("Invalid source login")
    source = _read_settings_for_recovery(
        primary, login.render_as_string(hide_password=False), branch, endpoint
    )
    engine = create_database_engine(source, read_only=True)
    assert engine is not None
    return engine


def _identity(db: Session, branch: str, endpoint: str) -> dict[str, str]:
    row = dict(
        db.execute(
            text("""
        SELECT current_database() AS database, current_schema() AS schema, current_user AS role,
               current_setting('neon.project_id') AS project,
               current_setting('neon.branch_id') AS branch,
               current_setting('neon.endpoint_id') AS endpoint,
               current_setting('neon.tenant_id') AS tenant,
               current_setting('neon.timeline_id') AS timeline,
               (SELECT version_num FROM public.alembic_version) AS revision
    """)
        )
        .mappings()
        .one()
    )
    if (
        row["project"],
        row["branch"],
        row["endpoint"],
        row["database"],
        row["schema"],
        row["role"],
        row["revision"],
    ) != (
        PROJECT_ID,
        branch,
        endpoint,
        DATABASE_NAME,
        "public",
        db.get_bind().engine.url.username,
        RELEASE_HEAD,
    ) or not all(re.fullmatch(r"[a-f0-9]{32}", row[k] or "") for k in ("timeline", "tenant")):
        raise ValueError("Physical target or release revision changed")
    return row


@dataclass(frozen=True)
class History:
    key: tuple[str, str]
    first: date
    last: date
    batch_digest: str
    retained: RetainedArchiveMember

    def run(self, db: Session, reviewed: str | None = None) -> dict[str, Any]:
        return backfill(
            db,
            self.key,
            self.first,
            self.last,
            identity_only=False,
            retained_source=self.retained,
            reviewed=reviewed,
        )


def _read_source(db: Session, key: tuple[str, str], directory: Path, archive: str) -> History:
    lid, mapping = lookup(db, None, *key, create=False)
    member = _input(f"{key[1]}_MEMBER_SHA256")
    row = (
        db.execute(
            text("""
        SELECT b.source_digest, b.query_scope, b.reconciliation->'source_archive' AS origin,
               r.payload_bytes
        FROM public.market_data_batches b JOIN public.external_raw_payloads r ON r.batch_id=b.id
        WHERE b.provider_id='YAHOO_FINANCE' AND b.source_kind='PROVIDER_RESPONSE'
          AND b.normalizer_version=:version AND b.provider_schema_version='yahoo-chart-v8'
          AND b.reconciliation->'source_archive'->>'archive_sha256'=:archive
          AND r.domain='MARKET_DATA' AND r.provider_id=b.provider_id
          AND r.media_type='application/json'
          AND r.content_encoding='gzip' AND r.payload_sha256=:member AND r.source_record_id=:subject
          AND r.source_url=b.reconciliation->'source_archive'->>'archive_origin'
          AND octet_length(r.payload_bytes)<=:limit
    """),
            dict(
                version=DailyCloseNormalizer.version,
                archive=archive,
                member=member,
                subject=f"LISTING:{lid}",
                limit=_LIMIT,
            ),
        )
        .mappings()
        .one()
    )
    with gzip.GzipFile(fileobj=io.BytesIO(row["payload_bytes"])) as compressed:
        raw = compressed.read(_LIMIT + 1)
    if len(raw) > _LIMIT:
        raise ValueError("Oversized source")
    folder = directory / key[1]
    (folder / "source").mkdir(parents=True)
    (folder / "source" / f"{mapping.provider_symbol}.json").write_bytes(raw)
    (folder / "provenance.json").write_text(json.dumps(row["origin"]))
    retained = RetainedArchiveMember(folder, archive, member)
    record, _ = retained.record(lid, mapping.provider_symbol)
    query = ProviderQuery.model_validate({**row["query_scope"], "requested_at": datetime.now(UTC)})
    if (
        not query.start_date
        or not query.end_date
        or len(query.subjects) != 1
        or query.subjects[0].kind.value != "LISTING"
        or query.subjects[0].id != lid
        or raw_batch_fingerprint("YAHOO_FINANCE", query, [record]) != row["source_digest"]
    ):
        raise ValueError("Retained batch scope or digest mismatch")
    return History(key, query.start_date, query.end_date, row["source_digest"], retained)


def _readback(db: Session, history: History, review: dict[str, Any]) -> None:
    check = history.run(db)
    if (
        check["review_sha256"] != review["review_sha256"]
        or check["already_covered"] != check["expected"]
    ):
        raise ValueError("Incomplete price readback")
    # Verify the retained production receipt, native bars and the original response bytes.
    row = (
        db.execute(
            text("""
        SELECT r.payload_bytes, count(p.id) AS bars, count(DISTINCT p.market_date) AS sessions
        FROM public.market_data_batches b JOIN public.external_raw_payloads r ON r.batch_id=b.id
        JOIN public.price_observations p ON p.batch_id=b.id
        WHERE b.source_digest=:digest AND b.normalizer_version=:version
          AND b.reconciliation->'source_archive'->>'archive_sha256'=:archive
          AND r.content_encoding='gzip' AND r.payload_sha256=:member
          AND r.source_record_id=:subject AND octet_length(r.payload_bytes)<=:limit
          AND p.listing_id=:lid AND p.price_kind='DAILY_CLOSE' AND p.provider=b.provider_id
          AND p.currency=:currency AND p.split_adjusted_close>0 AND p.data_quality='PASS'
          AND p.market_date BETWEEN :first AND :last
        GROUP BY r.id
    """),
            dict(
                digest=history.batch_digest,
                version=DailyCloseNormalizer.version,
                archive=history.retained.expected_archive_sha256,
                member=history.retained.expected_member_sha256,
                subject=f"LISTING:{check['listing_id']}",
                limit=_LIMIT,
                lid=check["listing_id"],
                currency=check["currency"],
                first=history.first,
                last=history.last,
            ),
        )
        .mappings()
        .one()
    )
    with gzip.GzipFile(fileobj=io.BytesIO(row["payload_bytes"])) as compressed:
        raw = compressed.read(_LIMIT + 1)
    if (
        row["sessions"] != check["expected"]
        or row["bars"] != check["expected"]
        or hashlib.sha256(raw).hexdigest() != history.retained.expected_member_sha256
    ):
        raise ValueError("Retained production source readback differs")


def release(settings: Settings, directory: Path) -> dict[str, Any]:
    validate_read_settings(settings)
    commit = _checkout_sha()
    branch, endpoint = (
        _input("SOURCE_BRANCH", r"br-[a-z0-9-]+"),
        _input("SOURCE_ENDPOINT", r"ep-[a-z0-9-]+"),
    )
    archive, expected_source = _input("ARCHIVE_SHA256"), _input("EXPECTED_SOURCE_REVIEW")
    apply = os.environ.get("APPLY_REVIEW_SHA256") or None
    if apply:
        _input("APPLY_REVIEW_SHA256")
    with ExitStack() as stack:
        source = _source_engine(settings, branch, endpoint)
        stack.callback(source.dispose)
        verify_database_read_target(source, required_tables=_TABLES)
        with Session(source) as db, db.begin():
            _identity(db, branch, endpoint)
            histories = [_read_source(db, key, directory, archive) for key in _KEYS]

        primary = create_database_engine(settings, read_only=True)
        assert primary is not None
        stack.callback(primary.dispose)
        verify_database_read_target(primary, required_tables=_TABLES)
        with Session(primary) as db, db.begin():
            target = _identity(db, PRIMARY_BRANCH_ID, PRIMARY_ENDPOINT_ID)
            previews = [history.run(db) for history in histories]
        hashes = [p["review_sha256"] for p in previews]
        if hashlib.sha256("\n".join(sorted(hashes)).encode()).hexdigest() != expected_source:
            raise ValueError("Previews differ from the independently reviewed source archive")
        digest = review_digest(
            commit, dict(target, source_branch=branch, source_endpoint=endpoint), hashes
        )
        if apply:
            if apply != digest:
                raise ValueError("The production preview changed")
            writer = create_database_engine(
                settings.model_copy(update={"database_production_writes_authorized": True}),
                write_operation="historical_close_backfill",
                write_operation_kind="ingestion",
            )
            assert writer is not None
            stack.callback(writer.dispose)
            verify_database_write_target(writer)
            # Check the protected branch immediately before entering the only write transaction.
            trusted = subprocess.check_output(
                [
                    "gh",
                    "api",
                    f"repos/{os.environ['GITHUB_REPOSITORY']}/git/ref/heads/main",
                    "--jq",
                    ".object.sha",
                ],
                text=True,
            ).strip()
            if trusted != commit:
                raise ValueError("Reviewed main advanced")
            with Session(writer) as db, db.begin():
                if _identity(db, PRIMARY_BRANCH_ID, PRIMARY_ENDPOINT_ID) != target:
                    raise ValueError("Writer differs from preview")
                for history, preview in zip(histories, previews, strict=True):
                    history.run(db, preview["review_sha256"])
                    _readback(db, history, preview)
            with Session(primary) as db, db.begin():
                if _identity(db, PRIMARY_BRANCH_ID, PRIMARY_ENDPOINT_ID) != target:
                    raise ValueError("Reader differs from preview")
                for history, preview in zip(histories, previews, strict=True):
                    _readback(db, history, preview)
        return dict(
            status="verified" if apply else "preview",
            review_sha256=digest,
            listings=len(histories),
            sessions=sum(p["expected"] for p in previews),
        )


def main() -> None:
    os.umask(0o077)
    with TemporaryDirectory() as directory:
        receipt = release(Settings(), Path(directory))
    print(json.dumps(receipt))


if __name__ == "__main__":
    main()
