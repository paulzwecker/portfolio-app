"""One-time, digest-bound import of source-reconciled held DCFs."""
import hashlib
import json
import os
import secrets
from datetime import UTC, datetime
from pathlib import Path
from portfolio_api import model_outputs as outputs
from portfolio_api.legacy_import import Workbook
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.orm import Session

from portfolio_api.database import create_database_engine
from portfolio_api.domain import models as m, schemas as s, services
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

def apply(db, rows):
    snap = db.scalar(select(m.HoldingSnapshot.id).where(m.HoldingSnapshot.portfolio_id==portfolio,
         m.HoldingSnapshot.completeness=="COMPLETE").order_by(m.HoldingSnapshot.effective_at.desc(),m.HoldingSnapshot.id.desc()).limit(1))
    held=set(db.scalars(select(m.HoldingPosition.listing_id).where(m.HoldingPosition.snapshot_id==snap,m.HoldingPosition.quantity>0)))
    for key,p in sorted(rows.items()):
        lid,cid=UUID(p["listing_id"]),UUID(p["company_id"])
        listing=db.get_one(m.Listing,lid)
        security=db.get_one(m.Security,listing.security_id)
        issuer=services.company(db,cid,lock=True)
        assert lid in held and security.company_id==cid and issuer.name==p["company"]
        assert (listing.venue,listing.ticker,listing.currency,security.security_type)==(p["venue"],p["ticker"],p["currency"],"COMMON_STOCK")
        model=db.scalar(select(m.FinancialModel).where(m.FinancialModel.valuation_listing_id==lid,
                      m.FinancialModel.model_type=="UFCF_DCF_10Y_FADE"))
        value=s.FinancialModelCreate(model_type="UFCF_DCF_10Y_FADE",model_name=p["company"]+" 10-Year UFCF DCF",
                  valuation_listing_id=lid,model_currency=p["currency"],source_model_key=key,initial_revision=p["revision"])
        if model is None:
            model=services.create_financial_model(db,cid,value,return_methodology_code=p["method"])
        revision=db.get_one(m.FinancialModelRevision,model.current_revision_id)
        assert revision.revision_number==1 and revision.source_revision_id==value.initial_revision.source_revision_id
        output=db.scalars(select(m.FinancialModelOutput).where(m.FinancialModelOutput.revision_id==revision.id)).one()
        assert abs(output.weighted_fv-Decimal(p["expected_fv"]))<=Decimal("1e-7")
        assert output.return_methodology.code==p["method"]
    return len(rows)

published_hash = "07904de37ab58af41cee00775fea1ea7cbaff88b10e93adcd2ec21d1a5e67915"

def apply_sources(db, rows):
    observed = datetime.fromisoformat("2026-11-28T22:37:00+00:00")
    workbook = Workbook(Path("held-sheet-contracts.json"), published_hash, {})
    batch = outputs._stable_id("batch:" + published_hash)
    plan = outputs.ImportPlan(workbook, observed, published_hash, batch)
    snap = db.scalar(select(m.HoldingSnapshot.id).where(m.HoldingSnapshot.portfolio_id==portfolio,
         m.HoldingSnapshot.completeness=="COMPLETE").order_by(m.HoldingSnapshot.effective_at.desc(),m.HoldingSnapshot.id.desc()).limit(1))
    held=set(db.scalars(select(m.HoldingPosition.listing_id).where(m.HoldingPosition.snapshot_id==snap,m.HoldingPosition.quantity>0)))
    for key, row in rows.items():
        lid=UUID(row["listing_id"])
        listing=db.get_one(m.Listing,lid)
        security=db.get_one(m.Security,listing.security_id)
        assert lid in held and listing.ticker==row["ticker"] and str(security.company_id)==row["company_id"]
        assert set(row["outputs"]) == set(outputs.NUMERIC_FIELDS)
        fp=outputs._fingerprint(row)
        values={k:Decimal(v) if v is not None else None for k,v in row["outputs"].items()}
        plan.snapshots.append(dict(id=outputs._stable_id(key+fp),company_id=security.company_id,batch_id=batch,
            model_key=key,snapshot_key="CONTRACT:"+fp,source_fingerprint=fp,snapshot_kind="CURRENT_CONTRACT",
            contract_version="v1",contract_status="PASS",output_quality=outputs._quality(values,[],available=True),
            model_currency=row["currency"],currency_status="DOCUMENTED",currency_source_ref=row["currency_ref"],
            model_status=row["status"],recorded_at=observed,effective_at=None,actor="IMPORT",source=row["source"],
            notes=row["notes"],field_issues=[],**values))
    result=outputs.apply_import(db,plan)
    assert result["status"] in ("APPLIED","ALREADY_APPLIED")
    for record in plan.snapshots:
        item=db.get_one(m.ModelOutputSnapshot,record["id"])
        assert item.source_fingerprint==record["source_fingerprint"] and item.batch_id==batch
        assert all(getattr(item,k)==record[k] for k in outputs.NUMERIC_FIELDS)
    return len(rows)

def main():
    with engine_for(rehearsal,True).connect() as conn:
        payload=conn.execute(text("select payload from held_model_rehearsal_packet where digest=:digest"),dict(digest=published_hash)).scalar_one()
    assert hashlib.sha256(payload.encode()).hexdigest()==published_hash
    rows=json.loads(payload)
    assert len(rows)==7
    for target in (rehearsal,primary):
        with Session(engine_for(target)) as db:
            assert db.scalar(text("select version_num from alembic_version"))=="29c47aaa5d71"
            n=apply_sources(db,rows)
            db.rollback()
            print("Transactional preview passed",target[0],n,flush=True)
            apply_sources(db,rows)
            db.commit()
            apply_sources(db,rows)
            db.rollback()
            print("Committed and replay-verified",target[0],n,flush=True)

if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        import traceback
        print(type(exc).__name__,getattr(exc,"code",""),[(f.name,f.lineno) for f in traceback.extract_tb(exc.__traceback__)][-12:])
        raise SystemExit(1) from None
