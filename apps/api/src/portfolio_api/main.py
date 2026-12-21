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
from portfolio_api.domain.routes import router
from portfolio_api.earnings_comparison import router as earnings_comparison_router
from portfolio_api.earnings_decision_routes import router as earnings_decision_router
from portfolio_api.health import HealthResponse, LivenessResponse, check_readiness
from portfolio_api.investor_agent_worker import investor_agent_worker
from portfolio_api.migrations import expected_heads
from portfolio_api.plants import router as plants_router
from portfolio_api.settings import Settings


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
        application.state.migration_heads = expected_heads()
        try:
            prepare_owner_binding(configured_settings, engine)
            async with investor_agent_worker(configured_settings):
                yield
        finally:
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
        if configured_settings.clerk_enabled:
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
        if configured_settings.app_env == "development" or proposal_api:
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
