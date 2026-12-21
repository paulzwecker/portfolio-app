"""Portfolio earnings reviews from immutable publications and saved model comparisons."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select, tuple_
from sqlalchemy.orm import Session

from portfolio_api.booking_replay import BookingReplay, booking_replay
from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import (
    AgentModelRevisionProposal,
    Company,
    DcfScenarioAssumptions,
    DcfYearAssumption,
    EarningsExpectationCapture,
    ExpectationReviewDecision,
    FinancialModel,
    FinancialModelRevision,
    HoldingPosition,
    HoldingSnapshot,
    Listing,
    ModelReviewTurn,
    Portfolio,
    ResearchEvidence,
    ResearchRevision,
    Security,
    SourceDocument,
)
from portfolio_api.domain.services import DomainError
from portfolio_api.earnings_release_source import BASELINE_SOURCES, ISSUERS, RESULT_ISSUERS

DOCUMENT_TYPES = ("10-K", "10-Q", "20-F", "ANNUAL_REPORT", "EARNINGS_RELEASE")
HURDLE = Decimal("0.15")


class RetainedAssumptions(s.Contract):
    version: int
    revision_id: UUID
    recorded_at: datetime
    reasoning: str
    next_check: str


class Review(s.Contract):
    retention: RetainedAssumptions | None = None
    assessment_id: UUID | None = None
    reviewed_revision_id: UUID | None = None
    current_revision_id: UUID | None = None
    historical_booking_review: bool = False
    listing_id: UUID
    company_id: UUID | None
    listing: str
    company: str
    release_check_available: bool = False
    assumption_review_available: bool = False
    revision_number: int | None
    title: str
    model_id: UUID | None = None
    reopen_trigger: str | None = None
    reopen_on: date | None = None
    return_label: str | None = None
    url: str | None = None
    period: str | None = None
    published_at: date | None = None
    outcome: str = "Awaiting assessment"
    rationale: str | None = None
    passage: str | None = None
    comparison: str | None = None
    proposal_id: UUID | None = None
    decision_note: str | None = None
    reviewed_at: datetime | None = None
    irr_before: Decimal | None = None
    irr_after: Decimal | None = None
    impact_bps: Decimal | None = None
    crosses_hurdle: bool = False
    price_status: str | None = None
    comparison_price_date: date | None = None


class Inbox(s.Contract):
    booking_replay: BookingReplay | None = None
    portfolio_id: UUID
    snapshot_id: UUID | None
    effective_at: datetime | None
    listing_count: int
    modeled_count: int
    rows: list[Review]


def validate_assessment(
    session: Session, company_id: UUID, review: s.EarningsAssessment, security_id: UUID | None
) -> None:
    row = session.execute(
        select(FinancialModel, Listing, DcfYearAssumption)
        .select_from(FinancialModel)
        .join(Listing, Listing.id == FinancialModel.valuation_listing_id)
        .join(
            DcfScenarioAssumptions,
            DcfScenarioAssumptions.revision_id == FinancialModel.current_revision_id,
        )
        .join(DcfYearAssumption, DcfYearAssumption.scenario_id == DcfScenarioAssumptions.id)
        .where(
            FinancialModel.company_id == company_id,
            Listing.id == review.listing_id,
            FinancialModel.current_revision_id == review.base_revision_id,
            DcfScenarioAssumptions.scenario == "BASE",
            DcfYearAssumption.forecast_year == 1,
        )
    ).one_or_none()
    if row is None or (security_id is not None and row[1].security_id != security_id):
        raise DomainError(
            "Earnings assessment requires the current revision of the held listing's DCF", 409
        )
    if getattr(row[2], review.driver) != review.accepted_base_year_one:
        raise DomainError("Reviewed assumption differs from the accepted base year one", 409)


def add_impact(row: Review, proposal: AgentModelRevisionProposal) -> None:
    row.proposal_id = proposal.id
    row.outcome = proposal.status
    row.decision_note = proposal.decision_note
    row.reviewed_at = proposal.reviewed_at
    row.rationale = proposal.rationale
    row.model_id = proposal.model_id
    row.return_label = (
        "Shareholder IRR" if proposal.model_type == "OWNER_CASH_FLOW_10Y" else "Enterprise IRR"
    )
    if not proposal.preview_data:
        return
    preview = s.ModelRevisionProposalPreviewRead.model_validate(proposal.preview_data)
    old, new = preview.current_outputs or {}, preview.proposed_outputs or {}
    row.price_status = str(new.get("price_status") or "Unavailable")
    if (
        preview.status != "READY"
        or row.price_status != "FRESH"
        or old.get("price_status") != "FRESH"
        or not old.get("price_observation_id")
        or old.get("price_observation_id") != new.get("price_observation_id")
    ):
        return
    before, after = old.get("expected_cash_flow_irr"), new.get("expected_cash_flow_irr")
    if before is None or after is None:
        return
    effective_at = new.get("price_effective_at")
    if isinstance(effective_at, str) and effective_at == old.get("price_effective_at"):
        row.comparison_price_date = datetime.fromisoformat(effective_at).date()
    row.irr_before, row.irr_after = Decimal(str(before)), Decimal(str(after))
    row.impact_bps = (row.irr_after - row.irr_before) * 10000
    row.crosses_hurdle = (row.irr_before >= HURDLE) != (row.irr_after >= HURDLE)


def _include_retentions(session: Session, inbox: Inbox) -> None:
    """A subsequent question or calendar link does not revoke the decision."""
    ids = {row.assessment_id for row in inbox.rows if row.assessment_id}
    if not ids:
        return
    turn = ModelReviewTurn
    latest = (
        select(turn.assessment_id, func.max(turn.version))
        .where(
            turn.portfolio_id == inbox.portfolio_id,
            turn.assessment_id.in_(ids),
            turn.record["action"].as_string().not_in(("ask", "link_year")),
        )
        .group_by(turn.assessment_id)
    )
    decisions = {
        record.assessment_id: record
        for record in session.scalars(
            select(turn).where(
                turn.portfolio_id == inbox.portfolio_id,
                tuple_(turn.assessment_id, turn.version).in_(latest),
                turn.record["action"].as_string() == "retain",
            )
        )
    }
    for row in inbox.rows:
        saved = decisions.get(row.assessment_id) if row.assessment_id else None
        if not saved or saved.revision_id != row.current_revision_id:
            continue
        if (
            row.historical_booking_review
            and inbox.booking_replay
            and inbox.booking_replay.state in {"MISSING", "CORRECTION"}
        ):
            continue
        note = saved.record.get("note")
        if isinstance(note, dict):
            row.retention = RetainedAssumptions.model_validate(
                {
                    "version": saved.version,
                    "revision_id": saved.revision_id,
                    "recorded_at": saved.record["created_at"],
                    "reasoning": note["reasoning"],
                    "next_check": note["next_check"],
                }
            )


def earnings_inbox(
    session: Session,
    portfolio_id: UUID,
    *,
    include_model_decisions: bool = True,
    assessment_only: bool = False,
) -> Inbox:
    if session.get(Portfolio, portfolio_id) is None:
        raise DomainError("Portfolio not found", 404)
    snapshot = session.scalar(
        select(HoldingSnapshot)
        .where(
            HoldingSnapshot.portfolio_id == portfolio_id, HoldingSnapshot.completeness == "COMPLETE"
        )
        .order_by(HoldingSnapshot.effective_at.desc(), HoldingSnapshot.id)
        .limit(1)
    )
    inbox = Inbox(
        portfolio_id=portfolio_id,
        snapshot_id=snapshot.id if snapshot else None,
        effective_at=snapshot.effective_at if snapshot else None,
        listing_count=0,
        modeled_count=0,
        rows=[],
    )
    if snapshot is None:
        return inbox
    # The legacy DCF publisher keeps its strict scope. The investor inbox also recognizes
    # owner cash flow and other accepted methods while counting each positive listing once.
    is_dcf = FinancialModel.model_type == "UFCF_DCF_10Y_FADE"
    candidates = select(FinancialModel.current_revision_id).where(
        FinancialModel.valuation_listing_id == Listing.id,
        FinancialModel.current_revision_id.is_not(None),
    )
    if not include_model_decisions:
        candidates = candidates.where(is_dcf)
    chosen = (
        candidates.order_by(is_dcf.desc(), FinancialModel.created_at, FinancialModel.id)
        .limit(1)
        .correlate(Listing)
        .scalar_subquery()
    )
    holdings = session.execute(
        select(Listing, Company, FinancialModelRevision)
        .select_from(HoldingPosition)
        .join(Listing, Listing.id == HoldingPosition.listing_id)
        .join(Security, Security.id == Listing.security_id)
        .outerjoin(Company, Company.id == Security.company_id)
        .outerjoin(FinancialModelRevision, FinancialModelRevision.id == chosen)
        .where(HoldingPosition.snapshot_id == snapshot.id, HoldingPosition.quantity > 0)
    ).all()
    inbox.listing_count = len(holdings)
    companies = {company.id for _, company, _ in holdings if company is not None}
    documents = session.scalars(
        select(SourceDocument)
        .where(
            SourceDocument.company_id.in_(companies),
            SourceDocument.document_type.in_(DOCUMENT_TYPES),
            SourceDocument.data_quality == "PASS",
        )
        .order_by(SourceDocument.recorded_at, SourceDocument.id)
    ).all()
    if include_model_decisions or assessment_only:
        inbox.booking_replay = booking_replay(session, documents)
    research = session.execute(
        select(ResearchRevision, ResearchEvidence)
        .join(ResearchEvidence, ResearchEvidence.revision_id == ResearchRevision.id)
        .where(
            ResearchRevision.company_id.in_(companies),
            ResearchRevision.status == "PUBLISHED",
            ResearchEvidence.source_url == ResearchRevision.source_reference,
        )
        .order_by(ResearchRevision.revision_number.desc(), ResearchEvidence.id)
    ).all()
    decision_ids = (
        [r.id for r, _ in research if r.source_id == "holding-earnings-review"]
        if include_model_decisions
        else []
    )
    # A held listing may have several independent methods. Bind each receipt through its
    # actual capture; matching the company or source URL alone would misattribute a review.
    decisions = (
        {
            record.id: (record, model.valuation_listing_id, rev.revision_number)
            for record, model, rev in session.execute(
                select(ExpectationReviewDecision, FinancialModel, FinancialModelRevision)
                .select_from(ExpectationReviewDecision)
                .join(
                    EarningsExpectationCapture,
                    EarningsExpectationCapture.id == ExpectationReviewDecision.capture_id,
                )
                .join(FinancialModel, FinancialModel.id == EarningsExpectationCapture.model_id)
                .join(
                    FinancialModelRevision,
                    FinancialModelRevision.id == EarningsExpectationCapture.revision_id,
                )
                .where(ExpectationReviewDecision.id.in_(decision_ids))
            )
        }
        if decision_ids
        else {}
    )
    linked_proposals = [r.proposal_id for r, _, _ in decisions.values() if r.proposal_id]
    proposals = (
        []
        if assessment_only
        else session.scalars(
            select(AgentModelRevisionProposal).where(
                AgentModelRevisionProposal.valuation_listing_id.in_(
                    [listing.id for listing, _, _ in holdings]
                ),
                (AgentModelRevisionProposal.model_type == "UFCF_DCF_10Y_FADE")
                | AgentModelRevisionProposal.id.in_(linked_proposals),
            )
        ).all()
    )
    superseded = set(
        session.scalars(
            select(ResearchRevision.supersedes_revision_id).where(
                ResearchRevision.company_id.in_(companies),
                ResearchRevision.supersedes_revision_id.is_not(None),
            )
        )
    )
    for listing, company, revision in holdings:
        inbox.modeled_count += int(revision is not None)
        base = Review(
            listing_id=listing.id,
            company_id=company.id if company else None,
            listing=f"{listing.venue}:{listing.ticker}",
            company=company.name if company else listing.ticker,
            revision_number=revision.revision_number if revision else None,
            model_id=revision.model_id if revision else None,
            current_revision_id=revision.id if revision else None,
            release_check_available=revision is not None
            and revision.model_type == "UFCF_DCF_10Y_FADE"
            and f"{listing.venue}:{listing.ticker}" in ISSUERS,
            title="No earnings publication recorded",
        )
        if company is None:
            inbox.rows.append(base)
            continue
        publications = {
            doc.canonical_url: base.model_copy(
                update=dict(
                    title=doc.title,
                    url=doc.canonical_url,
                    period=doc.reporting_period
                    or (str(doc.period_end) if doc.period_end else None),
                    published_at=doc.published_at or doc.filed_at,
                )
            )
            for doc in documents
            if doc.company_id == company.id
            and (not doc.security_id or doc.security_id == listing.security_id)
        }
        assessments: dict[UUID, Review] = {}
        for packet, evidence in research:
            if packet.company_id != company.id or (
                packet.security_id and packet.security_id != listing.security_id
            ):
                continue
            assessment = (
                s.EarningsAssessment.model_validate(packet.earnings_review)
                if packet.earnings_review
                else None
            )
            link = decisions.get(packet.id)
            if packet.source_id == "holding-earnings-review" and (
                link is None or link[1] != listing.id
            ):
                continue
            url = packet.source_reference
            if assessment and (assessment.listing_id != listing.id or not evidence.excerpt):
                continue
            if (
                not assessment
                and not link
                and url not in publications
                and "earnings release" not in evidence.source_name.lower()
            ):
                continue
            if packet.id in assessments or packet.id in superseded:
                continue
            pub = publications.setdefault(
                url,
                base.model_copy(
                    update=dict(
                        title=evidence.source_name, url=url, published_at=evidence.published_at
                    )
                ),
            )
            row = pub.model_copy()
            row.passage = evidence.excerpt
            row.rationale = packet.rationale
            if assessment:
                row.assessment_id = packet.id
                row.reviewed_revision_id = assessment.base_revision_id
                # The issuer-results path can supply a published assessment without
                # supporting an on-demand US release scan. Keep those permissions separate.
                row.assumption_review_available = (
                    revision is not None
                    and revision.model_type == "UFCF_DCF_10Y_FADE"
                    and (row.listing in ISSUERS or row.listing in RESULT_ISSUERS)
                    and bool(evidence.excerpt and evidence.excerpt.strip())
                    and url.startswith("https://")
                )
                row.reopen_trigger = packet.uncertainty
                row.historical_booking_review = bool(
                    inbox.booking_replay
                    and inbox.booking_replay.company_id == company.id
                    and assessment.period_end == date(2026, 9, 30)
                    and assessment.driver == "revenue_growth"
                    and url == BASELINE_SOURCES["NASDAQ:BKNG"]
                )
                row.period = assessment.period
                row.outcome = assessment.conclusion
                row.comparison = (
                    f"Base year 1 {assessment.driver.replace('_', ' ')} "
                    f"{assessment.accepted_base_year_one:.2%} · {assessment.comparable_period}"
                )
            if link:
                from portfolio_api.earnings_decisions import DecisionReceipt

                receipt = DecisionReceipt.model_validate(link[0].decision)
                row.model_id = receipt.model_id
                row.revision_number = link[2]
                row.outcome = receipt.outcome
                row.period = receipt.fiscal_period
                row.published_at = date.fromisoformat(str(link[0].comparison["published_at"]))
                row.reviewed_at = receipt.recorded_at
                row.reopen_trigger = receipt.reopen_trigger
                row.reopen_on = receipt.reopen_on
                row.comparison = receipt.metric
                if receipt.field and receipt.accepted_value is not None:
                    amount = (
                        f"{receipt.accepted_value:.2%}"
                        if receipt.unit == "ratio"
                        else f"{receipt.accepted_value.normalize():f} {receipt.unit}"
                    )
                    row.comparison = f"Base year 1 {receipt.field.replace('_', ' ')} · {amount}"
            assessments[packet.id] = row
        detailed = []
        linked: set[UUID] = set()
        for proposal in proposals:
            if proposal.valuation_listing_id != listing.id:
                continue
            ids = {
                e.get("reference_id")
                for e in proposal.supporting_evidence
                if e.get("evidence_type") == "RESEARCH_REVISION"
            }
            matched = [
                (key, row)
                for key, row in assessments.items()
                if str(key) in ids and row.url == proposal.source_reference
            ]
            if not matched and (
                proposal.source_reference not in publications or proposal.id in linked_proposals
            ):
                continue
            row = (
                matched[0][1] if matched else publications[proposal.source_reference]
            ).model_copy()
            linked.update(key for key, _ in matched)
            add_impact(row, proposal)
            detailed.append(row)
        detailed.extend(row for key, row in assessments.items() if key not in linked)
        reviewed_urls = {row.url for row in detailed}
        detailed.extend(row for url, row in publications.items() if url not in reviewed_urls)
        inbox.rows.extend(detailed or [base])
    if include_model_decisions and not assessment_only:
        _include_retentions(session, inbox)
    inbox.rows.sort(
        key=lambda r: (
            r.outcome in {"ACCEPTED", "REJECTED"},
            not r.crosses_hurdle,
            r.impact_bps is None,
            -abs(r.impact_bps or Decimal(0)),
            r.url is None,
            -(r.published_at or date.min).toordinal(),
            r.listing,
            r.title,
            str(r.proposal_id or ""),
        )
    )
    return inbox
