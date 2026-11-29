import gzip
import json
import sys
from pathlib import Path
from uuid import uuid4

from sqlalchemy import select, func, create_engine
from sqlalchemy.orm import Session

sys.path.insert(0, "scripts/filings")
from import_history import import_history
from portfolio_api.domain.models import Company, FilingInspection, ReportedFundamentalObservation
from portfolio_api.domain.routes import get_filing_history
from portfolio_api.reported_fundamentals import record_cik_mapping
from alembic import command
from alembic.config import Config

engine = create_engine("postgresql+psycopg://postgres:rehearsal@127.0.0.1:5432/filings_test")
config = Config("apps/api/alembic.ini")
with engine.begin() as con:
    config.attributes["connection"] = con
    command.upgrade(config, "head")
root = Path("/tmp/filing-inputs")
manifest = json.loads(Path("scripts/filings/booking-2026.json").read_text())
company = uuid4()
with Session(engine) as s:
    s.add(Company(id=company, name="Booking Holdings Inc.", reporting_currency="USD"))
    s.flush()
    record_cik_mapping(s,company,manifest["cik"],"Booking Holdings Inc.","https://www.sec.gov/edgar/browse/?CIK=1075531")
    s.commit()
def run(s):
    return import_history(s, company, manifest, root, (root/"bkngsub.json").read_bytes(), (root/"bkngcf.json").read_bytes())

with Session(engine) as s:
    print("preview",run(s))
    s.rollback()
    assert not get_filing_history(company,s)
    print("apply",run(s))
    s.commit()
with Session(engine) as s:
    history = get_filing_history(company,s)
    assert [len(f.facts) for f in history] == [809,790,544]
    assert sum(len(f.statements) for f in history) == 6
    assert all(gzip.decompress(x.primary_html_gzip) for x in s.scalars(select(FilingInspection)))
    count=s.scalar(select(func.count()).select_from(ReportedFundamentalObservation))
    assert count>0
    assert run(s)["companyfacts"] == "ALREADY_IMPORTED"
    s.commit()
    assert get_filing_history(company,s) == history
    assert s.scalar(select(func.count()).select_from(ReportedFundamentalObservation))==count
    assert len(s.scalars(select(FilingInspection)).all()) == 3
    print("verified canonical facts",count,"; three filings; six passages; unchanged replay")
    Path("/tmp/verified-filing-history.json").write_text(json.dumps([f.model_dump(mode="json") for f in history]))
