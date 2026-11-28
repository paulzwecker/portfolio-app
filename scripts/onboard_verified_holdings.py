"""One-time, digest-bound import of source-reconciled held DCFs."""
import base64
import gzip
import hashlib
import json
import os
import secrets
from portfolio_api import model_input_migration as migration
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.orm import Session

from portfolio_api.database import create_database_engine
from portfolio_api.domain import models as m
from portfolio_api.settings import Settings

packet_hash = "2607d21f3d047355710766483551e1e86fd59ef396ed057d84b97a6feb581ff5"
project = "blue-pond-96398788"
rehearsal = ("br-royal-grass-bat4g5yh", "ep-blue-pond-ba6et054")
primary = ("br-square-butterfly-bacw0rn5", "ep-floral-cake-bae16liy")
portfolio = UUID("a58be2cb-24f2-5470-9aa4-6960344ec945")
login = make_url(os.environ.pop("MODEL_DB_LOGIN"))
def engine_for(target, read_only=False):
    branch, endpoint = target
    live = target == primary
    url = URL.create("postgresql+psycopg", username=login.username, password=login.password,
                     host=endpoint + ".c-8.eu-central-1.aws.neon.tech", database="neondb",
                     query={"sslmode":"verify-full"})
    settings = Settings(database_url=url.render_as_string(hide_password=False),
                        neon_project_id=project, neon_branch_id=branch, neon_endpoint_id=endpoint,
                        database_target_database="neondb", app_env="production" if live else "preview",
                        api_access_token=secrets.token_hex(32),
                        database_target_environment="production" if live else "rehearsal",
                        database_production_writes_authorized=live, database_rehearsal_writes_authorized=not live)
    return create_database_engine(settings, write_operation="held_dcf_onboarding", write_operation_kind="import", read_only=read_only)

assessment_digest = "c66c4de57ae81efabffdc2670ffb2231b0eac50f4923825207e9218afd1dee82"

def apply(db, reports, accepted_inputs):
    for key, source_report in sorted(reports.items()):
        report = dict(source_report)
        packet = accepted_inputs[key]
        issuer_id = UUID(packet["company_id"])
        listing_id = UUID(packet["listing_id"])
        model = db.scalars(select(m.FinancialModel).where(
            m.FinancialModel.company_id == issuer_id,
            m.FinancialModel.valuation_listing_id == listing_id,
            m.FinancialModel.source_model_key == key
        ).with_for_update()).one()
        current = db.get_one(m.FinancialModelRevision, model.current_revision_id)
        assert current.revision_number == 1
        assert current.source_revision_id == packet["revision"]["source_revision_id"] == report["source_revision_id"]
        assert report["source"]["range_sha256"] == current.source_revision_id.split(":")[-1]
        assert report["return_methodology_code"] == packet["method"]
        assert report["status"] == "PARITY_PASS"
        for field, expected in (("projection_reconciliation", 30), ("output_reconciliation", 22)):
            checks = report[field]["comparisons"]
            assert len(checks) == expected and all(c["status"] == "PASS" for c in checks)
        output = db.scalars(select(m.FinancialModelOutput).where(m.FinancialModelOutput.revision_id == current.id)).one()
        assert abs(output.weighted_fv - Decimal(packet["expected_fv"])) <= Decimal("1e-7")
        assert output.return_methodology.code == packet["method"]
        report["accepted_model"] = dict(model_id=str(model.id), revision_id=str(current.id),
            revision_number=current.revision_number, source_revision_id=current.source_revision_id,
            effective_at=migration._json_safe(current.effective_at), recorded_at=migration._json_safe(current.recorded_at))
        report["current_application_recalculation"] = migration._current_application_state(db, model)
        existing = db.scalars(select(m.FinancialModelMigrationAssessment).where(
            m.FinancialModelMigrationAssessment.revision_id == current.id)).one_or_none()
        if existing is None:
            existing = m.FinancialModelMigrationAssessment(model_id=model.id, revision_id=current.id,
                source_model_key=key, source_workbook_sha256=report["source"]["workbook_sha256"],
                mapping_version=report["mapping_version"], status=report["status"],
                input_digest=report["input_mapping"]["input_digest"], report=report)
            db.add(existing)
            db.flush()
        assert existing.model_id == model.id and existing.report == report

def payload(conn, digest):
    body = conn.execute(text("select payload from held_model_rehearsal_packet where digest=:digest"), dict(digest=digest)).scalar_one()
    assert hashlib.sha256(body.encode()).hexdigest() == digest
    return body

def main():
    with engine_for(rehearsal, True).connect() as conn:
        reports = json.loads(gzip.decompress(base64.b64decode(payload(conn, assessment_digest), validate=True)))
        accepted = json.loads(payload(conn, packet_hash))
    assert set(reports) == set(accepted) and len(reports) == 9
    for target in (rehearsal, primary):
        with Session(engine_for(target)) as db:
            assert db.scalar(text("select version_num from alembic_version")) == "29c47aaa5d71"
            apply(db, reports, accepted)
            db.rollback()
            print("Assessment preview passed", target[0], flush=True)
            apply(db, reports, accepted)
            db.commit()
            apply(db, reports, accepted)
            db.rollback()
            print("Assessment receipts replay-verified", target[0], flush=True)
if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        import traceback
        print(type(exc).__name__,getattr(exc,"code",""),[(f.name,f.lineno) for f in traceback.extract_tb(exc.__traceback__)][-12:])
        raise SystemExit(1) from None
