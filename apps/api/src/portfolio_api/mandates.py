"""Portfolio-specific investor guidance. No model, ranking or target writes."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import InvestmentMandate as Mandate
from portfolio_api.domain.services import DomainError, portfolio


def current(
    db: Session, portfolio_id: UUID, cutoff: datetime | None = None
) -> s.MandateRevision | None:
    query = select(Mandate).where(Mandate.portfolio_id == portfolio_id)
    if cutoff is not None:
        query = query.where(Mandate.recorded_at <= cutoff)
    row = db.scalar(query.order_by(Mandate.version.desc()).limit(1))
    return s.MandateRevision.model_validate(row) if row else None


def history(db: Session, portfolio_id: UUID) -> s.MandateHistory:
    portfolio(db, portfolio_id)
    rows = db.scalars(
        select(Mandate).where(Mandate.portfolio_id == portfolio_id).order_by(Mandate.version.desc())
    )
    return s.MandateHistory(
        portfolio_id=portfolio_id, revisions=[s.MandateRevision.model_validate(r) for r in rows]
    )


def publish(
    db: Session, portfolio_id: UUID, value: s.MandateCreate, reviewer_id: str
) -> s.MandateHistory:
    portfolio(db, portfolio_id, lock=True)
    latest = current(db, portfolio_id)
    if value.base_version != (latest.version if latest else 0):
        raise DomainError("Investment strategy changed. Reload before saving.", 409)
    if latest and value.rules == latest.rules:
        raise DomainError("Change at least one investment rule.", 422)
    db.add(
        Mandate(
            portfolio_id=portfolio_id,
            version=value.base_version + 1,
            reviewer_id=reviewer_id,
            rules=value.rules.model_dump(mode="json"),
            reason=value.reason,
        )
    )
    db.flush()
    return history(db, portfolio_id)
