"""Record a sourced earnings decision and optionally submit a one-field model proposal."""

from __future__ import annotations

import hashlib
import json
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import Field, ValidationError, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api import earnings_comparison as comparisons
from portfolio_api import earnings_expectations as expectations
from portfolio_api.domain import models as m
from portfolio_api.domain import queries, services
from portfolio_api.domain import schemas as s
from portfolio_api.holding_earnings_publication import require_current_holding
from portfolio_api.model_revision_proposals import _inputs_read, submit_model_revision_proposal
from portfolio_api.research_forecasts import publish_research_revision

Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]


class ComparisonSelection(s.Contract):
    actual_id: UUID
    expectation_id: UUID | None = None


class DecisionInput(s.Contract):
    comparison: ComparisonSelection
    comparison_digest: Digest
    outcome: Literal["KEEP", "REVISE", "WAIT"]
    rationale: Annotated[str, Field(min_length=1, max_length=4000)]
    reopen_trigger: Annotated[str, Field(min_length=1, max_length=1000)]
    reopen_on: date | None = None
    missing_evidence: Annotated[str, Field(min_length=1, max_length=1000)] | None = None
    replacement: s.ModelNumber | None = None
    previous_decision_id: UUID | None = None

    @model_validator(mode="after")
    def relevant_decision_fields(self) -> Self:
        if (self.outcome == "REVISE") != (self.replacement is not None):
            raise ValueError("Only a revision draft requires a replacement assumption")
        if self.outcome == "WAIT" and not self.missing_evidence:
            raise ValueError("Record the missing evidence needed to end the wait")
        return self


class DecisionReceipt(s.Contract):
    id: UUID
    capture_id: UUID
    company_id: UUID
    listing_id: UUID
    model_id: UUID
    revision_id: UUID
    actual_id: UUID
    expectation_id: UUID | None
    comparison_digest: Digest
    event_key: str
    decision_key: Digest
    metric: str
    fiscal_period: str
    period_end: date
    field: str | None
    accepted_value: s.FixedDecimal | None
    unit: str | None
    outcome: Literal["KEEP", "REVISE", "WAIT"]
    rationale: str
    reopen_trigger: str
    reopen_on: date | None
    missing_evidence: str | None
    replacement: s.FixedDecimal | None
    previous_decision_id: UUID | None
    source_url: str
    recorded_at: datetime
    proposal_id: UUID | None


def _digest(value: object) -> str:
    return hashlib.sha256(
        json.dumps(value, separators=(",", ":"), sort_keys=True).encode()
    ).hexdigest()


def list_decisions(db: Session, company_id: UUID, capture_id: UUID) -> list[DecisionReceipt]:
    capture = expectations.load_capture(db, capture_id)
    if capture.company_id != company_id:
        raise services.DomainError("Capture unavailable for this company", 404)
    items = db.scalars(
        select(m.ExpectationReviewDecision)
        .join(m.ResearchRevision, m.ResearchRevision.id == m.ExpectationReviewDecision.id)
        .join(
            m.EarningsExpectationCapture,
            m.EarningsExpectationCapture.id == m.ExpectationReviewDecision.capture_id,
        )
        .join(m.FinancialModel, m.FinancialModel.id == m.EarningsExpectationCapture.model_id)
        .where(
            m.FinancialModel.company_id == company_id,
            m.FinancialModel.valuation_listing_id == capture.listing_id,
            m.EarningsExpectationCapture.model_id == capture.model_id,
            m.EarningsExpectationCapture.reporting_period_end == capture.reporting_period_end,
        )
        .order_by(m.ResearchRevision.recorded_at.desc(), m.ResearchRevision.revision_number.desc())
    )
    return [DecisionReceipt.model_validate(item.decision) for item in items]


def _proposed_inputs(
    inputs: s.DcfCalculationInput | s.OwnerCashFlowInput | s.ResidualIncomeInput,
    field: str,
    accepted_value: Decimal,
    replacement: Decimal,
) -> s.DcfCalculationInput | s.OwnerCashFlowInput:
    if isinstance(inputs, s.DcfCalculationInput):
        allowed = {"revenue_growth", "ebit_margin", "capex_to_revenue"}
    elif isinstance(inputs, s.OwnerCashFlowInput):
        allowed = {"revenue_growth", "owner_cash_flow_margin", "diluted_shares"}
    else:
        raise services.DomainError("This model has no supported earnings input binding", 422)
    if field not in allowed or accepted_value == replacement:
        raise services.DomainError("Choose a changed, supported base scenario assumption", 422)
    payload = inputs.model_dump(mode="json")
    base = next(sc for sc in payload["scenarios"] if sc["scenario"] == "BASE")
    year = next(y for y in base["years"] if y["forecast_year"] == 1)
    if year.get(field) is None or Decimal(year[field]) != accepted_value:
        raise services.DomainError("The captured field differs from the accepted model input", 409)
    year[field] = str(replacement)
    try:
        return type(inputs).model_validate(payload)
    except ValidationError as exc:
        raise services.DomainError("Replacement is outside this method’s input range", 422) from exc


def record_decision(
    db: Session,
    company_id: UUID,
    capture_id: UUID,
    value: DecisionInput,
    reviewer_id: str,
    *,
    held_reviewer_only: bool = False,
) -> DecisionReceipt:
    capture = expectations.load_capture(db, capture_id)
    if capture.company_id != company_id:
        raise services.DomainError("Capture unavailable for this company", 404)
    request_digest = _digest([str(capture_id), reviewer_id, value.model_dump(mode="json")])
    replay = select(m.ExpectationReviewDecision).where(
        m.ExpectationReviewDecision.request_digest == request_digest
    )
    if held_reviewer_only:
        prior = db.scalar(replay)
        if prior is not None:
            return DecisionReceipt.model_validate(prior.decision)
        require_current_holding(db, capture.listing_id)
    # Serialize a model's decisions before the research publication locks its issuer, in the
    # same order as existing portfolio earnings publication.
    model = db.scalar(
        select(m.FinancialModel)
        .where(m.FinancialModel.id == capture.model_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    prior = db.scalar(replay)
    if prior is not None:
        return DecisionReceipt.model_validate(prior.decision)
    if model is None or (
        model.company_id,
        model.valuation_listing_id,
        model.current_revision_id,
    ) != (company_id, capture.listing_id, capture.revision_id):
        raise services.DomainError(
            "Accepted model or listing changed since expectations were captured", 409
        )
    row = comparisons.get_comparison(
        db, model.id, capture_id, value.comparison.actual_id, value.comparison.expectation_id
    )
    if row.comparison_digest != value.comparison_digest:
        raise services.DomainError(
            "This comparison changed. Review the source evidence again.", 409
        )
    item = row.actual
    field = row.field
    assumption = next((a for a in capture.assumptions if a.field == field), None)
    now = m.now()
    if value.reopen_on and value.reopen_on < now.date():
        raise services.DomainError("Choose a review date today or later", 422)
    prepared_inputs = None
    if value.replacement is not None:
        if row.status != "MATCHED" or not field or assumption is None or assumption.value is None:
            raise services.DomainError(
                "Revision requires comparable evidence tied to a modeled input", 422
            )
        if model.model_type == m.FinancialModelType.UFCF_DCF_10Y_FADE:
            native = _inputs_read(queries.financial_model(db, model.id))
        elif model.model_type == m.FinancialModelType.OWNER_CASH_FLOW_10Y:
            native = _inputs_read(queries.extended_financial_model(db, model.id))
        else:
            raise services.DomainError("This method does not support an earnings proposal", 422)
        prepared_inputs = _proposed_inputs(native, field, assumption.value, value.replacement)
    # Each issuer event has a decision history per metric/period and model. A second capture,
    # source mirror or alternative comparator cannot open an independent decision stream.
    stream = f"holding-earnings/{model.id}/{row.decision_key}"
    previous = db.scalar(
        select(m.ResearchRevision)
        .where(m.ResearchRevision.company_id == company_id, m.ResearchRevision.stream_key == stream)
        .order_by(m.ResearchRevision.revision_number.desc())
        .limit(1)
    )
    if (previous.id if previous else None) != value.previous_decision_id:
        raise services.DomainError(
            "The event has another decision. Review it before recording a follow-up.", 409
        )
    if previous is not None:
        link = db.get(m.ExpectationReviewDecision, previous.id)
        pending = (
            db.get(m.AgentModelRevisionProposal, link.proposal_id)
            if link and link.proposal_id
            else None
        )
        if pending and pending.status not in {"ACCEPTED", "REJECTED"}:
            raise services.DomainError(
                "Resolve the open model proposal before revisiting this decision", 409
            )
    listing = db.get(m.Listing, capture.listing_id)
    if listing is None:
        raise services.DomainError("Valuation listing unavailable", 409)
    evidence = [
        s.ResearchEvidenceInput.model_validate(
            dict(
                source_name=e.publisher,
                source_url=e.source_url,
                published_at=e.as_of,
                external_identifier=str(e.id),
                note=e.locator,
            )
        )
        for e in (row.actual, row.expectation)
        if e is not None
    ]
    packet = s.ResearchRevisionPublishContract.model_validate(
        dict(
            contract_type="ResearchRevisionContractV1",
            contract_version="1.2.0",
            company_id=company_id,
            security_id=listing.security_id,
            stream_key=stream,
            external_revision_id=request_digest,
            supersedes_revision_id=value.previous_decision_id,
            author_id=reviewer_id,
            source_id="holding-earnings-review",
            source_reference=row.event_source_url,
            observed_at=now,
            rationale=value.rationale,
            uncertainty=value.missing_evidence,
            assessments=[{"assessment_type": "BUSINESS_OUTLOOK", "narrative": value.rationale}],
            evidence=evidence,
        )
    )
    research, _ = publish_research_revision(db, packet, holding_decision=True)
    proposal_id = None
    if prepared_inputs is not None:
        base = db.get(m.FinancialModelRevision, capture.revision_id)
        if base is None:
            raise services.DomainError("Accepted revision unavailable", 409)
        proposal = s.FinancialModelRevisionProposalV1.model_validate(
            dict(
                contract_type="FinancialModelRevisionProposalV1",
                contract_version="1.0.0",
                external_revision_id=str(research.id),
                model_id=model.id,
                company_id=company_id,
                valuation_listing_id=capture.listing_id,
                model_currency=model.model_currency,
                base_revision_id=base.id,
                base_revision_number=base.revision_number,
                methodology_version=base.methodology_version,
                authored_at=now,
                effective_at=now,
                source_reference=row.event_source_url,
                rationale=value.rationale,
                supporting_evidence=[
                    dict(
                        evidence_type="RESEARCH_REVISION",
                        reference_id=research.id,
                        relationship="SUPPORTS",
                    )
                ],
                method=dict(
                    methodology=model.model_type, inputs=prepared_inputs.model_dump(mode="json")
                ),
            )
        )
        proposal_id = submit_model_revision_proposal(
            db, proposal, producer_id=reviewer_id
        ).proposal.id
    receipt = DecisionReceipt(
        id=research.id,
        company_id=company_id,
        listing_id=capture.listing_id,
        capture_id=capture_id,
        model_id=model.id,
        revision_id=capture.revision_id,
        event_key=row.event_key,
        decision_key=row.decision_key,
        actual_id=item.id,
        expectation_id=row.expectation.id if row.expectation else None,
        metric=item.metric,
        fiscal_period=item.fiscal_period,
        period_end=item.period_end,
        field=field,
        accepted_value=assumption.value if assumption else None,
        unit=assumption.unit if assumption else None,
        source_url=row.event_source_url,
        recorded_at=research.recorded_at,
        proposal_id=proposal_id,
        **value.model_dump(exclude={"comparison"}),
    )
    db.add(
        m.ExpectationReviewDecision(
            id=research.id,
            capture_id=capture_id,
            proposal_id=proposal_id,
            request_digest=request_digest,
            decision=receipt.model_dump(mode="json"),
            comparison=row.model_dump(mode="json"),
        )
    )
    db.flush()
    return receipt
