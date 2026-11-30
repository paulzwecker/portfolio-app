"""Reviewer-only decision receipt and linked proposal endpoints."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from portfolio_api import earnings_decisions
from portfolio_api.domain.routes import (
    LedgerDb,
    earnings_publish_session,
    model_proposal_reviewer_identity,
    scoped_earnings_reviewer,
)

router = APIRouter(prefix="/v1", tags=["Portfolio research"])


@router.get("/companies/{company_id}/earnings-expectations/{capture_id}/decisions")
def get_expectation_decisions(
    company_id: UUID,
    capture_id: UUID,
    db: LedgerDb,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> list[earnings_decisions.DecisionReceipt]:
    return earnings_decisions.list_decisions(db, company_id, capture_id)


@router.post("/companies/{company_id}/earnings-expectations/{capture_id}/decisions")
def post_expectation_decision(
    request: Request,
    company_id: UUID,
    capture_id: UUID,
    value: earnings_decisions.DecisionInput,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: Annotated[Session, Depends(earnings_publish_session, scope="function")],
) -> earnings_decisions.DecisionReceipt:
    return earnings_decisions.record_decision(
        db,
        company_id,
        capture_id,
        value,
        reviewer_id,
        held_reviewer_only=scoped_earnings_reviewer(request),
    )
