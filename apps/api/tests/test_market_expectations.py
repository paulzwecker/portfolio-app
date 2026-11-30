"""Price-implied path isolation, independent round trips and evidence identity."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_expectations import observation
from test_return_hurdle import inputs_for, seed_model

from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.earnings_expectations import CapturedObservation
from portfolio_api.market_expectations import (
    DriverField,
    ImpliedDriver,
    _comparable_gap,
    analyze_market_expectations,
    implied_driver,
)
from portfolio_api.return_hurdle import calculate_return_hurdle
from portfolio_api.return_semantics import (
    OWNER_CASH_FLOW_EQUITY_IRR,
    RESIDUAL_INCOME_EQUITY_IRR,
    UFCF_ENTERPRISE_HMODEL_IRR,
    UFCF_ENTERPRISE_IRR,
)

METHODS = [UFCF_ENTERPRISE_IRR, UFCF_ENTERPRISE_HMODEL_IRR, OWNER_CASH_FLOW_EQUITY_IRR]


@pytest.mark.parametrize("method", METHODS)
@pytest.mark.parametrize("margin", [False, True])
def test_solve_recovers_independently_repriced_model_with_other_paths_frozen(
    method: str, margin: bool
) -> None:
    inputs = inputs_for(method)
    assert isinstance(inputs, (s.DcfCalculationInput, s.OwnerCashFlowInput))
    frozen = inputs.model_dump_json()
    case = next(c for c in inputs.scenarios if c.scenario == "BASE")
    field: DriverField = "revenue_growth"
    if margin:
        field = (
            "ebit_margin" if isinstance(inputs, s.DcfCalculationInput) else "owner_cash_flow_margin"
        )
    years = len(case.years) if margin else 1
    if isinstance(case, s.DcfScenarioInput) and case.tail_ufcf_growth is None:
        years = 1
    changed = inputs.model_dump()
    base = next(c for c in changed["scenarios"] if c["scenario"] == "BASE")
    shift = Decimal("0.025")
    for row in base["years"]:
        if row["forecast_year"] <= years:
            row[field] += shift
    price = calculate_return_hurdle(
        type(inputs).model_validate(changed),
        currency="USD",
        method=method,
        required_return=Decimal(".12"),
    ).weighted_entry_price
    assert price is not None
    recovered = implied_driver(
        inputs, field, currency="USD", method=method, quote=price, hurdle=Decimal(".12")
    )
    assert recovered.status == "SOLVED" and recovered.required is not None
    assert abs(recovered.required - recovered.accepted - shift) < Decimal("1e-14")
    assert recovered.years == years
    assert inputs.model_dump_json() == frozen


def test_unreachable_quote_and_zero_probability_do_not_fabricate_an_implied_rate() -> None:
    inputs = inputs_for(OWNER_CASH_FLOW_EQUITY_IRR)
    assert isinstance(inputs, s.OwnerCashFlowInput)
    kwargs = {"quote": Decimal(100000), "hurdle": Decimal(".15")}
    result = implied_driver(
        inputs, "revenue_growth", currency="USD", method=OWNER_CASH_FLOW_EQUITY_IRR, **kwargs
    )
    assert result.status == "NO_SOLUTION" and result.required is None
    data = inputs.model_dump()
    for c in data["scenarios"]:
        c["probability"] = int(c["scenario"] == "BULL")
    no_base = s.OwnerCashFlowInput.model_validate(data)
    result = implied_driver(
        no_base, "revenue_growth", currency="USD", method=OWNER_CASH_FLOW_EQUITY_IRR, **kwargs
    )
    assert result.status == "UNAVAILABLE" and result.required is None


def test_comparison_requires_same_revision_fiscal_year_accounting_and_unit() -> None:
    ref, end = uuid4(), date(2027, 12, 31)
    model = m.FinancialModel(current_revision_id=ref, model_type="UFCF_DCF_10Y_FADE")
    observation = CapturedObservation(
        id=uuid4(),
        revision_id=ref,
        metric="EBIT margin",
        fiscal_period="FY2027",
        period_end=end,
        kind="ANALYST_CONSENSUS",
        as_of=date(2026, 11, 1),
        value=Decimal(25),
        unit="percent",
        basis="Consolidated reported EBIT divided by reported revenue",
        publisher="Synthetic",
        source_url="https://issuer.example/exhibit",
        locator="Table B",
        retrieved_at=datetime.now(UTC),
    )
    drivers = [
        ImpliedDriver(
            field="ebit_margin",
            label="EBIT margin",
            accepted=Decimal(".20"),
            required=Decimal(".22"),
            years=5,
            lower=Decimal("-.1"),
            upper=Decimal(".5"),
            status="SOLVED",
        )
    ]
    assert _comparable_gap(observation, model, drivers, end) == Decimal(".03")
    assert _comparable_gap(observation, model, drivers, None) is None
    for changes in (
        {"fiscal_period": "Q4 FY2027"},
        {"unit": "USD million"},
        {"basis": "adjusted EBITDA"},
        {"revision_id": uuid4()},
    ):
        assert _comparable_gap(observation.model_copy(update=changes), model, drivers, end) is None


@pytest.mark.integration
@pytest.mark.parametrize("method", METHODS + [RESIDUAL_INCOME_EQUITY_IRR])
def test_run_uses_current_listing_price_and_reports_missing_or_ineligible_inputs(
    postgres_engine: Engine, method: str
) -> None:
    with Session(postgres_engine) as db, db.begin():
        model_id, revision_id, listing = seed_model(db, method)
        model = db.get(m.FinancialModel, model_id)
        assert model is not None
        revision = db.get(m.FinancialModelRevision, revision_id)
        assert revision is not None
        before_revision = analyze_market_expectations(
            db, model_id, as_of=revision.recorded_at - timedelta(microseconds=1)
        )
        assert before_revision.status == "UNAVAILABLE" and before_revision.revision_id is None
        assert not before_revision.evidence and not before_revision.drivers
        now = datetime.now(UTC)
        obs = observation(db, model, "MANAGEMENT_GUIDANCE", now.date() + timedelta(days=400))
        no_price = analyze_market_expectations(db, model_id)
        assert no_price.status == "UNAVAILABLE" and not no_price.drivers
        assert [e.id for e in no_price.evidence] == [obs.id]
        db.add(
            m.PriceObservation(
                listing_id=listing,
                batch_id=None,
                price_kind="DAILY_CLOSE",
                market_date=now.replace(hour=0, minute=0, second=0, microsecond=0),
                observed_at=None,
                recorded_at=now,
                provider_close=Decimal("7"),
                split_adjusted_close=Decimal("7"),
                currency="USD",
                provider_currency="USD",
                source_price_multiplier=Decimal(1),
                provider="YAHOO_FINANCE",
                provider_symbol="SYNTH",
                adjustment_basis="split-adjusted-close",
                data_quality="PASS",
                source_ref="https://source.example/close",
            )
        )
        db.flush()
        result = analyze_market_expectations(db, model_id)
        assert model.current_revision_id == result.revision_id == revision_id
        if method == RESIDUAL_INCOME_EQUITY_IRR:
            assert not result.drivers and result.status == "UNAVAILABLE"
            assert "no supported" in (result.reason or "")
        else:
            assert result.market_price is not None and result.market_price.status == "AVAILABLE"
            assert result.market_price.model_reference_price == Decimal("7")
            assert result.return_basis == (
                "SHAREHOLDER" if method == OWNER_CASH_FLOW_EQUITY_IRR else "ENTERPRISE"
            )
            if result.return_basis == "SHAREHOLDER":
                assert result.required_return == Decimal(".15")
            assert len(result.drivers) == 2
            later = analyze_market_expectations(db, model_id, as_of=now + timedelta(days=35))
            assert later.market_price is not None and later.market_price.status == "STALE"
            assert not later.drivers and later.status == "UNAVAILABLE"
