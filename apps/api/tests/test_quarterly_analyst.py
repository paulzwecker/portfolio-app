import hashlib
import json
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session

from portfolio_api.domain.models import Company, CompanyProviderIdentifier, Listing, Security
from portfolio_api.operating_kpi_pilot import PLAN
from portfolio_api.quarterly_kpi_registration import Registration, registered_pack, verify_accession
from portfolio_api.quarterly_sec_mappings import CATALOG, reconcile

AUTHORED = datetime(2026, 11, 15, tzinfo=UTC)


def test_new_quarter_replays_with_explicit_omission(monkeypatch: pytest.MonkeyPatch) -> None:
    profile = PLAN["AMD"]
    monkeypatch.setitem(PLAN, "AMD", {**profile, "sources": profile["sources"][:2]})
    src = profile["sources"][2]
    html = (
        b"<h1>Quarter ended September 26, 2026</h1>"
        b"<table><tr><td>Data Center</td><td>8,546</td></tr></table>"
    )
    reg = Registration.model_validate(
        {
            **src,
            "ticker": "AMD",
            "sha256": hashlib.sha256(html).hexdigest(),
            "period_heading": "Quarter ended September 26, 2026",
            "locators": {"amd.dc_revenue": [0, 0, 1]},
            "expected_values": {"amd.dc_revenue": 8546},
            "omissions": {"amd.dc_operating_income": "Not disclosed in this excerpt"},
        }
    )
    pack, evidence = registered_pack(reg, AUTHORED, html)
    assert len(pack.kpi_observations) == 1
    assert pack.kpi_observations[0].value == 8546
    assert evidence["omissions"] == reg.omissions
    invalid_changes: tuple[dict[str, object], ...] = (
        {"omissions": {}},
        {"expected_values": {"amd.dc_revenue": 1}},
        {"period_heading": "Q2 2026"},
        {"url": reg.url.replace("/2488/", "/900075/")},
        {"url": reg.url.replace("www.sec.gov", "example.com")},
        {"fiscal_year": 2027},
        {"sha256": "0" * 64},
    )
    for change in invalid_changes:
        with pytest.raises(ValueError):
            registered_pack(
                Registration.model_validate({**reg.model_dump(), **change}), AUTHORED, html
            )
    recent = {
        "accessionNumber": ["0000002488-26-000191"],
        "filingDate": [src["published"]],
        "reportDate": [src["period_end"]],
        "form": ["10-Q"],
        "primaryDocument": ["amd-20260926.htm"],
    }
    index = json.dumps({"cik": "0000002488", "filings": {"recent": recent}}).encode()
    verify_accession(reg, index)
    with pytest.raises(ValueError, match="reporting period"):
        verify_accession(reg, index.replace(b"2026-09-26", b"2026-06-27"))


@pytest.mark.integration
def test_mapping_batch_preview_apply_and_replay(postgres_engine: Engine) -> None:
    target: dict[str, str | None] = {"environment": "rehearsal", "branch": "isolated"}
    with Session(postgres_engine) as session, session.begin():
        for row in CATALOG:
            company = Company(id=uuid4(), name=row["name"])
            session.add(company)
            session.flush()
            security = Security(
                id=uuid4(), company_id=company.id, security_type="COMMON_STOCK", name=row["name"]
            )
            session.add(security)
            session.flush()
            session.add(Listing(security_id=security.id, venue=row["venue"], ticker=row["ticker"]))
    with Session(postgres_engine) as session, session.begin():
        preview = reconcile(session, target)
        assert len(preview["preview_rows"]) == 19 and preview["inserted"] == 0
        with pytest.raises(ValueError, match="preview changed"):
            reconcile(session, {"branch": "different"}, preview["fingerprint"])
        assert session.scalar(select(func.count()).select_from(CompanyProviderIdentifier)) == 0
        assert reconcile(session, target, preview["fingerprint"])["inserted"] == 19
    with Session(postgres_engine) as session, session.begin():
        final = reconcile(session, target)
        assert {r["status"] for r in final["preview_rows"]} == {"EXISTING"}
        assert reconcile(session, target, final["fingerprint"])["inserted"] == 0
