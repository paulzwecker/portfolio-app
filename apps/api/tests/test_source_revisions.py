"""Exercise source review with synthetic assumptions, including the ADR revenue seed."""

from dataclasses import asdict
from datetime import UTC, datetime
from decimal import Decimal
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.database_write_target import DatabaseWriteTargetError, _write_permission_scope
from portfolio_api.domain import models as m
from portfolio_api.domain.services import DomainError
from portfolio_api.financial_models import MarketPriceInput
from portfolio_api.main import create_app
from portfolio_api.return_semantics import DEFINITION_ID_BY_CODE
from portfolio_api.settings import Settings
from portfolio_api.source_revisions import SourceDraft, check_parity, edit_source
from portfolio_api.source_scenario import (
    MODEL_TYPE,
    PROFILES,
    SourceScenarioInput,
    calculate_source_scenario,
)


def synthetic(profile: str) -> SourceScenarioInput:
    cells = {
        "BA7": ".25",
        "BA8": ".5",
        "BA9": ".25",
        "B17": "100",
        "B16": "1",
        "B4": "100",
        "B22": "0",
        "B23": "0",
        "B24": "1",
        "B25": "1",
        "B243": "0",
    }
    ciq: dict[str, str] = {}
    for c in "BCD":
        cells[c + "204"] = ".1"
        cells[c + "205"] = ".03"
        for i in range(206, 211):
            cells[c + str(i)] = ".05"
        if profile == "P-SPGI":
            ciq.update(B21="25", B23=".2", B24=".04", B25=".05", B6="1", B7="1", B8="0", B9="1")
            for r in range(30, 40):
                ciq[c + str(r)] = ".10" if r < 35 else ".25"
            ciq[c + "40"] = ".1"
            ciq[c + "41"] = ciq[c + "42"] = ".03"
    for c in "EFGHIJKLMNOPQRS":
        for row, v in enumerate((".1", ".25", ".05", ".06", ".1", ".2", ".1"), 16):
            cells[c + str(row)] = v
    if profile == "P-MELI":
        cells.update(B430="50", B431=".1", B432=".08", B433="0")
        for start in (332, 362, 392):
            for col in "BCDEFGHIJK":
                for offset, v in enumerate((".1", ".25", ".2", ".04", ".06", ".08", ".1", ".15")):
                    cells[col + str(start + 2 * offset)] = v
    if profile == "W-TSM":
        cells.update(B15="5", B47="110", B58="110", B70="110", E83="120", E84=".2")
        for c in "BCD":
            cells[c + "85"] = ".1"
        for c in "CDE":
            cells[c + "91"] = ".03"
        for col in "BCDEFGHIJK":
            for row in range(32, 44):
                cells[col + str(row)] = ".3" if 35 <= row <= 37 else ".1"
    return SourceScenarioInput.model_validate(
        dict(
            profile=profile,
            cells=cells,
            component_cells=ciq,
            ordinary_per_receipt=5 if profile == "W-TSM" else 1,
            source_currency_per_usd=30 if profile == "W-TSM" else 1,
        )
    )


@pytest.mark.integration
@pytest.mark.parametrize(
    ("profile", "driver", "count"),
    [
        ("P-AMD", "revenue_growth", 45),
        ("P-MELI", "loan_growth", 150),
        ("W-TSM", "revenue_growth", 90),
        ("P-SPGI", "ciq_ebit_margin", 75),
    ],
)
def test_review_and_append(postgres_engine: Engine, profile: str, driver: str, count: int) -> None:
    inputs = synthetic(profile)
    base = inputs.model_dump(mode="json")
    model_id, revision_id = uuid4(), uuid4()
    quote = MarketPriceInput(None, Decimal("100"), "USD", None, "FRESH")
    calc = calculate_source_scenario(inputs, model_currency="USD", market_price=quote)
    values = asdict(calc)
    del values["scenarios"]
    output = m.FinancialModelOutput(
        revision_id=revision_id,
        model_currency="USD",
        return_methodology_id=DEFINITION_ID_BY_CODE[PROFILES[profile][1]],
        **values,
    )
    check_parity(inputs, output)
    output.base_fv += 1
    with pytest.raises(DomainError, match="reproduced"):
        check_parity(inputs, output)
    output.base_fv -= 1
    with Session(postgres_engine) as db, db.begin():
        co = m.Company(name="Synthetic")
        db.add(co)
        db.flush()
        sec = m.Security(
            name="Synthetic",
            company_id=co.id,
            security_type="ADR" if profile == "W-TSM" else "COMMON_STOCK",
        )
        db.add(sec)
        db.flush()
        listing = m.Listing(venue="NYSE", ticker=profile[2:], currency="USD", security_id=sec.id)
        db.add(listing)
        db.flush()
        model = m.FinancialModel(
            id=model_id,
            company_id=co.id,
            valuation_listing_id=listing.id,
            model_type=MODEL_TYPE,
            model_currency="USD",
            source_model_key=profile,
            model_name=profile,
        )
        db.add(model)
        db.flush()
        db.add(
            m.FinancialModelRevision(
                id=revision_id,
                model_id=model.id,
                actor="IMPORT",
                model_type=MODEL_TYPE,
                methodology_version="1.0.0",
                revision_number=1,
                rationale="Synthetic",
                effective_at=datetime.now(UTC),
            )
        )
        db.flush()
        db.add_all([m.SourceScenarioAssumptions(revision_id=revision_id, inputs=base), output])
        model.current_revision_id = revision_id
    key = f"BASE.{driver}.1"
    draft = dict(base_revision_id=str(revision_id), changes={key: "13"})
    settings = Settings(database_url=None).model_copy(
        update={
            "model_proposal_reviewer_id": "reviewer",
            "model_proposal_reviewer_token": SecretStr("test"),
        }
    )
    path = f"/v1/canonical-financial-models/{model_id}/source-scenarios/revisions"
    with (
        patch("portfolio_api.main.create_database_engine", return_value=postgres_engine),
        TestClient(create_app(settings)) as client,
    ):
        assert client.post(path + "/preview", json=draft).status_code == 401
        client.headers.update({"X-Model-Proposal-Token": "test"})
        ready = client.post(path + "/preview", json=draft)
        assert ready.status_code == 200, ready.text
        result = ready.json()
        assert len(result["drivers"]) == count
        assert result["accepted"]["weighted_fv"] != result["proposed"]["weighted_fv"]
        for label in ("bear_fv", "bull_fv"):
            assert result["accepted"][label] == result["proposed"][label]
        approval = dict(
            **draft,
            preview_id=result["preview_id"],
            source_url="https://example.org/results",
            rationale="Revise after results",
        )
        mismatches: list[dict[str, object]] = [
            {"changes": {key: "14"}},
            {"changes": {}},
            {"preview_id": "0" * 64},
        ]
        for invalid in mismatches:
            assert client.post(path, json={**approval, **invalid}).status_code == 409
        for changes in ({"B24": "1"}, {key: "-100"}, {"BASE.probability.1": "25"}):
            assert (
                client.post(path + "/preview", json={**draft, "changes": changes}).status_code
                == 422
            )
        assert (
            client.post(path, json={**approval, "source_url": "http://example.org"}).status_code
            == 422
        )
        response = client.post(path, json=approval)
        assert response.status_code == 201, response.text
        assert response.json()["revision_number"] == 2
        assert client.post(path, json=approval).status_code == 409
        assert (
            client.post(
                path + "/preview",
                json=dict(base_revision_id=response.json()["revision_id"], changes={}),
            ).status_code
            == 200
        )
    with Session(postgres_engine) as db:
        latest = db.get_one(m.FinancialModel, model_id).current_revision_id
        assert latest and latest != revision_id
        assert db.get_one(m.SourceScenarioAssumptions, revision_id).inputs == base
        revision = db.get_one(m.FinancialModelRevision, latest)
        assert (
            revision.base_revision_id == revision_id and revision.source == approval["source_url"]
        )
        saved = SourceScenarioInput.model_validate(
            db.get_one(m.SourceScenarioAssumptions, latest).inputs
        )
        if profile == "W-TSM":
            assert saved.cells["B58"] == 113 and saved.cells["B47"] == 110
            assert saved.ordinary_per_receipt == 5 and saved.source_currency_per_usd == 30
        recalculated = db.scalar(
            select(m.FinancialModelOutput).where(m.FinancialModelOutput.revision_id == latest)
        )
        assert recalculated and abs(
            recalculated.weighted_fv - Decimal(result["proposed"]["weighted_fv"])
        ) < Decimal("1e-12")
        check_parity(saved, recalculated)


def test_scoped_source_review_and_dated_marks() -> None:
    grants = _write_permission_scope("reviewer_source_scenario", "application")
    assert grants and "UPDATE" not in grants["financial_model_revisions"]
    assert {k for k, v in grants.items() if "UPDATE" in v} == {"financial_models"}
    with pytest.raises(DatabaseWriteTargetError):
        _write_permission_scope("reviewer_source_scenario", "ingestion")
    with pytest.raises(DomainError, match="no supported"):
        edit_source(synthetic("P-MORN"), SourceDraft(base_revision_id=uuid4(), changes={}))
