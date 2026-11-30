"""One-time publication of the frozen November 29 reviewed models and earnings packets."""

import argparse
import hashlib
import io
import json
import os
import re
import subprocess
import sys
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID
from zipfile import ZipFile

import import_owner_share_paths as owner
import reconcile_held_models as scenario
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from portfolio_api.database import create_database_engine
from portfolio_api.database_write_target import (
    DatabaseWriteTargetGuard,
    NeonControlPlaneClient,
    verify_database_read_target,
)
from portfolio_api.domain.models import (
    FinancialModel,
    FinancialModelOutput,
    FinancialModelRevision,
    ResearchRevision,
)
from portfolio_api.earnings_inbox import earnings_inbox
from portfolio_api.holding_earnings_publication import plan
from portfolio_api.production_migration_preflight import (
    CORE_READ_TABLES,
    PRIMARY_BRANCH_ID,
    PROJECT_ID,
    RELEASE_HEAD,
    _current_heads,
    _database_inventory,
    _read_settings_for_recovery,
    _verify_recovery,
    run_readonly_preflight,
    run_readonly_schema_check,
)
from portfolio_api.research_forecasts import _contract_fingerprint
from portfolio_api.settings import Settings
from sqlalchemy import select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

STAGING_BRANCH = "br-raspy-pond-baz16csm"
STAGING_ENDPOINT = "ep-cold-term-bacggn95"
MODEL_PACKAGE_SHA = "00e5507b4dc662e6123053e8bca6c41f54e4ea039ccd78bebe5f6d6583db90ca"
SCENARIOS = ("P-AMD", "P-SPGI", "P-MELI", "P-MORN", "W-TSM")
OWNERS = ("W-DLO", "W-RDDT")
MODEL_KEYS = {*SCENARIOS, *OWNERS, "P-MORN-OPERATING"}
EARNINGS_FILES = {"manifest.json", "adyen.json", "asml.json"}
EARNINGS_PACKAGE_SHA = "fe09cf2168939f0422a6f5b5b4c435db039cea528e4e5bf51f6abd1caac807f3"


class ReleaseCheck(Exception):
    """Only static, non-sensitive failure codes may be printed."""


def require(condition, code):
    if not condition:
        raise ReleaseCheck(code)


def stage_settings(primary):
    target = NeonControlPlaneClient(primary.neon_api_key.get_secret_value()).read_target(
        PROJECT_ID, STAGING_BRANCH, STAGING_ENDPOINT
    )
    require(
        not target.branch_is_primary
        and target.branch_id == target.endpoint_branch_id == STAGING_BRANCH
        and target.branch_parent_id == target.primary_branch_id == PRIMARY_BRANCH_ID
        and target.endpoint_id == STAGING_ENDPOINT
        and target.endpoint_host.split(".")[0] == STAGING_ENDPOINT
        and target.endpoint_host.endswith(".neon.tech")
        and os.environ["RECOVERY_BRANCH_ID"] != STAGING_BRANCH,
        "unexpected_rehearsal_identity",
    )
    source = make_url(primary.database_url.get_secret_value()).set(host=target.endpoint_host)
    return _read_settings_for_recovery(
        primary,
        source.render_as_string(hide_password=False),
        STAGING_BRANCH,
        STAGING_ENDPOINT,
    )


def load_package(settings, label, destination, expected_sha, names):
    with closing_engine(settings, read_only=True) as engine:
        verify_database_read_target(engine, required_tables=CORE_READ_TABLES)
        with engine.connect() as connection:
            row = connection.execute(
                text(
                    "SELECT key_material,ciphertext FROM reviewed_release_private.envelopes "
                    "WHERE label = :label AND ciphertext IS NOT NULL"
                ),
                {"label": label},
            ).one()
    sealed = bytes(row.ciphertext)
    data = AESGCM(bytes(row.key_material)).decrypt(sealed[:12], sealed[12:], label.encode())
    require(hashlib.sha256(data).hexdigest() == expected_sha, "package_digest_changed")
    with ZipFile(io.BytesIO(data)) as archive:
        require(
            len(archive.namelist()) == len(names) and set(archive.namelist()) == set(names),
            "package_members_changed",
        )
        for name in names:
            require(archive.getinfo(name).file_size <= 4_000_000, "oversized_input")
            (destination / name).write_bytes(archive.read(name))
    return data


@contextmanager
def closing_engine(settings, **kwargs):
    engine = create_database_engine(settings, **kwargs)
    require(engine is not None, "unconfigured_database")
    try:
        yield engine
    finally:
        engine.dispose()


def prepare_models(folder, package):
    scenario.verify_capture(folder)
    with ZipFile(io.BytesIO(package)) as archive:
        published = owner.read_capture(archive, "published-corrected.json")
        owners = [(published[k], owner.review(archive, k, published[k])) for k in OWNERS]
    scenarios = []
    for key in SCENARIOS:
        scenario.reconcile(folder, key, published[key])
        scenarios.append((key, published[key], scenario.prepare(folder, key, published[key])))
    operating = scenario.morningstar_operating(folder, published["P-MORN"])
    return owners, scenarios, (published["P-MORN"], operating)


def model_state(session):
    rows = session.execute(
        select(
            FinancialModel.id,
            FinancialModel.source_model_key,
            FinancialModel.company_id,
            FinancialModel.current_revision_id,
        )
    )
    identities = {row.id: tuple(row)[1:] for row in rows}
    revisions = session.scalars(select(FinancialModelRevision.id)).all()
    return identities, frozenset(revisions)


def read_state(settings):
    with closing_engine(settings, read_only=True) as engine:
        verify_database_read_target(engine, required_tables=CORE_READ_TABLES)
        with Session(engine) as session:
            return model_state(session)


def enable_writes(settings):
    return settings.model_copy(
        update={
            "database_production_writes_authorized": settings.database_target_environment
            == "production",
            "database_rehearsal_writes_authorized": settings.database_target_environment
            == "rehearsal",
        }
    )


def verify_basis(session, binding, previous):
    # Identify the investor's exact complete snapshot and all positive operating issuers.
    portfolio = UUID(binding["portfolio_id"])
    snapshot = UUID(binding["snapshot_id"])
    latest = session.scalar(
        text(
            "SELECT id FROM holding_snapshots WHERE portfolio_id=:portfolio "
            "AND completeness='COMPLETE' "
            "ORDER BY effective_at DESC,id LIMIT 1"
        ),
        {"portfolio": portfolio},
    )
    require(latest == snapshot, "holding_snapshot_changed")
    positions = session.execute(
        text(
            "SELECT DISTINCT h.listing_id,s.company_id FROM holding_positions h "
            "JOIN listings l ON l.id=h.listing_id JOIN securities s ON s.id=l.security_id "
            "WHERE h.snapshot_id=:snapshot AND h.quantity>0"
        ),
        {"snapshot": snapshot},
    ).all()
    require(len(positions) == 22, "positive_holdings_changed")
    prior_hash = session.scalar(
        text("""
        SELECT encode(sha256(convert_to(string_agg(
          concat_ws('|',m.id,r.id,o.id,row_to_json(o)::text),';' ORDER BY m.id::text
        ),'UTF8')),'hex') FROM financial_models m
        JOIN financial_model_revisions r ON r.id=m.current_revision_id AND r.model_id=m.id
        JOIN financial_model_outputs o ON o.revision_id=r.id
        WHERE m.id = ANY(CAST(:ids AS uuid[]))
    """),
        {"ids": list(previous)},
    )
    require(
        prior_hash == "7898b571c1428cf2e95652ef83a4494245d4a5d29eb8f3ab0afa622421d1c848",
        "prior_accepted_outputs_changed",
    )
    return {row.company_id for row in positions if row.company_id is not None}


def apply_models(settings, prepared, binding, *, commit):
    owners, scenarios, operating = prepared
    write = enable_writes(settings)
    with (
        closing_engine(
            write,
            write_operation="source_scenario_import",
            write_operation_kind="import",
        ) as engine,
        Session(engine) as session,
    ):
        # Both existing importers share this transaction. Check the owner importer on
        # its actual writing connection as well as the engine's automatic scenario guard.
        DatabaseWriteTargetGuard(
            write, operation="owner_share_path_import", operation_kind="import"
        ).verify_connection(session.connection())
        before, old_revisions = model_state(session)
        previous = {k: v for k, v in before.items() if v[0] not in MODEL_KEYS}
        require(
            len(previous) == 14 and len(before) in {14, 22},
            "unexpected_accepted_baseline",
        )
        held_companies = verify_basis(session, binding, previous)
        for publication, request in owners:
            owner.stage(session, publication, request)
        for request in scenarios:
            scenario.stage(session, *request)
        scenario.stage_operating(session, *operating)
        after, revisions = model_state(session)
        expected = {k: v for k, v in after.items() if v[0] in MODEL_KEYS}
        require(
            len(after) == 22
            and len(expected) == 8
            and {v[0] for v in expected.values()} == MODEL_KEYS
            and len({v[1] for v in expected.values()}) == 7
            and len(held_companies) == 21
            and {v[1] for v in after.values()} == held_companies,
            "unexpected_model_coverage",
        )
        require(
            all(after.get(k) == v for k, v in before.items())
            and old_revisions <= revisions
            and len(revisions - old_revisions) == 22 - len(before),
            "prior_model_or_revision_changed",
        )
        # Snapshot outputs must point back to the priced, accepted model revisions.
        revision_ids = [v[2] for v in expected.values()]
        outputs = session.scalars(
            select(FinancialModelOutput).where(FinancialModelOutput.revision_id.in_(revision_ids))
        ).all()
        fixed_return = next(v[2] for v in expected.values() if v[0] == "P-MORN")
        require(
            len(outputs) == 8
            and all(
                row.weighted_fv is not None
                and row.price_observation_id is not None
                and row.price_status == "FRESH"
                and row.current_price is not None
                and row.current_price > 0
                and (row.expected_cash_flow_irr is None) == (row.revision_id == fixed_return)
                for row in outputs
            ),
            "accepted_output_or_fresh_price_missing",
        )
        verify_basis(session, binding, previous)
        if commit:
            session.commit()
        return after, revisions


def publish_models(settings, prepared, binding):
    before = read_state(settings)
    preview = apply_models(settings, prepared, binding, commit=False)
    require(before == read_state(settings), "preview_changed_database")
    after = apply_models(settings, prepared, binding, commit=True)
    require(
        len(preview[0]) == len(after[0]) and read_state(settings) == after,
        "model_readback_failed",
    )
    require(
        apply_models(settings, prepared, binding, commit=False) == after,
        "model_replay_changed_revision",
    )
    inserted = len(after[1]) - len(before[1])
    print(
        f"{settings.database_target_environment} inserted {inserted} revisions. "
        "Read back eight accepted revisions and verified exact replay.",
        flush=True,
    )


def verify_recovery(primary):
    with closing_engine(primary, read_only=True) as engine:
        verify_database_read_target(engine, required_tables=CORE_READ_TABLES)
        heads = _current_heads(engine)
        require(heads == {RELEASE_HEAD}, "unexpected_live_schema")
        inventory, _, _ = _database_inventory(engine)
        _verify_recovery(primary, heads, inventory)


def publish_assessments(settings, folder, *, existing_only=False):
    manifest = json.loads((folder / "manifest.json").read_bytes())
    digest = manifest["preview_digest"]
    require(re.fullmatch("[0-9a-f]{64}", digest), "invalid_earnings_digest")
    cli = [
        sys.executable,
        "-m",
        "portfolio_api.holding_earnings_publication",
        "--portfolio",
        manifest["portfolio_id"],
        "--snapshot",
        manifest["snapshot_id"],
        "--assessment",
        str(folder / "adyen.json"),
        "--assessment",
        str(folder / "asml.json"),
    ]
    env = dict(
        os.environ,
        DATABASE_URL=settings.database_url.get_secret_value(),
        DATABASE_TARGET_ENVIRONMENT=settings.database_target_environment,
        NEON_BRANCH_ID=settings.neon_branch_id,
        NEON_ENDPOINT_ID=settings.neon_endpoint_id,
    )

    def run(args, phase, *, write=False):
        auth = {
            "DATABASE_PRODUCTION_WRITES_AUTHORIZED": str(
                write and settings.database_target_environment == "production"
            ).lower(),
            "DATABASE_REHEARSAL_WRITES_AUTHORIZED": str(
                write and settings.database_target_environment == "rehearsal"
            ).lower(),
        }
        result = subprocess.run(cli + args, env=env | auth, capture_output=True, text=True)
        require(
            result.returncode == 0,
            f"{settings.database_target_environment}_earnings_{phase}_failed",
        )
        return result.stdout.strip().splitlines()

    require(
        run([], "preview") == [f"Previewed 2 assessments. SHA-256 {digest}"],
        "earnings_preview_changed",
    )
    if existing_only:
        with closing_engine(settings, read_only=True) as engine:
            verify_database_read_target(engine, required_tables=CORE_READ_TABLES)
            with Session(engine) as db:
                inbox = earnings_inbox(db, UUID(manifest["portfolio_id"]))
                raw = [
                    json.loads((folder / name).read_bytes()) for name in ("adyen.json", "asml.json")
                ]
                for packet in plan(db, inbox, raw):
                    stored = db.scalar(
                        select(ResearchRevision.content_fingerprint).where(
                            ResearchRevision.company_id == packet.company_id,
                            ResearchRevision.stream_key == packet.stream_key,
                            ResearchRevision.external_revision_id == packet.external_revision_id,
                        )
                    )
                    require(stored == _contract_fingerprint(packet), "earnings_readback_mismatch")
        return
    receipts = run(["--apply-digest", digest], "publication", write=True)
    replay = run(["--apply-digest", digest], "replay", write=True)
    require(
        len(receipts) == len(replay) == 2
        and all(
            re.fullmatch(r"(?:PUBLISHED|ALREADY_PUBLISHED) [0-9a-f-]{36}", row) for row in receipts
        )
        and replay == ["ALREADY_PUBLISHED " + row.split()[1] for row in receipts],
        "earnings_replay_changed",
    )
    print(
        f"{settings.database_target_environment} verified two earnings assessments. "
        "Replay returned the original IDs.",
        flush=True,
    )


def retire_transport(rehearsal):
    # These two ciphertexts belong to this short-lived rehearsal only. The separate
    # recovery point and the operator's original source packages stay available.
    require(
        rehearsal.neon_branch_id == STAGING_BRANCH
        and rehearsal.database_target_environment == "rehearsal",
        "unexpected_retirement_target",
    )
    with (
        closing_engine(
            enable_writes(rehearsal),
            write_operation="reviewed_source_retirement",
            write_operation_kind="import",
        ) as engine,
        engine.begin() as connection,
    ):
        result = connection.execute(
            text(
                "UPDATE reviewed_release_private.envelopes SET ciphertext=NULL, "
                "key_material=sha256(uuid_send(gen_random_uuid())||uuid_send(gen_random_uuid())) "
                "WHERE label IN ('models','assessments') AND ciphertext IS NOT NULL"
            )
        )
        require(result.rowcount == 2, "unexpected_staging_payload_count")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase", choices=("rehearsal", "production", "retire"))
    phase = parser.parse_args().phase
    primary = Settings(_env_file=None)
    report = run_readonly_preflight()
    require(
        report["production_head"] == RELEASE_HEAD and report["migration_required"] == "false",
        "migration_required",
    )
    run_readonly_schema_check()
    rehearsal = stage_settings(primary)
    os.umask(0o077)
    with TemporaryDirectory() as tmp:
        folder = Path(tmp)
        load_package(rehearsal, "assessments", folder, EARNINGS_PACKAGE_SHA, EARNINGS_FILES)
        binding = json.loads((folder / "manifest.json").read_bytes())
        package = load_package(
            rehearsal,
            "models",
            folder,
            MODEL_PACKAGE_SHA,
            owner.SOURCE_HASHES.keys() | scenario.CAPTURE_HASHES.keys(),
        )
        prepared = prepare_models(folder, package)
        if phase == "retire":
            current = read_state(primary)
            require(len(current[0]) == 22, "production_publication_missing")
            require(
                apply_models(primary, prepared, binding, commit=False) == current,
                "production_replay_changed",
            )
            publish_assessments(primary, folder, existing_only=True)
            retire_transport(rehearsal)
            print("Private staging payloads retired.", flush=True)
            return
        target = rehearsal if phase == "rehearsal" else primary
        print(f"Verified source, schema and target for {phase}.", flush=True)
        if phase == "production":
            # A standalone production invocation rechecks that the companion
            # rehearsal already has exactly these eight revisions and two assessments.
            existing = read_state(rehearsal)
            require(len(existing[0]) == 22, "rehearsal_not_completed")
            require(
                apply_models(rehearsal, prepared, binding, commit=False) == existing,
                "rehearsal_model_replay_changed",
            )
            publish_assessments(rehearsal, folder, existing_only=True)
            verify_recovery(primary)
            print("Recovery inventory matches the complete production database.", flush=True)
        publish_models(target, prepared, binding)
        publish_assessments(target, folder)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # SQL exceptions/validation payloads can contain private portfolio and source values.
        reason = str(error) if isinstance(error, ReleaseCheck) else type(error).__name__
        if getattr(error, "code", None) and re.fullmatch("[a-z_]{3,96}", str(error.code)):
            reason = str(error.code)
        print(f"Publication stopped ({reason}).", file=sys.stderr)
        sys.exit(1)
