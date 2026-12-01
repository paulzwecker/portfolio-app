from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from browser_server import fixture_application, fixture_settings
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_company_observations import metric
from test_earnings_expectations import seed

from portfolio_api import model_narrative as narrative
from portfolio_api.company_observations import FinancialModelDriverProjection
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError
from portfolio_api.investment_thesis import publish_investment_thesis_revision
from portfolio_api.model_narrative_inputs import _source_values
from portfolio_api.source_scenario import SourceScenarioInput


def publish(
    db: Session,
    value: s.InvestmentThesisRevisionPublishContract,
) -> tuple[m.InvestmentThesisRevision, str]:
    return publish_investment_thesis_revision(db, value, narrative_reviewer="owner")


def request(
    db: Session, model: m.FinancialModel, *, base: UUID | None = None
) -> s.InvestmentThesisRevisionPublishContract:
    assert model.current_revision_id
    listing = db.get(m.Listing, model.valuation_listing_id)
    assert listing
    binding = f"model-assumption:{model.current_revision_id}:BASE:1:revenue_growth"
    return s.InvestmentThesisRevisionPublishContract.model_validate(
        {
            "contract_type": "InvestmentThesisContractV1",
            "contract_version": "1.0.0",
            "company_id": model.company_id,
            "security_id": listing.security_id,
            "stream_key": f"model-narrative:{model.id}:retention",
            "external_revision_id": str(uuid4()),
            "supersedes_revision_id": base,
            "author_id": "owner",
            "source_id": "investor-review",
            "source_reference": "https://issuer.example/earnings",
            "observed_at": datetime.now(UTC),
            "thesis_statement": "New sales depend on renewals.",
            "rationale": "Renewal rates underpin the growth forecast.",
            "claims": [
                {
                    "claim_key": "retention",
                    "claim_type": "GROWTH_DRIVER",
                    "statement": "Renewal rates remain above 90%.",
                    "uncertainty": "Revisit if renewal rates fall below 90%.",
                    "evidence": [
                        {
                            "relationship": "CONTEXT",
                            "source_name": "Accepted model assumption",
                            "external_identifier": binding,
                        },
                        {
                            "relationship": "SUPPORTS",
                            "source_name": "Issuer report",
                            "source_url": "https://issuer.example/report",
                            "note": "Retention table, page 6",
                        },
                    ],
                }
            ],
        }
    )


def test_reviewed_source_scenarios_expose_named_inputs_in_their_actual_scope() -> None:
    inputs = SourceScenarioInput.model_validate(
        {
            "profile": "P-SPGI",
            "cells": {"E16": "0.04", "J16": "0.07", "O16": "0.10", "C205": "0.025"},
            "component_cells": {},
            "ordinary_per_receipt": "1",
            "source_currency_per_usd": "1",
        }
    )
    values = _source_values(inputs)
    assert values["BASE", 1, "remainco_revenue_growth"] == Decimal("0.07")
    assert ("BASE", 1, "revenue_growth") not in values
    assert values["BASE", 0, "remainco_terminal_growth"] == Decimal("0.025")
    assert ("BASE", 0, "terminal_growth") not in values


@pytest.mark.integration
def test_narrative_tracks_specific_assumption_through_revisions_and_replay(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        value = request(db, model)
        first, _ = publish(db, value)
        as_at = datetime.now(UTC)
        item = narrative.read_narrative(db, model.id).conditions[0]
        assert item.bound_value == item.current_value == Decimal("0.14")
        assert item.numeric_status == "UNCHANGED"
        rev = m.FinancialModelRevision(
            model_id=model.id,
            model_type=model.model_type,
            revision_number=2,
            base_revision_id=model.current_revision_id,
            effective_at=datetime.now(UTC),
            methodology_version="fixture",
            actor="LOCAL_USER",
            rationale="Lower organic growth",
        )
        db.add(rev)
        db.flush()
        model.current_revision_id = rev.id
        case = m.OwnerCashFlowScenarioAssumptions(
            revision_id=rev.id,
            scenario="BASE",
            probability=Decimal("0.6"),
            required_return=Decimal("0.1"),
            terminal_growth=Decimal("0.03"),
            rationale="fixture",
        )
        db.add(case)
        db.flush()
        db.add(
            m.OwnerCashFlowYearAssumption(
                revision_id=rev.id,
                scenario_id=case.id,
                forecast_year=1,
                revenue_growth=Decimal("0.09"),
                owner_cash_flow_margin=Decimal("0.19"),
            )
        )
        db.flush()
        assert publish(db, value)[1] == "ALREADY_PUBLISHED"
        changed = narrative.read_narrative(db, model.id).conditions[0]
        assert changed.numeric_status == "CHANGED"
        assert changed.bound_value == Decimal("0.14") and changed.current_value == Decimal("0.09")
        assert narrative.read_narrative(db, model.id, cutoff=as_at).conditions[0] == item
        stale = value.model_copy(
            update={"supersedes_revision_id": first.id, "external_revision_id": "next"}
        )
        with pytest.raises(DomainError, match="accepted model changed"):
            publish(db, stale)
        refreshed, _ = publish(db, request(db, model, base=first.id))
        assert narrative.read_narrative(db, model.id).conditions[0].numeric_status == "UNCHANGED"
        withdrawal = request(db, model, base=refreshed.id).model_dump(mode="json")
        withdrawal.update(status="WITHDRAWN", claims=[], thesis_statement=None)
        publish(db, s.InvestmentThesisRevisionPublishContract.model_validate(withdrawal))
        assert narrative.read_narrative(db, model.id).conditions == []
        assert narrative.read_narrative(db, model.id, cutoff=as_at).conditions == [item]


@pytest.mark.integration
def test_invalid_narrative_publications_leave_both_domains_unchanged(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        value = request(db, model)
        invalid_stream = value.model_copy(
            update={"stream_key": f"model-narrative:{uuid4()}:retention"}
        )
        wrong_security = value.model_copy(update={"security_id": None})
        backdated = value.model_copy(update={"observed_at": datetime.now(UTC) - timedelta(days=3)})
        missing = value.model_copy(deep=True)
        missing.claims[0].evidence.pop()
        wrong_field = value.model_copy(deep=True)
        wrong_field.claims[0].evidence[
            0
        ].external_identifier = (
            f"model-assumption:{model.current_revision_id}:BASE:2:revenue_growth"
        )
        for bad in (invalid_stream, wrong_security, backdated, missing, wrong_field):
            with pytest.raises(DomainError):
                publish(db, bad)
        assert db.scalars(select(m.InvestmentThesisRevision)).all() == []
        assert db.scalar(select(m.OwnerCashFlowYearAssumption.revenue_growth).limit(1)) == Decimal(
            "0.14"
        )


@pytest.mark.integration
def test_driver_binding_retains_scope_and_review_date_when_later_rows_are_ambiguous(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        company = db.get(m.Company, model.company_id)
        assert company and model.current_revision_id
        definition = metric(db, company)
        recorded = datetime.now(UTC)

        def driver(segment: str, as_at: datetime, value: str) -> FinancialModelDriverProjection:
            return FinancialModelDriverProjection(
                external_driver_id=str(uuid4()),
                model_id=model.id,
                revision_id=model.current_revision_id,
                metric_definition_id=definition.id,
                scenario="BASE",
                forecast_year=1,
                period_type="FY",
                period_start=date(2027, 1, 1),
                period_end=date(2027, 12, 31),
                value=Decimal(value),
                value_qualifier="EQ",
                unit="currency",
                scale=Decimal("1000000000"),
                currency="USD",
                basis="MODEL_DRIVER",
                scope_json={"segment": segment},
                rationale="Underwritten synthetic bookings",
                recorded_at=as_at,
            )

        db.add_all([driver("first", recorded, "31"), driver("second", recorded, "25")])
        db.flush()
        candidates = [
            row
            for row in narrative.read_narrative(db, model.id).assumptions
            if row.metric_id == definition.metric_key
        ]
        assert len(candidates) == 2 and candidates[0].field != candidates[1].field
        first = next(row for row in candidates if row.value == 31)
        value = request(db, model)
        value.claims[0].evidence[
            0
        ].external_identifier = f"model-assumption:{model.current_revision_id}:BASE:1:{first.field}"
        publish(db, value)
        original = narrative.read_narrative(db, model.id).conditions[0]
        assert original.metric_id == definition.metric_key
        assert original.period_type == "FY" and original.period_end == date(2027, 12, 31)
        assert original.numeric_status == "UNCHANGED" and original.current_value == 31
        reviewed = datetime.now(UTC)
        db.add(driver("first", reviewed + timedelta(seconds=1), "32"))
        db.flush()
        changed = narrative.read_narrative(db, model.id).conditions[0]
        assert changed.numeric_status == "UNAVAILABLE" and changed.bound_value == 31
        assert changed.current_value is None
        assert narrative.read_narrative(db, model.id, cutoff=reviewed).conditions == [original]


@pytest.mark.integration
def test_only_authenticated_model_reviewer_can_publish_a_condition_on_its_own_model(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        path = f"/v1/financial-models/{model.id}/narrative"
        body = request(db, model).model_dump(mode="json")
        db.commit()

    settings = fixture_settings().model_copy(
        update={
            "model_proposal_reviewer_id": "verified-owner",
            "model_proposal_reviewer_token": SecretStr("fixture-narrative-reviewer"),
            "model_proposal_agent_id": "analyst",
            "model_proposal_agent_token": SecretStr("fixture-narrative-agent"),
        }
    )
    owner = {"X-Model-Proposal-Token": "fixture-narrative-reviewer"}
    agent = {"X-Model-Proposal-Token": "fixture-narrative-agent"}
    with TestClient(fixture_application(postgres_engine, settings)) as client:
        assert client.post(path, json=body).status_code == 401
        assert client.post(path, json=body, headers=agent).status_code == 401
        assert (
            client.post("/v1/investment-thesis-revisions", json=body, headers=owner).status_code
            == 403
        )
        assert (
            client.post(path, json={**body, "stream_key": "general"}, headers=owner).status_code
            == 422
        )
        wrong = f"/v1/financial-models/{uuid4()}/narrative"
        assert client.post(wrong, json=body, headers=owner).status_code == 422
        assert client.get(path).json()["conditions"] == []
        created = client.post(path, json=body, headers=owner)
        assert (
            created.status_code == 201
            and created.json()["revision"]["author_id"] == "verified-owner"
        )
        stored = created.json()["revision"]
        receipt_id = narrative.REVIEW_RECEIPT_PREFIX + stored["content_fingerprint"]
        receipt = next(
            item
            for item in stored["claims"][0]["evidence"]
            if item["external_identifier"] == receipt_id
        )
        assert receipt["note"] == body["author_id"]
        spoofed = client.post(path, json={**body, "author_id": "spoofed"}, headers=owner)
        assert spoofed.status_code == 409
        replay = client.post(path, json=body, headers=owner)
        assert replay.status_code == 200 and replay.json()["result"] == "ALREADY_PUBLISHED"
        conditions = client.get(path).json()["conditions"]
        assert [row["thesis_revision_id"] for row in conditions] == [
            created.json()["revision"]["id"]
        ]
