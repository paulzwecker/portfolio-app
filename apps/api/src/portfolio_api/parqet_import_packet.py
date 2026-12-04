"""Prepare a private, target-bound transaction for an authorized Neon SQL connector."""

import argparse
import base64
import hashlib
import json
import os
import re
from collections import Counter
from dataclasses import asdict, dataclass
from datetime import date
from pathlib import Path
from uuid import UUID

from portfolio_api.migrations import expected_heads
from portfolio_api.parqet_import import MAX_BYTES, ExportError, parse_mapping, prepare_export


@dataclass(frozen=True)
class PacketTarget:
    project_id: str
    branch_id: str
    compute_id: str
    tenant_id: str
    timeline_id: str
    database_name: str
    schema: str
    role_name: str
    portfolio_id: UUID
    previous_revision: int
    previous_export_id: UUID | None
    previous_source_sha256: str | None

    @classmethod
    def from_document(cls, document: dict[str, object]) -> "PacketTarget":
        def required(key: str, pattern: str) -> str:
            val = document.get(key)
            if not isinstance(val, str) or not re.fullmatch(pattern, val):
                raise ExportError(f"Invalid target field {key}.")
            return val

        revision = document.get("previous_revision")
        if type(revision) is not int or revision < 0:
            raise ExportError("An explicit non-negative prior revision is required.")
        prior_id, prior_sha = (
            document.get("previous_export_id"),
            document.get("previous_source_sha256"),
        )
        if revision == 0 and (prior_id is not None or prior_sha is not None):
            raise ExportError("Expected an empty prior receipt.")
        return cls(
            required("project_id", r"[a-z0-9-]+"),
            required("branch_id", r"br-[a-z0-9-]+"),
            required("compute_id", r"ep-[a-z0-9-]+"),
            required("tenant_id", r"[a-f0-9]{32}"),
            required("timeline_id", r"[a-f0-9]{32}"),
            required("database_name", r"[a-z][a-z0-9_]*"),
            required("schema", r"[a-z][a-z0-9_]*"),
            required("role_name", r"[a-z][a-z0-9_]*"),
            UUID(str(document["portfolio_id"])),
            revision,
            UUID(str(prior_id)) if revision else None,
            required("previous_source_sha256", r"[a-f0-9]{64}") if revision else None,
        )


def prepare_packet(
    source: bytes,
    mapping: object,
    through: date,
    target: PacketTarget,
    *,
    expected_sha256: str | None = None,
) -> dict[str, object]:
    """Share the ORM importer's normalized records; bind the transport to one observed target."""
    # Also validate programmatic callers before a schema identifier enters the SQL template.
    target = PacketTarget.from_document(asdict(target))
    heads = expected_heads()
    if len(heads) != 1:
        raise ExportError("Expected one reviewed migration head.")
    head = next(iter(heads))
    prepared = prepare_export(source, parse_mapping(mapping), through)
    proof = dict(
        target=asdict(target),
        head=head,
        source=prepared.source_sha256,
        mapping=prepared.mapping_sha256,
        through=through.isoformat(),
        version=1,
    )
    review = hashlib.sha256(json.dumps(proof, sort_keys=True, default=str).encode()).hexdigest()
    if expected_sha256 is not None and review != expected_sha256:
        raise ExportError("The reviewed packet digest differs from the current input.")
    payload = dict(
        proof,
        review=review,
        apply=expected_sha256 is not None,
        source_b64=base64.b64encode(source).decode("ascii"),
        listings=[asdict(v) for v in prepared.targets.values()],
        rows=prepared.normalized_rows(),
        types=dict(Counter(r.kind for r in prepared.rows)),
    )
    encoded = base64.b64encode(
        json.dumps(payload, default=str, separators=(",", ":")).encode()
    ).decode("ascii")
    sql = _SQL.replace("__SCHEMA__", '"' + target.schema + '"').replace("__DATA__", encoded)
    return {
        "project_id": target.project_id,
        "branch_id": target.branch_id,
        "compute_id": target.compute_id,
        "database_name": target.database_name,
        "role_name": target.role_name,
        "sql_statements": [
            sql,
            "SELECT current_setting('portfolio_import.receipt')::jsonb AS receipt",
        ],
    }


_SQL = """
DO $guarded_export$
DECLARE
    p jsonb := convert_from(decode('__DATA__', 'base64'), 'UTF8')::jsonb;
    t jsonb := p->'target';
    file_bytes bytea := decode(p->>'source_b64', 'base64');
    approved boolean := (p->>'apply')::boolean;
    account uuid := (t->>'portfolio_id')::uuid;
    cutoff date := (p->>'through')::date;
    previous record;
    chosen uuid;
    rev integer;
    row_total integer := jsonb_array_length(p->'rows');
    demo boolean;
    outcome text;
BEGIN
    IF current_database() IS DISTINCT FROM t->>'database_name'
       OR current_schema() IS DISTINCT FROM t->>'schema'
       OR current_user IS DISTINCT FROM t->>'role_name'
       OR current_setting('neon.project_id',true) IS DISTINCT FROM t->>'project_id'
       OR current_setting('neon.branch_id',true) IS DISTINCT FROM t->>'branch_id'
       OR current_setting('neon.endpoint_id',true) IS DISTINCT FROM t->>'compute_id'
       OR current_setting('neon.tenant_id',true) IS DISTINCT FROM t->>'tenant_id'
       OR current_setting('neon.timeline_id',true) IS DISTINCT FROM t->>'timeline_id'
    THEN RAISE EXCEPTION 'Unexpected physical import target'; END IF;
    IF (SELECT array_agg(version_num::text) FROM __SCHEMA__.alembic_version)
       IS DISTINCT FROM ARRAY[p->>'head']
    THEN RAISE EXCEPTION 'Unexpected schema revision'; END IF;
    IF encode(sha256(file_bytes), 'hex') IS DISTINCT FROM p->>'source'
    THEN RAISE EXCEPTION 'Source digest mismatch'; END IF;
    IF approved THEN
        SELECT is_demo INTO STRICT demo FROM __SCHEMA__.portfolios
        WHERE id=account AND base_currency='EUR' FOR UPDATE;
    ELSE
        SELECT is_demo INTO STRICT demo FROM __SCHEMA__.portfolios
        WHERE id=account AND base_currency='EUR';
    END IF;
    IF EXISTS (
        SELECT 1 FROM jsonb_to_recordset(p->'listings')
            AS m(id uuid,ticker text,venue text,currency text)
        LEFT JOIN __SCHEMA__.listings l ON (l.id,l.ticker,l.venue,l.currency,l.is_demo)
            = (m.id,m.ticker,m.venue,m.currency,demo) WHERE l.id IS NULL
    ) THEN RAISE EXCEPTION 'Listing mapping mismatch'; END IF;
    SELECT * INTO previous FROM __SCHEMA__.portfolio_activity_exports
        WHERE portfolio_id=account ORDER BY revision DESC LIMIT 1;
    IF previous.id IS NOT NULL AND previous.source_sha256=p->>'source'
       AND previous.mapping_sha256=p->>'mapping' AND previous.through=cutoff THEN
        chosen := previous.id;
        rev := previous.revision;
        outcome := 'already_imported';
    ELSE
        IF coalesce(previous.revision,0) IS DISTINCT FROM (t->>'previous_revision')::integer
           OR previous.id IS DISTINCT FROM (t->>'previous_export_id')::uuid
           OR previous.source_sha256 IS DISTINCT FROM t->>'previous_source_sha256'
           OR previous.through > cutoff
        THEN RAISE EXCEPTION 'Previously reviewed revision or coverage changed'; END IF;
        rev := coalesce(previous.revision,0)+1;
        outcome := 'ready';
        IF approved THEN
            chosen := gen_random_uuid();
            INSERT INTO __SCHEMA__.portfolio_activity_exports
                (id,portfolio_id,revision,through,recorded_at,source_sha256,mapping_sha256,raw_data)
            VALUES(chosen,account,rev,cutoff,clock_timestamp(),p->>'source',p->>'mapping',file_bytes);
            INSERT INTO __SCHEMA__.portfolio_export_activities
                (id,export_id,listing_id,row_number,booking_date,effective_at,kind,asset_type,identifier,
                holding_ref,currency,original_currency,fx_rate,shares,price,amount,fee,tax,cash_effect)
            SELECT gen_random_uuid(),chosen,r.listing_id,r.row_number,r.booking_date,r.effective_at,
                r.kind,r.asset_type,r.identifier,r.holding_ref,r.currency,r.original_currency,
                r.fx_rate,r.shares,r.price,r.amount,r.fee,r.tax,r.cash_effect
            FROM jsonb_populate_recordset(NULL::__SCHEMA__.portfolio_export_activities,p->'rows') r;
            outcome := 'imported';
        END IF;
    END IF;
    IF chosen IS NOT NULL THEN
        IF (SELECT raw_data FROM __SCHEMA__.portfolio_activity_exports WHERE id=chosen)
           IS DISTINCT FROM file_bytes
           OR (SELECT count(*) FROM __SCHEMA__.portfolio_export_activities
               WHERE export_id=chosen) <> row_total
           OR EXISTS (
             SELECT to_jsonb(src) - 'id' - 'export_id'
             FROM jsonb_populate_recordset(
                 NULL::__SCHEMA__.portfolio_export_activities,p->'rows') src
             EXCEPT ALL
             SELECT to_jsonb(saved) - 'id' - 'export_id'
             FROM __SCHEMA__.portfolio_export_activities saved WHERE export_id=chosen
           )
        THEN RAISE EXCEPTION 'Stored activity readback differs from source projection'; END IF;
    END IF;
    PERFORM set_config('portfolio_import.receipt',jsonb_build_object(
        'outcome',outcome,'export_id',chosen,'revision',rev,'rows',row_total,'types',p->'types',
        'source_sha256',p->>'source','mapping_sha256',p->>'mapping','through',cutoff,
        'review_sha256',p->>'review')::text,true);
END;
$guarded_export$;
"""


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, required=True)
    parser.add_argument("--mapping", type=Path, required=True)
    parser.add_argument("--target", type=Path, required=True)
    parser.add_argument("--through", type=date.fromisoformat, required=True)
    parser.add_argument("--private-output", type=Path, required=True)
    parser.add_argument(
        "--expected-sha256", help="Digest returned by the target's read-only preview."
    )
    args = parser.parse_args(argv)
    try:
        with args.csv.open("rb") as file:
            source = file.read(MAX_BYTES + 1)
        packet = prepare_packet(
            source,
            json.loads(args.mapping.read_bytes()),
            args.through,
            PacketTarget.from_document(json.loads(args.target.read_bytes())),
            expected_sha256=args.expected_sha256,
        )
        # The transport contains the original private CSV.

        with open(
            args.private_output, "x", opener=lambda path, flags: os.open(path, flags, 0o600)
        ) as file_out:
            json.dump(packet, file_out, separators=(",", ":"))
    except ExportError as exc:
        parser.exit(1, f"{exc}\n")
    except (ValueError, KeyError, TypeError, OSError) as exc:
        parser.exit(1, f"Packet preparation failed ({type(exc).__name__}).\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
