"""Domain-oriented REST operations; session dependency commits each operation atomically."""

import gzip
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Literal, cast
from uuid import UUID, uuid4

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    Header,
    HTTPException,
    Path,
    Query,
    Request,
    Response,
)
from fastapi.responses import JSONResponse, StreamingResponse
from psycopg import Connection as PsycopgConnection
from psycopg import Error as PsycopgError
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from portfolio_api import activity_captures as captures
from portfolio_api import (
    agent_progress,
    assumption_reviews,
    earnings_calendar,
    execution_challenges,
    holding_confirmations,
    investor_agents,
    mandates,
    model_narrative,
    model_proposal_auth,
    observation_proposal_auth,
    observation_sheet_sync,
    paper_data,
    research_documents,
    source_revisions,
    strategy_agent,
)
from portfolio_api import candidate_pipeline as candidate_research
from portfolio_api import company_agent_context as agent_context_ops
from portfolio_api import company_observation_proposals as observation_proposal_ops
from portfolio_api import company_observations as company_observation_ops
from portfolio_api import earnings_expectations as expectations
from portfolio_api import earnings_inbox as earnings
from portfolio_api import earnings_release_review as release_review
from portfolio_api import holding_earnings_publication as earnings_publication
from portfolio_api import model_revision_proposals as proposal_operations
from portfolio_api import portfolio_ledger as ledger
from portfolio_api import portfolio_ledger_contracts as ledger_contracts
from portfolio_api import portfolio_ledger_publication as ledger_publication
from portfolio_api import portfolio_ledger_reviews as ledger_reviews
from portfolio_api import review_workspace as workspace
from portfolio_api import transaction_history as journal
from portfolio_api.agent_work_sheet_sync import publish_agent_work_feed
from portfolio_api.attention import attention_feed
from portfolio_api.company_sec_coverage import company_sec_coverage
from portfolio_api.data_universe_public_evidence import filing_html_text
from portfolio_api.database import create_database_engine
from portfolio_api.database_write_target import (
    ACTIVITY_WRITE_OPERATION,
    EXECUTION_CHALLENGE_DECISION_WRITE_OPERATION,
    EXECUTION_CHALLENGE_WRITE_OPERATION,
    EXECUTION_REVIEW_WRITE_OPERATION,
    HOLDINGS_CONFIRMATION_WRITE_OPERATION,
    INVESTOR_AGENT_WRITE_OPERATION,
    MANDATE_WRITE_OPERATION,
    DatabaseWriteTargetError,
)
from portfolio_api.dcf_sensitivity import model_dcf_sensitivity
from portfolio_api.decision_evaluation import company_decision_evaluation
from portfolio_api.domain import queries as q
from portfolio_api.domain import schemas as s
from portfolio_api.domain import services as operations
from portfolio_api.domain.models import (
    Company,
    EarningsReleaseDraft,
    ExpectationReviewDecision,
    FilingInspection,
    FinancialModel,
    ForecastAccuracyMetric,
    ForecastAccuracySourceType,
    FundamentalPeriodType,
    Lifecycle,
    ModelInputEvidence,
    ModelReviewTurn,
    OperationalJobRequest,
    Portfolio,
    RankingType,
    ResearchPeriodType,
    ResearchTriggerType,
    ReturnMethodologyDefinition,
    ScoreDimension,
    SourceDocument,
    SourceDocumentType,
    now,
)
from portfolio_api.execution_pace import create_execution_pace_run
from portfolio_api.execution_review import (
    ExecutionReviewRead,
    ProposalAllocationRead,
    proposal_allocation,
)
from portfolio_api.execution_review_worker import execution_review_read, execution_reviews_enabled
from portfolio_api.expected_return_attribution import company_expected_return_attribution
from portfolio_api.export_transaction_corrections import ExportCorrectionReview
from portfolio_api.filing_documents import filing_documents
from portfolio_api.financial_statements import company_financial_statements
from portfolio_api.forecast_accuracy import company_forecast_accuracy
from portfolio_api.google_sheets_sync import (
    accept_sync_candidate,
    google_sheets_status,
    list_sync_candidates,
    list_sync_runs,
    preview_sync_candidate,
    reject_sync_candidate,
    run_sync_check,
    test_google_sheets_connection,
)
from portfolio_api.historical_bootstrap_review import (
    latest_historical_bootstrap_review,
    reconcile_historical_checkpoint,
)
from portfolio_api.investment_thesis import (
    company_investment_thesis,
    publish_investment_thesis_revision,
    thesis_revision_read,
)
from portfolio_api.manual_operations import (
    company_refresh_options,
    create_job_request,
    job_request_read,
    list_job_requests,
    retry_job_request,
)
from portfolio_api.market_data_bootstrap import (
    MarketDataBootstrapError,
    _load_crosswalk,
    _validate_date_window,
    preview_market_data_bootstrap,
)
from portfolio_api.market_data_ingestion import CROSSWALK_PATH
from portfolio_api.market_expectations import MarketExpectationsResult
from portfolio_api.model_migration_status import company_model_migration_status
from portfolio_api.operations_coverage import OperationsCoverage, operations_coverage
from portfolio_api.portfolio_decisions import HoldingDecision, portfolio_decisions
from portfolio_api.portfolio_exposures import portfolio_exposures
from portfolio_api.portfolio_risk import PortfolioRiskRead, RiskWindow, portfolio_risk
from portfolio_api.portfolio_sheet_sync import (
    PortfolioSheetPublishError,
    publish_portfolio_state,
    require_sheet_publication_available,
)
from portfolio_api.recurring_operations import (
    JOB_STALE_AFTER,
    process_manual_job_requests,
    recurring_operations_status,
)
from portfolio_api.reported_fundamentals import METRIC_DEFINITIONS
from portfolio_api.research_agent_operations import (
    ResearchAgentOperationError,
    deliver_agent_work,
    list_agent_events,
    proposal_status,
    record_agent_acknowledgment,
    record_delivery_failure,
    record_portfolio_sheet_delivery,
    record_sheet_agent_work_deliveries,
    record_sheet_delivery_failure,
    record_thesis_sheet_deliveries,
    run_acknowledgment_inbox_check,
    work_event_read,
)
from portfolio_api.research_forecasts import (
    company_research,
    publish_research_revision,
    research_revision_read,
)
from portfolio_api.research_queue import (
    complete_research_queue_task,
    get_research_queue,
    research_queue_history,
)
from portfolio_api.research_sheet_sync import (
    accept_research_candidate,
    check_research_sync_connection,
    list_research_sync_candidates,
    list_research_sync_runs,
    preview_research_candidate,
    reject_research_candidate,
    research_sync_status,
    run_research_sync_check,
)
from portfolio_api.research_triggers import (
    list_research_triggers,
    normalize_trigger_cutoff,
    refresh_research_triggers,
    research_trigger_context,
)
from portfolio_api.return_hurdle import calculate_return_hurdle, model_return_hurdle
from portfolio_api.return_semantics import methodology_payload
from portfolio_api.risk_assessments import (
    accept_risk_candidate,
    company_risk_assessments,
    list_risk_sync_candidates,
    list_risk_sync_runs,
    portfolio_risk_assessments,
    preview_risk_candidate,
    reject_risk_candidate,
    risk_sync_status,
    run_risk_sync_check,
    test_risk_sync_connection,
)
from portfolio_api.settings import Settings
from portfolio_api.shared_exposures_agent import SharedExposuresResult
from portfolio_api.source_documents import create_company_source_document
from portfolio_api.temporal_alignment import company_temporal_alignment
from portfolio_api.thesis_watch_sheet_sync import publish_thesis_watch_feed

router = APIRouter(prefix="/v1", tags=["Portfolio research"])


def session_for(request: Request) -> Iterator[Session]:
    engine = cast(Engine | None, request.app.state.database_engine)
    yield from _transaction(engine)


def _transaction(engine: Engine | None) -> Iterator[Session]:
    if engine is None:
        raise HTTPException(503, "Database is unavailable; configure the local environment")
    with Session(engine, expire_on_commit=False) as session:
        try:
            yield session
            session.commit()
        except operations.DomainError as error:
            session.rollback()
            raise HTTPException(error.status, error.detail) from None
        except IntegrityError:
            session.rollback()
            raise HTTPException(
                409, "The operation conflicts with existing identity or historical records"
            ) from None
        except SQLAlchemyError:
            session.rollback()
            raise HTTPException(503, "Database is unavailable or migrations are required") from None


Db = Annotated[Session, Depends(session_for, scope="function")]


def reject_unavailable_sheet_publication() -> None:
    try:
        require_sheet_publication_available()
    except PortfolioSheetPublishError as error:
        raise HTTPException(error.status, f"{error.code}: {error}") from None


def ledger_session_for(request: Request) -> Iterator[Session]:
    engine = cast(Engine | None, request.app.state.database_engine)
    if engine is None:
        raise HTTPException(503, "Database is unavailable; configure the local environment")
    try:
        with engine.connect().execution_options(isolation_level="REPEATABLE READ") as connection:
            driver = cast(
                PsycopgConnection[tuple[object, ...]], connection.connection.driver_connection
            )
            previous_read_only = driver.read_only
            try:
                # SQLAlchemy's postgresql_readonly reset forces False. Retain the
                # exact psycopg default (including None) for already read-only pools.
                driver.read_only = True
                with connection.begin(), Session(bind=connection, autoflush=False) as session:
                    yield session
            finally:
                if not connection.invalidated:
                    driver.read_only = previous_read_only
    except operations.DomainError as error:
        raise HTTPException(error.status, error.detail) from None
    except (SQLAlchemyError, PsycopgError):
        raise HTTPException(503, "Database is unavailable or migrations are required") from None


LedgerDb = Annotated[Session, Depends(ledger_session_for, scope="function")]


def ledger_write_session_for(request: Request) -> Iterator[Session]:
    settings = cast(Settings, request.app.state.settings)
    production = (
        settings.app_env == "production" or settings.database_target_environment == "production"
    )
    if production and not settings.database_production_writes_authorized:
        raise HTTPException(403, "Production ledger writes require separate owner authorization")
    try:
        yield from session_for(request)
    except DatabaseWriteTargetError:
        raise HTTPException(
            403, "Ledger writes are blocked by database target safeguards"
        ) from None


LedgerWriteDb = Annotated[Session, Depends(ledger_write_session_for, scope="function")]


def _owner_portfolio_session(request: Request, token: str, operation: str) -> Iterator[Session]:
    settings = cast(Settings, request.app.state.settings)
    if settings.app_env != "production" and settings.database_target_environment != "production":
        yield from session_for(request)
        return
    if settings.app_env != "production" or settings.database_target_environment != "production":
        raise HTTPException(
            403, "The owner portfolio write target is not configured for production."
        )
    model_proposal_auth.require_reviewer(request, token)
    engine = create_database_engine(settings, write_operation=operation)
    try:
        yield from _transaction(engine)
    except DatabaseWriteTargetError:
        raise HTTPException(
            403, "The owner portfolio write target could not be verified."
        ) from None
    finally:
        if engine is not None:
            engine.dispose()


def holdings_confirmation_session_for(
    request: Request, token: str = Header(default="", alias="X-Model-Proposal-Token")
) -> Iterator[Session]:
    yield from _owner_portfolio_session(request, token, HOLDINGS_CONFIRMATION_WRITE_OPERATION)


def activity_write_session_for(
    request: Request, token: str = Header(default="", alias="X-Model-Proposal-Token")
) -> Iterator[Session]:
    yield from _owner_portfolio_session(request, token, ACTIVITY_WRITE_OPERATION)


ActivityWriteDb = Annotated[Session, Depends(activity_write_session_for, scope="function")]


def model_proposal_agent_identity(
    request: Request,
    token: str = Header(default="", alias="X-Model-Proposal-Token"),
) -> str:
    return model_proposal_auth.require_agent(request, token)


def model_proposal_reviewer_identity(
    request: Request,
    token: str = Header(default="", alias="X-Model-Proposal-Token"),
) -> str:
    return model_proposal_auth.require_reviewer(request, token)


def model_review_session_for(
    request: Request,
    proposal_id: UUID,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> Iterator[Session]:
    settings = cast(Settings, request.app.state.settings)
    if (
        settings.database_target_environment != "production"
        or settings.database_production_writes_authorized
    ):
        yield from session_for(request)
        return
    if settings.app_env != "production":
        raise HTTPException(403, "Production review is not enabled for this proposal.")
    release_proposal = proposal_id != settings.model_proposal_review_write_id
    if release_proposal:
        if request.app.state.database_engine is None:
            raise HTTPException(403, "Production review is not enabled for this proposal.")
        with contextmanager(ledger_session_for)(request) as reader:
            linked = reader.scalar(
                select(EarningsReleaseDraft.id).where(
                    EarningsReleaseDraft.proposal_id == proposal_id,
                    EarningsReleaseDraft.publication_id.is_not(None),
                )
            )
            if linked is None:
                linked = reader.scalar(
                    select(ExpectationReviewDecision.id).where(
                        ExpectationReviewDecision.proposal_id == proposal_id
                    )
                )
            if linked is None:
                linked = reader.scalar(
                    select(ModelReviewTurn.assessment_id).where(
                        ModelReviewTurn.proposal_id == proposal_id
                    )
                )
            if linked is None:
                raise HTTPException(403, "Production review is not enabled for this proposal.")
    engine = create_database_engine(
        settings,
        write_operation=(
            "reviewer_earnings_publication"
            if release_proposal
            else f"model_proposal_review.{proposal_id}"
        ),
    )
    try:
        yield from _transaction(engine)
    finally:
        if engine is not None:
            engine.dispose()


ModelReviewDb = Annotated[Session, Depends(model_review_session_for, scope="function")]


def model_proposal_reader_identity(
    request: Request,
    token: str = Header(default="", alias="X-Model-Proposal-Token"),
) -> tuple[model_proposal_auth.ProposalRole, str]:
    return model_proposal_auth.require_proposal_reader(request, token)


def observation_proposal_agent_identity(
    request: Request,
    token: str = Header(default="", alias="X-Observation-Proposal-Token"),
) -> str:
    return observation_proposal_auth.require_agent(request, token)


def observation_proposal_reviewer_identity(
    request: Request,
    token: str = Header(default="", alias="X-Observation-Proposal-Token"),
) -> str:
    return observation_proposal_auth.require_reviewer(request, token)


def observation_proposal_reader_identity(
    request: Request,
    token: str = Header(default="", alias="X-Observation-Proposal-Token"),
) -> tuple[observation_proposal_auth.Role, str]:
    return observation_proposal_auth.require_reader(request, token)


def observation_proposal_acceptance_identity(
    request: Request,
    token: str = Header(default="", alias="X-Observation-Proposal-Token"),
) -> str:
    return observation_proposal_auth.require_acceptance(request, token)


@router.post(
    "/google-sheets-observation-sync/check",
    response_model=observation_sheet_sync.ObservationSheetCheck,
)
def post_google_sheets_observation_sync_check(
    request: Request,
    db: Db,
) -> observation_sheet_sync.ObservationSheetCheck:
    settings = cast(Settings, request.app.state.settings)
    return observation_sheet_sync.check_observation_inbox(db, settings)


@router.get("/portfolios/{portfolio_id}/earnings-inbox", response_model=earnings.Inbox)
def get_earnings_inbox(
    portfolio_id: UUID,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: LedgerDb,
) -> earnings.Inbox:
    return earnings.earnings_inbox(db, portfolio_id)


@router.post("/portfolios/{portfolio_id}/earnings-inbox/preview")
def preview_earnings_batch(
    portfolio_id: UUID,
    value: earnings_publication.BatchInput,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: LedgerDb,
) -> earnings_publication.BatchResult:
    return earnings_publication.review_batch(db, portfolio_id, value)


def scoped_earnings_reviewer(request: Request) -> bool:
    settings = cast(Settings, request.app.state.settings)
    return settings.app_env == "production" and not settings.database_production_writes_authorized


def earnings_publish_session(
    request: Request, reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)]
) -> Iterator[Session]:
    settings = cast(Settings, request.app.state.settings)
    if settings.app_env != "production":
        yield from session_for(request)
        return
    engine = create_database_engine(settings, write_operation="reviewer_earnings_publication")
    try:
        yield from _transaction(engine)
    finally:
        if engine is not None:
            engine.dispose()


@router.post("/portfolios/{portfolio_id}/earnings-inbox/publish")
def publish_earnings_batch(
    portfolio_id: UUID,
    value: earnings_publication.PublishInput,
    db: Annotated[Session, Depends(earnings_publish_session, scope="function")],
) -> earnings_publication.BatchResult:
    return earnings_publication.review_batch(db, portfolio_id, value)


@router.get("/portfolios/{portfolio_id}/earnings-inbox/drafts")
def get_release_drafts(
    portfolio_id: UUID,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: LedgerDb,
) -> list[release_review.Draft]:
    return release_review.pending(db, portfolio_id)


@router.post("/portfolios/{portfolio_id}/earnings-inbox/check/{listing_id}")
def check_issuer_release(
    portfolio_id: UUID,
    listing_id: UUID,
    request: Request,
    db: Annotated[Session, Depends(earnings_publish_session, scope="function")],
) -> release_review.CheckResult:
    from urllib.error import URLError

    try:
        return release_review.check_release(
            db, request.app.state.settings, portfolio_id, listing_id
        )
    except (URLError, TimeoutError, ValueError, KeyError) as error:
        raise HTTPException(
            503,
            "Check the release source, evidence and agent configuration.",
        ) from error


@router.post("/portfolios/{portfolio_id}/earnings-inbox/sensitivity/{listing_id}")
def preview_earnings_sensitivity(
    portfolio_id: UUID,
    listing_id: UUID,
    value: release_review.SensitivityRequest,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: LedgerDb,
) -> release_review.ReleaseImpact:
    return release_review.sensitivity(db, portfolio_id, listing_id, value)


@router.post("/portfolios/{portfolio_id}/earnings-inbox/drafts/{draft_id}/preview")
def preview_release_draft(
    portfolio_id: UUID,
    draft_id: UUID,
    value: release_review.DraftPreviewRequest,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: LedgerDb,
) -> release_review.DraftPreview:
    return release_review.preview_draft(db, portfolio_id, draft_id, value.snapshot_id)


@router.post("/portfolios/{portfolio_id}/earnings-inbox/drafts/{draft_id}/publish")
def publish_release_draft(
    portfolio_id: UUID,
    draft_id: UUID,
    value: release_review.DraftDecision,
    db: Annotated[Session, Depends(earnings_publish_session, scope="function")],
) -> UUID:
    return release_review.publish_draft(db, portfolio_id, draft_id, value.snapshot_id, value.digest)


@router.get(
    "/google-sheets-research-sync/status",
    response_model=s.GoogleSheetsResearchSyncStatusRead,
)
def get_google_sheets_research_sync_status(db: Db) -> s.GoogleSheetsResearchSyncStatusRead:
    return research_sync_status(db, Settings())


@router.post(
    "/google-sheets-research-sync/connection-test",
    response_model=s.GoogleSheetsResearchConnectionTestRead,
)
def post_google_sheets_research_connection_test() -> s.GoogleSheetsResearchConnectionTestRead:
    return check_research_sync_connection(Settings())


@router.post(
    "/google-sheets-research-sync/check",
    response_model=s.GoogleSheetsResearchSyncCheckRead,
)
def post_google_sheets_research_sync_check(db: Db) -> s.GoogleSheetsResearchSyncCheckRead:
    return run_research_sync_check(db, Settings())


@router.get(
    "/google-sheets-research-sync/runs",
    response_model=list[s.GoogleSheetsResearchSyncRunRead],
)
def get_google_sheets_research_sync_runs(
    db: Db, limit: Annotated[int, Query(ge=1, le=100)] = 25
) -> list[s.GoogleSheetsResearchSyncRunRead]:
    return list_research_sync_runs(db, limit)


@router.get(
    "/google-sheets-research-sync/candidates",
    response_model=list[s.GoogleSheetsResearchCandidateRead],
)
def get_google_sheets_research_sync_candidates(
    db: Db,
    status: Annotated[
        str | None,
        Query(pattern="^(PENDING|READY|CONFLICT|INVALID|ACCEPTED|REJECTED)$"),
    ] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[s.GoogleSheetsResearchCandidateRead]:
    return list_research_sync_candidates(db, status, limit)


@router.post(
    "/google-sheets-research-sync/candidates/{candidate_id}/preview",
    response_model=s.GoogleSheetsResearchCandidateRead,
)
def post_google_sheets_research_candidate_preview(
    candidate_id: UUID, db: Db
) -> s.GoogleSheetsResearchCandidateRead:
    return preview_research_candidate(db, candidate_id)


@router.post(
    "/google-sheets-research-sync/candidates/{candidate_id}/accept",
    response_model=s.GoogleSheetsResearchCandidateRead,
)
def post_google_sheets_research_candidate_accept(
    candidate_id: UUID, value: s.GoogleSheetsResearchSyncReviewRequest, db: Db
) -> s.GoogleSheetsResearchCandidateRead:
    return accept_research_candidate(db, candidate_id, value.reviewer, value.reviewer_note)


@router.post(
    "/google-sheets-research-sync/candidates/{candidate_id}/reject",
    response_model=s.GoogleSheetsResearchCandidateRead,
)
def post_google_sheets_research_candidate_reject(
    candidate_id: UUID, value: s.GoogleSheetsResearchSyncRejectRequest, db: Db
) -> s.GoogleSheetsResearchCandidateRead:
    return reject_research_candidate(db, candidate_id, value.reviewer, value.reviewer_note)


@router.get("/google-sheets-sync/status", response_model=s.GoogleSheetsSyncStatusRead)
def get_google_sheets_sync_status(db: Db) -> s.GoogleSheetsSyncStatusRead:
    return google_sheets_status(db, Settings())


@router.post(
    "/google-sheets-sync/connection-test",
    response_model=s.GoogleSheetsConnectionTestRead,
)
def post_google_sheets_connection_test() -> s.GoogleSheetsConnectionTestRead:
    return test_google_sheets_connection(Settings())


@router.post("/google-sheets-sync/check", response_model=s.GoogleSheetsSyncCheckRead)
def post_google_sheets_sync_check(db: Db) -> s.GoogleSheetsSyncCheckRead:
    return run_sync_check(db, Settings())


@router.get("/google-sheets-risk-sync/status", response_model=s.GoogleSheetsRiskSyncStatusRead)
def get_google_sheets_risk_sync_status(db: Db) -> s.GoogleSheetsRiskSyncStatusRead:
    return risk_sync_status(db, Settings())


@router.post(
    "/google-sheets-risk-sync/connection-test",
    response_model=s.GoogleSheetsConnectionTestRead,
)
def post_google_sheets_risk_connection_test() -> s.GoogleSheetsConnectionTestRead:
    return test_risk_sync_connection(Settings())


@router.post("/google-sheets-risk-sync/check", response_model=s.GoogleSheetsRiskSyncCheckRead)
def post_google_sheets_risk_sync_check(db: Db) -> s.GoogleSheetsRiskSyncCheckRead:
    return run_risk_sync_check(db, Settings())


@router.get("/google-sheets-risk-sync/runs", response_model=list[s.GoogleSheetsRiskSyncRunRead])
def get_google_sheets_risk_sync_runs(
    db: Db, limit: Annotated[int, Query(ge=1, le=100)] = 25
) -> list[s.GoogleSheetsRiskSyncRunRead]:
    return list_risk_sync_runs(db, limit)


@router.get(
    "/google-sheets-risk-sync/candidates",
    response_model=list[s.GoogleSheetsRiskCandidateRead],
)
def get_google_sheets_risk_sync_candidates(
    db: Db,
    status: Annotated[
        str | None,
        Query(pattern="^(PENDING|READY|STALE_BASELINE|CONFLICT|INVALID|ACCEPTED|REJECTED)$"),
    ] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[s.GoogleSheetsRiskCandidateRead]:
    return list_risk_sync_candidates(db, status, limit)


@router.post(
    "/google-sheets-risk-sync/candidates/{candidate_id}/preview",
    response_model=s.GoogleSheetsRiskCandidateRead,
)
def post_google_sheets_risk_candidate_preview(
    candidate_id: UUID, db: Db
) -> s.GoogleSheetsRiskCandidateRead:
    return preview_risk_candidate(db, candidate_id)


@router.post(
    "/google-sheets-risk-sync/candidates/{candidate_id}/accept",
    response_model=s.GoogleSheetsRiskCandidateRead,
)
def post_google_sheets_risk_candidate_accept(
    candidate_id: UUID, value: s.GoogleSheetsRiskSyncReviewRequest, db: Db
) -> s.GoogleSheetsRiskCandidateRead:
    return accept_risk_candidate(
        db,
        candidate_id,
        value.reviewer,
        value.reviewer_note,
        value.acknowledge_stale_baseline,
    )


@router.post(
    "/google-sheets-risk-sync/candidates/{candidate_id}/reject",
    response_model=s.GoogleSheetsRiskCandidateRead,
)
def post_google_sheets_risk_candidate_reject(
    candidate_id: UUID, value: s.GoogleSheetsRiskSyncRejectRequest, db: Db
) -> s.GoogleSheetsRiskCandidateRead:
    return reject_risk_candidate(db, candidate_id, value.reviewer, value.reviewer_note)


@router.post(
    "/google-sheets-sync/portfolio-state/publish",
    response_model=s.GoogleSheetsPortfolioStatePublishRead,
)
def post_google_sheets_portfolio_state_publish(
    value: s.GoogleSheetsPortfolioStatePublishRequest, db: Db
) -> s.GoogleSheetsPortfolioStatePublishRead | JSONResponse:
    reject_unavailable_sheet_publication()
    try:
        result = publish_portfolio_state(db, value.portfolio_id, Settings())
        response = s.GoogleSheetsPortfolioStatePublishRead.model_validate(result.__dict__)
        record_portfolio_sheet_delivery(db, response)
        return response
    except PortfolioSheetPublishError as error:
        record_sheet_delivery_failure(
            db,
            role="MODEL_ALLOCATION_STEWARD",
            work_type="PORTFOLIO_STATE",
            work_key=str(value.portfolio_id),
            attempt_id=str(uuid4()),
            reason=f"{error.code}: {error}",
            fingerprint_source={"portfolio_id": str(value.portfolio_id)},
        )
        return JSONResponse(
            status_code=error.status,
            content={"detail": f"{error.code}: {error}"},
        )


@router.post(
    "/google-sheets-sync/thesis-watch/publish",
    response_model=s.GoogleSheetsThesisWatchPublishRead,
)
def post_google_sheets_thesis_watch_publish(
    value: s.GoogleSheetsThesisWatchPublishRequest, db: Db
) -> s.GoogleSheetsThesisWatchPublishRead | JSONResponse:
    reject_unavailable_sheet_publication()
    try:
        result = publish_thesis_watch_feed(db, Settings(), limit=value.limit, offset=value.offset)
        record_thesis_sheet_deliveries(db, result)
        return result
    except PortfolioSheetPublishError as error:
        record_sheet_delivery_failure(
            db,
            role="PORTFOLIO_THESIS_SENTINEL",
            work_type="TRIGGER",
            work_key=f"THESIS_WATCH_FEED:{value.offset}:{value.limit}",
            attempt_id=str(uuid4()),
            reason=f"{error.code}: {error}",
            fingerprint_source={"offset": value.offset, "limit": value.limit},
        )
        return JSONResponse(
            status_code=error.status,
            content={"detail": f"{error.code}: {error}"},
        )


@router.get("/google-sheets-sync/runs", response_model=list[s.GoogleSheetsSyncRunRead])
def get_google_sheets_sync_runs(
    db: Db, limit: Annotated[int, Query(ge=1, le=100)] = 25
) -> list[s.GoogleSheetsSyncRunRead]:
    return list_sync_runs(db, limit)


@router.get(
    "/google-sheets-sync/candidates",
    response_model=list[s.GoogleSheetsSyncCandidateRead],
)
def get_google_sheets_sync_candidates(
    db: Db,
    status: Annotated[
        str | None,
        Query(pattern="^(PENDING|READY|CONFLICT|INVALID|NO_CHANGES|ACCEPTED|REJECTED)$"),
    ] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> list[s.GoogleSheetsSyncCandidateRead]:
    return list_sync_candidates(db, status, limit)


@router.post(
    "/google-sheets-sync/candidates/{candidate_id}/preview",
    response_model=s.GoogleSheetsSyncCandidateRead,
)
def post_google_sheets_candidate_preview(
    candidate_id: UUID, db: Db
) -> s.GoogleSheetsSyncCandidateRead:
    return preview_sync_candidate(db, candidate_id)


@router.post(
    "/google-sheets-sync/candidates/{candidate_id}/accept",
    response_model=s.GoogleSheetsSyncCandidateRead,
)
def post_google_sheets_candidate_accept(
    candidate_id: UUID, value: s.GoogleSheetsSyncReviewRequest, db: Db
) -> s.GoogleSheetsSyncCandidateRead:
    return accept_sync_candidate(
        db,
        candidate_id,
        value.reviewer,
        value.decision_note,
        preview_fingerprint=value.preview_fingerprint,
    )


@router.post(
    "/google-sheets-sync/candidates/{candidate_id}/reject",
    response_model=s.GoogleSheetsSyncCandidateRead,
)
def post_google_sheets_candidate_reject(
    candidate_id: UUID, value: s.GoogleSheetsSyncRejectRequest, db: Db
) -> s.GoogleSheetsSyncCandidateRead:
    return reject_sync_candidate(db, candidate_id, value.reviewer, value.decision_note)


@router.get("/return-methodologies", response_model=s.ReturnMethodologiesRead)
def get_return_methodologies(db: Db) -> s.ReturnMethodologiesRead:
    definitions = list(
        db.scalars(
            select(ReturnMethodologyDefinition).order_by(
                ReturnMethodologyDefinition.code, ReturnMethodologyDefinition.version
            )
        )
    )
    payload = methodology_payload()
    return s.ReturnMethodologiesRead(
        definitions=[s.ReturnMethodologyRead.model_validate(row) for row in definitions],
        rules=[
            s.ReturnComparabilityRuleRead.model_validate(item)
            for item in cast(list[dict[str, str]], payload["rules"])
        ],
        currency_policy=str(payload["currency_policy"]),
    )


@router.get("/attention", response_model=s.AttentionFeedRead)
def get_attention_feed(
    db: Db,
    company_id: UUID | None = None,
    event_type: Annotated[
        str | None,
        Query(
            pattern="^(MODEL_REVISION|MODEL_OUTPUT_IMPORT|EXPECTED_IRR_CHANGE|CONSENSUS_REVISION|NEW_FILING|PRICE_MOVE|RANK_CHANGE|EXECUTION_PACE_CHANGE|DATA_QUALITY|RISK_ASSESSMENT)$"
        ),
    ] = None,
    lifecycle: Lifecycle | None = None,
    severity: Annotated[str | None, Query(pattern="^(HIGH|MEDIUM|LOW)$")] = None,
    status: Annotated[str | None, Query(pattern="^(REVIEW|INFORMATIONAL)$")] = None,
    lookback_days: Annotated[int, Query(ge=1, le=365)] = 30,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> s.AttentionFeedRead:
    return attention_feed(
        db,
        company_id=company_id,
        event_type=event_type,
        lifecycle=lifecycle,
        severity=severity,
        status=status,
        lookback_days=lookback_days,
        limit=limit,
    )


def _validate_market_cutoffs(as_of: date | datetime | None, known_at: datetime | None) -> None:
    for name, value in (("as_of", as_of), ("known_at", known_at)):
        if isinstance(value, datetime) and (value.tzinfo is None or value.utcoffset() is None):
            raise HTTPException(422, f"{name} must include a timezone offset")


@router.get("/universe", response_model=list[s.CompanyRead])
def get_universe(
    db: Db,
    lifecycle: Lifecycle | None = None,
    search: Annotated[str | None, Query(max_length=200)] = None,
) -> list[s.CompanyRead]:
    return q.universe(db, lifecycle, search)


@router.get("/universe/score-summary", response_model=list[s.UniverseScoreSummary])
def get_universe_score_summary(
    db: Db,
    lifecycle: Lifecycle | None = None,
    search: Annotated[str | None, Query(max_length=200)] = None,
) -> list[s.UniverseScoreSummary]:
    return q.universe_score_summary(db, lifecycle, search)


@router.get("/universe/ranking-summary", response_model=list[s.UniverseRankingSummary])
def get_universe_ranking_summary(
    db: Db,
    lifecycle: Lifecycle | None = None,
    search: Annotated[str | None, Query(max_length=200)] = None,
) -> list[s.UniverseRankingSummary]:
    return q.universe_ranking_summary(db, lifecycle, search)


@router.get(
    "/candidate-pipeline",
    response_model=list[s.CandidatePipelineQueueEntry],
)
def get_candidate_pipeline(
    db: Db, search: Annotated[str | None, Query(max_length=200)] = None
) -> list[s.CandidatePipelineQueueEntry]:
    return candidate_research.candidate_pipeline_queue(db, search)


@router.get(
    "/companies/{company_id}/candidate-pipeline",
    response_model=s.CompanyCandidatePipelineRead,
)
def get_company_candidate_pipeline(company_id: UUID, db: Db) -> s.CompanyCandidatePipelineRead:
    try:
        return candidate_research.company_candidate_pipeline(db, company_id)
    except operations.DomainError as error:
        raise HTTPException(error.status, error.detail) from None


@router.post(
    "/companies/{company_id}/candidate-pipeline-revisions",
    response_model=s.CandidatePipelinePublicationResult,
    status_code=201,
)
def post_candidate_pipeline_revision(
    company_id: UUID,
    value: s.CandidatePipelineRevisionCreate,
    db: Db,
    response: Response,
) -> s.CandidatePipelinePublicationResult:
    try:
        revision, result = candidate_research.record_candidate_pipeline_revision(
            db, company_id, value
        )
        if result == "ALREADY_RECORDED":
            response.status_code = 200
        return s.CandidatePipelinePublicationResult(
            result=result,
            revision=candidate_research.revision_read(db, company_id, revision.id),
        )
    except operations.DomainError as error:
        raise HTTPException(error.status, error.detail) from None


@router.get("/research-queue", response_model=s.ResearchQueueRead)
def get_research_review_queue(
    db: Db,
    lifecycle: Lifecycle | None = None,
    search: Annotated[str | None, Query(max_length=200)] = None,
    include_complete: bool = False,
) -> s.ResearchQueueRead:
    return get_research_queue(
        db, lifecycle=lifecycle, search=search, include_complete=include_complete
    )


@router.get("/research-triggers", response_model=s.ResearchTriggerReadResult)
def get_research_triggers(
    db: Db,
    as_of: datetime | None = None,
    company_id: UUID | None = None,
    trigger_type: ResearchTriggerType | None = None,
    processing_state: Annotated[
        str | None, Query(pattern="^(OPEN|REVIEWED|SUPERSEDED|STALE)$")
    ] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0, le=5000)] = 0,
) -> s.ResearchTriggerReadResult:
    try:
        cutoff = normalize_trigger_cutoff(as_of)
        return list_research_triggers(
            db,
            as_of=cutoff,
            company_id=company_id,
            trigger_type=trigger_type,
            processing_state=processing_state,
            limit=limit,
            offset=offset,
        )
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


@router.get(
    "/research-triggers/{trigger_id}/context",
    response_model=s.ResearchTriggerContextRead,
)
def get_research_trigger_context(trigger_id: UUID, db: Db) -> s.ResearchTriggerContextRead:
    try:
        return research_trigger_context(db, trigger_id)
    except ValueError as error:
        raise HTTPException(404, str(error)) from None


@router.post("/research-triggers/refresh", response_model=s.ResearchTriggerRefreshResult)
def post_research_triggers_refresh(
    db: Db,
    as_of: datetime | None = None,
    company_id: UUID | None = None,
    lookback_days: Annotated[int, Query(ge=1, le=365)] = 30,
) -> s.ResearchTriggerRefreshResult:
    try:
        cutoff = normalize_trigger_cutoff(as_of)
        return refresh_research_triggers(
            db,
            as_of=cutoff,
            lookback_days=lookback_days,
            company_id=company_id,
        )
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


@router.get("/research-queue/history", response_model=list[s.ResearchQueueCompletionRead])
def get_research_review_history(
    db: Db, limit: Annotated[int, Query(ge=1, le=500)] = 100
) -> list[s.ResearchQueueCompletionRead]:
    return research_queue_history(db, limit=limit)


@router.post(
    "/research-agent-operations/{agent_role}/work",
    response_model=s.ResearchAgentWorkContractV1,
)
def post_research_agent_work(
    agent_role: s.ResearchAgentRoleValue,
    value: s.ResearchAgentWorkRequest,
    db: Db,
) -> s.ResearchAgentWorkContractV1:
    try:
        return deliver_agent_work(db, agent_role, value)
    except ResearchAgentOperationError as error:
        raise HTTPException(error.status, error.detail) from None


@router.post(
    "/google-sheets-agent-operations/{agent_role}/work/publish",
    response_model=s.GoogleSheetsAgentWorkPublishRead,
)
def post_google_sheets_agent_work_publish(
    agent_role: s.ResearchAgentRoleValue,
    value: s.GoogleSheetsAgentWorkPublishRequest,
    db: Db,
) -> s.GoogleSheetsAgentWorkPublishRead | JSONResponse:
    reject_unavailable_sheet_publication()
    work_request = s.ResearchAgentWorkRequest(
        as_of=value.as_of,
        limit=value.limit,
        offset=value.offset,
        portfolio_id=value.portfolio_id,
    )
    try:
        work = deliver_agent_work(db, agent_role, work_request, channel="GOOGLE_SHEETS")
        result = publish_agent_work_feed(db, work, Settings())
        if result.read_back_verified:
            record_sheet_agent_work_deliveries(db, work, result.published_at)
        return result
    except PortfolioSheetPublishError as error:
        for item in work.items:
            record_delivery_failure(
                db,
                role=work.agent_role,
                work_type=item.work_type,
                work_key=item.work_key,
                fingerprint=item.work_fingerprint,
                attempt_id=str(uuid4()),
                channel="GOOGLE_SHEETS",
                reason=f"{error.code}: {error}",
            )
        return JSONResponse(
            status_code=error.status,
            content={"detail": f"{error.code}: {error}"},
        )
    except ResearchAgentOperationError as error:
        raise HTTPException(error.status, error.detail) from None


@router.post(
    "/research-agent-operations/acknowledgments",
    response_model=s.ResearchAgentAcknowledgmentResult,
)
def post_research_agent_acknowledgment(
    value: s.ResearchAgentAcknowledgmentContractV1, db: Db
) -> s.ResearchAgentAcknowledgmentResult:
    try:
        return record_agent_acknowledgment(db, value)
    except ResearchAgentOperationError as error:
        raise HTTPException(error.status, error.detail) from None


@router.post(
    "/research-agent-operations/delivery-failures",
    response_model=s.ResearchAgentDeliveryFailureResult,
)
def post_research_agent_delivery_failure(
    value: s.ResearchAgentDeliveryFailure, db: Db
) -> s.ResearchAgentDeliveryFailureResult:
    try:
        event, result = record_delivery_failure(
            db,
            role=value.agent_role,
            work_type=value.work_type,
            work_key=value.work_key,
            fingerprint=value.work_fingerprint,
            attempt_id=value.attempt_id,
            channel=value.channel,
            reason=value.reason,
            observed_at=value.observed_at,
        )
        return s.ResearchAgentDeliveryFailureResult(result=result, event=work_event_read(event))
    except ResearchAgentOperationError as error:
        raise HTTPException(error.status, error.detail) from None


@router.get(
    "/research-agent-operations/events",
    response_model=list[s.ResearchAgentWorkEventRead],
)
def get_research_agent_events(
    db: Db,
    agent_role: str | None = None,
    work_key: Annotated[str | None, Query(max_length=500)] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[s.ResearchAgentWorkEventRead]:
    try:
        return list_agent_events(db, role=agent_role, work_key=work_key, limit=limit)
    except ResearchAgentOperationError as error:
        raise HTTPException(error.status, error.detail) from None


@router.get(
    "/research-agent-operations/proposals/{proposal_domain}/{candidate_id}",
    response_model=s.ResearchAgentProposalStatusRead,
)
def get_research_agent_proposal_status(
    proposal_domain: s.ResearchAgentProposalDomain,
    candidate_id: UUID,
    db: Db,
) -> s.ResearchAgentProposalStatusRead:
    try:
        return proposal_status(db, proposal_domain, candidate_id)
    except ResearchAgentOperationError as error:
        raise HTTPException(error.status, error.detail) from None


@router.post(
    "/google-sheets-agent-operations/check",
    response_model=s.ResearchAgentAcknowledgmentSyncRead,
)
def post_google_sheets_agent_acknowledgment_check(
    db: Db,
) -> s.ResearchAgentAcknowledgmentSyncRead:
    return run_acknowledgment_inbox_check(db, Settings())


@router.post(
    "/research-queue/{task_id}/complete",
    response_model=s.ResearchQueueCompletionResult,
)
def post_research_queue_completion(
    task_id: Annotated[str, Path(pattern=r"^[0-9a-f]{64}$")],
    value: s.ResearchQueueCompletionCreate,
    db: Db,
) -> s.ResearchQueueCompletionResult:
    try:
        task, result = complete_research_queue_task(db, task_id, value)
        return s.ResearchQueueCompletionResult(result=result, task=task)
    except operations.DomainError as error:
        raise HTTPException(error.status, error.detail) from None


@router.get(
    "/universe/execution-pace-summary",
    response_model=list[s.UniverseExecutionPaceSummary],
)
def get_universe_execution_pace_summary(
    db: Db,
    lifecycle: Lifecycle | None = None,
    search: Annotated[str | None, Query(max_length=200)] = None,
) -> list[s.UniverseExecutionPaceSummary]:
    return q.universe_execution_pace_summary(db, lifecycle, search)


@router.get("/universe/market-summary", response_model=list[s.UniverseMarketSummary])
def get_universe_market_summary(
    db: Db,
    lifecycle: Lifecycle | None = None,
    search: Annotated[str | None, Query(max_length=200)] = None,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> list[s.UniverseMarketSummary]:
    _validate_market_cutoffs(as_of, known_at)
    return q.universe_market_summary(db, lifecycle, search, as_of, known_at)


@router.get("/market-data/status", response_model=s.MarketRefreshStatusRead)
def get_market_refresh_status(db: Db) -> s.MarketRefreshStatusRead:
    return q.market_refresh_status(db)


@router.get("/market-data/bootstrap-scope", response_model=s.MarketBootstrapScopePreviewRead)
def get_market_bootstrap_scope(
    request: Request, db: LedgerDb, start_date: date, end_date: date
) -> s.MarketBootstrapScopePreviewRead:
    """Preview only; never contact a provider or prepare a run."""
    settings = cast(Settings, request.app.state.settings)
    target = settings.database_target_environment
    if target is None:
        raise HTTPException(503, "Database target environment is not configured")
    try:
        _validate_date_window(start_date, end_date)
    except MarketDataBootstrapError as error:
        raise HTTPException(422, str(error)) from None
    try:
        crosswalk, digest = _load_crosswalk(CROSSWALK_PATH)
    except MarketDataBootstrapError:
        raise HTTPException(503, "Reviewed listing mappings are unavailable") from None
    report = preview_market_data_bootstrap(
        db,
        crosswalk=crosswalk,
        crosswalk_sha256=digest,
        start_date=start_date,
        end_date=end_date,
        target_environment=target,
        include_listing_review=True,
    )
    return s.MarketBootstrapScopePreviewRead.model_validate(
        {**report, "checked_at": datetime.now(UTC)}
    )


@router.get("/market-data/historical-bootstrap", response_model=s.HistoricalBootstrapReviewRead)
def get_historical_bootstrap_review(
    db: LedgerDb, run_id: UUID | None = None, offset: Annotated[int, Query(ge=0, le=10000)] = 0
) -> s.HistoricalBootstrapReviewRead:
    try:
        return latest_historical_bootstrap_review(db, run_id=run_id, offset=offset)
    except ValueError as error:
        raise HTTPException(status_code=422, detail="Invalid review page") from error
    except LookupError as error:
        raise HTTPException(status_code=404, detail="Bootstrap run unavailable") from error


@router.get(
    "/market-data/historical-bootstrap/{run_id}/checkpoints/{checkpoint_id}/reconciliation",
    response_model=s.HistoricalBootstrapReconciliationRead,
)
def get_historical_checkpoint_reconciliation(
    db: LedgerDb, run_id: UUID, checkpoint_id: UUID
) -> s.HistoricalBootstrapReconciliationRead:
    try:
        return reconcile_historical_checkpoint(db, run_id, checkpoint_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail="Bootstrap checkpoint unavailable") from error


@router.get(
    "/recurring-operations/status",
    response_model=s.RecurringOperationsStatusRead,
)
def get_recurring_operations_status(request: Request, db: Db) -> s.RecurringOperationsStatusRead:
    settings = cast(Settings, request.app.state.settings)
    return recurring_operations_status(db, settings)


@router.get("/companies/{company_id}/refresh-options", response_model=s.CompanyRefreshOptionsRead)
def get_company_refresh_options(
    company_id: UUID, request: Request, db: Db
) -> s.CompanyRefreshOptionsRead:
    settings = cast(Settings, request.app.state.settings)
    mode: Literal["WORKER", "OPERATOR", "DISABLED"] = "DISABLED"
    if settings.recurring_operations_enabled:
        mode = "WORKER"
    elif settings.manual_operations_enabled:
        mode = "OPERATOR"
    try:
        return company_refresh_options(db, company_id, execution_mode=mode)
    except LookupError as error:
        raise HTTPException(404, str(error)) from None


@router.get("/operations/job-requests", response_model=list[s.OperationalJobRequestRead])
def get_operational_job_requests(
    db: Db,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
) -> list[s.OperationalJobRequestRead]:
    return list_job_requests(db, limit)


@router.get(
    "/companies/{company_id}/job-requests", response_model=list[s.OperationalJobRequestRead]
)
def get_company_job_requests(
    company_id: UUID, db: Db, limit: Annotated[int, Query(ge=1, le=100)] = 30
) -> list[s.OperationalJobRequestRead]:
    if db.get(Company, company_id) is None:
        raise HTTPException(404, "Company was not found.")
    return list_job_requests(db, limit, company_id=company_id)


@router.get("/operations/job-requests/{request_id}", response_model=s.OperationalJobRequestRead)
def get_operational_job_request(request_id: UUID, db: Db) -> s.OperationalJobRequestRead:
    request = db.get(OperationalJobRequest, request_id)
    if request is None:
        raise HTTPException(404, "Operational job request was not found.")
    return job_request_read(db, request)


def _dispatch_price_request(
    request: Request,
    background_tasks: BackgroundTasks,
    settings: Settings,
    job_request: OperationalJobRequest,
    *,
    resume_interrupted: bool = False,
) -> None:
    # Function-scoped database dependency commits before FastAPI runs this task.
    if (
        settings.manual_operations_enabled
        and job_request.job_name in {"MARKET_DATA", "MARKET_AND_FX"}
        and (job_request.status == "QUEUED" or resume_interrupted)
    ):
        background_tasks.add_task(
            process_manual_job_requests,
            request.app.state.database_engine,
            settings,
            request_id=job_request.id,
            job_names=frozenset({job_request.job_name}),
        )


def _held_refresh_available(settings: Settings, portfolio: Portfolio) -> bool:
    return (
        settings.manual_operations_enabled
        and settings.database_target_environment is not None
        and settings.market_data_provider == "YAHOO_FINANCE"
        and not portfolio.is_demo
    )


@router.get(
    "/portfolios/{portfolio_id}/market-refresh", response_model=s.PortfolioMarketRefreshRead
)
def get_portfolio_market_refresh(
    portfolio_id: UUID, request: Request, db: Db
) -> s.PortfolioMarketRefreshRead:
    portfolio = db.get(Portfolio, portfolio_id)
    if portfolio is None:
        raise HTTPException(404, "Portfolio was not found.")
    settings = cast(Settings, request.app.state.settings)
    available = _held_refresh_available(settings, portfolio)
    latest = next(iter(list_job_requests(db, 1, portfolio_id=portfolio_id)), None)
    now_at = datetime.now(UTC)
    can_resume = False
    if latest is not None and available:
        if latest.status == "QUEUED":
            can_resume = (
                latest.next_attempt_at or latest.requested_at + timedelta(minutes=1)
            ) <= now_at
        elif latest.status == "RUNNING" and latest.started_at is not None:
            can_resume = latest.started_at <= now_at - JOB_STALE_AFTER
    return s.PortfolioMarketRefreshRead(
        portfolio_id=portfolio_id, available=available, can_resume=can_resume, latest=latest
    )


@router.post(
    "/portfolios/{portfolio_id}/market-refresh",
    response_model=s.OperationalJobRequestRead,
    status_code=202,
)
def post_portfolio_market_refresh(
    portfolio_id: UUID, request: Request, background_tasks: BackgroundTasks, db: Db
) -> s.OperationalJobRequestRead:
    portfolio = db.get(Portfolio, portfolio_id)
    if portfolio is None:
        raise HTTPException(404, "Portfolio was not found.")
    settings = cast(Settings, request.app.state.settings)
    if not _held_refresh_available(settings, portfolio):
        raise HTTPException(503, "Portfolio market refresh is unavailable in this environment.")
    try:
        job, deduplicated = create_job_request(
            db, s.OperationalJobRequestCreate(job_name="MARKET_AND_FX"), portfolio_id=portfolio_id
        )
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    _dispatch_price_request(
        request,
        background_tasks,
        settings,
        job,
        resume_interrupted=(
            job.status == "RUNNING"
            and job.started_at is not None
            and job.started_at <= datetime.now(UTC) - JOB_STALE_AFTER
        ),
    )
    return job_request_read(db, job, deduplicated=deduplicated)


@router.post(
    "/operations/job-requests",
    response_model=s.OperationalJobRequestRead,
    status_code=202,
)
def post_operational_job_request(
    request: Request,
    background_tasks: BackgroundTasks,
    value: s.OperationalJobRequestCreate,
    db: Db,
) -> s.OperationalJobRequestRead:
    settings = cast(Settings, request.app.state.settings)
    if not (settings.recurring_operations_enabled or settings.manual_operations_enabled):
        raise HTTPException(
            503,
            "Manual operations are disabled; no refresh request was queued.",
        )
    if value.job_name == "WORKBOOK_SYNC" and not settings.workbook_sync_enabled:
        raise HTTPException(503, "Workbook synchronization is disabled in this environment.")
    try:
        job_request, deduplicated = create_job_request(db, value)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    _dispatch_price_request(request, background_tasks, settings, job_request)
    return job_request_read(db, job_request, deduplicated=deduplicated)


@router.post(
    "/operations/job-requests/{request_id}/retry",
    response_model=s.OperationalJobRequestRead,
    status_code=202,
)
def post_operational_job_request_retry(
    request: Request,
    background_tasks: BackgroundTasks,
    request_id: UUID,
    db: Db,
) -> s.OperationalJobRequestRead:
    settings = cast(Settings, request.app.state.settings)
    if not (settings.recurring_operations_enabled or settings.manual_operations_enabled):
        raise HTTPException(
            503,
            "Manual operations are disabled; no retry was queued.",
        )
    existing = db.get(OperationalJobRequest, request_id)
    if (
        existing is not None
        and existing.job_name == "WORKBOOK_SYNC"
        and not settings.workbook_sync_enabled
    ):
        raise HTTPException(503, "Workbook synchronization is disabled in this environment.")
    try:
        job_request = retry_job_request(db, request_id)
    except LookupError as error:
        raise HTTPException(404, str(error)) from None
    except ValueError as error:
        raise HTTPException(409, str(error)) from None
    _dispatch_price_request(request, background_tasks, settings, job_request)
    return job_request_read(db, job_request)


@router.get(
    "/universe/estimate-momentum-summary",
    response_model=list[s.UniverseEstimateMomentumRead],
)
def get_universe_estimate_momentum_summary(
    db: Db,
    lifecycle: Lifecycle | None = None,
    search: Annotated[str | None, Query(max_length=200)] = None,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> list[s.UniverseEstimateMomentumRead]:
    _validate_market_cutoffs(as_of, known_at)
    return q.universe_estimate_momentum(db, lifecycle, search, as_of, known_at)


@router.get("/universe/model-output-summary", response_model=list[s.UniverseModelOutputSummary])
def get_universe_model_output_summary(
    db: Db,
    lifecycle: Lifecycle | None = None,
    search: Annotated[str | None, Query(max_length=200)] = None,
) -> list[s.UniverseModelOutputSummary]:
    return q.universe_model_output_summary(db, lifecycle, search)


@router.get("/score-definitions", response_model=list[s.ScoreDefinitionRead])
def get_score_definitions(
    db: Db, dimension: ScoreDimension | None = None
) -> list[s.ScoreDefinitionRead]:
    return q.score_definitions(db, dimension)


@router.get("/ranking-definitions", response_model=list[s.RankingDefinitionRead])
def get_ranking_definitions(
    db: Db, ranking_type: RankingType | None = None
) -> list[s.RankingDefinitionRead]:
    return q.ranking_definitions(db, ranking_type)


@router.get("/ranking-runs", response_model=list[s.RankingRunRead])
def get_ranking_runs(db: Db, ranking_type: RankingType | None = None) -> list[s.RankingRunRead]:
    return q.ranking_runs(db, ranking_type)


@router.post("/ranking-runs", response_model=s.RankingRunRead, status_code=201)
def post_ranking_run(value: s.RankingRunCreate, db: Db) -> s.RankingRunRead:
    run = operations.create_ranking_run(db, value)
    return q.ranking_run_read(db, run)


@router.get("/ranking-runs/{run_id}", response_model=s.RankingRunDetailRead)
def get_ranking_run(run_id: UUID, db: Db) -> s.RankingRunDetailRead:
    return q.ranking_run_detail(db, run_id)


@router.get("/execution-pace-runs", response_model=list[s.ExecutionPaceRunRead])
def get_execution_pace_runs(db: Db) -> list[s.ExecutionPaceRunRead]:
    return q.execution_pace_runs(db)


@router.post(
    "/execution-pace-runs",
    response_model=s.ExecutionPaceRunRead,
    status_code=201,
)
def post_execution_pace_run(value: s.ExecutionPaceRunCreate, db: Db) -> s.ExecutionPaceRunRead:
    try:
        run = create_execution_pace_run(db, value)
    except ValueError as error:
        raise HTTPException(409, str(error)) from None
    return q.execution_pace_run_read(db, run)


@router.get("/execution-pace-runs/{run_id}", response_model=s.ExecutionPaceRunDetailRead)
def get_execution_pace_run(run_id: UUID, db: Db) -> s.ExecutionPaceRunDetailRead:
    return q.execution_pace_run_detail(db, run_id)


@router.get(
    "/companies/{company_id}/execution-pace",
    response_model=s.CompanyExecutionPaceRead,
)
def get_company_execution_pace(company_id: UUID, db: Db) -> s.CompanyExecutionPaceRead:
    return q.company_execution_pace(db, company_id)


@router.get("/companies/{company_id}/rankings", response_model=s.CompanyRankingsRead)
def get_company_rankings(
    company_id: UUID, db: Db, ranking_type: RankingType | None = None
) -> s.CompanyRankingsRead:
    return q.company_rankings(db, company_id, ranking_type)


@router.get("/companies/{company_id}/scores/current", response_model=list[s.ScoreCurrentRead])
def get_current_scores(company_id: UUID, db: Db) -> list[s.ScoreCurrentRead]:
    return q.current_scores(db, company_id)


@router.get("/companies/{company_id}/scores/history", response_model=list[s.ScoreHistoryEntry])
def get_score_history(company_id: UUID, db: Db) -> list[s.ScoreHistoryEntry]:
    return q.score_history(db, company_id)


@router.post(
    "/companies/{company_id}/score-assessments",
    response_model=s.ScoreHistoryEntry,
    status_code=201,
)
def post_score_assessment(
    company_id: UUID, value: s.ScoreAssessmentCreate, db: Db
) -> s.ScoreHistoryEntry:
    assessment = operations.create_score_assessment(db, company_id, value)
    return q.score_history_entry(db, assessment)


@router.post("/companies", response_model=s.CompanyRead, status_code=201)
def post_company(value: s.CompanyCreate, db: Db) -> s.CompanyRead:
    return q.company_read(db, operations.create_company(db, value))


@router.get("/companies/{company_id}", response_model=s.CompanyDetail)
def get_company(company_id: UUID, db: Db) -> s.CompanyDetail:
    return q.detail(db, company_id)


@router.get(
    "/companies/{company_id}/agent-context",
    response_model=agent_context_ops.CompanyAgentContextV1,
)
def get_company_agent_context(
    company_id: UUID,
    request: Request,
    db: LedgerDb,
    portfolio_id: UUID | None = None,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> agent_context_ops.CompanyAgentContextV1:
    _validate_market_cutoffs(as_of, known_at)
    data_universe_only = bool(getattr(request.state, "data_universe_scoped", False))
    if data_universe_only and portfolio_id is not None:
        raise HTTPException(403, "Portfolio access is outside the Data Universe read scope")
    return agent_context_ops.company_agent_context(
        db,
        company_id,
        portfolio_id,
        as_of,
        known_at,
        data_universe_only=data_universe_only,
    )


@router.get("/companies/{company_id}/research", response_model=s.CompanyResearchRead)
def get_company_research(
    company_id: UUID,
    db: Db,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> s.CompanyResearchRead:
    _validate_market_cutoffs(as_of, known_at)
    if as_of is not None and known_at is not None:
        cutoff = datetime.combine(as_of, time.max, UTC)
        if known_at.astimezone(UTC) > cutoff:
            raise HTTPException(422, "known_at cannot be later than the as_of cutoff")
    return company_research(db, company_id, as_of, known_at)


@router.post("/research-revisions", response_model=s.ResearchPublicationResult, status_code=201)
def post_research_revision(
    value: s.ResearchRevisionPublishContract,
    db: Db,
    response: Response,
) -> s.ResearchPublicationResult:
    revision, result = publish_research_revision(db, value)
    if result == "ALREADY_PUBLISHED":
        response.status_code = 200
    return s.ResearchPublicationResult(
        result=result,
        revision=research_revision_read(db, revision),
    )


@router.get("/companies/{company_id}/paper-data/{listing_id}")
def get_paper_data(
    company_id: UUID, listing_id: UUID, db: Db, revision_id: UUID | None = None
) -> paper_data.PaperData:
    return paper_data.collect(db, company_id, listing_id, revision_id)


@router.get("/companies/{company_id}/thesis", response_model=s.CompanyInvestmentThesisRead)
def get_company_investment_thesis(
    company_id: UUID,
    db: Db,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> s.CompanyInvestmentThesisRead:
    _validate_market_cutoffs(as_of, known_at)
    if as_of is not None and known_at is not None:
        cutoff = datetime.combine(as_of, time.max, UTC)
        if known_at.astimezone(UTC) > cutoff:
            raise HTTPException(422, "known_at cannot be later than the as_of cutoff")
    return company_investment_thesis(db, company_id, as_of, known_at)


@router.get(
    "/companies/{company_id}/risk-assessments",
    response_model=s.CompanyRiskAssessmentsRead,
)
def get_company_risk_assessments(
    company_id: UUID, db: Db, limit: Annotated[int, Query(ge=1, le=100)] = 50
) -> s.CompanyRiskAssessmentsRead:
    return company_risk_assessments(db, company_id, limit)


@router.get(
    "/portfolios/{portfolio_id}/risk-assessments",
    response_model=s.PortfolioRiskAssessmentsRead,
)
def get_portfolio_risk_assessments(
    portfolio_id: UUID, db: Db, limit: Annotated[int, Query(ge=1, le=100)] = 50
) -> s.PortfolioRiskAssessmentsRead:
    return portfolio_risk_assessments(db, portfolio_id, limit)


@router.post(
    "/investment-thesis-revisions",
    response_model=s.InvestmentThesisPublicationResult,
    status_code=201,
)
def post_investment_thesis_revision(
    value: s.InvestmentThesisRevisionPublishContract,
    db: Db,
    response: Response,
) -> s.InvestmentThesisPublicationResult:
    return _publish_thesis_result(db, value, response)


def _publish_thesis_result(
    db: Session,
    value: s.InvestmentThesisRevisionPublishContract,
    response: Response,
    *,
    narrative_reviewer: str | None = None,
) -> s.InvestmentThesisPublicationResult:
    revision, result = publish_investment_thesis_revision(
        db, value, narrative_reviewer=narrative_reviewer
    )
    if result == "ALREADY_PUBLISHED":
        response.status_code = 200
    return s.InvestmentThesisPublicationResult(
        result=result,
        revision=thesis_revision_read(db, revision),
    )


@router.get("/companies/{company_id}/market-data", response_model=list[s.ListingMarketData])
def get_company_market_data(
    company_id: UUID,
    db: Db,
    history_limit: Annotated[int, Query(ge=0, le=252)] = 90,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> list[s.ListingMarketData]:
    _validate_market_cutoffs(as_of, known_at)
    return q.company_market_data(db, company_id, history_limit, as_of, known_at)


@router.get(
    "/company-metric-definitions",
    response_model=list[company_observation_ops.CompanyMetricDefinitionRead],
)
def get_company_metric_definitions(
    db: Db,
    company_id: UUID | None = None,
    include_deprecated: bool = False,
) -> list[company_observation_ops.CompanyMetricDefinitionRead]:
    return company_observation_ops.metric_definitions(db, company_id, include_deprecated)


@router.get(
    "/companies/{company_id}/metric-observations",
    response_model=list[company_observation_ops.CompanyMetricObservationRead],
)
def get_company_metric_observations(
    company_id: UUID,
    db: Db,
    metric_id: str | None = None,
    as_of: date | None = None,
    known_at: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 500,
) -> list[company_observation_ops.CompanyMetricObservationRead]:
    _validate_market_cutoffs(as_of, known_at)
    return company_observation_ops.company_metric_history(
        db, company_id, metric_id, as_of, known_at, limit
    )


@router.get(
    "/companies/{company_id}/guidance-observations",
    response_model=list[company_observation_ops.CompanyGuidanceObservationRead],
)
def get_company_guidance_observations(
    company_id: UUID,
    db: Db,
    metric_id: str | None = None,
    as_of: date | None = None,
    known_at: datetime | None = None,
    current_only: bool = False,
    limit: Annotated[int, Query(ge=1, le=1000)] = 500,
) -> list[company_observation_ops.CompanyGuidanceObservationRead]:
    _validate_market_cutoffs(as_of, known_at)
    return company_observation_ops.company_guidance_history(
        db,
        company_id,
        metric_id,
        as_of,
        known_at,
        current_only,
        limit,
    )


@router.get(
    "/reported-fundamental-definitions",
    response_model=list[s.ReportedFundamentalDefinitionRead],
)
def get_reported_fundamental_definitions() -> list[s.ReportedFundamentalDefinitionRead]:
    definitions = [
        s.ReportedFundamentalDefinitionRead(
            metric=item.metric.value,
            statement=item.statement,
            display_name=item.display_name,
            canonical_unit=item.canonical_unit,
            evidence_type="REPORTED_FACT",
            description=item.description,
        )
        for item in METRIC_DEFINITIONS
    ]
    definitions.append(
        s.ReportedFundamentalDefinitionRead(
            metric="FREE_CASH_FLOW",
            statement=None,
            display_name="Free cash flow",
            canonical_unit="currency",
            evidence_type="DERIVED_ANALYTIC",
            description=(
                "Not stored as a reported fact. Free cash flow remains a derived analytic "
                "because source definitions differ."
            ),
        )
    )
    return definitions


@router.get(
    "/companies/{company_id}/financial-statements",
    response_model=s.CompanyFinancialStatementsRead,
)
def get_company_financial_statements(
    company_id: UUID,
    db: Db,
    period_type: s.FinancialStatementPeriodType = "ANNUAL",
    period_limit: Annotated[int, Query(ge=1, le=40)] = 10,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> s.CompanyFinancialStatementsRead:
    _validate_market_cutoffs(as_of, known_at)
    return company_financial_statements(
        db,
        company_id,
        period_type=period_type,
        period_limit=period_limit,
        as_of=as_of,
        known_at=known_at,
    )


@router.get(
    "/companies/{company_id}/reported-fundamentals",
    response_model=s.CompanyReportedFundamentalsRead,
)
def get_company_reported_fundamentals(
    company_id: UUID,
    db: Db,
    period_type: FundamentalPeriodType | None = None,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> s.CompanyReportedFundamentalsRead:
    _validate_market_cutoffs(as_of, known_at)
    return q.company_reported_fundamentals(db, company_id, period_type, as_of, known_at)


@router.get("/companies/{company_id}/filing-documents")
def get_filing_documents(
    company_id: UUID, db: Db, cursor: Annotated[str | None, Query(max_length=32)] = None
) -> s.CompanyFilingPage:
    return filing_documents(db, company_id, cursor)


@router.get("/companies/{company_id}/filing-history")
def get_filing_history(
    company_id: UUID, db: Db, accession: Annotated[str | None, Query(max_length=80)] = None
) -> list[s.FilingInspectionRead]:
    query = (
        select(
            SourceDocument,
            FilingInspection.facts,
            FilingInspection.statements,
            FilingInspection.source_url,
            FilingInspection.sha256,
            FilingInspection.reporting_end,
            FilingInspection.report_materials,
        )
        .join(FilingInspection, FilingInspection.source_document_id == SourceDocument.id)
        .where(SourceDocument.company_id == company_id)
        .order_by(
            func.coalesce(FilingInspection.reporting_end, SourceDocument.period_end).desc(),
            SourceDocument.filed_at.desc(),
        )
        .limit(12)
    )
    if accession is not None:
        query = query.where(SourceDocument.external_identifier == accession)
    result = []
    for doc, facts, statements, url, digest, period, materials in db.execute(query):
        if not materials:
            sections: list[str] = []
            if accession is not None:
                compressed = db.scalars(
                    select(FilingInspection.primary_html_gzip).where(
                        FilingInspection.source_document_id == doc.id
                    )
                ).one()
                _, sections = filing_html_text(gzip.decompress(compressed))
            materials = [
                {
                    "label": "Full filing",
                    "source": url,
                    "published": doc.filed_at,
                    "sha256": digest,
                    "sections": sections,
                }
            ]
        elif accession is None:
            materials = [{**m, "sections": []} for m in materials]
        result.append(
            s.FilingInspectionRead.model_validate(
                {
                    "accession": doc.external_identifier,
                    "form": doc.source_form or doc.document_type,
                    "materials": materials,
                    "period": period or doc.period_end,
                    "filed": doc.filed_at,
                    "source": url,
                    "facts": facts,
                    "statements": statements,
                }
            )
        )
    return result


@router.get("/companies/{company_id}/model-input-evidence")
def get_model_input_evidence(company_id: UUID, db: Db) -> list[s.ModelInputEvidenceRead]:
    operations.company(db, company_id)
    rows = db.scalars(
        select(ModelInputEvidence)
        .join(FinancialModel, FinancialModel.current_revision_id == ModelInputEvidence.revision_id)
        .where(FinancialModel.company_id == company_id)
        .order_by(
            ModelInputEvidence.period_end.desc(),
            ModelInputEvidence.metric,
            ModelInputEvidence.revision_id,
            ModelInputEvidence.unit,
            ModelInputEvidence.fiscal_period,
            ModelInputEvidence.kind,
            ModelInputEvidence.as_of.desc(),
            ModelInputEvidence.id,
        )
    )
    return [s.ModelInputEvidenceRead.model_validate(row) for row in rows]


@router.get("/companies/{company_id}/earnings-expectations")
def get_earnings_expectations(
    company_id: UUID, model_id: UUID, listing_id: UUID, db: Db
) -> list[expectations.ExpectationCaptureRead]:
    return expectations.list_captures(db, company_id, model_id, listing_id)


@router.post("/companies/{company_id}/earnings-expectations")
def freeze_earnings_expectations(
    request: Request,
    company_id: UUID,
    value: expectations.ExpectationCaptureCreate,
    db: Annotated[Session, Depends(earnings_publish_session, scope="function")],
) -> expectations.ExpectationCaptureRead:
    return expectations.capture_expectations(
        db, company_id, value, held_reviewer_only=scoped_earnings_reviewer(request)
    )


@router.get("/companies/{company_id}/sec-coverage", response_model=s.CompanySecCoverageRead)
def get_company_sec_coverage(company_id: UUID, db: Db) -> s.CompanySecCoverageRead:
    return company_sec_coverage(db, company_id)


@router.get(
    "/companies/{company_id}/source-documents",
    response_model=s.CompanySourceDocumentsRead,
)
def get_company_source_documents(
    company_id: UUID,
    db: Db,
    document_type: SourceDocumentType | None = None,
    as_of: date | None = None,
    known_at: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> s.CompanySourceDocumentsRead:
    _validate_market_cutoffs(as_of, known_at)
    return q.company_source_documents(db, company_id, document_type, as_of, known_at, limit)


@router.post(
    "/companies/{company_id}/source-documents",
    response_model=s.SourceDocumentRead,
    status_code=201,
)
def post_company_source_document(
    company_id: UUID, value: s.SourceDocumentCreate, db: Db
) -> s.SourceDocumentRead:
    document = create_company_source_document(db, company_id, value)
    return s.SourceDocumentRead.model_validate(document)


@router.get(
    "/companies/{company_id}/consensus-estimates",
    response_model=s.CompanyConsensusEstimatesRead,
)
def get_company_consensus_estimates(
    company_id: UUID,
    db: Db,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> s.CompanyConsensusEstimatesRead:
    _validate_market_cutoffs(as_of, known_at)
    return q.company_consensus_estimates(db, company_id, as_of, known_at)


@router.get(
    "/companies/{company_id}/estimate-momentum",
    response_model=s.CompanyEstimateMomentumRead,
)
def get_company_estimate_momentum(
    company_id: UUID,
    db: Db,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> s.CompanyEstimateMomentumRead:
    _validate_market_cutoffs(as_of, known_at)
    return q.company_estimate_momentum(db, company_id, as_of, known_at)


@router.get(
    "/companies/{company_id}/temporal-alignment",
    response_model=s.CompanyTemporalAlignmentRead,
)
def get_company_temporal_alignment(
    company_id: UUID,
    db: Db,
    fiscal_year: Annotated[int, Query(ge=1800, le=2200)],
    as_of: date,
    known_at: datetime | None = None,
    outcome_known_at: datetime | None = None,
    horizon_days: Annotated[int, Query(ge=1, le=3650)] = 365,
) -> s.CompanyTemporalAlignmentRead:
    for name, value in (("known_at", known_at), ("outcome_known_at", outcome_known_at)):
        if value is not None and (value.tzinfo is None or value.utcoffset() is None):
            raise HTTPException(422, f"{name} must include a timezone offset")
    forecast_cutoff = datetime.combine(as_of, time.max, UTC)
    if known_at is not None and known_at.astimezone(UTC) > forecast_cutoff:
        raise HTTPException(422, "known_at cannot be later than the as_of cutoff")
    return company_temporal_alignment(
        db,
        company_id,
        fiscal_year=fiscal_year,
        as_of=as_of,
        known_at=known_at,
        outcome_known_at=outcome_known_at,
        horizon_days=horizon_days,
    )


@router.get(
    "/companies/{company_id}/forecast-accuracy",
    response_model=s.CompanyForecastAccuracyRead,
)
def get_company_forecast_accuracy(
    company_id: UUID,
    db: Db,
    metric: ForecastAccuracyMetric | None = None,
    source: ForecastAccuracySourceType | None = None,
    period_type: ResearchPeriodType | None = None,
    fiscal_year: Annotated[int | None, Query(ge=1800, le=2200)] = None,
    fiscal_period: Annotated[str | None, Query(max_length=8)] = None,
    outcome_known_at: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 200,
) -> s.CompanyForecastAccuracyRead:
    if outcome_known_at is not None and (
        outcome_known_at.tzinfo is None or outcome_known_at.utcoffset() is None
    ):
        raise HTTPException(422, "outcome_known_at must include a timezone offset")
    try:
        return company_forecast_accuracy(
            db,
            company_id,
            metric=metric,
            source=source,
            period_type=period_type.value if period_type else None,
            fiscal_year=fiscal_year,
            fiscal_period=fiscal_period,
            outcome_known_at=outcome_known_at,
            limit=limit,
        )
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


@router.get(
    "/companies/{company_id}/decision-evaluation",
    response_model=s.CompanyDecisionEvaluationRead,
)
def get_company_decision_evaluation(
    company_id: UUID,
    db: Db,
    outcome_known_at: datetime | None = None,
    horizons_days: Annotated[list[int] | None, Query(max_length=3)] = None,
) -> s.CompanyDecisionEvaluationRead:
    if outcome_known_at is not None and (
        outcome_known_at.tzinfo is None or outcome_known_at.utcoffset() is None
    ):
        raise HTTPException(422, "outcome_known_at must include a timezone offset")
    try:
        return company_decision_evaluation(
            db,
            company_id,
            outcome_known_at=outcome_known_at,
            horizons_days=horizons_days,
        )
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


@router.get(
    "/companies/{company_id}/model-outputs/current",
    response_model=s.CompanyModelOutputsCurrentRead,
)
def get_current_model_outputs(company_id: UUID, db: Db) -> s.CompanyModelOutputsCurrentRead:
    return q.company_model_outputs_current(db, company_id)


@router.get(
    "/companies/{company_id}/model-outputs/history",
    response_model=list[s.ModelOutputSnapshotRead],
)
def get_model_output_history(
    company_id: UUID,
    db: Db,
    model_key: Annotated[str | None, Query(max_length=120)] = None,
) -> list[s.ModelOutputSnapshotRead]:
    return q.company_model_outputs_history(db, company_id, model_key)


@router.get(
    "/companies/{company_id}/expected-return-history",
    response_model=s.CompanyExpectedReturnHistoryRead,
)
def get_company_expected_return_history(
    company_id: UUID,
    db: Db,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> s.CompanyExpectedReturnHistoryRead:
    _validate_market_cutoffs(as_of, known_at)
    return q.company_expected_return_history(db, company_id, as_of, known_at)


@router.get(
    "/companies/{company_id}/expected-return-attribution",
    response_model=s.CompanyExpectedReturnAttributionRead,
)
def get_company_expected_return_attribution(
    company_id: UUID,
    db: Db,
    prior_point_id: Annotated[str, Query(min_length=1, max_length=100)],
    current_point_id: Annotated[str, Query(min_length=1, max_length=100)],
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> s.CompanyExpectedReturnAttributionRead:
    _validate_market_cutoffs(as_of, known_at)
    return company_expected_return_attribution(
        db, company_id, prior_point_id, current_point_id, as_of, known_at
    )


@router.get(
    "/companies/{company_id}/model-migration-status",
    response_model=s.CompanyFinancialModelMigrationRead,
)
def get_company_model_migration_status(
    company_id: UUID, db: Db
) -> s.CompanyFinancialModelMigrationRead:
    try:
        return company_model_migration_status(db, company_id)
    except ValueError as error:
        raise HTTPException(404, str(error)) from None


@router.get(
    "/companies/{company_id}/financial-models",
    response_model=list[s.FinancialModelRead],
)
def get_company_financial_models(company_id: UUID, db: Db) -> list[s.FinancialModelRead]:
    return q.company_financial_models(db, company_id)


@router.get(
    "/companies/{company_id}/canonical-financial-models",
    response_model=list[s.ExtendedFinancialModelRead],
)
def get_company_extended_financial_models(
    company_id: UUID, db: Db
) -> list[s.ExtendedFinancialModelRead]:
    return q.company_extended_financial_models(db, company_id)


@router.post(
    "/companies/{company_id}/financial-models",
    response_model=s.FinancialModelRead,
    status_code=201,
)
def post_company_financial_model(
    company_id: UUID, value: s.FinancialModelCreate, db: Db
) -> s.FinancialModelRead:
    model = operations.create_financial_model(db, company_id, value)
    return q.financial_model(db, model.id)


@router.post(
    "/companies/{company_id}/canonical-financial-models/owner-cash-flow",
    response_model=s.ExtendedFinancialModelRead,
    status_code=201,
)
def post_owner_cash_flow_model(
    company_id: UUID, value: s.OwnerCashFlowModelCreate, db: Db
) -> s.ExtendedFinancialModelRead:
    model = operations.create_owner_cash_flow_model(db, company_id, value)
    return q.extended_financial_model(db, model.id)


@router.post(
    "/companies/{company_id}/canonical-financial-models/residual-income",
    response_model=s.ExtendedFinancialModelRead,
    status_code=201,
)
def post_residual_income_model(
    company_id: UUID, value: s.ResidualIncomeModelCreate, db: Db
) -> s.ExtendedFinancialModelRead:
    model = operations.create_residual_income_model(db, company_id, value)
    return q.extended_financial_model(db, model.id)


@router.post(
    "/companies/{company_id}/canonical-financial-models/owner-cash-flow/preview",
    response_model=s.OwnerCashFlowCalculationPreviewRead,
)
def post_owner_cash_flow_initial_preview(
    company_id: UUID, value: s.OwnerCashFlowInitialPreviewCreate, db: Db
) -> s.OwnerCashFlowCalculationPreviewRead:
    return operations.preview_owner_cash_flow_initial(db, company_id, value)


@router.post(
    "/companies/{company_id}/canonical-financial-models/residual-income/preview",
    response_model=s.ResidualIncomeCalculationPreviewRead,
)
def post_residual_income_initial_preview(
    company_id: UUID, value: s.ResidualIncomeInitialPreviewCreate, db: Db
) -> s.ResidualIncomeCalculationPreviewRead:
    return operations.preview_residual_income_initial(db, company_id, value)


@router.get(
    "/canonical-financial-models/{model_id}",
    response_model=s.ExtendedFinancialModelRead,
)
def get_extended_financial_model(model_id: UUID, db: Db) -> s.ExtendedFinancialModelRead:
    return q.extended_financial_model(db, model_id)


@router.get(
    "/canonical-financial-models/{model_id}/contract",
    response_model=s.AdditionalModelPortableContractV2,
)
def get_additional_model_contract(model_id: UUID, db: Db) -> s.AdditionalModelPortableContractV2:
    return operations.export_additional_model_contract(db, model_id)


@router.post(
    "/canonical-financial-models/{model_id}/contract/preview",
    response_model=s.AdditionalModelContractPreviewRead,
)
def post_additional_model_contract_preview(
    model_id: UUID, value: s.AdditionalModelPortableContractV2, db: Db
) -> s.AdditionalModelContractPreviewRead:
    return operations.preview_additional_model_contract(db, model_id, value)


@router.post(
    "/canonical-financial-models/{model_id}/contract/import",
    response_model=s.AdditionalModelContractImportRead,
)
def post_additional_model_contract_import(
    model_id: UUID, value: s.AdditionalModelPortableContractV2, db: Db
) -> s.AdditionalModelContractImportRead:
    return operations.import_additional_model_contract(db, model_id, value)


@router.post(
    "/company-observation-proposals",
    response_model=observation_proposal_ops.ObservationProposalSubmissionRead,
    status_code=201,
)
def post_company_observation_proposal(
    value: observation_proposal_ops.ObservationBatchV1,
    producer_id: Annotated[str, Depends(observation_proposal_agent_identity)],
    db: Db,
    response: Response,
) -> observation_proposal_ops.ObservationProposalSubmissionRead:
    result = observation_proposal_ops.submit(db, value, producer_id=producer_id)
    if result.replayed:
        response.status_code = 200
    return result


@router.get(
    "/company-observation-proposals",
    response_model=list[observation_proposal_ops.ObservationProposalRead],
)
def get_company_observation_proposals(
    reviewer_id: Annotated[str, Depends(observation_proposal_reviewer_identity)],
    db: Db,
    company_id: UUID | None = None,
    status: observation_proposal_ops.BatchStatus | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> list[observation_proposal_ops.ObservationProposalRead]:
    del reviewer_id
    return observation_proposal_ops.list_proposals(
        db, company_id=company_id, status=status, limit=limit
    )


@router.get(
    "/company-observation-proposals/{proposal_id}",
    response_model=observation_proposal_ops.ObservationProposalRead,
)
def get_company_observation_proposal(
    proposal_id: UUID,
    reader: Annotated[
        tuple[observation_proposal_auth.Role, str], Depends(observation_proposal_reader_identity)
    ],
    db: Db,
) -> observation_proposal_ops.ObservationProposalRead:
    candidate = observation_proposal_ops.get(db, proposal_id)
    role, actor = reader
    if role == "AGENT" and candidate.producer_id != actor:
        raise HTTPException(404, "Company observation proposal not found.")
    return candidate


@router.post(
    "/company-observation-proposals/{proposal_id}/preview",
    response_model=observation_proposal_ops.ObservationProposalPreviewRead,
)
def post_company_observation_proposal_preview(
    proposal_id: UUID,
    reviewer_id: Annotated[str, Depends(observation_proposal_reviewer_identity)],
    db: Db,
) -> observation_proposal_ops.ObservationProposalPreviewRead:
    del reviewer_id
    return observation_proposal_ops.preview(db, proposal_id)


@router.post(
    "/company-observation-proposals/{proposal_id}/accept",
    response_model=observation_proposal_ops.ObservationProposalDecisionRead,
)
def post_company_observation_proposal_accept(
    proposal_id: UUID,
    value: observation_proposal_ops.ObservationProposalDecisionRequest,
    reviewer_id: Annotated[str, Depends(observation_proposal_acceptance_identity)],
    db: Db,
) -> observation_proposal_ops.ObservationProposalDecisionRead:
    return observation_proposal_ops.accept(db, proposal_id, value, reviewer_id=reviewer_id)


@router.post(
    "/company-observation-proposals/{proposal_id}/reject",
    response_model=observation_proposal_ops.ObservationProposalDecisionRead,
)
def post_company_observation_proposal_reject(
    proposal_id: UUID,
    value: observation_proposal_ops.ObservationProposalRejectRequest,
    reviewer_id: Annotated[str, Depends(observation_proposal_reviewer_identity)],
    db: Db,
) -> observation_proposal_ops.ObservationProposalDecisionRead:
    return observation_proposal_ops.reject(
        db, proposal_id, value.decision_note, reviewer_id=reviewer_id
    )


@router.post(
    "/model-revision-proposals",
    response_model=s.ModelRevisionProposalSubmissionRead,
    status_code=201,
)
def post_model_revision_proposal(
    value: s.FinancialModelRevisionProposalV1,
    producer_id: Annotated[str, Depends(model_proposal_agent_identity)],
    db: Db,
) -> s.ModelRevisionProposalSubmissionRead:
    return proposal_operations.submit_model_revision_proposal(db, value, producer_id=producer_id)


@router.get(
    "/model-revision-proposals",
    response_model=list[s.ModelRevisionProposalRead],
)
def get_model_revision_proposals(
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: Db,
    company_id: UUID | None = None,
    status: Literal["PENDING", "READY", "CONFLICT", "INVALID", "ACCEPTED", "REJECTED"]
    | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> list[s.ModelRevisionProposalRead]:
    del reviewer_id
    return proposal_operations.list_model_revision_proposals(
        db, company_id=company_id, status=status, limit=limit
    )


@router.get(
    "/model-revision-proposals/{proposal_id}",
    response_model=s.ModelRevisionProposalDetailRead,
)
def get_model_revision_proposal(
    proposal_id: UUID,
    reader: Annotated[
        tuple[model_proposal_auth.ProposalRole, str], Depends(model_proposal_reader_identity)
    ],
    db: Db,
) -> s.ModelRevisionProposalDetailRead:
    role, identity = reader
    proposal = proposal_operations.get_model_revision_proposal(
        db, proposal_id, reviewer=role == "REVIEWER"
    )
    if role == "AGENT" and proposal.producer_id != identity:
        raise HTTPException(404, "Model proposal not found.")
    return proposal


@router.get("/model-revision-proposals/{proposal_id}/allocation")
def get_proposal_allocation(
    proposal_id: UUID,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: LedgerDb,
) -> ProposalAllocationRead:
    return proposal_allocation(db, proposal_id)


@router.post(
    "/model-revision-proposals/{proposal_id}/preview",
    response_model=s.ModelRevisionProposalPreviewRead,
)
def post_model_revision_proposal_preview(
    proposal_id: UUID,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: ModelReviewDb,
) -> s.ModelRevisionProposalPreviewRead:
    del reviewer_id
    return proposal_operations.preview_model_revision_proposal(db, proposal_id)


@router.post(
    "/model-revision-proposals/{proposal_id}/accept",
    response_model=s.ModelRevisionProposalDecisionRead,
)
def post_model_revision_proposal_accept(
    proposal_id: UUID,
    value: s.ModelRevisionProposalDecisionRequest,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: ModelReviewDb,
) -> s.ModelRevisionProposalDecisionRead:
    return proposal_operations.accept_model_revision_proposal(
        db, proposal_id, value, reviewer_id=reviewer_id
    )


@router.post(
    "/model-revision-proposals/{proposal_id}/reject",
    response_model=s.ModelRevisionProposalDecisionRead,
)
def post_model_revision_proposal_reject(
    proposal_id: UUID,
    value: s.ModelRevisionProposalRejectRequest,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: ModelReviewDb,
) -> s.ModelRevisionProposalDecisionRead:
    return proposal_operations.reject_model_revision_proposal(
        db, proposal_id, value.decision_note, reviewer_id=reviewer_id
    )


@router.get(
    "/canonical-financial-models/{model_id}/revisions/{revision_id}",
    response_model=s.OwnerCashFlowRevisionRead | s.ResidualIncomeRevisionRead,
)
def get_extended_financial_model_revision(
    model_id: UUID, revision_id: UUID, db: Db
) -> s.OwnerCashFlowRevisionRead | s.ResidualIncomeRevisionRead:
    return q.extended_financial_model_revision(db, model_id, revision_id)


def source_revision_session(
    request: Request, token: str = Header(default="", alias="X-Model-Proposal-Token")
) -> Iterator[Session]:
    yield from _owner_portfolio_session(request, token, "reviewer_source_scenario")


@router.post(
    "/canonical-financial-models/{model_id}/source-scenarios/revisions/preview",
    response_model=source_revisions.SourcePreview,
    dependencies=[Depends(model_proposal_reviewer_identity)],
)
def post_source_preview(
    model_id: UUID, value: source_revisions.SourceDraft, db: Db
) -> source_revisions.SourcePreview | source_revisions.SourceReceipt:
    return source_revisions.review_source(db, model_id, value)


@router.post(
    "/canonical-financial-models/{model_id}/source-scenarios/revisions",
    response_model=source_revisions.SourceReceipt,
    status_code=201,
    dependencies=[Depends(model_proposal_reviewer_identity)],
)
def post_source_revision(
    model_id: UUID,
    value: source_revisions.SourceApproval,
    db: Annotated[Session, Depends(source_revision_session, scope="function")],
) -> source_revisions.SourcePreview | source_revisions.SourceReceipt:
    return source_revisions.review_source(db, model_id, value)


@router.post(
    "/canonical-financial-models/{model_id}/owner-cash-flow/revisions",
    response_model=s.OwnerCashFlowRevisionRead,
    status_code=201,
)
def post_owner_cash_flow_revision(
    model_id: UUID, value: s.OwnerCashFlowRevisionCreate, db: Db
) -> s.OwnerCashFlowRevisionRead:
    revision = operations.append_owner_cash_flow_revision(db, model_id, value)
    return q.extended_financial_model_revision(db, model_id, revision.id)  # type: ignore[return-value]


@router.post(
    "/canonical-financial-models/{model_id}/residual-income/revisions",
    response_model=s.ResidualIncomeRevisionRead,
    status_code=201,
)
def post_residual_income_revision(
    model_id: UUID, value: s.ResidualIncomeRevisionCreate, db: Db
) -> s.ResidualIncomeRevisionRead:
    revision = operations.append_residual_income_revision(db, model_id, value)
    return q.extended_financial_model_revision(db, model_id, revision.id)  # type: ignore[return-value]


@router.post(
    "/canonical-financial-models/{model_id}/owner-cash-flow/revisions/preview",
    response_model=s.OwnerCashFlowCalculationPreviewRead,
)
def post_owner_cash_flow_revision_preview(
    model_id: UUID, value: s.OwnerCashFlowRevisionPreviewCreate, db: Db
) -> s.OwnerCashFlowCalculationPreviewRead:
    return operations.preview_owner_cash_flow_revision(db, model_id, value)


@router.post(
    "/canonical-financial-models/{model_id}/residual-income/revisions/preview",
    response_model=s.ResidualIncomeCalculationPreviewRead,
)
def post_residual_income_revision_preview(
    model_id: UUID, value: s.ResidualIncomeRevisionPreviewCreate, db: Db
) -> s.ResidualIncomeCalculationPreviewRead:
    return operations.preview_residual_income_revision(db, model_id, value)


@router.post(
    "/companies/{company_id}/financial-models/preview",
    response_model=s.FinancialModelCalculationPreviewRead,
)
def post_financial_model_initial_calculation_preview(
    company_id: UUID, value: s.FinancialModelInitialCalculationPreviewCreate, db: Db
) -> s.FinancialModelCalculationPreviewRead:
    return operations.preview_financial_model_initial_calculation(db, company_id, value)


@router.get(
    "/financial-models/{model_id}/narrative", response_model=model_narrative.ModelNarrativeRead
)
def get_model_narrative(model_id: UUID, db: LedgerDb) -> model_narrative.ModelNarrativeRead:
    return model_narrative.read_narrative(db, model_id)


def _investor_analysis_session(request: Request, operation: str) -> Iterator[Session]:
    settings = cast(Settings, request.app.state.settings)
    app_production = settings.app_env == "production"
    target_production = settings.database_target_environment == "production"
    if app_production != target_production:
        raise HTTPException(
            403, "The investor agent write target is not configured for production."
        )
    engine = (
        create_database_engine(settings, write_operation=operation)
        if app_production
        else cast(Engine | None, request.app.state.database_engine)
    )
    try:
        # Bind the accepted revision, receipt baseline and source rows to one database snapshot.
        stable = (
            engine.execution_options(isolation_level="REPEATABLE READ")
            if engine is not None and operation == INVESTOR_AGENT_WRITE_OPERATION
            else engine
        )
        yield from _transaction(stable)
    except DatabaseWriteTargetError:
        raise HTTPException(403, "The investor agent write target could not be verified.") from None
    finally:
        if app_production and engine is not None:
            engine.dispose()


def investor_agent_session(
    request: Request,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> Iterator[Session]:
    yield from _investor_analysis_session(request, INVESTOR_AGENT_WRITE_OPERATION)


AgentDb = Annotated[Session, Depends(investor_agent_session, scope="function")]


def execution_review_session(
    request: Request,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> Iterator[Session]:
    if not execution_reviews_enabled(cast(Settings, request.app.state.settings)):
        raise HTTPException(503, "The execution reviewer is not configured.")
    yield from _investor_analysis_session(request, EXECUTION_REVIEW_WRITE_OPERATION)


ExecutionReviewDb = Annotated[Session, Depends(execution_review_session, scope="function")]


@router.get("/portfolios/{portfolio_id}/agents/execution-review")
def get_execution_review(
    portfolio_id: UUID, request: Request, db: LedgerDb, run_id: UUID | None = None
) -> ExecutionReviewRead:
    return execution_review_read(
        db, cast(Settings, request.app.state.settings), portfolio_id, run_id=run_id
    )


@router.post("/portfolios/{portfolio_id}/agents/execution-review", status_code=202)
def request_execution_review(
    portfolio_id: UUID,
    value: investor_agents.InvestorAgentStart,
    request: Request,
    db: ExecutionReviewDb,
) -> ExecutionReviewRead:
    return execution_review_read(
        db, cast(Settings, request.app.state.settings), portfolio_id, request_run=True
    )


@router.get("/portfolios/{portfolio_id}/execution-challenges")
def get_execution_challenges(
    portfolio_id: UUID,
    request: Request,
    db: LedgerDb,
    run_id: UUID | None = None,
    company_id: UUID | None = None,
    challenge_id: UUID | None = None,
) -> execution_challenges.ExecutionChallengesRead:
    return execution_challenges.list_execution_challenges(
        db,
        cast(Settings, request.app.state.settings),
        portfolio_id,
        run_id=run_id,
        company_id=company_id,
        challenge_id=challenge_id,
    )


def execution_challenge_session(
    request: Request,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> Iterator[Session]:
    if not execution_challenges.execution_challenges_enabled(
        cast(Settings, request.app.state.settings)
    ):
        raise HTTPException(503, "Execution challenges are not configured.")
    yield from _investor_analysis_session(request, EXECUTION_CHALLENGE_WRITE_OPERATION)


@router.post("/portfolios/{portfolio_id}/execution-challenges", status_code=202)
def request_execution_challenge(
    portfolio_id: UUID,
    value: execution_challenges.ExecutionChallengeRequest,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: Annotated[Session, Depends(execution_challenge_session, scope="function")],
) -> execution_challenges.ExecutionChallengeRead:
    return execution_challenges.request_execution_challenge(db, portfolio_id, value, reviewer_id)


def execution_challenge_decision_session(
    request: Request,
    value: execution_challenges.ChallengeDecisionRequest,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> Iterator[tuple[Session, execution_challenges.ChallengeDecisionRequest]]:
    settings = cast(Settings, request.app.state.settings)
    if not execution_challenges.execution_challenges_enabled(settings):
        raise HTTPException(503, "Execution challenges are not configured.")
    operation = EXECUTION_CHALLENGE_WRITE_OPERATION
    if value.action == "ACCEPT":
        if not execution_challenges.thesis_acceptance_enabled(settings):
            raise HTTPException(403, "Thesis publication requires separate owner authorization.")
        operation = EXECUTION_CHALLENGE_DECISION_WRITE_OPERATION
    with contextmanager(_investor_analysis_session)(request, operation) as db:
        yield db, value


@router.post("/portfolios/{portfolio_id}/execution-challenges/{challenge_id}/decision")
def decide_execution_challenge(
    portfolio_id: UUID,
    challenge_id: UUID,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    decision: Annotated[
        tuple[Session, execution_challenges.ChallengeDecisionRequest],
        Depends(execution_challenge_decision_session, scope="function"),
    ],
) -> execution_challenges.ExecutionChallengeRead:
    db, value = decision
    return execution_challenges.decide_execution_challenge(
        db, portfolio_id, challenge_id, value, reviewer_id
    )


@router.get("/financial-models/{model_id}/agents/market-expectations")
def get_market_expectations_history(
    model_id: UUID,
    db: LedgerDb,
) -> investor_agents.InvestorAgentHistory[MarketExpectationsResult]:
    return investor_agents.investor_agent_history(
        db, "MARKET_EXPECTATIONS", model_id, MarketExpectationsResult
    )


@router.post("/financial-models/{model_id}/agents/market-expectations")
def run_market_expectations_analyst(
    model_id: UUID,
    value: investor_agents.InvestorAgentStart,
    db: AgentDb,
) -> investor_agents.InvestorAgentHistory[MarketExpectationsResult]:
    disposition = investor_agents.run_investor_agent(
        db, "MARKET_EXPECTATIONS", model_id, trigger="MANUAL"
    )
    return investor_agents.investor_agent_history(
        db,
        "MARKET_EXPECTATIONS",
        model_id,
        MarketExpectationsResult,
        disposition=disposition,
    )


@router.get("/portfolios/{portfolio_id}/agents/shared-exposures")
def get_shared_exposures_history(
    portfolio_id: UUID,
    db: LedgerDb,
) -> investor_agents.InvestorAgentHistory[SharedExposuresResult]:
    return investor_agents.investor_agent_history(
        db, "SHARED_EXPOSURES", portfolio_id, SharedExposuresResult
    )


@router.post("/portfolios/{portfolio_id}/agents/shared-exposures")
def run_shared_exposure_analyst(
    portfolio_id: UUID,
    value: investor_agents.InvestorAgentStart,
    db: AgentDb,
) -> investor_agents.InvestorAgentHistory[SharedExposuresResult]:
    disposition = investor_agents.run_investor_agent(
        db, "SHARED_EXPOSURES", portfolio_id, trigger="MANUAL"
    )
    return investor_agents.investor_agent_history(
        db,
        "SHARED_EXPOSURES",
        portfolio_id,
        SharedExposuresResult,
        disposition=disposition,
    )


def narrative_review_session(
    request: Request, reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)]
) -> Iterator[Session]:
    settings = cast(Settings, request.app.state.settings)
    if settings.app_env != "production" and settings.database_target_environment != "production":
        yield from session_for(request)
        return
    if settings.app_env != "production" or settings.database_target_environment != "production":
        raise HTTPException(
            403, "The model narrative review target is not configured for production."
        )
    engine = create_database_engine(settings, write_operation="reviewer_model_narrative")
    try:
        yield from _transaction(engine)
    except DatabaseWriteTargetError:
        raise HTTPException(
            403, "The production narrative write target could not be verified."
        ) from None
    finally:
        if engine is not None:
            engine.dispose()


@router.post("/companies/{company_id}/thesis/edit", status_code=201)
def revise_thesis_document(
    company_id: UUID,
    value: research_documents.ThesisEdit,
    response: Response,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: Annotated[Session, Depends(narrative_review_session, scope="function")],
) -> s.InvestmentThesisPublicationResult:
    contract = research_documents.publication(db, company_id, reviewer_id, value)
    brief = contract.stream_key.startswith(model_narrative.BRIEF_PREFIX)
    return _publish_thesis_result(
        db, contract, response, narrative_reviewer=reviewer_id if brief else None
    )


@router.post(
    "/companies/{company_id}/documents/discuss", response_model=strategy_agent.ResearchResponse
)
def discuss_research_document(
    company_id: UUID,
    request: Request,
    value: strategy_agent.ResearchQuestion,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> strategy_agent.ResearchResponse | StreamingResponse:
    def check(ground: bool = False) -> str:
        with contextmanager(ledger_session_for)(request) as reader:
            issuer = operations.company(reader, company_id)
            if value.stream_key:
                row = research_documents.latest(reader, company_id, value.stream_key, value.base_id)
                if (row.revision_number if row else 0) != value.base_version:
                    raise operations.DomainError("The document changed.", 409)
                if ground and value.document == "Company thesis":
                    facts = paper_data.evidence(reader, company_id, value.stream_key, value.context)
                    if facts:
                        value.context = (facts + "\n" + value.context)[:24000]
            return issuer.name

    name = check(True)

    def run(notify: agent_progress.Notify) -> strategy_agent.ResearchResponse:
        notify("generating")
        try:
            comparisons = None
            if value.compare_models:
                comparisons = strategy_agent.compare_paper(
                    request.app.state.settings, value, name, lambda: notify("finished_one")
                )
                answer = strategy_agent.StrategyAnswer(
                    reply="Comparison finished. Your draft is unchanged.", edits=[]
                )
            else:
                answer = strategy_agent.write(request.app.state.settings, value, name)
        except operations.DomainError as exc:
            raise HTTPException(exc.status, exc.detail) from None
        notify("checking")
        check()
        return strategy_agent.ResearchResponse(
            agent=answer._receipt,
            comparisons=comparisons,
            company_id=company_id,
            document=value.document,
            section=value.section,
            base_id=value.base_id,
            base_version=value.base_version,
            draft_version=value.draft_version,
            reply=answer.reply,
            edits=answer.edits,
        )

    return agent_progress.discussion(request, run)


@router.post(
    "/financial-models/{model_id}/narrative",
    response_model=s.InvestmentThesisPublicationResult,
    status_code=201,
)
def post_model_narrative(
    model_id: UUID,
    value: s.InvestmentThesisRevisionPublishContract,
    response: Response,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: Annotated[Session, Depends(narrative_review_session, scope="function")],
) -> s.InvestmentThesisPublicationResult:
    if not any(
        value.stream_key.startswith(f"{prefix}{model_id}:")
        for prefix in model_narrative.REVIEWED_PREFIXES
    ):
        raise HTTPException(422, "The condition must belong to this model.")
    return _publish_thesis_result(db, value, response, narrative_reviewer=reviewer_id)


@router.get("/financial-models/{model_id}", response_model=s.FinancialModelRead)
def get_financial_model(model_id: UUID, db: Db) -> s.FinancialModelRead:
    return q.financial_model(db, model_id)


@router.get("/financial-models/{model_id}/sensitivity", response_model=s.DcfSensitivityRead)
def get_dcf_sensitivity(model_id: UUID, base_revision_id: UUID, db: Db) -> s.DcfSensitivityRead:
    return model_dcf_sensitivity(db, model_id, base_revision_id)


@router.get("/financial-models/{model_id}/return-hurdle", response_model=s.ReturnHurdleRead)
def get_return_hurdle(
    model_id: UUID, request: Annotated[s.ReturnHurdleRequest, Query()], db: Db
) -> s.ReturnHurdleRead:
    return model_return_hurdle(db, model_id, request)


@router.get(
    "/financial-models/{model_id}/contract",
    response_model=s.FinancialModelContractV1,
)
def get_financial_model_contract(model_id: UUID, db: Db) -> s.FinancialModelContractV1:
    return operations.export_financial_model_contract(db, model_id)


@router.post(
    "/financial-models/{model_id}/contract/preview",
    response_model=s.FinancialModelContractPreviewRead,
)
def post_financial_model_contract_preview(
    model_id: UUID, value: s.FinancialModelContractV1, db: Db
) -> s.FinancialModelContractPreviewRead:
    return operations.preview_financial_model_contract(db, model_id, value)


@router.post(
    "/financial-models/{model_id}/contract/import",
    response_model=s.FinancialModelContractImportRead,
)
def post_financial_model_contract_import(
    model_id: UUID, value: s.FinancialModelContractV1, db: Db
) -> s.FinancialModelContractImportRead:
    return operations.import_financial_model_contract(db, model_id, value)


@router.get(
    "/financial-models/{model_id}/revisions",
    response_model=list[s.FinancialModelRevisionSummary],
)
def get_financial_model_history(model_id: UUID, db: Db) -> list[s.FinancialModelRevisionSummary]:
    return q.financial_model_revision_history(db, model_id)


@router.get(
    "/financial-models/{model_id}/revisions/{revision_id}/driver-projections",
    response_model=list[company_observation_ops.FinancialModelDriverProjectionRead],
)
def get_financial_model_driver_projections(
    model_id: UUID,
    revision_id: UUID,
    db: Db,
) -> list[company_observation_ops.FinancialModelDriverProjectionRead]:
    return company_observation_ops.model_driver_projections(db, model_id, revision_id)


@router.get(
    "/financial-models/{model_id}/revisions/{revision_id}",
    response_model=s.FinancialModelRevisionRead,
)
def get_financial_model_revision(
    model_id: UUID, revision_id: UUID, db: Db
) -> s.FinancialModelRevisionRead:
    return q.financial_model_revision(db, model_id, revision_id)


@router.post(
    "/financial-models/{model_id}/revisions",
    response_model=s.FinancialModelRevisionRead,
    status_code=201,
)
def post_financial_model_revision(
    model_id: UUID, value: s.FinancialModelRevisionCreate, db: Db
) -> s.FinancialModelRevisionRead:
    revision = operations.append_financial_model_revision(db, model_id, value)
    return q.financial_model_revision(db, model_id, revision.id)


@router.post(
    "/financial-models/{model_id}/revisions/preview",
    response_model=s.FinancialModelCalculationPreviewRead,
)
def post_financial_model_revision_calculation_preview(
    model_id: UUID, value: s.FinancialModelRevisionCalculationPreviewCreate, db: Db
) -> s.FinancialModelCalculationPreviewRead:
    preview = operations.preview_financial_model_revision_calculation(db, model_id, value)
    if value.required_return is None:
        return preview
    try:
        entry = calculate_return_hurdle(
            value,
            currency=preview.model_currency,
            method=preview.outputs.return_methodology.code,
            required_return=value.required_return,
        )
    except (ValueError, TypeError) as error:
        raise operations.DomainError("The draft return threshold is unavailable", 422) from error
    return preview.model_copy(
        update={
            "entry_price": s.CalculationEntryPriceRead(
                required_return=value.required_return,
                weighted_entry_price=entry.weighted_entry_price,
                unavailable_reason=entry.unavailable_reason,
            )
        }
    )


@router.get("/listings/{listing_id}/market-data", response_model=s.ListingMarketData)
def get_listing_market_data(
    listing_id: UUID,
    db: Db,
    history_limit: Annotated[int, Query(ge=0, le=252)] = 90,
    as_of: date | None = None,
    known_at: datetime | None = None,
) -> s.ListingMarketData:
    _validate_market_cutoffs(as_of, known_at)
    return q.listing_market_data_by_id(db, listing_id, history_limit, as_of, known_at)


@router.get("/listings/{listing_id}/corporate-actions", response_model=list[s.CorporateActionRead])
def get_listing_corporate_actions(
    listing_id: UUID,
    db: Db,
    as_of: date | None = None,
    known_at: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[s.CorporateActionRead]:
    _validate_market_cutoffs(as_of, known_at)
    return q.listing_corporate_actions(db, listing_id, as_of=as_of, known_at=known_at, limit=limit)


@router.get("/fx-observations", response_model=list[s.FxObservationRead])
def get_fx_observations(
    db: Db,
    base_currency: Annotated[str | None, Query(pattern=r"^[A-Z]{3}$")] = None,
    quote_currency: Annotated[str | None, Query(pattern=r"^[A-Z]{3}$")] = None,
    as_of: datetime | None = None,
    known_at: datetime | None = None,
) -> list[s.FxObservationRead]:
    _validate_market_cutoffs(as_of, known_at)
    return q.fx_observations(db, base_currency, quote_currency, as_of, known_at)


@router.post("/fx-observations", response_model=s.FxObservationRead, status_code=201)
def post_fx_observation(value: s.FxObservationCreate, db: Db) -> s.FxObservationRead:
    return s.FxObservationRead.model_validate(operations.record_fx_observation(db, value))


@router.post("/companies/{company_id}/securities", response_model=s.SecurityRead, status_code=201)
def post_security(company_id: UUID, value: s.SecurityCreate, db: Db) -> s.SecurityRead:
    return s.SecurityRead.model_validate(operations.create_security(db, company_id, value))


@router.post("/securities/{security_id}/listings", response_model=s.ListingRead, status_code=201)
def post_listing(security_id: UUID, value: s.ListingCreate, db: Db) -> s.ListingRead:
    return s.ListingRead.model_validate(operations.create_listing(db, security_id, value))


@router.post(
    "/companies/{company_id}/lifecycle-transitions",
    response_model=s.LifecycleEventRead,
    status_code=201,
)
def post_transition(company_id: UUID, value: s.LifecycleChange, db: Db) -> s.LifecycleEventRead:
    return s.LifecycleEventRead.model_validate(
        operations.transition_lifecycle(db, company_id, value)
    )


@router.get("/portfolios", response_model=list[s.PortfolioRead])
def get_portfolios(db: Db) -> list[s.PortfolioRead]:
    return [
        s.PortfolioRead.model_validate(p)
        for p in db.scalars(select(Portfolio).order_by(Portfolio.created_at))
    ]


@router.post("/portfolios", response_model=s.PortfolioRead, status_code=201)
def post_portfolio(value: s.PortfolioCreate, db: Db) -> s.PortfolioRead:
    return s.PortfolioRead.model_validate(operations.create_portfolio(db, value))


@router.get("/portfolios/{portfolio_id}/gain-history", response_model=s.GainHistory | None)
def get_gain_history(
    portfolio_id: UUID,
    db: LedgerDb,
    securities_basis: Literal["transactions", "published"] = "transactions",
) -> s.GainHistory | None:
    from portfolio_api.portfolio_performance import performance_history

    return performance_history(
        db, portfolio_id, operations.portfolio(db, portfolio_id).base_currency, securities_basis
    )


@router.get("/portfolios/{portfolio_id}/decisions", response_model=list[HoldingDecision])
def get_portfolio_decisions(
    portfolio_id: UUID,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: LedgerDb,
) -> list[HoldingDecision]:
    return portfolio_decisions(db, portfolio_id)


@router.get("/portfolios/{portfolio_id}/risk", response_model=PortfolioRiskRead)
def get_portfolio_risk(
    portfolio_id: UUID, db: LedgerDb, window: RiskWindow = "1Y"
) -> PortfolioRiskRead:
    return portfolio_risk(db, portfolio_id, window, now())


@router.get("/portfolios/{portfolio_id}/operations-coverage", response_model=OperationsCoverage)
def get_operations_coverage(portfolio_id: UUID, db: Db) -> OperationsCoverage:
    return operations_coverage(db, q.overview(db, portfolio_id))


@router.get("/portfolios/{portfolio_id}/overview", response_model=s.PortfolioOverview)
def get_overview(
    portfolio_id: UUID,
    db: Db,
    as_of: Annotated[
        datetime | None, Query(description="Historical valuation and knowledge cutoff")
    ] = None,
) -> s.PortfolioOverview:
    _validate_market_cutoffs(as_of, None)
    overview = q.overview(db, portfolio_id, as_of)
    if as_of is None and overview.snapshot and overview.snapshot.completeness == "COMPLETE":
        overview.exposures = portfolio_exposures(overview)
    return overview


@router.get("/portfolios/{portfolio_id}/holding-snapshots", response_model=list[s.SnapshotRead])
def get_snapshots(portfolio_id: UUID, db: Db) -> list[s.SnapshotRead]:
    from portfolio_api.domain.models import HoldingSnapshot

    operations.portfolio(db, portfolio_id)
    return [
        q.snapshot_read(db, h)
        for h in db.scalars(
            select(HoldingSnapshot)
            .where(
                HoldingSnapshot.portfolio_id == portfolio_id,
            )
            .order_by(HoldingSnapshot.effective_at.desc())
        )
    ]


@router.get("/portfolios/{portfolio_id}/activity-captures", response_model=captures.CaptureHistory)
def get_activity_captures(
    portfolio_id: UUID,
    db: LedgerDb,
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=2_147_483_647),
) -> captures.CaptureHistory:
    return captures.history(db, portfolio_id, limit, offset)


@router.post(
    "/portfolios/{portfolio_id}/activity-captures/preview", response_model=captures.CapturePreview
)
def preview_activity_capture(
    portfolio_id: UUID, value: captures.ActivityDraft, db: LedgerDb
) -> captures.CapturePreview:
    return captures.preview_capture(db, portfolio_id, value)


@router.post("/portfolios/{portfolio_id}/activity-captures", response_model=captures.CaptureReceipt)
def approve_activity_capture(
    portfolio_id: UUID, value: captures.CaptureApproval, db: ActivityWriteDb
) -> captures.CaptureReceipt:
    return captures.approve_capture(db, portfolio_id, value)


@router.get(
    "/portfolios/{portfolio_id}/activity-captures/{receipt_id}",
    response_model=captures.CaptureReceipt,
)
def get_activity_capture(
    portfolio_id: UUID, receipt_id: UUID, db: LedgerDb
) -> captures.CaptureReceipt:
    return captures.get_receipt(db, portfolio_id, receipt_id)


@router.get("/portfolios/{portfolio_id}/transactions", response_model=journal.TransactionPage)
def get_transactions(
    portfolio_id: UUID,
    db: LedgerDb,
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=2_147_483_647),
    kind: str | None = Query(
        default=None,
        pattern="^(BUY|SELL|DIVIDEND|SPLIT|DEPOSIT|WITHDRAWAL|INTEREST|FEE|TAX|CASH_TRANSFER|SECURITY_TRANSFER)$",
    ),
) -> journal.TransactionPage:
    return journal.page(db, portfolio_id, limit, offset, kind)


@router.get(
    "/portfolios/{portfolio_id}/transactions/{transaction_id}",
    response_model=journal.TransactionDetail,
)
def get_transaction(
    portfolio_id: UUID, transaction_id: UUID, db: LedgerDb
) -> journal.TransactionDetail:
    return journal.detail(db, portfolio_id, transaction_id)


@router.post(
    "/portfolios/{portfolio_id}/transactions/{transaction_id}/corrections/preview",
    response_model=captures.CapturePreview | ExportCorrectionReview,
)
def preview_transaction_correction(
    portfolio_id: UUID, transaction_id: UUID, value: journal.CorrectionPreview, db: LedgerDb
) -> captures.CapturePreview | ExportCorrectionReview:
    return journal.preview_correction(db, portfolio_id, transaction_id, value)


@router.post(
    "/portfolios/{portfolio_id}/transactions/{transaction_id}/corrections",
    response_model=journal.TransactionDetail,
)
def correct_transaction(
    portfolio_id: UUID, transaction_id: UUID, value: journal.CorrectionCreate, db: ActivityWriteDb
) -> journal.TransactionDetail:
    return journal.correct(db, portfolio_id, transaction_id, value)


@router.get(
    "/portfolios/{portfolio_id}/ledger/anchor",
    response_model=ledger_contracts.PortfolioLedgerAnchorRead,
)
def get_ledger_anchor(
    portfolio_id: UUID, db: LedgerDb
) -> ledger_contracts.PortfolioLedgerAnchorRead:
    return ledger.portfolio_ledger_anchor(db, portfolio_id)


@router.post(
    "/portfolios/{portfolio_id}/ledger/preview",
    response_model=ledger_contracts.PortfolioLedgerPreviewRead,
)
def post_ledger_preview(
    portfolio_id: UUID, value: ledger_contracts.PortfolioLedgerPreviewCreate, db: LedgerDb
) -> ledger_contracts.PortfolioLedgerPreviewRead:
    return ledger.preview_portfolio_ledger(db, portfolio_id, value)


@router.get(
    "/portfolios/{portfolio_id}/ledger/listings",
    response_model=ledger_contracts.LedgerListingSearchRead,
)
def get_ledger_listings(
    portfolio_id: UUID, db: LedgerDb, ticker: str = Query(min_length=1, max_length=40)
) -> ledger_contracts.LedgerListingSearchRead:
    return ledger.search_ledger_listings(db, portfolio_id, ticker)


@router.get(
    "/portfolios/{portfolio_id}/ledger/candidates",
    response_model=ledger_contracts.LedgerCandidatesRead,
)
def get_ledger_candidates(
    portfolio_id: UUID, db: LedgerDb, limit: int = Query(default=30, ge=1, le=100)
) -> ledger_contracts.LedgerCandidatesRead:
    return ledger_reviews.list_candidates(db, portfolio_id, limit)


@router.get(
    "/portfolios/{portfolio_id}/ledger/candidates/{candidate_id}",
    response_model=ledger_contracts.LedgerCandidateRead,
)
def get_ledger_candidate(
    portfolio_id: UUID, candidate_id: UUID, db: LedgerDb
) -> ledger_contracts.LedgerCandidateRead:
    return ledger_reviews.candidate_read(db, portfolio_id, candidate_id)


@router.post(
    "/portfolios/{portfolio_id}/ledger/candidates",
    response_model=ledger_contracts.LedgerCandidateRead,
)
def post_ledger_candidate(
    portfolio_id: UUID, value: ledger_contracts.LedgerCandidateCreate, db: LedgerWriteDb
) -> ledger_contracts.LedgerCandidateRead:
    return ledger_reviews.stage_candidate(db, portfolio_id, value)


@router.post(
    "/portfolios/{portfolio_id}/ledger/candidates/{candidate_id}/review",
    response_model=ledger_contracts.LedgerCandidateRead,
)
def post_ledger_review(
    portfolio_id: UUID,
    candidate_id: UUID,
    value: ledger_contracts.LedgerReviewCreate,
    db: LedgerWriteDb,
) -> ledger_contracts.LedgerCandidateRead:
    return ledger_reviews.review_candidate(db, portfolio_id, candidate_id, value)


@router.get(
    "/portfolios/{portfolio_id}/ledger/ownership",
    response_model=ledger_contracts.LedgerOwnershipRead,
)
def get_ledger_ownership(portfolio_id: UUID, db: LedgerDb) -> ledger_contracts.LedgerOwnershipRead:
    return ledger_publication.ownership(db, portfolio_id)


@router.get(
    "/portfolios/{portfolio_id}/ledger/candidates/{candidate_id}/publication-preview",
    response_model=ledger_contracts.LedgerPublicationPreviewRead,
)
def get_ledger_publication_preview(
    portfolio_id: UUID, candidate_id: UUID, db: LedgerDb
) -> ledger_contracts.LedgerPublicationPreviewRead:
    return ledger_publication.publication_preview(db, portfolio_id, candidate_id)


@router.post(
    "/portfolios/{portfolio_id}/ledger/candidates/{candidate_id}/publish",
    response_model=ledger_contracts.LedgerPublicationRead,
)
def post_ledger_publication(
    portfolio_id: UUID,
    candidate_id: UUID,
    value: ledger_contracts.LedgerPublicationCreate,
    db: LedgerWriteDb,
) -> ledger_contracts.LedgerPublicationRead:
    return ledger_publication.publish(db, portfolio_id, candidate_id, value)


@router.post(
    "/portfolios/{portfolio_id}/holding-snapshots", response_model=s.SnapshotRead, status_code=201
)
def post_snapshot(portfolio_id: UUID, value: s.SnapshotRecordRequest, db: Db) -> s.SnapshotRead:
    return q.snapshot_read(db, operations.record_holdings(db, portfolio_id, value))


@router.post(
    "/portfolios/{portfolio_id}/holding-confirmations",
    response_model=s.SnapshotRead,
    status_code=201,
)
def confirm_holdings(
    portfolio_id: UUID,
    value: holding_confirmations.HoldingsConfirmation,
    db: Annotated[Session, Depends(holdings_confirmation_session_for, scope="function")],
) -> s.SnapshotRead:
    return holding_confirmations.confirm(db, portfolio_id, value)


@router.get("/portfolios/{portfolio_id}/target-revisions", response_model=list[s.TargetRead])
def get_targets(portfolio_id: UUID, db: Db) -> list[s.TargetRead]:
    from portfolio_api.domain.models import TargetRevision

    operations.portfolio(db, portfolio_id)
    return [
        q.target_read(db, t)
        for t in db.scalars(
            select(TargetRevision)
            .where(
                TargetRevision.portfolio_id == portfolio_id,
            )
            .order_by(TargetRevision.recorded_at.desc())
        )
    ]


@router.post(
    "/portfolios/{portfolio_id}/target-revisions", response_model=s.TargetRead, status_code=201
)
def post_targets(portfolio_id: UUID, value: s.TargetCreate, db: Db) -> s.TargetRead:
    return q.target_read(db, operations.create_targets(db, portfolio_id, value))


@router.post(
    "/portfolios/{portfolio_id}/target-revisions/{revision_id}/accept", response_model=s.TargetRead
)
def post_accept(portfolio_id: UUID, revision_id: UUID, db: Db) -> s.TargetRead:
    return q.target_read(db, operations.accept_targets(db, portfolio_id, revision_id))


def mandate_session(
    request: Request,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> Iterator[Session]:
    yield from _investor_analysis_session(request, MANDATE_WRITE_OPERATION)


@router.get("/portfolios/{portfolio_id}/strategy")
def read_strategy(
    request: Request,
    portfolio_id: UUID,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: LedgerDb,
) -> s.MandateHistory:
    return mandates.history(
        db, portfolio_id, agent_available=strategy_agent.available(request.app.state.settings)
    )


@router.post("/portfolios/{portfolio_id}/strategy", status_code=201)
def publish_strategy(
    request: Request,
    portfolio_id: UUID,
    value: s.MandateCreate,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: Annotated[Session, Depends(mandate_session, scope="function")],
) -> s.MandateHistory:
    result = mandates.publish(db, portfolio_id, value, reviewer_id)
    result.agent_available = strategy_agent.available(request.app.state.settings)
    return result


@router.post(
    "/portfolios/{portfolio_id}/strategy/discuss", response_model=strategy_agent.StrategyResponse
)
def discuss_strategy(
    portfolio_id: UUID,
    request: Request,
    value: strategy_agent.StrategyQuestion,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> strategy_agent.StrategyResponse | StreamingResponse:
    # Release the read-only transaction during provider I/O. Use a fresh snapshot after it.
    with contextmanager(ledger_session_for)(request) as reader:
        strategy_agent.check_version(reader, portfolio_id, value.base_version)

    def run(notify: agent_progress.Notify) -> strategy_agent.StrategyResponse:
        notify("generating")
        try:
            result = strategy_agent.answer(request.app.state.settings, portfolio_id, value)
        except operations.DomainError as exc:
            raise HTTPException(exc.status, exc.detail) from None
        notify("checking")
        with contextmanager(ledger_session_for)(request) as reader:
            strategy_agent.check_version(reader, portfolio_id, value.base_version)
        return result

    return agent_progress.discussion(request, run)


@router.get("/portfolios/{portfolio_id}/earnings-inbox/workspaces/{assessment_id}")
def get_review_workspace(
    portfolio_id: UUID,
    assessment_id: UUID,
    request: Request,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
    db: LedgerDb,
) -> workspace.ReviewWorkspace:
    return workspace.workspace(db, request.app.state.settings, portfolio_id, assessment_id)


@router.post("/portfolios/{portfolio_id}/earnings-inbox/workspaces/{assessment_id}")
def update_review_workspace(
    portfolio_id: UUID,
    assessment_id: UUID,
    value: workspace.ReviewCommand,
    request: Request,
    db: Annotated[Session, Depends(earnings_publish_session, scope="function")],
) -> workspace.ReviewWorkspace:
    return workspace.workspace(db, request.app.state.settings, portfolio_id, assessment_id, value)


@router.get("/portfolios/{portfolio_id}/assumption-reviews")
def assumption_reviews_read(
    portfolio_id: UUID,
    db: LedgerDb,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> assumption_reviews.AssumptionQueue:
    return assumption_reviews.review_queue(db, portfolio_id)


@router.get("/portfolios/{portfolio_id}/assumption-history")
def assumption_history_read(
    portfolio_id: UUID,
    db: LedgerDb,
    reviewer_id: Annotated[str, Depends(model_proposal_reviewer_identity)],
) -> assumption_reviews.ReviewHistory:
    return assumption_reviews.review_history(db, portfolio_id)


@router.get("/portfolios/{portfolio_id}/earnings-calendar/{month}")
def portfolio_calendar(
    portfolio_id: UUID, month: str, db: LedgerDb
) -> earnings_calendar.EarningsCalendar:
    return earnings_calendar.earnings_calendar(db, month, portfolio_id)


@router.get("/universe/earnings-calendar/{month}")
def universe_calendar(month: str, db: LedgerDb) -> earnings_calendar.EarningsCalendar:
    return earnings_calendar.earnings_calendar(db, month, None)
