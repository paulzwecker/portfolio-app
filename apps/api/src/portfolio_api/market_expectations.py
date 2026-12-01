"""Find the operating assumption that reconciles an accepted model with its listing price."""

from datetime import UTC, date, datetime
from decimal import Decimal, localcontext
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.current_model_calculation import (
    current_native_model_calculation,
    dcf_inputs_for_revision,
)
from portfolio_api.domain import models as m
from portfolio_api.domain import queries
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError
from portfolio_api.earnings_expectations import CapturedObservation
from portfolio_api.earnings_measurements import (
    fiscal_period,
    label_key,
    matches_model_field,
    measurement_unit,
)
from portfolio_api.narrative_review_work import _year_one_anchors
from portfolio_api.return_hurdle import _calculate, _streams, stored
from portfolio_api.return_semantics import (
    OWNER_CASH_FLOW_EQUITY_IRR,
    UFCF_ENTERPRISE_HMODEL_IRR,
    UFCF_ENTERPRISE_IRR,
)

type Inputs = s.DcfCalculationInput | s.OwnerCashFlowInput
type DriverField = Literal["revenue_growth", "ebit_margin", "owner_cash_flow_margin"]
ZERO = Decimal(0)
EQUITY_HURDLE = Decimal("0.15")


class ImpliedDriver(s.Contract):
    field: DriverField
    label: str
    years: int
    status: Literal["SOLVED", "NO_SOLUTION", "UNAVAILABLE"]
    accepted: s.FixedDecimal
    required: s.FixedDecimal | None = None
    lower: s.FixedDecimal
    upper: s.FixedDecimal
    reason: str | None = None


class MarketEvidence(CapturedObservation):
    comparison: str
    # Positive means the source is above the required first-year assumption.
    difference_from_required: s.FixedDecimal | None = None


class MarketExpectationsResult(s.Contract):
    company_id: UUID
    model_id: UUID
    revision_id: UUID | None
    listing_id: UUID
    model_name: str
    model_type: str
    currency: str
    methodology: str | None = None
    return_basis: Literal["ENTERPRISE", "SHAREHOLDER"] | None = None
    required_return: s.FixedDecimal | None = None
    market_price: s.ExpectedReturnMarketPriceRead | None = None
    accepted_return: s.FixedDecimal | None = None
    status: Literal["AVAILABLE", "PARTIAL", "UNAVAILABLE"] = "UNAVAILABLE"
    reason: str | None = None
    drivers: list[ImpliedDriver]
    evidence: list[MarketEvidence]


def _changed_path(inputs: Inputs, field: DriverField, years: int, shift: Decimal) -> Inputs:
    """Copy the BASE case. Every other scenario, rate, bridge and tail policy stays fixed."""
    data = inputs.model_dump()
    base = next(case for case in data["scenarios"] if case["scenario"] == "BASE")
    for row in base["years"]:
        if row["forecast_year"] <= years:
            row[field] += shift
    return type(inputs).model_validate(data)


def _price_at_hurdle(inputs: Inputs, currency: str, method: str, hurdle: Decimal) -> Decimal:
    # Preserve the native terminal/bridge conventions even for a signed probe cash flow.
    # Reconciliation to a unique conventional native IRR is mandatory for the final solution.
    cases = _streams(inputs, _calculate(inputs, currency, method))
    return sum(
        (
            probability
            * (
                stream.opening_bridge
                + sum((cash / (1 + hurdle) ** y for y, cash in enumerate(stream.flows(), 1)), ZERO)
            )
            for _, probability, stream in cases
        ),
        ZERO,
    )


def implied_driver(
    inputs: Inputs,
    field: DriverField,
    *,
    currency: str,
    method: str,
    hurdle: Decimal,
    quote: Decimal,
) -> ImpliedDriver:
    """Invert an affine one-driver path and independently reprice with the native IRR engine.

    First-year revenue establishes the level compounded by all later accepted growth rates.
    Margin shifts run in parallel while the tail policy is explicit. On a derived UFCF fade
    we restrict the change to year one to preserve the accepted year-four/year-five fade.
    """
    base = next(case for case in inputs.scenarios if case.scenario == "BASE")
    annual = sorted(base.years, key=lambda row: row.forecast_year)
    years = 1 if field == "revenue_growth" else len(annual)
    if isinstance(base, s.DcfScenarioInput) and base.tail_ufcf_growth is None:
        years = 1
    levels: list[Decimal] = [getattr(row, field) for row in annual[:years]]
    accepted = levels[0]
    is_growth = field == "revenue_growth"
    bound_low = Decimal("-0.99") if is_growth else Decimal(-1)
    bound_high = Decimal(10) if is_growth else Decimal(2 if field == "ebit_margin" else 5)
    span = Decimal("0.50") if is_growth else Decimal("0.30")
    # Keep every altered year inside the model contract, including unusual accepted paths.
    low_shift = max(-span, bound_low - min(levels))
    high_shift = min(span, bound_high - max(levels))
    result = ImpliedDriver(
        field=field,
        label={
            "revenue_growth": "Revenue growth",
            "ebit_margin": "EBIT margin",
            "owner_cash_flow_margin": "Owner cash flow margin",
        }[field],
        years=years,
        accepted=accepted,
        lower=accepted + low_shift,
        upper=accepted + high_shift,
        status="UNAVAILABLE",
    )
    if base.probability == 0:
        result.reason = "The accepted base scenario has zero probability."
        return result
    probe = high_shift if abs(high_shift) >= abs(low_shift) else low_shift
    if not probe:
        result.reason = "No valid change to this input fits the accepted model."
        return result
    try:
        with localcontext() as context:
            context.prec = 50
            baseline = _price_at_hurdle(inputs, currency, method, hurdle)
            sample = _price_at_hurdle(
                _changed_path(inputs, field, years, probe), currency, method, hurdle
            )
            if sample == baseline:
                result.reason = "This input does not determine a unique price-implied rate."
                return result
            # Compute the ratio before rounding to the model's supported 18 decimal places.
            shift = stored((quote - baseline) * probe / (sample - baseline))
            if shift < low_shift or shift > high_shift:
                result.status = "NO_SOLUTION"
                result.reason = (
                    "This driver alone cannot reach the hurdle inside the displayed range."
                )
                return result
            candidate = _changed_path(inputs, field, years, shift)
            reprice = _calculate(candidate, currency, method, quote)
            irr = reprice.expected_cash_flow_irr
            if irr is None or abs(irr - hurdle) > Decimal("1e-10"):
                result.reason = (
                    "The candidate does not reconcile to a unique native return at this close."
                )
                return result
            result.required = stored(accepted + shift)
            result.status = "SOLVED"
            return result
    except (ValueError, ArithmeticError):
        result.reason = (
            "The native engine could not value this conditional path within model bounds."
        )
        return result


def _evidence(
    db: Session,
    model: m.FinancialModel,
    revision: m.FinancialModelRevision,
    drivers: list[ImpliedDriver],
    cutoff: datetime,
) -> list[MarketEvidence]:
    row = m.ModelInputEvidence
    # Keep the latest references of each kind even when one feed produces many rows.
    query = (
        select(row)
        .join(m.FinancialModelRevision, m.FinancialModelRevision.id == row.revision_id)
        .where(
            m.FinancialModelRevision.model_id == model.id,
            m.FinancialModelRevision.recorded_at <= cutoff,
            m.FinancialModelRevision.effective_at <= cutoff,
            row.as_of <= cutoff.date(),
            row.retrieved_at <= cutoff,
        )
        .order_by(row.as_of.desc(), row.retrieved_at.desc(), row.period_end.desc(), row.id)
    )
    anchor = _year_one_anchors(db, {revision.id}, cutoff).get(revision.id)
    result = []
    for kind in ("REPORTED_ACTUAL", "MANAGEMENT_GUIDANCE", "ANALYST_CONSENSUS", "ANALYST_ESTIMATE"):
        for record in db.scalars(query.where(row.kind == kind).limit(4)):
            observation = CapturedObservation.model_validate(record)
            required_gap = _comparable_gap(observation, model, drivers, anchor)
            comparison = (
                "Matches the fiscal period and accounting basis of the required first-year rate."
                if required_gap is not None
                else "Context only. The period, basis or solved assumption is unmatched."
            )
            result.append(
                MarketEvidence(
                    **observation.model_dump(),
                    comparison=comparison,
                    difference_from_required=required_gap,
                )
            )
    return result


def _comparable_gap(
    item: CapturedObservation,
    model: m.FinancialModel,
    drivers: list[ImpliedDriver],
    anchor: date | None,
) -> Decimal | None:
    field = label_key(item.metric).replace(" ", "_")
    dimension, scale = measurement_unit(item.unit)
    if (
        item.revision_id != model.current_revision_id
        or item.period_end != anchor
        or (fiscal_period(item.fiscal_period) or ("", 0))[0] != "FY"
        or not matches_model_field(item.metric, item.basis, model.model_type)
        or dimension != "ratio"
    ):
        return None
    driver = next((d for d in drivers if d.field == field), None)
    if driver is None or driver.required is None:
        return None
    return item.value * scale - driver.required


def analyze_market_expectations(
    session: Session, model_id: UUID, *, as_of: datetime | None = None
) -> MarketExpectationsResult:
    cutoff = as_of if as_of is not None else datetime.now(UTC)
    if cutoff.utcoffset() is None:
        raise DomainError("The analysis cutoff must include a time zone.", 422)
    cutoff = cutoff.astimezone(UTC)
    model = session.get(m.FinancialModel, model_id)
    if model is None:
        raise DomainError("Financial model not found.", 404)
    result = MarketExpectationsResult(
        company_id=model.company_id,
        model_id=model.id,
        revision_id=None,
        listing_id=model.valuation_listing_id,
        model_name=model.model_name,
        model_type=model.model_type,
        currency=model.model_currency,
        drivers=[],
        evidence=[],
    )
    revision = (
        session.get(m.FinancialModelRevision, model.current_revision_id)
        if model.current_revision_id
        else None
    )
    if (
        revision is None
        or revision.model_id != model.id
        or revision.model_type != model.model_type
        or max(model.created_at, revision.recorded_at, revision.effective_at) > cutoff
    ):
        result.reason = "No current accepted model revision is eligible at this time."
        return result
    result.revision_id = revision.id
    if model.model_type not in {"UFCF_DCF_10Y_FADE", "OWNER_CASH_FLOW_10Y"}:
        result.reason = "This method has no supported operating growth and margin inversion."
        result.evidence = _evidence(session, model, revision, [], cutoff)
        return result

    current = current_native_model_calculation(
        session, model, revision, as_of=cutoff, known_at=cutoff
    )
    if current is None or current.accepted_output is None:
        result.reason = "The accepted output, methodology or listing identity is unavailable."
        return result
    definition = current.accepted_output.return_methodology
    if (
        definition is None
        or definition.version != 1
        or max(definition.effective_from, definition.recorded_at) > cutoff
        or definition.code
        not in {UFCF_ENTERPRISE_IRR, UFCF_ENTERPRISE_HMODEL_IRR, OWNER_CASH_FLOW_EQUITY_IRR}
    ):
        result.reason = "The accepted return methodology is unavailable for this analysis."
        return result
    result.methodology = definition.code
    returns_equity = model.model_type == "OWNER_CASH_FLOW_10Y"
    result.return_basis = "SHAREHOLDER" if returns_equity else "ENTERPRISE"
    result.required_return = EQUITY_HURDLE if returns_equity else current.outputs.hurdle
    quote = current.read.market_price
    result.market_price = quote
    price = quote.model_reference_price
    if quote.observation_id is not None and (
        quote.listing_id != model.valuation_listing_id
        or quote.effective_at is None
        or quote.recorded_at is None
        or max(quote.effective_at, quote.recorded_at, quote.observed_at or quote.recorded_at)
        > cutoff
    ):
        result.market_price = None
        result.reason = (
            "The quote's exact listing or point-in-time eligibility could not be verified."
        )
    elif (
        quote.status != "AVAILABLE"
        or quote.quote_currency != model.model_currency
        or quote.observation_id is None
        or price is None
        or price <= 0
    ):
        result.reason = quote.reason or "A fresh verified price on the model listing is required."
    elif result.required_return is None or not 0 <= result.required_return < 1:
        result.reason = "The accepted method has no valid return hurdle."
    else:
        inputs: Inputs
        if returns_equity:
            read = queries._extended_financial_model_revision_read(session, revision)
            if not isinstance(read, s.OwnerCashFlowRevisionRead):
                raise DomainError("Owner cash flow revision inputs are inconsistent.", 409)
            inputs = s.OwnerCashFlowInput(base=read.base, scenarios=read.scenarios)
        else:
            inputs = dcf_inputs_for_revision(session, revision)
        result.accepted_return = current.outputs.expected_cash_flow_irr
        margin: DriverField = "owner_cash_flow_margin" if returns_equity else "ebit_margin"
        for field in ("revenue_growth", margin):
            result.drivers.append(
                implied_driver(
                    inputs,
                    field,
                    currency=model.model_currency,
                    method=definition.code,
                    hurdle=result.required_return,
                    quote=price,
                )
            )
        solved = sum(d.status == "SOLVED" for d in result.drivers)
        result.status = "AVAILABLE" if solved == 2 else "PARTIAL" if solved else "UNAVAILABLE"
        if solved < 2:
            result.reason = "Inspect the bounds and reason for each conditional result."
    result.evidence = _evidence(session, model, revision, result.drivers, cutoff)
    return result
