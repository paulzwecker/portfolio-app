"""Owner reviews of operating drivers on the four reproducible source methods."""

import hashlib
import json
from dataclasses import asdict
from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated, Literal, cast
from uuid import UUID

from pydantic import BeforeValidator, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError, _latest_listing_market_price
from portfolio_api.earnings_expectations import SourceUrl
from portfolio_api.financial_model_archetypes import ArchetypeCalculation
from portfolio_api.financial_models import MarketPriceInput
from portfolio_api.return_semantics import DEFINITION_ID_BY_CODE
from portfolio_api.source_scenario import (
    MODEL_TYPE,
    PROFILES,
    SourceScenarioInput,
    calculate_source_scenario,
    source_coordinates,
)

Percent = Annotated[
    Decimal, BeforeValidator(s.exact), Field(gt=-100, le=1000, decimal_places=12, max_digits=16)
]
DRIVERS = {
    "revenue_growth",
    "ebit_margin",
    "capex_to_revenue",
    "loan_growth",
    "loan_capital",
    "remainco_revenue_growth",
    "remainco_ebit_margin",
    "remainco_capex_to_revenue",
    "ciq_revenue_growth",
    "ciq_ebit_margin",
}


class SourceDraft(s.Contract):
    base_revision_id: UUID
    changes: dict[str, Percent] = Field(max_length=150)


class SourceApproval(SourceDraft):
    preview_id: str = Field(pattern=r"^[a-f0-9]{64}$")
    source_url: SourceUrl
    rationale: str = Field(min_length=8, max_length=2000)


class SourceDriver(s.Contract):
    scenario: Literal["BEAR", "BASE", "BULL"]
    field: str
    year: int
    percent: s.FixedDecimal


class SourceImpact(s.Contract):
    bear_fv: s.FixedDecimal
    base_fv: s.FixedDecimal
    bull_fv: s.FixedDecimal
    weighted_fv: s.FixedDecimal
    expected_cash_flow_irr: s.FixedDecimal | None


class SourcePreview(s.Contract):
    model_id: UUID
    base_revision_id: UUID
    revision_number: int
    preview_id: str
    drivers: dict[str, SourceDriver]
    accepted: SourceImpact
    proposed: SourceImpact
    price: s.FixedDecimal | None
    price_at: datetime | None
    price_status: str
    replaces_imported_cagr: bool


class SourceReceipt(s.Contract):
    model_id: UUID
    revision_id: UUID
    revision_number: int


def edit_source(
    inputs: SourceScenarioInput, draft: SourceDraft
) -> tuple[SourceScenarioInput, dict[str, SourceDriver]]:
    """Only named percentages can change. Keep the underlying operating base fixed."""
    if inputs.profile == "P-MORN" or bool(inputs.component_cells) != (inputs.profile == "P-SPGI"):
        raise DomainError("This source profile has no supported operating revision.", 409)
    proposed = inputs.model_copy(deep=True)
    drivers: dict[str, SourceDriver] = {}
    for (scenario, year, field), cell in source_coordinates(inputs).items():
        if field not in DRIVERS or not year:
            continue
        key = f"{scenario}.{field}.{year}"
        cells = proposed.component_cells if field.startswith("ciq_") else proposed.cells
        previous = cells[cell]
        drivers[key] = SourceDriver.model_validate(
            dict(scenario=scenario, field=field, year=year, percent=previous * 100)
        )
        if key not in draft.changes:
            continue
        value = draft.changes[key] / 100
        if value == previous:
            raise DomainError("Remove unchanged assumptions before previewing.")
        if not field.endswith("growth") and (
            value > 1 or (value < 0 and not field.endswith("margin"))
        ):
            raise DomainError("Check margins, reinvestment and capital requirements.")
        if inputs.profile == "W-TSM" and year == 1 and field == "revenue_growth":
            # The source stores year-one revenue, which the calculator de-grows to recover Y0.
            seed = {"BEAR": "B47", "BASE": "B58", "BULL": "B70"}[scenario]
            cells[seed] = cells[seed] / (1 + previous) * (1 + value)
        cells[cell] = value
    if draft.changes.keys() - drivers.keys():
        raise DomainError("Only the operating drivers shown in this review can change.")
    return proposed, drivers


def check_parity(inputs: SourceScenarioInput, old: m.FinancialModelOutput) -> None:
    """Replay the accepted revision at its own quote before using a more recent price."""
    status = old.price_status
    if status not in ("FRESH", "STALE", "QUALITY_CHECK", "NO_DATA"):
        raise DomainError("Check the original listing currency.", 409)
    saved = MarketPriceInput(
        old.price_observation_id,
        old.current_price,
        "USD",
        old.price_effective_at,
        cast(Literal["FRESH", "STALE", "QUALITY_CHECK", "NO_DATA"], status),
    )
    baseline = calculate_source_scenario(inputs, model_currency="USD", market_price=saved)
    for field in (
        "bear_fv",
        "base_fv",
        "bull_fv",
        "weighted_fv",
        "bear_probability",
        "base_probability",
        "bull_probability",
        "hurdle",
        "expected_cash_flow_irr",
        "weighted_upside",
        "expected_excess",
    ):
        output = getattr(old, field)
        replay = getattr(baseline, field)
        if output != replay and (
            output is None or replay is None or abs(output - replay) > Decimal("1e-12")
        ):
            raise DomainError(
                "The accepted calculation could not be reproduced. Check its source.", 409
            )


def _calculate(
    db: Session, model: m.FinancialModel, revision: m.FinancialModelRevision, draft: SourceDraft
) -> tuple[SourcePreview, SourceScenarioInput, ArchetypeCalculation]:
    listing = db.get_one(m.Listing, model.valuation_listing_id)
    previous = db.get_one(m.SourceScenarioAssumptions, revision.id)
    old = db.scalar(
        select(m.FinancialModelOutput).where(m.FinancialModelOutput.revision_id == revision.id)
    )
    inputs = SourceScenarioInput.model_validate(previous.inputs)
    if (
        model.source_model_key != inputs.profile
        or listing.ticker != inputs.profile[2:]
        or db.get_one(m.Security, listing.security_id).company_id != model.company_id
        or not old
        or old.return_methodology_id != DEFINITION_ID_BY_CODE[PROFILES[inputs.profile][1]]
        or not (old.model_currency == model.model_currency == listing.currency == "USD")
    ):
        raise DomainError("Check the listing and return method before revising this model.", 409)
    check_parity(inputs, old)
    edited, drivers = edit_source(inputs, draft)
    market, _ = _latest_listing_market_price(db, listing)
    accepted = calculate_source_scenario(inputs, model_currency="USD", market_price=market)
    proposed = calculate_source_scenario(edited, model_currency="USD", market_price=market)
    if draft.changes and all(
        getattr(accepted, f) == getattr(proposed, f) for f in SourceImpact.model_fields
    ):
        raise DomainError("These changes have no valuation impact. Check the selected drivers.")
    if any(
        abs(getattr(proposed, f)) >= 10**20
        for f in SourceImpact.model_fields
        if getattr(proposed, f) is not None
    ):
        raise DomainError("The draft exceeds the supported calculation range.")
    digest = hashlib.sha256(
        json.dumps(
            [
                model.id,
                revision.id,
                listing.id,
                edited.model_dump(mode="json"),
                asdict(market),
                asdict(accepted),
                asdict(proposed),
                old.forward_fundamental_cagr,
            ],
            sort_keys=True,
            default=str,
        ).encode()
    ).hexdigest()
    preview = SourcePreview(
        model_id=model.id,
        base_revision_id=revision.id,
        revision_number=revision.revision_number,
        preview_id=digest,
        drivers=drivers,
        accepted=SourceImpact.model_validate(accepted),
        proposed=SourceImpact.model_validate(proposed),
        price=proposed.current_price,
        price_at=market.effective_at,
        price_status=proposed.price_status,
        replaces_imported_cagr=old.forward_fundamental_cagr is not None,
    )
    return preview, edited, proposed


def review_source(db: Session, model_id: UUID, draft: SourceDraft) -> SourcePreview | SourceReceipt:
    query = select(m.FinancialModel).where(m.FinancialModel.id == model_id)
    if isinstance(draft, SourceApproval):
        query = query.with_for_update().execution_options(populate_existing=True)
    model = db.scalar(query)
    if not model or model.model_type != MODEL_TYPE:
        raise DomainError("Source model not found.", 404)
    if model.current_revision_id != draft.base_revision_id:
        raise DomainError("The model has changed. Reopen assumptions.", 409)
    current = db.get_one(m.FinancialModelRevision, draft.base_revision_id)
    if (
        current.model_type != MODEL_TYPE
        or current.model_id != model_id
        or current.methodology_version != "1.0.0"
    ):
        raise DomainError("Unsupported source revision.", 409)
    try:
        preview, edited, calculation = _calculate(db, model, current, draft)
    except (KeyError, ArithmeticError, ValueError) as error:
        raise DomainError("Cannot calculate this source scenario. Check the inputs.") from error
    if not isinstance(draft, SourceApproval):
        return preview
    if not draft.changes or draft.preview_id != preview.preview_id:
        raise DomainError("Review the latest changes and listing price before accepting.", 409)
    revision = m.FinancialModelRevision(
        model_id=model.id,
        model_type=MODEL_TYPE,
        revision_number=current.revision_number + 1,
        base_revision_id=current.id,
        methodology_version=current.methodology_version,
        source_revision_id=f"investor-{preview.preview_id}",
        contract_digest=preview.preview_id,
        actor="LOCAL_USER",
        source=draft.source_url,
        rationale=draft.rationale,
        effective_at=datetime.now(UTC),
    )
    db.add(revision)
    db.flush()
    db.add(
        m.SourceScenarioAssumptions(revision_id=revision.id, inputs=edited.model_dump(mode="json"))
    )
    outputs = asdict(calculation)
    del outputs["scenarios"]
    db.add(
        m.FinancialModelOutput(
            revision_id=revision.id,
            model_currency="USD",
            return_methodology_id=DEFINITION_ID_BY_CODE[PROFILES[edited.profile][1]],
            **outputs,
        )
    )
    db.flush()
    model.current_revision_id = revision.id
    db.flush()
    return SourceReceipt(
        model_id=model.id, revision_id=revision.id, revision_number=revision.revision_number
    )
