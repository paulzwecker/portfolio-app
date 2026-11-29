import json
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session
from synthetic_financial_fixtures import dcf_fixture

from portfolio_api.domain import schemas as s
from portfolio_api.domain import services


@pytest.mark.integration
def test_evidence_round_trip_replay_and_wrong_company(postgres_engine: Engine) -> None:
    sql = text(
        (Path(__file__).resolve().parents[3] / "scripts/research/stage-model-input.sql").read_text()
    )
    with Session(postgres_engine) as db, db.begin():
        company = services.create_company(
            db, s.CompanyCreate(name="Synthetic", reporting_currency="USD")
        )
        security = services.create_security(
            db, company.id, s.SecurityCreate(name="Synthetic common", security_type="COMMON_STOCK")
        )
        listing = services.create_listing(
            db, security.id, s.ListingCreate(venue="NASDAQ", ticker="SYN", currency="USD")
        )
        model = services.create_financial_model(
            db,
            company.id,
            s.FinancialModelCreate.model_validate(
                {
                    "model_type": "UFCF_DCF_10Y_FADE",
                    "model_name": "Synthetic model",
                    "valuation_listing_id": listing.id,
                    "model_currency": "USD",
                    "initial_revision": dcf_fixture()["input"],
                }
            ),
        )
        row = dict(
            company_id=str(company.id),
            revision_id=str(model.current_revision_id),
            metric="net_revenue",
            kind="ANALYST_CONSENSUS",
            period_end="2026-12-31",
            fiscal_period="FY2026",
            as_of="2026-10-01",
            value="75.6",
            unit="USD million",
            basis="consolidated",
            publisher="Synthetic",
            source_url="https://example.org/report",
            locator="Consensus table",
            retrieved_at="2026-10-01T18:00:00Z",
        )

        def stage() -> object:
            return db.execute(sql, {"observation": json.dumps(row)}).scalar_one_or_none()

        assert stage() is not None
        assert stage() is None
        row["kind"] = "REPORTED_ACTUAL"
        row["period_end"] = "2026-09-30"
        assert stage() is not None
        row["company_id"] = str(uuid4())
        row["value"] = "200"
        assert stage() is None
        assert db.scalar(text("SELECT count(*) FROM model_input_evidence")) == 2
