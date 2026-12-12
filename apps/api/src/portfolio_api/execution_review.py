"""Canonical inputs, eligibility and display data for portfolio execution reviews."""

import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from portfolio_api.domain import queries as q
from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import (
    AgentModelRevisionProposal,
    Company,
    ConsensusEstimateObservation,
    EarningsReleaseDraft,
    ExecutionChallenge,
    ExecutionPace,
    FinancialModel,
    FxObservation,
    HoldingPosition,
    InvestmentThesisClaim,
    InvestmentThesisEvidence,
    InvestmentThesisRevision,
    Listing,
    MarketDataBatch,
    ModelReviewTurn,
    PortfolioActivityCapture,
    PortfolioActivityExport,
    PortfolioLedgerPublication,
    PortfolioTransactionCorrection,
    PriceObservation,
    PriceRegimeSnapshot,
    ResearchRevision,
    RiskAssessmentFinding,
    RiskAssessmentRevision,
    ScoreAssessment,
    Security,
)
from portfolio_api.domain.services import DomainError
from portfolio_api.execution_challenge_thesis import CHALLENGE_SOURCE, THESIS_STREAM
from portfolio_api.execution_pace import METHODOLOGY_VERSION, preview_portfolio_execution_pace
from portfolio_api.holdings_close_dates import latest_closed_weekday
from portfolio_api.holdings_close_history import CloseQuotes, paired_close_quotes

POLICY_VERSION = "execution-review-v1"
PUBLIC_EQUITIES = ("COMMON_STOCK", "ADR", "PREFERRED")
PACE = ExecutionPace
_ADDITIONS = (
    PACE.WAIT_LIMIT,
    PACE.SLOW_LIMIT,
    PACE.SMALL_LADDER,
    PACE.LADDER,
    PACE.NORMAL_BUILD,
    PACE.BUILD,
    PACE.ACCELERATE,
)
_TRIMS = (PACE.HOLD, PACE.PATIENT_TRIM, PACE.NORMAL_TRIM, PACE.TRIM_FASTER)
_EXITS = (PACE.HOLD, PACE.PATIENT_EXIT, PACE.NORMAL_EXIT, PACE.TRIM_FASTER)
_HIGH = frozenset((PACE.ACCELERATE, PACE.TRIM_FASTER, PACE.NORMAL_EXIT))
_WAIT = frozenset((PACE.HOLD, PACE.WAIT_LIMIT, PACE.SLOW_LIMIT))
_SCORE_LABELS = {
    "DURABILITY_10Y": "10-year durability",
    "COMPOUNDER_QUALITY": "Compounder quality",
    "EXECUTION": "Business execution",
    "RISK": "Structural risk",
}

type ReviewUrgency = Literal["HIGH", "STANDARD", "WATCH"]
type ReviewTrigger = Literal["MANUAL", "INPUT_CHANGE"]
type ReviewStatus = Literal["QUEUED", "RUNNING", "COMPLETE", "FAILED", "SUPERSEDED"]


class ExecutionEvidence(s.Contract):
    key: str
    label: str
    detail: str
    recorded_at: datetime | None = None
    record_id: UUID | None = None


class ExecutionAgentChoice(s.Contract):
    company_id: UUID
    pace: ExecutionPace
    rationale: str = Field(min_length=8, max_length=420)
    next_check: str = Field(min_length=5, max_length=200)
    evidence_keys: list[str] = Field(min_length=1, max_length=6)


class ExecutionAgentBatch(s.Contract):
    recommendations: list[ExecutionAgentChoice]


class ExecutionReviewRow(s.Contract):
    company_id: UUID
    company_name: str
    ticker: str
    listing_id: UUID
    current_weight: s.FixedDecimal | None
    target_weight: s.FixedDecimal | None
    gap: s.FixedDecimal | None
    baseline_pace: ExecutionPace | None = None
    baseline_reason: str
    allowed_paces: list[ExecutionPace] = Field(default_factory=list)
    inputs: s.ExecutionPaceInputSnapshot | None = None
    evidence: list[ExecutionEvidence] = Field(default_factory=list)
    recommendation: ExecutionAgentChoice | None = None
    urgency: ReviewUrgency | None = None


class ExecutionReviewResult(s.Contract):
    market_session: date
    holdings_snapshot_id: UUID | None
    target_revision_id: UUID | None
    policy_version: str
    calculator_version: str
    provider_model: str | None = None
    source_fingerprint: str
    blocker: str | None
    rows: list[ExecutionReviewRow]
    priority_company_ids: list[UUID] = Field(default_factory=list)


class ExecutionReviewRunRead(s.Contract):
    id: UUID
    trigger: ReviewTrigger
    status: ReviewStatus
    requested_at: datetime
    completed_at: datetime | None
    failure_code: str | None


class ExecutionReviewRead(s.Contract):
    portfolio_id: UUID
    enabled: bool
    state: Literal["NOT_RUN", "QUEUED", "RUNNING", "CURRENT", "OUTDATED", "FAILED", "HISTORICAL"]
    expected_session: date
    current: ExecutionReviewRunRead | None
    result: ExecutionReviewResult | None
    history: list[ExecutionReviewRunRead]


@dataclass(frozen=True)
class ReviewBasis:
    market_session: date
    snapshot_id: UUID | None
    target_id: UUID | None
    close: CloseQuotes | None
    fingerprint: str
    thesis_revision_ids: tuple[UUID, ...] = ()


def _fingerprint(value: object) -> str:
    normalized = json.dumps(value, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _execution_thesis_revisions(
    db: Session, company_ids: set[UUID], at: datetime
) -> tuple[UUID, ...]:
    revision = InvestmentThesisRevision
    # A withdrawal or security-scoped revision can supersede the company stream.
    # Choose the canonical head before filtering for an eligible accepted finding.
    heads = (
        select(
            revision.id,
            func.row_number()
            .over(partition_by=revision.company_id, order_by=revision.revision_number.desc())
            .label("latest"),
        )
        .where(
            revision.company_id.in_(company_ids),
            revision.stream_key == THESIS_STREAM,
            revision.recorded_at <= at,
            revision.observed_at <= at,
        )
        .subquery()
    )
    return tuple(
        db.scalars(
            select(revision.id)
            .join(heads, heads.c.id == revision.id)
            .where(
                heads.c.latest == 1,
                revision.security_id.is_(None),
                revision.status == "PUBLISHED",
                revision.source_id == CHALLENGE_SOURCE,
                select(ExecutionChallenge.id)
                .where(
                    ExecutionChallenge.accepted_thesis_revision_id == revision.id,
                    ExecutionChallenge.company_id == revision.company_id,
                )
                .exists(),
            )
            .order_by(revision.id)
        )
    )


def current_review_basis(
    db: Session, portfolio_id: UUID, at: datetime, model: str | None
) -> ReviewBasis:
    """Track committed input revisions independently of the worker clock or process state."""
    snapshot = q.current_holdings_snapshot(db, portfolio_id, at)
    target = q.current_target_revision(db, portfolio_id, at)
    session_day = latest_closed_weekday(at)
    close = (
        paired_close_quotes(db, portfolio_id, {snapshot.id: snapshot}, at, for_day=session_day).get(
            session_day
        )
        if snapshot
        else None
    )
    positions = db.execute(
        select(Listing.id, Security.company_id, Security.security_type, HoldingPosition.quantity)
        .join(Security, Listing.security_id == Security.id)
        .join(HoldingPosition, HoldingPosition.listing_id == Listing.id)
        .where(HoldingPosition.snapshot_id == (snapshot.id if snapshot else None))
        .order_by(Listing.id)
    ).all()
    company_ids = {row.company_id for row in positions if row.company_id is not None}
    thesis_revision_ids = _execution_thesis_revisions(
        db,
        {
            row.company_id
            for row in positions
            if row.company_id is not None
            and row.security_type in PUBLIC_EQUITIES
            and row.quantity is not None
            and row.quantity > 0
        },
        at,
    )
    listings = {row.id for row in positions}
    models = db.execute(
        select(FinancialModel.id, FinancialModel.current_revision_id)
        .where(FinancialModel.company_id.in_(company_ids))
        .order_by(FinancialModel.id)
    ).all()
    newest_sources = db.execute(
        select(
            select(func.max(PriceObservation.recorded_at))
            .where(
                PriceObservation.listing_id.in_(listings),
                PriceObservation.price_kind == "DAILY_CLOSE",
                PriceObservation.recorded_at <= at,
            )
            .scalar_subquery(),
            select(func.max(MarketDataBatch.recorded_at))
            .join(PriceRegimeSnapshot, PriceRegimeSnapshot.batch_id == MarketDataBatch.id)
            .where(
                PriceRegimeSnapshot.listing_id.in_(listings),
                MarketDataBatch.recorded_at <= at,
            )
            .scalar_subquery(),
            select(func.max(FxObservation.recorded_at))
            .where(
                FxObservation.recorded_at <= at,
                or_(
                    FxObservation.base_currency.in_(tuple(close.fx_ids) if close else ()),
                    FxObservation.quote_currency.in_(tuple(close.fx_ids) if close else ()),
                ),
            )
            .scalar_subquery(),
            select(func.max(ConsensusEstimateObservation.recorded_at))
            .where(
                ConsensusEstimateObservation.company_id.in_(company_ids),
                ConsensusEstimateObservation.recorded_at <= at,
            )
            .scalar_subquery(),
            select(func.max(ScoreAssessment.recorded_at))
            .where(
                ScoreAssessment.company_id.in_(company_ids),
                ScoreAssessment.recorded_at <= at,
                ScoreAssessment.effective_at <= at,
            )
            .scalar_subquery(),
            select(func.max(RiskAssessmentRevision.recorded_at))
            .where(
                RiskAssessmentRevision.portfolio_id == portfolio_id,
                RiskAssessmentRevision.recorded_at <= at,
            )
            .scalar_subquery(),
            select(func.max(ResearchRevision.recorded_at))
            .join(EarningsReleaseDraft, EarningsReleaseDraft.publication_id == ResearchRevision.id)
            .where(ResearchRevision.company_id.in_(company_ids), ResearchRevision.recorded_at <= at)
            .scalar_subquery(),
            select(func.max(PortfolioLedgerPublication.published_at))
            .where(
                PortfolioLedgerPublication.portfolio_id == portfolio_id,
                PortfolioLedgerPublication.published_at <= at,
            )
            .scalar_subquery(),
            select(func.max(PortfolioActivityCapture.approved_at))
            .where(
                PortfolioActivityCapture.portfolio_id == portfolio_id,
                PortfolioActivityCapture.approved_at <= at,
            )
            .scalar_subquery(),
            select(func.max(PortfolioTransactionCorrection.recorded_at))
            .where(
                PortfolioTransactionCorrection.portfolio_id == portfolio_id,
                PortfolioTransactionCorrection.recorded_at <= at,
            )
            .scalar_subquery(),
            select(func.max(PortfolioActivityExport.recorded_at))
            .where(
                PortfolioActivityExport.portfolio_id == portfolio_id,
                PortfolioActivityExport.recorded_at <= at,
            )
            .scalar_subquery(),
        )
    ).one()
    basis = {
        "method": (POLICY_VERSION, METHODOLOGY_VERSION, model),
        "session": session_day,
        "holdings": snapshot.id if snapshot else None,
        "holdings_fresh": (
            snapshot is not None and (at.date() - snapshot.effective_at.date()).days <= q.FRESH_DAYS
        ),
        "target": target.id if target else None,
        "price_ids": sorted(close.price_ids.values()) if close else None,
        "fx_ids": sorted(close.fx_ids.values()) if close else None,
        "models": [tuple(row) for row in models],
        "definitions": [d.id for d in q._score_definition_rows(db, current_only=True, as_of=at)],
        "sources": tuple(newest_sources),
    }
    if thesis_revision_ids:
        basis["accepted_execution_challenges"] = thesis_revision_ids
    return ReviewBasis(
        session_day,
        snapshot.id if snapshot else None,
        target.id if target else None,
        close,
        _fingerprint(basis),
        thesis_revision_ids,
    )


def allowed_paces(baseline: ExecutionPace, target: Decimal | None) -> list[ExecutionPace]:
    if baseline in _ADDITIONS:
        return list(_ADDITIONS[: _ADDITIONS.index(baseline) + 1])
    if baseline == PACE.HOLD:
        return [PACE.HOLD]
    group = _EXITS if target == 0 else _TRIMS
    return list(group[: group.index(baseline) + 1]) if baseline in group else [baseline]


def urgency_for(pace: ExecutionPace) -> ReviewUrgency:
    if pace in _HIGH:
        return "HIGH"
    return "WATCH" if pace in _WAIT else "STANDARD"


def priority_companies(rows: list[ExecutionReviewRow]) -> list[UUID]:
    """Use pace class and the absolute distance from target, with reproducible ties."""
    actionable = [
        row for row in rows if row.urgency in {"HIGH", "STANDARD"} and row.gap is not None
    ]
    ordered = sorted(
        actionable,
        key=lambda row: (
            row.urgency != "HIGH",
            -abs(row.gap or Decimal(0)),
            row.ticker,
            str(row.company_id),
        ),
    )
    return [row.company_id for row in ordered[:5]]


def _close_blocker(overview: s.PortfolioOverview, basis: ReviewBasis) -> str | None:
    if not overview.snapshot:
        return "Confirm holdings and cash to start an execution review."
    if overview.holdings_freshness != "FRESH":
        return "Confirm current holdings and cash before using execution recommendations."
    close = basis.close
    if not close:
        return "Waiting for verified closing prices and required FX for this holdings snapshot."
    if overview.valuation_status != "VALUED":
        return "Current portfolio weights need a complete price and FX valuation."
    positions = [
        position
        for position in [
            *overview.standalone_positions,
            *(position for company in overview.companies for position in company.positions),
        ]
        if position.quantity and position.quantity > 0
    ]

    def fx_matches(currency: str | None, rate: Decimal | None, effective: datetime | None) -> bool:
        return currency == overview.valuation_currency or (
            currency is not None
            and currency in close.fx_ids
            and rate == close.rates.get(currency)
            and effective is not None
            and effective.astimezone(UTC).date() == basis.market_session
        )

    if any(
        p.latest_price != close.prices.get(p.listing_id)
        or p.listing_id not in close.price_ids
        or not fx_matches(p.currency, p.fx_rate, p.fx_effective_at)
        for p in positions
    ) or any(
        c.balance and not fx_matches(c.currency, c.fx_rate, c.fx_effective_at)
        for c in overview.cash_valuations
    ):
        return "Current weights and the verified close use different price or FX inputs."
    return None


def _add_company_evidence(
    db: Session,
    overview: s.PortfolioOverview,
    rows: list[ExecutionReviewRow],
    at: datetime,
    thesis_revision_ids: tuple[UUID, ...],
) -> None:
    row_by_id = {row.company_id: row for row in rows if row.allowed_paces}
    if not row_by_id:
        return
    thesis = InvestmentThesisRevision
    claim = InvestmentThesisClaim
    receipt = InvestmentThesisEvidence
    if thesis_revision_ids:
        for accepted, statement in db.execute(
            select(thesis, claim.statement)
            .join(claim, claim.revision_id == thesis.id)
            .join(receipt, receipt.claim_id == claim.id)
            .where(
                thesis.id.in_(thesis_revision_ids),
                thesis.company_id.in_(row_by_id),
                receipt.external_identifier == thesis.external_revision_id,
                receipt.source_name == "Execution challenge review",
            )
        ):
            row_by_id[accepted.company_id].evidence.append(
                ExecutionEvidence(
                    key="accepted_thesis",
                    label="Accepted thesis finding",
                    detail=statement[:600],
                    record_id=accepted.id,
                    recorded_at=accepted.recorded_at,
                )
            )
    companies = list(db.scalars(select(Company).where(Company.id.in_(row_by_id))))
    definitions = q._score_definition_rows(db, current_only=True, as_of=at)
    scores = q._latest_scores(db, companies, definitions, as_of=at)
    for row in row_by_id.values():
        for definition in definitions:
            assessment = scores.get((row.company_id, definition.id))
            if assessment and assessment.score is not None:
                row.evidence.append(
                    ExecutionEvidence(
                        key=f"score_{definition.dimension.lower()}",
                        label=_SCORE_LABELS[definition.dimension],
                        detail=f"{assessment.score} / {definition.maximum_score}",
                        record_id=assessment.id,
                        recorded_at=assessment.effective_at,
                    )
                )
    revision = RiskAssessmentRevision
    # A newer accepted revision replaces the findings for its stream, including
    # findings it resolved or removed. Match both holdings and accepted targets.
    streams = (
        select(
            revision.id,
            func.row_number()
            .over(partition_by=revision.stream_key, order_by=revision.revision_number.desc())
            .label("latest"),
        )
        .where(revision.portfolio_id == overview.portfolio.id, revision.recorded_at <= at)
        .subquery()
    )
    if overview.snapshot:
        finding = RiskAssessmentFinding
        risk = db.execute(
            select(finding, revision.recorded_at)
            .join(revision, finding.revision_id == revision.id)
            .join(streams, streams.c.id == revision.id)
            .where(
                streams.c.latest == 1,
                revision.holdings_snapshot_id == overview.snapshot.id,
                revision.target_revision_id
                == (overview.target_revision.id if overview.target_revision else None),
                finding.company_id.in_(row_by_id),
                finding.status.in_(("ACTIVE", "UNDER_REVIEW")),
                finding.severity.in_(("HIGH", "CRITICAL")),
            )
            .order_by(revision.recorded_at.desc(), finding.id)
        )
        for finding_row, recorded_at in risk:
            risk_row = row_by_id.get(finding_row.company_id) if finding_row.company_id else None
            if risk_row and not any(e.key == "risk" for e in risk_row.evidence):
                risk_row.evidence.append(
                    ExecutionEvidence(
                        key="risk",
                        label="Accepted risk finding",
                        detail=(
                            f"{finding_row.severity.title()} {finding_row.category.lower()} risk"
                            f" · {finding_row.change_direction.lower()}"
                        ),
                        record_id=finding_row.id,
                        recorded_at=recorded_at,
                    )
                )
    earnings = db.execute(
        select(ResearchRevision, EarningsReleaseDraft)
        .join(EarningsReleaseDraft, EarningsReleaseDraft.publication_id == ResearchRevision.id)
        .where(
            ResearchRevision.company_id.in_(row_by_id),
            ResearchRevision.recorded_at <= at,
            ResearchRevision.status == "PUBLISHED",
        )
        .order_by(ResearchRevision.recorded_at.desc(), ResearchRevision.id)
    )
    for publication, draft in earnings:
        row = row_by_id[publication.company_id]
        conclusion = draft.assessment.get("conclusion")
        if (
            row.inputs
            and row.inputs.model_revision_id == draft.base_revision_id
            and conclusion in ("CHANGE", "RETAIN", "INSUFFICIENT_EVIDENCE")
            and not any(e.key == "earnings" for e in row.evidence)
        ):
            row.evidence.append(
                ExecutionEvidence(
                    key="earnings",
                    label="Published earnings review",
                    detail=str(conclusion).replace("_", " ").capitalize(),
                    record_id=publication.id,
                    recorded_at=publication.recorded_at,
                )
            )


def prepare_execution_review(
    db: Session,
    portfolio_id: UUID,
    basis: ReviewBasis,
    at: datetime,
    *,
    company_id: UUID | None = None,
) -> ExecutionReviewResult:
    overview = q.overview(db, portfolio_id, at, closing_marks=basis.close)
    equity_rows = db.execute(
        select(Listing.id, Security.company_id)
        .join(Security, Listing.security_id == Security.id)
        .where(
            Listing.id.in_(
                p.listing_id
                for company in overview.companies
                for p in company.positions
                if p.quantity and p.quantity > 0
            ),
            Security.security_type.in_(PUBLIC_EQUITIES),
            ~Listing.is_demo,
            ~Security.is_demo,
        )
    ).all()
    listings = {row.id for row in equity_rows}
    held = {row.company_id for row in equity_rows if row.company_id is not None}
    blocker = _close_blocker(overview, basis)
    if not held and blocker is None:
        blocker = "This holdings snapshot has no public equity positions."
    if company_id is not None:
        held.intersection_update({company_id})
    preview = (
        preview_portfolio_execution_pace(
            db,
            overview,
            at,
            company_ids=held,
            closing_price_ids=basis.close.price_ids,
        )
        if held and blocker is None and basis.close is not None
        else None
    )
    decisions = {entry.company_id: entry for entry in preview.decisions} if preview else {}
    rows = []
    for company in overview.companies:
        if company.company.id not in held:
            continue
        position = next(p for p in company.positions if p.listing_id in listings)
        decision = decisions.get(company.company.id)
        inputs = (
            s.ExecutionPaceInputSnapshot.model_validate(decision.input_snapshot)
            if decision
            else None
        )
        reason = "Set an accepted target weight." if company.target_weight is None else blocker
        pace: ExecutionPace | None = None
        if reason is None and decision and inputs:
            reason = decision.reason
            if decision.pace and basis.close:
                price_id = (
                    basis.close.price_ids.get(inputs.valuation_listing_id)
                    if (inputs.valuation_listing_id)
                    else None
                )
                if (
                    inputs.model_revision_id is None
                    or price_id is None
                    or inputs.price_observation_id != price_id
                    or inputs.model_price_observation_id != price_id
                ):
                    reason = "The accepted model needs a comparable price from the verified close."
                else:
                    pace = ExecutionPace(decision.pace)
        row = ExecutionReviewRow(
            company_id=company.company.id,
            company_name=company.company.name,
            ticker=position.ticker,
            listing_id=position.listing_id,
            current_weight=company.current_weight,
            target_weight=company.target_weight,
            gap=company.allocation_gap,
            baseline_pace=pace,
            baseline_reason=reason or "The calculation did not return an eligible pace.",
            inputs=inputs,
            allowed_paces=allowed_paces(pace, company.target_weight) if pace else [],
        )
        if pace and inputs:
            row.evidence = [
                ExecutionEvidence(
                    key="target",
                    label="Accepted target",
                    detail="Current weight versus target",
                    record_id=basis.target_id,
                    recorded_at=inputs.target_effective_at,
                ),
                ExecutionEvidence(
                    key="model",
                    label="Accepted valuation",
                    detail="Expected return, hurdle and modeled upside",
                    record_id=inputs.model_revision_id,
                    recorded_at=inputs.model_effective_at,
                ),
                ExecutionEvidence(
                    key="close",
                    label="Verified listing close",
                    detail=inputs.price_regime or "Price trend unavailable",
                    record_id=inputs.price_observation_id,
                    recorded_at=inputs.price_market_date,
                ),
            ]
            if overview.current_cash_weight is not None and overview.target_revision:
                row.evidence.append(
                    ExecutionEvidence(
                        key="cash",
                        label="Cash allocation",
                        detail=(
                            f"Current {overview.current_cash_weight:.2%}, "
                            f"strategic target {overview.target_revision.strategic_cash_weight:.2%}"
                        ),
                        record_id=overview.target_revision.id,
                    )
                )
            if (
                inputs.estimate_momentum_freshness == "FRESH"
                and inputs.estimate_momentum_quality == "PASS"
                and inputs.estimate_momentum_direction
            ):
                row.evidence.append(
                    ExecutionEvidence(
                        key="estimates",
                        label="Estimate revisions",
                        detail=inputs.estimate_momentum_direction.replace("_", " ").capitalize(),
                    )
                )
        rows.append(row)
    _add_company_evidence(db, overview, rows, at, basis.thesis_revision_ids)
    rows.sort(key=lambda row: (row.ticker, str(row.company_id)))
    return ExecutionReviewResult(
        market_session=basis.market_session,
        holdings_snapshot_id=basis.snapshot_id,
        target_revision_id=basis.target_id,
        policy_version=POLICY_VERSION,
        calculator_version=METHODOLOGY_VERSION,
        blocker=blocker,
        rows=rows,
        source_fingerprint=_fingerprint(
            {"basis": basis.fingerprint, "rows": [r.model_dump(mode="json") for r in rows]}
        ),
    )


class ProposalAllocationRead(s.Contract):
    proposal_id: UUID
    portfolio_id: UUID
    company_id: UUID
    valuation_listing_id: UUID
    accepted_revision_id: UUID
    checked_at: datetime
    market_session: date
    current_weight: s.FixedDecimal | None
    target_weight: s.FixedDecimal | None
    gap: s.FixedDecimal | None
    pace: ExecutionPace | None
    reason: str


def proposal_allocation(db: Session, proposal_id: UUID) -> ProposalAllocationRead:
    """Recalculate on opening a workspace receipt, without enrolling a portfolio."""
    proposal = db.get(AgentModelRevisionProposal, proposal_id)
    turn = db.scalar(select(ModelReviewTurn).where(ModelReviewTurn.proposal_id == proposal_id))
    if (
        proposal is None
        or proposal.producer_id != "investor-workspace"
        or turn is None
        or turn.revision_id != proposal.base_revision_id
        or proposal.external_revision_id
        != f"{turn.portfolio_id}/{turn.assessment_id}/{turn.version}"
    ):
        raise DomainError("Workspace proposal not found.", 404)
    return allocation_for_proposal(db, turn.portfolio_id, proposal)


def allocation_for_proposal(
    db: Session, portfolio_id: UUID, proposal: AgentModelRevisionProposal
) -> ProposalAllocationRead:
    revision = proposal.accepted_revision_id
    if proposal.status != "ACCEPTED" or revision is None:
        raise DomainError("Allocation requires an accepted model revision.", 409)

    at = datetime.now(UTC)
    basis = current_review_basis(db, portfolio_id, at, None)
    answer = ProposalAllocationRead(
        proposal_id=proposal.id,
        portfolio_id=portfolio_id,
        company_id=proposal.company_id,
        valuation_listing_id=proposal.valuation_listing_id,
        accepted_revision_id=revision,
        checked_at=at,
        market_session=basis.market_session,
        current_weight=None,
        target_weight=None,
        gap=None,
        pace=None,
        reason="A newer model revision is active. Open the latest model review.",
    )
    if db.get_one(FinancialModel, proposal.model_id).current_revision_id != revision:
        return answer

    result = prepare_execution_review(db, portfolio_id, basis, at, company_id=proposal.company_id)
    row = next((r for r in result.rows if r.company_id == proposal.company_id), None)
    if row is None:
        answer.reason = result.blocker or "No current equity position for this company."
        return answer

    answer.target_weight = row.target_weight
    answer.reason = row.baseline_reason
    if result.blocker:
        return answer
    answer.current_weight = row.current_weight
    answer.gap = row.gap
    if row.baseline_pace is not None:
        if (
            row.inputs is None
            or row.inputs.model_revision_id != revision
            or row.inputs.valuation_listing_id != proposal.valuation_listing_id
        ):
            answer.reason = "The calculator selected a different model or valuation listing."
        else:
            answer.pace = row.baseline_pace
    return answer
