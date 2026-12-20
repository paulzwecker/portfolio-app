"""Clerk session verification for the private, single-owner workspace."""

import hmac
import re
from urllib.parse import urlsplit

import jwt
from fastapi import HTTPException, Request

from portfolio_api.settings import Settings

# Clerk session-token category used by the pinned @clerk/backend SDK. Exclude
# template, machine and OAuth tokens even if they contain user-shaped claims.
SESSION_CATEGORY = "cl_B7d4PD111AAA"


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


def require_owner(request: Request, settings: Settings) -> str:
    """Verify against the configured instance's public PEM, never a URL from a token."""
    issuer = settings.clerk_issuer
    key = settings.clerk_jwt_key
    owner = settings.clerk_owner_user_id
    origins = tuple(item.strip() for item in (settings.clerk_allowed_origins or "").split(","))
    production = (
        settings.app_env == "production" or settings.database_target_environment == "production"
    )
    if (
        not issuer
        or not _origin(issuer)
        or (production and (urlsplit(issuer).hostname or "").endswith(".clerk.accounts.dev"))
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
            key.replace("\\n", "\n"),
            algorithms=["RS256"],
            issuer=issuer,
            options={"require": ["iss", "sub", "sid", "azp", "iat", "nbf", "exp"]},
        )
    except jwt.InvalidKeyError:
        raise HTTPException(503, "Workspace authentication is not configured.") from None
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise HTTPException(401, "Invalid session.") from None
    claims = verified["payload"]
    if (
        verified["header"].get("cat") != SESSION_CATEGORY
        or verified["header"].get("typ") != "JWT"
        or not isinstance(claims["sid"], str)
        or not claims["sid"].startswith("sess_")
        or claims["azp"] not in origins
        or "act" in claims
        or claims.get("sts", "active") != "active"
    ):
        raise HTTPException(401, "Invalid session.")
    if claims["sub"] != owner:
        raise HTTPException(403, "This workspace is private.")
    return owner
