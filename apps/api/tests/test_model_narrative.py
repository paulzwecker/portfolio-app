from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_expectations import seed

from portfolio_api import model_narrative as narrative
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError
from portfolio_api.investment_thesis import publish_investment_thesis_revision as publish
from portfolio_api.model_narrative_inputs import _source_values
from portfolio_api.source_scenario import SourceScenarioInput


def request(
    db: Session, model: m.FinancialModel, *, base: UUID | None = None
) -> s.InvestmentThesisRevisionPublishContract:
    assert model.current_revision_id
    listing = db.get(m.Listing, model.valuation_listing_id)
    assert listing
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
            "claims": [{
                "claim_key": "retention",
                "claim_type": "GROWTH_DRIVER",
                "statement": "Renewal rates remain above 90%.",
                "uncertainty": "Revisit if renewal rates fall below 90%.",
                "evidence": [
                    {"relationship": "CONTEXT", "source_name": "Accepted model assumption",
                     "external_identifier": f"model-assumption:{model.current_revision_id}:BASE:1:revenue_growth"},
                    {"relationship": "SUPPORTS", "source_name": "Issuer report",
                     "source_url": "https://issuer.example/report", "note": "Retention table, page 6"}
                ],
            }],
        }
    )


def test_reviewed_source_scenarios_expose_named_inputs_in_their_actual_scope() -> None:
    inputs = SourceScenarioInput.model_validate({
        "profile": "P-SPGI", "cells": {"E16":"0.04", "J16":"0.07", "O16":"0.10"},
        "component_cells": {},
    })
    values = _source_values(inputs)
    assert values["BASE", 1, "remainco_revenue_growth"] == Decimal("0.07")
    assert ("BASE", 1, "revenue_growth") not in values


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
            model_id=model.id, model_type=model.model_type, revision_number=2,
            base_revision_id=model.current_revision_id, effective_at=datetime.now(UTC),
            methodology_version="fixture", actor="LOCAL_USER", rationale="Lower organic growth",
        )
        db.add(rev)
        db.flush()
        model.current_revision_id = rev.id
        case = m.OwnerCashFlowScenarioAssumptions(
            revision_id=rev.id, scenario="BASE", probability=Decimal("0.6"),
            required_return=Decimal("0.1"), terminal_growth=Decimal("0.03"), rationale="fixture",
        )
        db.add(case)
        db.flush()
        db.add(m.OwnerCashFlowYearAssumption(
            revision_id=rev.id, scenario_id=case.id, forecast_year=1, revenue_growth=Decimal("0.09"),
            owner_cash_flow_margin=Decimal("0.19"),
        ))
        db.flush()
        assert publish(db, value)[1] == "ALREADY_PUBLISHED"
        changed = narrative.read_narrative(db, model.id).conditions[0]
        assert changed.numeric_status == "CHANGED"
        assert changed.bound_value == Decimal("0.14") and changed.current_value == Decimal("0.09")
        assert narrative.read_narrative(db, model.id, cutoff=as_at).conditions[0] == item
        stale = value.model_copy(update={"supersedes_revision_id":first.id, "external_revision_id":"next"})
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
def test_invalid_narrative_publications_leave_both_domains_unchanged(postgres_engine: Engine) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        value = request(db, model)
        incompatible = request(db, seed(db))
        invalid_stream = value.model_copy(update={"stream_key":incompatible.stream_key})
        wrong_security = value.model_copy(update={"security_id":None})
        backdated = value.model_copy(update={"observed_at": datetime.now(UTC)-timedelta(days=3)})
        missing = value.model_copy(deep=True)
        missing.claims[0].evidence.pop()
        wrong_field = value.model_copy(deep=True)
        wrong_field.claims[0].evidence[0].external_identifier = (
            f"model-assumption:{model.current_revision_id}:BASE:2:revenue_growth"
        )
        for bad in (invalid_stream, wrong_security, backdated, missing, wrong_field):
            with pytest.raises(DomainError):
                publish(db, bad)
        assert db.scalars(select(m.InvestmentThesisRevision)).all() == []
        assert db.scalar(select(m.OwnerCashFlowYearAssumption.revenue_growth).limit(1)) == Decimal("0.14")
