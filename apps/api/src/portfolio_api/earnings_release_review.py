"""Shared manual and scheduled release discovery and reviewer-controlled publication."""

import hashlib
import json
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from portfolio_api import earnings_release_agent as agent
from portfolio_api import earnings_release_source as source
from portfolio_api.domain import models as m
from portfolio_api.domain import queries, services
from portfolio_api.domain import schemas as s
from portfolio_api.earnings_inbox import earnings_inbox
from portfolio_api.earnings_review_packet import bind_assessment
from portfolio_api.holding_earnings_publication import (
    BatchInput,
    BatchResult,
    PublishInput,
    review_batch,
)
from portfolio_api.model_revision_proposals import _inputs_read, submit_model_revision_proposal
from portfolio_api.sec_identity import reviewed_cik
from portfolio_api.settings import Settings


class DraftPreviewRequest(s.Contract):
    snapshot_id: UUID


class ReleaseValues(s.Contract):
    bear: Decimal
    base: Decimal
    bull: Decimal
    weighted: Decimal
    irr: Decimal | None


class SensitivityRequest(DraftPreviewRequest):
    revision_id: UUID
    growth_percent: Decimal = Field(ge=-99, le=1000, decimal_places=6)


class ModelImpact(s.Contract):
    revision_id: UUID
    before: ReleaseValues
    after: ReleaseValues
    currency: str
    price_id: UUID | None
    price_date: datetime | None
    price_status: str
    return_label: str


class ReleaseImpact(ModelImpact):
    accepted: Decimal
    replacement: Decimal


class DraftPreview(BatchResult):
    draft_id: UUID
    impact: ReleaseImpact | None
    uncertainty: str


class Draft(s.Contract):
    amendment: bool = False
    superseded_by: str | None = None
    conclusion: Literal["CHANGE", "RETAIN", "INSUFFICIENT_EVIDENCE"]
    id: UUID
    listing: str
    revision: int
    accession: str
    source_url: str
    assessment: dict[str, object]
    replacement: Decimal | None


class DraftDecision(DraftPreviewRequest):
    digest: str = Field(pattern=r"^[a-f0-9]{64}$")


class CheckResult(s.Contract):
    listing: str
    message: str


def held_model(db: Session, portfolio: UUID, listing_id: UUID) -> s.FinancialModelRead:
    inbox = earnings_inbox(db, portfolio, include_model_decisions=False)
    if not any(
        r.listing_id == listing_id and r.revision_number and r.listing in source.ISSUERS
        for r in inbox.rows
    ):
        raise services.DomainError("Listing is outside the five modeled holdings", 409)
    model = db.scalars(
        select(m.FinancialModel).where(
            m.FinancialModel.valuation_listing_id == listing_id,
            m.FinancialModel.model_type == "UFCF_DCF_10Y_FADE",
        )
    ).one()
    return queries.financial_model(db, model.id)


class _Review(BaseModel):
    period_end: str
    conclusion: Literal["CHANGE", "RETAIN", "INSUFFICIENT_EVIDENCE"]


class _Release(BaseModel):
    earnings_review: _Review
    evidence: list[s.ResearchEvidenceInput]

    @property
    def amendment(self) -> bool:
        return self.evidence[0].note == "8-K/A"


def describe(rows: list[m.EarningsReleaseDraft]) -> list[Draft]:
    # Preserve the original accession. Only a later SEC amendment for the same
    # listing, fiscal period and model basis invalidates the earlier draft.
    releases = [(row, _Release.model_validate(row.assessment)) for row in rows]
    latest: dict[tuple[UUID, UUID, str], str] = {}
    result = []
    for row, release in sorted(
        releases,
        key=lambda pair: (str(pair[1].evidence[0].published_at), pair[0].accession),
        reverse=True,
    ):
        key = (row.listing_id, row.base_revision_id, release.earnings_review.period_end)
        if row.publication_id is None:
            result.append(
                Draft(
                    id=row.id,
                    conclusion=release.earnings_review.conclusion,
                    amendment=release.amendment,
                    superseded_by=latest.get(key),
                    listing=str(row.assessment["listing"]),
                    revision=int(str(row.assessment["revision_number"])),
                    accession=row.accession,
                    source_url=str(row.assessment["source_reference"]),
                    assessment=row.assessment,
                    replacement=row.replacement,
                )
            )
        if release.amendment:
            latest.setdefault(key, row.accession)
    return result


def pending(db: Session, portfolio: UUID) -> list[Draft]:
    inbox = earnings_inbox(db, portfolio, include_model_decisions=False)
    ids = {r.listing_id for r in inbox.rows if r.revision_number and r.listing in source.ISSUERS}
    rows = list(
        db.scalars(
            select(m.EarningsReleaseDraft)
            .join(
                m.FinancialModel,
                m.FinancialModel.current_revision_id == m.EarningsReleaseDraft.base_revision_id,
            )
            .where(
                m.EarningsReleaseDraft.listing_id.in_(ids),
            )
            .order_by(m.EarningsReleaseDraft.accession)
        ).all()
    )
    return describe(rows)


def check_release(
    db: Session, settings: Settings, portfolio: UUID, listing_id: UUID
) -> CheckResult:
    model = held_model(db, portfolio, listing_id)
    listing = f"{model.valuation_listing.venue}:{model.valuation_listing.ticker}"
    if not settings.sec_user_agent:
        raise services.DomainError("SEC contact user agent is missing", 503)
    mappings = db.scalars(
        select(m.CompanyProviderIdentifier).where(
            m.CompanyProviderIdentifier.company_id == model.company_id,
            m.CompanyProviderIdentifier.provider_id == "sec_edgar",
            m.CompanyProviderIdentifier.identifier_type == "SEC_CIK",
        )
    ).all()
    if any(reviewed_cik(mapping) != source.ISSUERS[listing].cik for mapping in mappings):
        raise services.DomainError("Issuer mapping conflicts with reviewed release scope", 409)
    prior = db.scalars(
        select(m.ResearchRevision)
        .where(
            m.ResearchRevision.company_id == model.company_id,
            m.ResearchRevision.status == "PUBLISHED",
            m.ResearchRevision.earnings_review.is_not(None),
        )
        .order_by(m.ResearchRevision.recorded_at.desc())
    ).all()
    reviews = [
        r for r in prior if r.earnings_review and r.earnings_review["listing_id"] == str(listing_id)
    ]
    if not reviews:
        raise services.DomainError("Reviewed launch assessment is missing", 409)
    known = set(
        db.scalars(
            select(m.EarningsReleaseDraft.accession).where(
                m.EarningsReleaseDraft.listing_id == listing_id,
                or_(
                    m.EarningsReleaseDraft.publication_id.is_not(None),
                    m.EarningsReleaseDraft.base_revision_id == model.current_revision_id,
                ),
            )
        )
    )
    filings = source.announcements(
        listing,
        settings.sec_user_agent,
        baseline_reviewed=any(
            r.source_reference == source.BASELINE_SOURCES[listing] for r in reviews
        ),
    )
    year = next(
        y
        for sc in model.current_revision.scenarios
        if sc.scenario == "BASE"
        for y in sc.years
        if y.forecast_year == 1
    )
    assumptions = {
        key: str(getattr(year, key))
        for key in ("revenue_growth", "ebit_margin", "capex_to_revenue")
    }
    # These publications used the verified comparison + reviewer receipt path. The scheduled
    # worker reuses its existing research read access to avoid drafting the same report again.
    reviewed_urls = {r.source_reference for r in reviews}
    reviewed_urls.update(
        db.scalars(
            select(m.ResearchRevision.source_reference).where(
                m.ResearchRevision.company_id == model.company_id,
                m.ResearchRevision.source_id == "holding-earnings-review",
                m.ResearchRevision.stream_key.startswith(f"holding-earnings/{model.id}/"),
                m.ResearchRevision.status == "PUBLISHED",
            )
        )
    )
    for filing in filings:
        if filing.accession in known:
            continue
        url, body = source.release_text(filing, settings.sec_user_agent)
        if url in reviewed_urls:
            continue
        result = agent.assess(
            settings, listing, body, assumptions, reviews[0].rationale, filing.filed
        )
        data = dict(
            listing=listing,
            revision_number=model.current_revision.revision_number,
            contract_type="ResearchRevisionContractV1",
            contract_version="1.2.0",
            author_id="earnings-release-agent",
            source_id="sec_edgar",
            source_reference=url,
            observed_at=datetime.now(UTC).isoformat(),
            rationale=result.rationale,
            uncertainty=result.uncertainty,
            assessments=[
                dict(
                    assessment_type="BUSINESS_OUTLOOK",
                    status="AVAILABLE",
                    narrative=result.rationale,
                )
            ],
            evidence=[
                dict(
                    source_name=listing + " earnings release",
                    source_url=url,
                    external_identifier=filing.accession,
                    published_at=str(filing.filed),
                    excerpt=result.passage,
                    note="8-K/A" if filing.amendment else "8-K",
                )
            ],
            earnings_review=dict(
                period=result.period,
                period_end=str(result.period_end),
                driver=result.driver,
                conclusion=result.conclusion,
                comparable_period=result.comparable_period,
                accepted_base_year_one=assumptions[result.driver],
            ),
        )
        bind_assessment(model, data)
        if result.replacement is not None:
            s.DcfYearAssumptionInput.model_validate(
                {
                    **year.model_dump(exclude={"id", "scenario_id"}),
                    result.driver: result.replacement,
                }
            )
        services.portfolio(db, portfolio, lock=True)
        current = db.scalar(
            select(m.FinancialModel.current_revision_id)
            .where(m.FinancialModel.id == model.id)
            .with_for_update()
        )
        if (
            current != model.current_revision_id
            or held_model(db, portfolio, listing_id).id != model.id
        ):
            raise services.DomainError("Holding or accepted revision changed. Check again.", 409)
        if (
            db.scalar(
                select(m.EarningsReleaseDraft.id).where(
                    m.EarningsReleaseDraft.listing_id == listing_id,
                    m.EarningsReleaseDraft.accession == filing.accession,
                    or_(
                        m.EarningsReleaseDraft.publication_id.is_not(None),
                        m.EarningsReleaseDraft.base_revision_id == current,
                    ),
                )
            )
            is None
        ):
            db.add(
                m.EarningsReleaseDraft(
                    listing_id=listing_id,
                    base_revision_id=current,
                    accession=filing.accession,
                    assessment=data,
                    replacement=result.replacement,
                )
            )
            db.flush()
        return CheckResult(
            listing=listing,
            message="Correction ready for review" if filing.amendment else "Release draft ready",
        )
    return CheckResult(listing=listing, message="No unreviewed release found")


def proposed_inputs(
    model: s.FinancialModelRead, driver: str, replacement: Decimal
) -> s.DcfCalculationInput:
    inputs = _inputs_read(model)
    assert isinstance(inputs, s.DcfCalculationInput)
    year = next(
        y
        for sc in inputs.scenarios
        if sc.scenario == "BASE"
        for y in sc.years
        if y.forecast_year == 1
    )
    setattr(year, driver, replacement)
    return s.DcfCalculationInput.model_validate(inputs.model_dump())


def impact(
    db: Session, model: s.FinancialModelRead, driver: str, replacement: Decimal
) -> ReleaseImpact:
    current = _inputs_read(model)
    assert isinstance(current, s.DcfCalculationInput)
    comparison = compare_inputs(db, model, proposed_inputs(model, driver, replacement))
    return ReleaseImpact(
        **comparison.model_dump(),
        replacement=replacement,
        accepted=next(
            getattr(y, driver)
            for sc in current.scenarios
            if sc.scenario == "BASE"
            for y in sc.years
            if y.forecast_year == 1
        ),
    )


def compare_inputs(
    db: Session, model: s.FinancialModelRead, proposed: s.DcfCalculationInput
) -> ModelImpact:
    # Resolve the market observation once for both sides, as in proposal review.
    entity = db.get_one(m.FinancialModel, model.id)
    price, _ = services._latest_model_market_price(db, entity)

    def calculate(inputs: s.DcfCalculationInput) -> s.FinancialModelCalculationOutputsRead:
        return services.preview_financial_model_revision_calculation(
            db,
            model.id,
            s.FinancialModelRevisionCalculationPreviewCreate(
                **inputs.model_dump(), base_revision_id=model.current_revision_id
            ),
            market_price=price,
        ).outputs

    current = _inputs_read(model)
    assert isinstance(current, s.DcfCalculationInput)
    old = calculate(current)
    new = calculate(proposed) if current != proposed else old
    comparable = (
        old.price_status == new.price_status == "FRESH"
        and old.price_observation_id is not None
        and old.price_observation_id == new.price_observation_id
        and old.return_methodology.id == new.return_methodology.id
        and old.expected_cash_flow_irr is not None
        and new.expected_cash_flow_irr is not None
    )

    def values(out: s.FinancialModelCalculationOutputsRead) -> ReleaseValues:
        return ReleaseValues(
            bear=out.bear_fv,
            base=out.base_fv,
            bull=out.bull_fv,
            weighted=out.weighted_fv,
            irr=out.expected_cash_flow_irr if comparable else None,
        )

    return ModelImpact(
        revision_id=model.current_revision_id,
        before=values(old),
        after=values(new),
        currency=model.model_currency,
        price_id=old.price_observation_id,
        price_date=old.price_effective_at,
        price_status=old.price_status,
        return_label=old.return_methodology.title,
    )


def sensitivity(
    db: Session, portfolio: UUID, listing_id: UUID, value: SensitivityRequest
) -> ReleaseImpact:
    # Investor-entered what-if only. No path to submission or publication.
    inbox = earnings_inbox(db, portfolio, include_model_decisions=False)
    if inbox.snapshot_id != value.snapshot_id or not any(
        r.listing_id == listing_id
        and r.current_revision_id == value.revision_id
        and r.listing in source.ISSUERS
        for r in inbox.rows
    ):
        raise services.DomainError("Holdings or model changed. Refresh the inbox.", 409)
    revision = db.get_one(m.FinancialModelRevision, value.revision_id)
    model = queries.financial_model(db, revision.model_id)
    if model.current_revision_id != value.revision_id:
        raise services.DomainError("Model changed. Refresh the inbox.", 409)
    return impact(db, model, "revenue_growth", value.growth_percent / 100)


def _preview_draft(
    db: Session, portfolio: UUID, draft_id: UUID, snapshot: UUID
) -> tuple[DraftPreview, str]:
    draft = db.get(m.EarningsReleaseDraft, draft_id)
    if draft is None:
        raise services.DomainError("Draft not found", 404)
    model = held_model(db, portfolio, draft.listing_id)
    if draft.publication_id or model.current_revision_id != draft.base_revision_id:
        raise services.DomainError("Release or model changed. Refresh the inbox.", 409)
    siblings = list(
        db.scalars(
            select(m.EarningsReleaseDraft).where(
                m.EarningsReleaseDraft.listing_id == draft.listing_id,
                m.EarningsReleaseDraft.base_revision_id == draft.base_revision_id,
            )
        )
    )
    if any(row.id == draft.id and row.superseded_by for row in describe(siblings)):
        raise services.DomainError("A correction superseded this release.", 409)
    batch = review_batch(
        db, portfolio, BatchInput(snapshot_id=snapshot, assessments=[draft.assessment])
    )
    item = batch.items[0]
    if (item.conclusion == "CHANGE") != (draft.replacement is not None):
        raise services.DomainError("Release assessment and replacement disagree.", 409)
    change = (
        impact(db, model, item.driver, draft.replacement) if draft.replacement is not None else None
    )
    material = [
        batch.digest,
        str(draft.id),
        str(draft.base_revision_id),
        change.model_dump(mode="json") if change else None,
    ]
    digest = hashlib.sha256(json.dumps(material, sort_keys=True).encode()).hexdigest()
    return DraftPreview(
        draft_id=draft.id,
        digest=digest,
        items=batch.items,
        revision_ids=[],
        impact=change,
        uncertainty=str(draft.assessment["uncertainty"]),
    ), batch.digest


def preview_draft(db: Session, portfolio: UUID, draft_id: UUID, snapshot: UUID) -> DraftPreview:
    return _preview_draft(db, portfolio, draft_id, snapshot)[0]


def publish_draft(
    db: Session, portfolio: UUID, draft_id: UUID, snapshot: UUID, digest: str
) -> UUID:
    services.portfolio(db, portfolio, lock=True)
    draft = db.scalar(
        select(m.EarningsReleaseDraft)
        .where(m.EarningsReleaseDraft.id == draft_id)
        .with_for_update()
    )
    if draft is None:
        raise services.DomainError("Draft not found", 404)
    model = held_model(db, portfolio, draft.listing_id)
    if draft.publication_id:
        return draft.publication_id
    if model.current_revision_id != draft.base_revision_id:
        raise services.DomainError("Accepted model changed. Check for releases again.", 409)
    db.scalar(select(m.FinancialModel.id).where(m.FinancialModel.id == model.id).with_for_update())
    preview, packet_digest = _preview_draft(db, portfolio, draft_id, snapshot)
    if preview.digest != digest:
        raise services.DomainError("Draft or valuation changed. Preview again.", 409)
    receipt = review_batch(
        db,
        portfolio,
        PublishInput(snapshot_id=snapshot, assessments=[draft.assessment], digest=packet_digest),
    )
    draft.publication_id = receipt.revision_ids[0]
    if draft.replacement is not None:
        inputs = proposed_inputs(model, receipt.items[0].driver, draft.replacement)
        proposal = s.FinancialModelRevisionProposalV1.model_validate(
            dict(
                contract_type="FinancialModelRevisionProposalV1",
                contract_version="1.0.0",
                external_revision_id=str(draft.id),
                model_id=model.id,
                company_id=model.company_id,
                valuation_listing_id=draft.listing_id,
                model_currency=model.model_currency,
                base_revision_id=draft.base_revision_id,
                base_revision_number=model.current_revision.revision_number,
                methodology_version=model.current_revision.methodology_version,
                authored_at=draft.assessment["observed_at"],
                effective_at=draft.assessment["observed_at"],
                source_reference=draft.assessment["source_reference"],
                rationale=draft.assessment["rationale"],
                supporting_evidence=[
                    dict(
                        evidence_type="RESEARCH_REVISION",
                        relationship="SUPPORTS",
                        reference_id=draft.publication_id,
                        note="Reviewed earnings exhibit",
                    )
                ],
                method=dict(methodology=model.model_type, inputs=inputs.model_dump(mode="json")),
            )
        )
        draft.proposal_id = submit_model_revision_proposal(
            db, proposal, producer_id="earnings-release-agent"
        ).proposal.id
    db.flush()
    return draft.publication_id
