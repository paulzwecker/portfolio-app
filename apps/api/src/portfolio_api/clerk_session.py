"""Clerk session verification for the private, single-owner workspace."""

import hmac
import logging
import re
from urllib.parse import urlsplit
from uuid import UUID

import jwt
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey
from cryptography.hazmat.primitives.serialization import load_pem_public_key
from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError

from portfolio_api.domain.models import Portfolio
from portfolio_api.settings import Settings

# Clerk session-token category used by the pinned @clerk/backend SDK. Exclude
# template, machine and OAuth tokens even if they contain user-shaped claims.
SESSION_CATEGORY = "cl_B7d4PD111AAA"
logger = logging.getLogger(__name__)


def _origin(value: str, *, local: bool = False) -> bool:
    try:
        url = urlsplit(value)
        return bool(
            url.hostname
            and not url.username
            and not url.password
            and "*" not in value
            and value == f"{url.scheme}://{url.netloc}"
            and (
                url.scheme == "https"
                or (local and url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1"))
            )
        )
    except ValueError:
        return False


def is_proposal_agent(request: Request, settings: Settings) -> bool:
    """Only the existing, narrow agent role may run without a human session."""
    model = request.url.path.startswith("/v1/model-revision-proposals")
    header = "x-model-proposal-token" if model else "x-observation-proposal-token"
    token = (
        settings.model_proposal_agent_token if model else settings.observation_proposal_agent_token
    )
    other = "x-observation-proposal-token" if model else "x-model-proposal-token"
    return (
        token is not None
        and bool(token.get_secret_value())
        and other not in request.headers
        and len(request.headers.getlist(header)) == 1
        and hmac.compare_digest(request.headers[header].encode(), token.get_secret_value().encode())
    )


def _session_config(settings: Settings) -> tuple[tuple[str, ...], str, str, tuple[str, ...]]:
    issuers = tuple(item.strip() for item in (settings.clerk_issuer or "").split(","))
    issuer = issuers[0]
    key = settings.clerk_jwt_key
    owner = settings.clerk_owner_user_id
    origins = tuple(item.strip() for item in (settings.clerk_allowed_origins or "").split(","))
    production = (
        settings.app_env == "production" or settings.database_target_environment == "production"
    )
    if (
        not issuer
        or not _origin(issuer)
        or len(issuers) > 2
        # A second issuer must be the explicitly configured same-site Clerk proxy.
        # Derive neither URL from Host, a forwarded header or an incoming token.
        or (
            len(issuers) == 2
            and not any(
                origin.startswith("https://")
                and issuer == "https://clerk." + origin.removeprefix("https://")
                and issuers[1] == origin + "/__clerk"
                for origin in origins
            )
        )
        or (production and (urlsplit(issuer).hostname or "").rstrip(".").endswith(".accounts.dev"))
        or (production and not settings.clerk_owner_portfolio_id)
        or not key
        or not key.startswith("-----BEGIN PUBLIC KEY-----")
        or not owner
        or not re.fullmatch(r"user_[A-Za-z0-9]+", owner)
        or not all(
            _origin(origin, local=settings.app_env == "development" and not production)
            for origin in origins
        )
    ):
        raise HTTPException(503, "Workspace authentication is not configured.")
    return issuers, key.replace("\\n", "\n"), owner, origins


def _check_portfolio(engine: Engine | None, expected: UUID | None) -> None:
    """This release supports exactly one existing portfolio. Never claim the first row."""
    error = "The configured portfolio could not be verified."
    if engine is None or expected is None:
        raise HTTPException(503, error)
    try:
        with engine.connect() as connection:
            rows = connection.execute(select(Portfolio.id, Portfolio.is_demo).limit(2)).all()
    except SQLAlchemyError:
        raise HTTPException(503, error) from None
    if len(rows) != 1 or rows[0].id != expected or rows[0].is_demo is not False:
        raise HTTPException(503, error)


def prepare_owner_binding(settings: Settings, engine: Engine | None) -> None:
    """Fail the candidate production service before it can replace the existing one."""
    if not settings.clerk_enabled or (
        settings.app_env != "production" and settings.database_target_environment != "production"
    ):
        return
    try:
        if settings.app_env != "production" or settings.database_target_environment != "production":
            raise ValueError
        _, pem, _, _ = _session_config(settings)
        if not isinstance(load_pem_public_key(pem.encode()), RSAPublicKey):
            raise ValueError
        _check_portfolio(engine, settings.clerk_owner_portfolio_id)
    except (HTTPException, ValueError, TypeError):
        raise RuntimeError("Production Clerk owner binding is incomplete or invalid.") from None


def require_bound_portfolio(request: Request) -> None:
    """Protect account-wide reads as well as portfolio URLs, including after startup."""
    if not getattr(request.state, "clerk_user_id", None) and not getattr(
        request.state, "visitor_portfolio_id", None
    ):
        return  # Legacy deployments and separately authenticated, scoped integrations.
    settings: Settings = request.app.state.settings
    if settings.app_env != "production" and settings.database_target_environment != "production":
        return
    expected = settings.clerk_owner_portfolio_id
    if request.method == "POST" and request.url.path.rstrip("/") == "/v1/portfolios":
        raise HTTPException(403, "The existing portfolio is already bound.")
    ids = request.query_params.getlist("portfolio_id")
    if "portfolio_id" in request.path_params:
        ids.append(str(request.path_params["portfolio_id"]))
    if any(value != str(expected) for value in ids):
        raise HTTPException(403, "This portfolio is private.")
    _check_portfolio(request.app.state.database_engine, expected)


def require_owner(request: Request, settings: Settings) -> str:
    """Verify against the configured instance's public PEM, never a URL from a token."""
    issuers, key, owner, origins = _session_config(settings)
    header = request.headers.get("authorization", "")
    scheme, _, token = header.partition(" ")
    if (
        scheme.lower() != "bearer"
        or not token
        or len(request.headers.getlist("authorization")) != 1
    ):
        raise HTTPException(401, "Session required.")
    try:
        verified = jwt.decode_complete(
            token,
            key,
            algorithms=["RS256"],
            issuer=issuers,
            options={"require": ["iss", "sub", "sid", "azp", "iat", "nbf", "exp"]},
        )
    except jwt.InvalidKeyError:
        raise HTTPException(503, "Workspace authentication is not configured.") from None
    except (jwt.InvalidTokenError, ValueError, TypeError) as error:
        # Log only the failure category. Never log the token, claims or exception message.
        logger.warning("Clerk session rejected (%s)", type(error).__name__)
        raise HTTPException(401, "Invalid session.") from None
    claims = verified["payload"]
    if (
        verified["header"].get("cat") != SESSION_CATEGORY
        # Clerk's verifier accepts an omitted typ. The signed session category
        # remains mandatory and any explicit type must match.
        or verified["header"].get("typ", "JWT") != "JWT"
        or not isinstance(claims["sid"], str)
        or not claims["sid"].startswith("sess_")
        or claims["azp"] not in origins
        or "act" in claims
        or claims.get("sts", "active") != "active"
    ):
        logger.warning("Clerk session rejected (session category or claims)")
        raise HTTPException(401, "Invalid session.")
    if claims["sub"] != owner:
        raise HTTPException(403, "This workspace is private.")
    return owner
