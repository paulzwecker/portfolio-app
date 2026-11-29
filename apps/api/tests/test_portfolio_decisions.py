from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_company_observations import metric, seed_company

from portfolio_api.company_observations import (
    CompanyMetricObservation,
    FinancialModelDriverProjection,
)
from portfolio_api.domain.models import FinancialModel, FinancialModelRevision
from portfolio_api.portfolio_decisions import kpi_reasons


@pytest.mark.integration
def test_kpi_review_uses_current_exact_same_scope_actual_outside_range(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as session:
        company, listing = seed_company(session)
        definition = metric(session, company)
        model = FinancialModel(
            company_id=company.id,
            valuation_listing_id=listing.id,
            model_type="UFCF_DCF_10Y_FADE",
            model_currency="USD",
            model_name="Operating model",
        )
        session.add(model)
        session.flush()
        t = datetime(2026, 1, 1, tzinfo=UTC)
        rev = FinancialModelRevision(
            model_id=model.id,
            model_type=model.model_type,
            revision_number=1,
            methodology_version="test",
            actor="IMPORT",
            rationale="Forecast",
            effective_at=t,
        )
        session.add(rev)
        session.flush()
        model.current_revision_id = rev.id
        shared = dict(
            metric_definition_id=definition.id,
            period_type="QUARTER",
            period_start=date(2026, 1, 1),
            period_end=date(2026, 3, 31),
            unit="currency",
            currency="USD",
            basis="GAAP",
            value_qualifier="EQ",
        )
        for scenario, val in (("BULL", "11"), ("BEAR", "9")):
            session.add(
                FinancialModelDriverProjection(
                    **shared,
                    model_id=model.id,
                    revision_id=rev.id,
                    external_driver_id=scenario,
                    forecast_year=1,
                    scenario=scenario,
                    value=Decimal(val),
                    scale=Decimal(1000),
                    scope_json={},
                    rationale="Underwritten range",
                    recorded_at=t,
                )
            )

        def actual(
            key: str,
            value: int,
            scope: dict[str, str],
            prior: CompanyMetricObservation | None = None,
        ) -> CompanyMetricObservation:
            a = CompanyMetricObservation(
                **shared,
                external_observation_id=key,
                company_id=company.id,
                value=Decimal(value),
                scale=Decimal(1),
                scope_json=scope,
                source_type="REPORT",
                source_reference="https://example.org/" + key,
                quality_status="VERIFIED",
                reported_at=t + timedelta(days=100),
                supersedes_observation_id=prior.id if prior else None,
            )
            session.add(a)
            session.flush()
            return a

        held = {company.id: {listing.id}}
        actual("segment", 20000, {"geography": "EU"})
        assert not kpi_reasons(session, held)
        first = actual("original", 12000, {})
        assert kpi_reasons(session, held)[company.id][0].evidence == first.source_reference
        actual("restatement", 10000, {}, first)
        assert not kpi_reasons(session, held)
