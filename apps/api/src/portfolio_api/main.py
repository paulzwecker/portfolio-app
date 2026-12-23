"""FastAPI entry point. Startup never creates or upgrades database objects."""

import hmac
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import cast

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy.engine import Engine
from starlette.middleware.base import RequestResponseEndpoint

from portfolio_api.clerk_session import (
    is_proposal_agent,
    prepare_owner_binding,
    require_bound_portfolio,
    require_owner,
)
from portfolio_api.data_universe_read_auth import authorize_data_universe_read
from portfolio_api.database import create_database_engine
from portfolio_api.database_write_target import LEAN_WRITE_OPERATION
from portfolio_api.domain.routes import router
from portfolio_api.earnings_comparison import router as earnings_comparison_router
from portfolio_api.earnings_decision_routes import router as earnings_decision_router
from portfolio_api.health import HealthResponse, LivenessResponse, check_readiness
from portfolio_api.investor_agent_worker import investor_agent_worker
from portfolio_api.lean_sites import DEMO_PATH, PUBLIC_TWIN_PATH
from portfolio_api.lean_sites import router as lean_router
from portfolio_api.migrations import expected_heads
from portfolio_api.plants import router as plants_router
from portfolio_api.settings import Settings
from portfolio_api.visitor import VISITOR_PATH, visitor_portfolio
from portfolio_api.visitor_research import is_research_path, research
from portfolio_api.visitor_tabs import VisitorCache, is_tab_path, tabs


def create_app(settings: Settings | None = None) -> FastAPI:
    configured_settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        engine = create_database_engine(
            configured_settings,
            write_operation="api_request",
            write_operation_kind="application",
        )
        application.state.database_engine = engine
        lean_writer: Engine | None = None
        try:
            application.state.migration_heads = expected_heads()
            prepare_owner_binding(configured_settings, engine)
            lean_writer = create_database_engine(
                configured_settings, write_operation=LEAN_WRITE_OPERATION
            )
            application.state.lean_writer = lean_writer
            async with investor_agent_worker(configured_settings):
                yield
        finally:
            if lean_writer is not None and lean_writer is not engine:
                lean_writer.dispose()
            if engine is not None:
                engine.dispose()

    application = FastAPI(
        title="Portfolio Research API",
        version="0.1.0",
        description=(
            "Identity, explicit lifecycle, scores, auditable ranking snapshots, "
            "observed holdings, strategic targets, imported model outputs and the "
            "versioned deterministic UFCF DCF model domain."
        ),
        lifespan=lifespan,
    )
    application.state.settings = configured_settings
    financial_access = [Depends(require_bound_portfolio)]
    application.include_router(router, dependencies=financial_access)
    application.include_router(earnings_decision_router, dependencies=financial_access)
    application.include_router(earnings_comparison_router, dependencies=financial_access)
    application.include_router(plants_router)
    application.include_router(lean_router)
    application.get(VISITOR_PATH, dependencies=financial_access)(visitor_portfolio)
    application.state.visitor_cache = VisitorCache()
    application.include_router(tabs, dependencies=financial_access)
    application.include_router(research, dependencies=financial_access)

    @application.middleware("http")
    async def require_server_proxy_token(
        request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        # A separately scoped company-read token cannot be used on any other
        # endpoint or method, even in development; general API credentials
        # retain their existing behavior.
        if "x-data-universe-read-token" in request.headers:
            try:
                authorize_data_universe_read(
                    configured_settings,
                    token=request.headers["x-data-universe-read-token"],
                    method=request.method,
                    path=request.url.path,
                )
            except HTTPException as error:
                return JSONResponse(
                    {"detail": error.detail},
                    status_code=error.status_code,
                    headers={"Cache-Control": "no-store"},
                )
            request.state.data_universe_scoped = True
            response = await call_next(request)
            response.headers["Cache-Control"] = "no-store"
            return response
        if request.url.path in {"/health/live", "/health/ready"}:
            return await call_next(request)
        # Proposal publishers use their existing dedicated credentials. Reviewer
        # operations in Clerk mode also require a verified human owner.
        proposal_api = (
            request.url.path == "/v1/model-revision-proposals"
            or request.url.path.startswith("/v1/model-revision-proposals/")
            or request.url.path == "/v1/company-observation-proposals"
            or request.url.path.startswith("/v1/company-observation-proposals/")
        )
        if proposal_api and is_proposal_agent(request, configured_settings):
            return await call_next(request)
        # Only the web server can request this single projection. The service
        # token and bound portfolio checks below still apply. No URL selects a depot.
        publication = is_research_path(request.url.path)
        tab = publication or is_tab_path(request.url.path)
        public_twin = request.url.path == PUBLIC_TWIN_PATH
        if public_twin or request.url.path == DEMO_PATH:
            # Only the web server can read the single published Factory Twin
            # or exchange a legacy demo capability. No user or URL selector.
            if (
                request.method != ("GET" if public_twin else "POST")
                or request.url.query
                or "authorization" in request.headers
                or (
                    (public_twin or configured_settings.app_env != "development")
                    and len(request.headers.getlist("x-api-access-token")) != 1
                )
            ):
                return JSONResponse(
                    {"detail": "Demo not found."},
                    status_code=404,
                    headers={"Cache-Control": "no-store"},
                )
        elif request.url.path == VISITOR_PATH or tab:
            target = configured_settings.portfolio_visitor_id
            if (
                request.method != "GET"
                or request.url.query
                or "authorization" in request.headers
                or len(request.headers.getlist("x-api-access-token")) != 1
                or configured_settings.app_env != "production"
                or configured_settings.database_target_environment != "production"
                or not target
                or target != configured_settings.clerk_owner_portfolio_id
                or (tab and target != configured_settings.portfolio_visitor_tabs_id)
                or (publication and target != configured_settings.portfolio_visitor_research_id)
            ):
                return JSONResponse(
                    {"detail": "Portfolio not shared."},
                    status_code=404,
                    headers={"Cache-Control": "no-store"},
                )
            request.state.visitor_portfolio_id = target
        elif configured_settings.clerk_enabled:
            try:
                request.state.clerk_user_id = require_owner(request, configured_settings)
            except HTTPException as error:
                return JSONResponse(
                    {"detail": error.detail},
                    status_code=error.status_code,
                    headers={"Cache-Control": "no-store"},
                )
        elif "authorization" in request.headers:
            # Do not let a Clerk-enabled preview silently use a legacy API.
            return JSONResponse(
                {"detail": "Workspace sessions are not enabled."},
                status_code=503,
                headers={"Cache-Control": "no-store"},
            )
        if (configured_settings.app_env == "development" and not public_twin) or proposal_api:
            return await call_next(request)
        expected = configured_settings.api_access_token
        supplied = request.headers.get("x-api-access-token", "")
        if expected is None or not hmac.compare_digest(
            supplied.encode("utf-8"), expected.get_secret_value().encode("utf-8")
        ):
            return JSONResponse(
                {"detail": "Authentication required."},
                status_code=401,
                headers={"Cache-Control": "no-store"},
            )
        return await call_next(request)

    @application.get("/health/live", response_model=LivenessResponse, tags=["health"])
    def liveness() -> LivenessResponse:
        return LivenessResponse()

    @application.get(
        "/health/ready",
        response_model=HealthResponse,
        responses={503: {"model": HealthResponse, "description": "Database or schema not ready"}},
        tags=["health"],
    )
    def readiness(request: Request, response: Response) -> HealthResponse:
        engine = cast(Engine | None, request.app.state.database_engine)
        heads = cast(set[str], request.app.state.migration_heads)
        result = check_readiness(engine, heads)
        response.status_code = 200 if result.status == "ok" else 503
        response.headers["Cache-Control"] = "no-store"
        return result

    return application


app = create_app()
