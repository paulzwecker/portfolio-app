"""Portfolio-scoped entry points and read-only history for the shared model workspace."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError
from portfolio_api.earnings_inbox import Review, earnings_inbox
from portfolio_api.review_workspace import ReviewNote, ReviewTurn
from portfolio_api.review_year import YearOne


class AssumptionReview(s.Contract):
    report: Review
    driver: str
    value: s.FixedDecimal
    version: int
    updated_at: datetime | None
    recorded_at: datetime
    replacement: s.FixedDecimal | None
    draft: dict[str, s.FixedDecimal]


class AssumptionQueue(s.Contract):
    portfolio_id: UUID
    items: list[AssumptionReview]


class ReviewStep(s.Contract):
    year_one: YearOne | None = None
    mandate_version: int | None = None
    strategy_reason: str | None = None
    version: int
    recorded_at: datetime
    revision: int
    action: str
    message: str
    note: ReviewNote | None
    quote: str | None
    previous: dict[str, s.FixedDecimal]
    changes: dict[str, s.FixedDecimal]
    proposal_id: UUID | None
    decision: str | None
    decision_note: str | None
    decided_at: datetime | None


class ReviewThread(s.Contract):
    assessment_id: UUID
    company_id: UUID
    company: str
    model_id: UUID
    listing_id: UUID
    source: str
    period: str
    driver: str
    steps: list[ReviewStep]


class ReviewHistory(s.Contract):
    portfolio_id: UUID
    threads: list[ReviewThread]


def review_queue(db: Session, portfolio_id: UUID) -> AssumptionQueue:
    inbox = earnings_inbox(db, portfolio_id, include_model_decisions=False, assessment_only=True)
    rows = {
        r.assessment_id: r
        for r in inbox.rows
        if r.assessment_id
        and r.assumption_review_available
        and r.model_id
        and r.url
        and r.passage
        and r.reviewed_revision_id == r.current_revision_id
        and not (
            r.historical_booking_review
            and inbox.booking_replay
            and inbox.booking_replay.state in {"MISSING", "CORRECTION"}
        )
    }
    queue = AssumptionQueue(portfolio_id=portfolio_id, items=[])
    if not rows:
        return queue
    t = m.ModelReviewTurn
    p = m.AgentModelRevisionProposal
    d = m.EarningsReleaseDraft
    resolved = set(
        db.scalars(
            select(d.publication_id)
            .join(p, p.id == d.proposal_id)
            .where(d.publication_id.in_(rows), p.status.in_(("ACCEPTED", "REJECTED")))
        )
    )
    latest = {}
    progress = {}
    for turn, status in db.execute(
        select(t, p.status)
        .outerjoin(p, p.id == t.proposal_id)
        .where(t.portfolio_id == portfolio_id, t.assessment_id.in_(rows))
        .order_by(t.version)
    ):
        progress[turn.assessment_id] = turn
        # A question alone neither changes the draft nor reopens a decision.
        if turn.record["action"] not in {"ask", "link_year"} or turn.assessment_id not in latest:
            latest[turn.assessment_id] = (turn, status)
    for key, raw, recorded, replacement in db.execute(
        select(
            m.ResearchRevision.id,
            m.ResearchRevision.earnings_review,
            m.ResearchRevision.recorded_at,
            d.replacement,
        )
        .outerjoin(d, d.publication_id == m.ResearchRevision.id)
        .where(m.ResearchRevision.id.in_(rows))
    ):
        report = rows[key]
        assumption = s.EarningsAssessment.model_validate(raw)
        version = 0
        updated = None
        draft = {}
        if key in resolved and key not in latest:
            continue
        if key in latest:
            turn, status = latest[key]
            if turn.record["action"] == "retain" or status in ("ACCEPTED", "REJECTED"):
                continue
            saved = ReviewTurn.model_validate(progress[key].record)
            version = saved.version
            updated = saved.created_at
            if saved.revision_id == report.current_revision_id:
                draft = saved.draft
            report.proposal_id = turn.proposal_id if status in ("PENDING", "READY") else None
        queue.items.append(
            AssumptionReview(
                report=report,
                driver=assumption.driver,
                value=assumption.accepted_base_year_one,
                version=version,
                updated_at=updated,
                recorded_at=recorded,
                replacement=replacement,
                draft=draft,
            )
        )
    queue.items.sort(key=lambda i: i.recorded_at, reverse=True)
    return queue


def review_history(db: Session, portfolio_id: UUID) -> ReviewHistory:
    """Keep earlier conversations accessible after a sale, correction or model revision."""
    if not db.get(m.Portfolio, portfolio_id):
        raise DomainError("Portfolio not found", 404)
    t = m.ModelReviewTurn
    r = m.ResearchRevision
    p = m.AgentModelRevisionProposal
    threads: dict[UUID, ReviewThread] = {}
    for (
        turn,
        company,
        company_id,
        model_id,
        source,
        assessment,
        status,
        note,
        decided,
    ) in db.execute(
        select(
            t,
            m.Company.name,
            r.company_id,
            m.FinancialModelRevision.model_id,
            r.source_reference,
            r.earnings_review,
            p.status,
            p.decision_note,
            p.reviewed_at,
        )
        .select_from(t)
        .join(r, r.id == t.assessment_id)
        .join(m.Company, m.Company.id == r.company_id)
        .join(m.FinancialModelRevision, m.FinancialModelRevision.id == t.revision_id)
        .outerjoin(p, p.id == t.proposal_id)
        .where(t.portfolio_id == portfolio_id)
        .order_by(t.version)
    ):
        key = turn.assessment_id
        if key not in threads:
            scope = s.EarningsAssessment.model_validate(assessment)
            threads[key] = ReviewThread(
                assessment_id=key,
                company_id=company_id,
                company=company,
                model_id=model_id,
                listing_id=scope.listing_id,
                source=source,
                period=scope.period,
                driver=scope.driver,
                steps=[],
            )
        saved = ReviewTurn.model_validate(turn.record)
        threads[key].steps.append(
            ReviewStep(
                version=turn.version,
                mandate_version=saved.mandate_version,
                strategy_reason=saved.strategy_reason,
                recorded_at=saved.created_at,
                revision=saved.revision_number,
                action=saved.action,
                message=saved.message,
                note=saved.note,
                year_one=saved.year_one,
                quote=saved.quote,
                previous=saved.previous,
                changes=saved.changes,
                proposal_id=turn.proposal_id,
                decision=status,
                decision_note=note,
                decided_at=decided,
            )
        )
    # An earnings release can already have a proposal before the first conversation.
    # These are listing-level records. Conversations above stay portfolio-specific.
    d = m.EarningsReleaseDraft
    held = (
        select(m.HoldingPosition.listing_id)
        .join(m.HoldingSnapshot, m.HoldingSnapshot.id == m.HoldingPosition.snapshot_id)
        .where(
            m.HoldingSnapshot.portfolio_id == portfolio_id,
            m.HoldingSnapshot.completeness == "COMPLETE",
            m.HoldingPosition.quantity > 0,
        )
    )
    for proposal, packet, replacement, name in db.execute(
        select(p, r, d.replacement, m.Company.name)
        .select_from(d)
        .join(p, p.id == d.proposal_id)
        .join(r, r.id == d.publication_id)
        .join(m.Company, m.Company.id == p.company_id)
        .where(d.listing_id.in_(held), d.replacement.is_not(None))
    ):
        scope = s.EarningsAssessment.model_validate(packet.earnings_review)
        cell = f"BASE.{scope.driver}.1"
        thread = threads.setdefault(
            packet.id,
            ReviewThread(
                assessment_id=packet.id,
                company_id=packet.company_id,
                company=name,
                model_id=proposal.model_id,
                listing_id=scope.listing_id,
                source=packet.source_reference,
                period=scope.period,
                driver=scope.driver,
                steps=[],
            ),
        )
        thread.steps.insert(
            0,
            ReviewStep(
                version=0,
                recorded_at=proposal.submitted_at,
                revision=proposal.base_revision_number,
                action="release_proposal",
                message=proposal.rationale,
                note=None,
                quote=None,
                previous={cell: scope.accepted_base_year_one},
                changes={cell: replacement},
                proposal_id=proposal.id,
                decision=proposal.status,
                decision_note=proposal.decision_note,
                decided_at=proposal.reviewed_at,
            ),
        )
    return ReviewHistory(
        portfolio_id=portfolio_id,
        threads=sorted(
            threads.values(),
            key=lambda thread: max(step.decided_at or step.recorded_at for step in thread.steps),
            reverse=True,
        ),
    )
