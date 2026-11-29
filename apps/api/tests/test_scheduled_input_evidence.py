import json
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session
from test_financial_model_package import (
    _add_exact_company,
    _fixture_package,
)

from portfolio_api.financial_model_package import accept_financial_model_package


@pytest.mark.integration
def test_evidence_round_trip_replay_and_wrong_company(postgres_engine: Engine) -> None:
    sql = text(
        (Path(__file__).resolve().parents[3] / "scripts/research/stage-model-input.sql").read_text()
    )
    package, digest = _fixture_package()
    with Session(postgres_engine) as db, db.begin():
        company = _add_exact_company(db)
        revision = accept_financial_model_package(
            db, package, digest, accepted_at=datetime.now(UTC)
        )
        row = dict(
            company_id=str(company.id),
            revision_id=str(revision["revision_id"]),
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
