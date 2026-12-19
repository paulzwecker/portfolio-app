"""Durable manual and input-change execution reviews on the existing API worker."""

import hashlib
import logging
from datetime import UTC, datetime, timedelta
from typing import Literal, cast
from urllib.error import HTTPError, URLError
from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.agent_router import execution_basis
from portfolio_api.domain.models import ExecutionReviewRun, Portfolio
from portfolio_api.domain.services import DomainError
from portfolio_api.execution_review import (
    ExecutionReviewRead,
    ExecutionReviewResult,
    ExecutionReviewRunRead,
    ReviewBasis,
    ReviewTrigger,
    current_review_basis,
    prepare_execution_review,
)
from portfolio_api.execution_review_agent import recommend_execution
from portfolio_api.holdings_close_dates import latest_closed_weekday
from portfolio_api.settings import Settings

logger = logging.getLogger(__name__)
_ACTIVE = ("QUEUED", "RUNNING")
_LEASE = timedelta(minutes=5)
_RETRY_DELAY = timedelta(minutes=15)
_RETRYABLE = ("PROVIDER_UNAVAILABLE", "INTERRUPTED")
_ATTEMPTS = 3


def execution_reviews_enabled(settings: Settings) -> bool:
    return settings.execution_review_configured and (
        (settings.app_env == "production" and settings.database_target_environment == "production")
        or (
            settings.app_env == "development"
            and settings.database_target_environment == "development"
            and (
                settings.database_local_writes_authorized
                or settings.database_local_test_writes_authorized
            )
        )
    )


def _require_portfolio(db: Session, portfolio_id: UUID) -> None:
    if not db.scalar(select(Portfolio.id).where(Portfolio.id == portfolio_id, ~Portfolio.is_demo)):
        raise DomainError("Select an active portfolio for execution review.", 404)


def _scope(db: Session, portfolio_id: UUID) -> list[ExecutionReviewRun]:
    return list(
        db.scalars(
            select(ExecutionReviewRun)
            .where(ExecutionReviewRun.portfolio_id == portfolio_id)
            .order_by(ExecutionReviewRun.requested_at.desc(), ExecutionReviewRun.id.desc())
            .limit(10)
        )
    )


def _latest_complete(db: Session, portfolio_id: UUID) -> ExecutionReviewRun | None:
    return db.scalar(
        select(ExecutionReviewRun)
        .where(
            ExecutionReviewRun.portfolio_id == portfolio_id,
            ExecutionReviewRun.status == "COMPLETE",
        )
        .order_by(ExecutionReviewRun.requested_at.desc(), ExecutionReviewRun.id.desc())
        .limit(1)
    )


def _enqueue(
    db: Session,
    portfolio_id: UUID,
    trigger: ReviewTrigger,
    basis: ReviewBasis,
    at: datetime,
) -> None:
    # A short transaction serializes manual clicks and automatic checks.
    key = int.from_bytes(
        hashlib.sha256(f"execution-review:{portfolio_id}".encode()).digest()[:8],
        "big",
        signed=True,
    )
    if not db.scalar(text("SELECT pg_try_advisory_xact_lock(:key)"), {"key": key}):
        return
    latest = next(iter(_scope(db, portfolio_id)), None)
    if latest and latest.status in _ACTIVE:
        return
    completed = _latest_complete(db, portfolio_id)
    if completed and completed.basis_sha256 == basis.fingerprint:
        return
    if trigger == "INPUT_CHANGE" and latest and latest.basis_sha256 == basis.fingerprint:
        if (
            latest.failure_code not in _RETRYABLE
            or latest.completed_at is None
            or at - latest.completed_at < _RETRY_DELAY
        ):
            return
        attempts = db.scalar(
            select(func.count(ExecutionReviewRun.id)).where(
                ExecutionReviewRun.portfolio_id == portfolio_id,
                ExecutionReviewRun.basis_sha256 == basis.fingerprint,
                ExecutionReviewRun.status == "FAILED",
            )
        )
        if attempts is not None and attempts >= _ATTEMPTS:
            return
    db.add(
        ExecutionReviewRun(
            portfolio_id=portfolio_id,
            trigger=trigger,
            status="QUEUED",
            basis_sha256=basis.fingerprint,
            requested_at=at,
        )
    )
    db.flush()


def execution_review_read(
    db: Session,
    settings: Settings,
    portfolio_id: UUID,
    *,
    request_run: bool = False,
    run_id: UUID | None = None,
) -> ExecutionReviewRead:
    _require_portfolio(db, portfolio_id)
    enabled = execution_reviews_enabled(settings)
    if request_run and not enabled:
        raise DomainError("The execution reviewer is not configured.", 503)
    at = datetime.now(UTC)
    if run_id is not None:
        recorded = db.get(ExecutionReviewRun, run_id)
        if (
            recorded is None
            or recorded.portfolio_id != portfolio_id
            or recorded.status != "COMPLETE"
            or recorded.result is None
        ):
            raise DomainError("The completed execution review was not found.", 404)
        return ExecutionReviewRead(
            portfolio_id=portfolio_id,
            enabled=enabled,
            state="HISTORICAL",
            expected_session=latest_closed_weekday(at),
            current=ExecutionReviewRunRead.model_validate(recorded),
            result=ExecutionReviewResult.model_validate(recorded.result),
            history=[
                ExecutionReviewRunRead.model_validate(row) for row in _scope(db, portfolio_id)
            ],
        )
    basis = current_review_basis(db, portfolio_id, at, execution_basis(settings))
    if request_run:
        _enqueue(db, portfolio_id, "MANUAL", basis, at)
    history = _scope(db, portfolio_id)
    latest = next(iter(history), None)
    completed = _latest_complete(db, portfolio_id)
    shown = completed
    state: Literal["NOT_RUN", "QUEUED", "RUNNING", "CURRENT", "OUTDATED", "FAILED"] = "NOT_RUN"
    if latest and latest.status in _ACTIVE:
        state = "RUNNING" if latest.status == "RUNNING" else "QUEUED"
    elif completed and completed.basis_sha256 == basis.fingerprint:
        state = "CURRENT"
    elif latest and latest.status == "FAILED" and latest.basis_sha256 == basis.fingerprint:
        shown = latest if latest.result else completed
        state = "FAILED"
    elif latest:
        state = "OUTDATED"
    return ExecutionReviewRead(
        portfolio_id=portfolio_id,
        enabled=enabled,
        state=state,
        expected_session=basis.market_session,
        current=ExecutionReviewRunRead.model_validate(shown) if shown else None,
        result=ExecutionReviewResult.model_validate(shown.result)
        if shown and shown.result
        else None,
        history=[ExecutionReviewRunRead.model_validate(row) for row in history],
    )


def _claim(db: Session, settings: Settings, at: datetime) -> tuple[UUID, UUID, str] | None:
    run = ExecutionReviewRun
    expired = db.scalars(
        select(run)
        .where(run.status == "RUNNING", run.started_at < at - _LEASE)
        .with_for_update(skip_locked=True)
    )
    for interrupted in expired:
        interrupted.status = "FAILED"
        interrupted.failure_code = "INTERRUPTED"
        interrupted.completed_at = at
    db.flush()

    pending = db.scalar(
        select(run)
        .where(run.status == "QUEUED")
        .order_by(run.requested_at, run.id)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if pending is None:
        enrolled = db.scalars(
            select(run.portfolio_id)
            .join(Portfolio, Portfolio.id == run.portfolio_id)
            .where(run.trigger == "MANUAL", ~Portfolio.is_demo)
            .distinct()
            .order_by(run.portfolio_id)
        ).all()
        for portfolio_id in enrolled:
            basis = current_review_basis(db, portfolio_id, at, execution_basis(settings))
            _enqueue(db, portfolio_id, "INPUT_CHANGE", basis, at)
        pending = db.scalar(
            select(run)
            .where(run.status == "QUEUED")
            .order_by(run.requested_at, run.id)
            .limit(1)
            .with_for_update(skip_locked=True)
        )
    if pending is None:
        return None
    pending.status = "RUNNING"
    pending.started_at = at
    return pending.id, pending.portfolio_id, pending.basis_sha256


def process_execution_review(engine: Engine, settings: Settings) -> None:
    """Claim one request, call the analyst outside PostgreSQL, then recheck the inputs."""
    at = datetime.now(UTC)
    with Session(engine) as db, db.begin():
        claimed = _claim(db, settings, at)
    if claimed is None:
        return

    run_id, portfolio_id, reviewed_basis = claimed
    result: ExecutionReviewResult | None = None
    failure: str | None = None
    try:
        snapshot_engine = engine.execution_options(isolation_level="REPEATABLE READ")
        with Session(snapshot_engine) as db, db.begin():
            basis = current_review_basis(db, portfolio_id, at, execution_basis(settings))
            if basis.fingerprint == reviewed_basis:
                result = prepare_execution_review(db, portfolio_id, basis, at)
        if result is not None:
            result = recommend_execution(settings, result)
    except HTTPError as error:
        failure = (
            "PROVIDER_UNAVAILABLE"
            if error.code == 429 or error.code >= 500
            else "PROVIDER_REJECTED"
        )
    except (TimeoutError, URLError):
        failure = "PROVIDER_UNAVAILABLE"
    except (ValueError, KeyError, TypeError, IndexError):
        failure = "REVIEW_VALIDATION_FAILED"
    except Exception as error:
        logger.warning("Execution review could not complete (%s)", type(error).__name__)
        failure = "INPUTS_UNAVAILABLE"

    finished_at = datetime.now(UTC)
    with Session(engine) as db, db.begin():
        run = db.get(ExecutionReviewRun, run_id, with_for_update=True)
        if run is None or run.status != "RUNNING" or run.started_at != at:
            return
        run.completed_at = finished_at
        basis = current_review_basis(db, portfolio_id, finished_at, execution_basis(settings))
        if basis.fingerprint != reviewed_basis:
            run.status = "SUPERSEDED"
        elif failure:
            run.status = "FAILED"
            run.failure_code = failure
            if result is not None:
                run.result = cast(dict[str, object], result.model_dump(mode="json"))
        elif result is not None:
            run.status = "COMPLETE"
            run.result = cast(dict[str, object], result.model_dump(mode="json"))
        else:
            run.status = "SUPERSEDED"
