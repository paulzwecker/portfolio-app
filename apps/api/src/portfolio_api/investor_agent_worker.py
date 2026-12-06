"""Recheck enrolled investor analyses on the API host after their stored inputs change."""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from threading import Event
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.database import create_database_engine
from portfolio_api.database_write_target import (
    EXECUTION_CHALLENGE_WRITE_OPERATION,
    EXECUTION_REVIEW_WRITE_OPERATION,
    INVESTOR_AGENT_WRITE_OPERATION,
)
from portfolio_api.execution_challenges import (
    execution_challenges_enabled,
    process_execution_challenge,
)
from portfolio_api.execution_review_worker import (
    execution_reviews_enabled,
    process_execution_review,
)
from portfolio_api.investor_agents import AgentKind, run_investor_agent, watched_agent_scopes
from portfolio_api.settings import Settings

logger = logging.getLogger(__name__)
# The database owns the reports. This process-local cache only avoids recomputing them.
# A cold start and a periodic reconciliation also cover missed commits, resets of
# PostgreSQL statistics and changes caused by elapsed time (such as quote freshness).
CHECK_SECONDS = 60
RECONCILE_AFTER = timedelta(hours=1)
SCOPES_PER_CHECK = 4
_COMMON = {
    "companies",
    "securities",
    "listings",
    "financial_models",
    "financial_model_revisions",
    "price_observations",
    "price_regime_snapshots",
    "corporate_actions",
    "market_data_batches",
    "source_documents",
    "investment_thesis_revisions",
}
_INPUTS = {
    "MARKET_EXPECTATIONS": _COMMON
    | {
        "model_input_evidence",
        "consensus_estimate_observations",
        "reported_fundamental_observations",
        "company_metric_observations",
        "company_guidance_observations",
        "earnings_expectation_captures",
        "financial_model_driver_projections",
        "fx_observations",
    },
    "SHARED_EXPOSURES": _COMMON
    | {
        "filing_inspections",
        "company_provider_identifiers",
        "external_raw_payloads",
        "holding_snapshots",
        "holding_positions",
        "holding_cash_positions",
        "fx_observations",
        "investment_thesis_claims",
        "investment_thesis_evidence",
        "financial_model_driver_projections",
    },
}
type Scope = tuple[AgentKind, UUID]
type InputState = tuple[tuple[str, int, int, int], ...]


@dataclass
class RefreshProgress:
    checked: dict[Scope, tuple[InputState, datetime]] = field(default_factory=dict)
    last_scope: Scope | None = None


def refresh_changed_analyses(
    engine: Engine,
    progress: RefreshProgress,
    *,
    stop: Event | None = None,
    now: datetime | None = None,
    limit: int = SCOPES_PER_CHECK,
) -> None:
    at = now or datetime.now(UTC)
    with Session(engine) as session:
        scopes = watched_agent_scopes(session)
        if not scopes:
            progress.checked.clear()
            return
        changes = session.execute(
            text("""
            SELECT relname, n_tup_ins, n_tup_upd, n_tup_del
            FROM pg_catalog.pg_stat_user_tables
            WHERE schemaname = current_schema() AND relname = ANY(:sources)
            ORDER BY relname
        """),
            {"sources": sorted(set.union(*_INPUTS.values()))},
        ).all()
    versions = {
        kind: tuple(
            (row.relname, row.n_tup_ins, row.n_tup_upd, row.n_tup_del)
            for row in changes
            if row.relname in tables
        )
        for kind, tables in _INPUTS.items()
    }
    start = scopes.index(progress.last_scope) + 1 if progress.last_scope in scopes else 0
    attempted = 0
    for scope in scopes[start:] + scopes[:start]:
        if attempted >= limit or (stop and stop.is_set()):
            break
        kind, subject_id = scope
        version = versions[kind]
        last = progress.checked.get(scope)
        if last and last[0] == version and at - last[1] < RECONCILE_AFTER:
            continue
        attempted += 1
        progress.last_scope = scope
        try:
            with Session(engine) as session, session.begin():
                run_investor_agent(session, kind, subject_id, trigger="INPUT_CHANGE")
        except Exception as exc:
            # One busy model, failed source or connection must not block other subjects.
            logger.warning("Investor analysis will retry (%s, %s)", kind, type(exc).__name__)
            continue
        progress.checked[scope] = (version, at)


def _serve(settings: Settings, stop: Event, refresh_existing: bool) -> None:
    engine = (
        create_database_engine(settings, write_operation=INVESTOR_AGENT_WRITE_OPERATION)
        if refresh_existing
        else None
    )
    reviews = (
        create_database_engine(settings, write_operation=EXECUTION_REVIEW_WRITE_OPERATION)
        if execution_reviews_enabled(settings)
        else None
    )
    challenges = (
        create_database_engine(settings, write_operation=EXECUTION_CHALLENGE_WRITE_OPERATION)
        if execution_challenges_enabled(settings)
        else None
    )
    snapshots = engine.execution_options(isolation_level="REPEATABLE READ") if engine else None
    progress = RefreshProgress()
    try:
        while not stop.is_set():
            if challenges is not None:
                try:
                    process_execution_challenge(challenges, settings)
                except Exception as exc:
                    logger.warning("Execution challenge check will retry (%s)", type(exc).__name__)
            if snapshots is not None:
                try:
                    refresh_changed_analyses(snapshots, progress, stop=stop)
                except Exception as exc:
                    logger.warning("Investor analysis check will retry (%s)", type(exc).__name__)
            if reviews is not None and not stop.is_set():
                try:
                    process_execution_review(reviews, settings)
                except Exception as exc:
                    logger.warning("Execution review check will retry (%s)", type(exc).__name__)
            stop.wait(CHECK_SECONDS)
    finally:
        if engine is not None:
            engine.dispose()
        if reviews is not None:
            reviews.dispose()
        if challenges is not None:
            challenges.dispose()


@asynccontextmanager
async def investor_agent_worker(settings: Settings) -> AsyncIterator[None]:
    # The first explicit run enrolls the user's exact model/portfolio. Preview
    # deployments must never start a second worker against a production database.
    enabled = (
        settings.investor_agent_refresh_enabled
        and settings.database_url is not None
        and settings.model_proposal_reviewer_token is not None
        and bool(settings.model_proposal_reviewer_id)
        and (
            (
                settings.app_env == "production"
                and settings.database_target_environment == "production"
            )
            or (
                settings.app_env == "development"
                and settings.database_target_environment == "development"
                and settings.database_local_writes_authorized
            )
        )
    )
    if not (enabled or (settings.database_url is not None and execution_reviews_enabled(settings))):
        yield
        return
    stop = Event()
    runner = asyncio.create_task(asyncio.to_thread(_serve, settings, stop, enabled))
    try:
        yield
    finally:
        stop.set()
        await runner
