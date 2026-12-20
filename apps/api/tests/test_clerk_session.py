"""Isolated test issuer, no Clerk account or database required."""

from time import time
from unittest.mock import patch

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import Request
from fastapi.testclient import TestClient
from pydantic import SecretStr

from portfolio_api.main import create_app
from portfolio_api.settings import Settings

ISSUER = "https://identity.example.test"
ORIGIN = "https://apps.example.test"
PROXY = {"X-API-Access-Token": "proxy-" * 8}
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PUBLIC = (
    KEY.public_key()
    .public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    .decode()
)


def settings() -> Settings:
    return Settings(
        _env_file=None,
        app_env="preview",
        database_url=SecretStr(
            "postgresql+psycopg://test:test@192.0.2.1:5432/preview?sslmode=verify-full"
        ),
        api_access_token=SecretStr(PROXY["X-API-Access-Token"]),
        clerk_issuer=ISSUER,
        clerk_jwt_key=PUBLIC,
        clerk_owner_user_id="user_owner",
        clerk_allowed_origins=ORIGIN,
        model_proposal_agent_token=SecretStr("agent-" * 8),
        model_proposal_agent_id="test-agent",
        model_proposal_reviewer_token=SecretStr("review-" * 8),
        model_proposal_reviewer_id="test-reviewer",
    )


def session(category: str = "cl_B7d4PD111AAA", /, **overrides: object) -> dict[str, str]:
    now = int(time())
    claims: dict[str, object] = {
        "iss": ISSUER,
        "azp": ORIGIN,
        "sub": "user_owner",
        "sid": "sess_test",
        "iat": now,
        "nbf": now - 1,
        "exp": now + 60,
        **overrides,
    }
    return {
        "Authorization": "Bearer "
        + jwt.encode(claims, KEY, algorithm="RS256", headers={"cat": category})
    }


def test_only_verified_owner_and_proxy_may_reach_existing_workspace() -> None:
    app = create_app(settings())

    @app.get("/test-identity")
    def current(request: Request) -> dict[str, str]:
        return {"user": request.state.clerk_user_id}

    with (
        patch("portfolio_api.main.create_database_engine", return_value=None),
        TestClient(app) as client,
    ):
        assert client.get("/health/live").status_code == 200
        assert client.get("/test-identity", headers=session()).status_code == 401
        result = client.get("/test-identity", headers=PROXY | session())
        assert result.json() == {"user": "user_owner"}
        for path in ("/v1/portfolios", "/v1/plants/analyze", "/v1/model-revision-proposals"):
            assert client.get(path, headers=PROXY).status_code == 401
            for method in ("GET", "POST"):
                denied = client.request(
                    method,
                    path,
                    headers=PROXY | session(sub="user_member") | {"X-User-Id": "user_owner"},
                )
                assert denied.status_code == 403
                assert denied.headers["cache-control"] == "no-store"
                assert "user_owner" not in denied.text


@pytest.mark.parametrize(
    "changes",
    [
        {"iss": "https://somewhere-else.example.test"},
        {"exp": 1},
        {"nbf": 4102444800},
        {"azp": ORIGIN + ".invalid"},
        {"azp": None},
        {"sts": "pending"},
        {"sid": ""},
        {"act": {"sub": "user_admin"}},
    ],
)
def test_bad_session_is_denied_before_the_handler(changes: dict[str, object]) -> None:
    with (
        patch("portfolio_api.main.create_database_engine", return_value=None),
        TestClient(create_app(settings())) as client,
    ):
        assert client.get("/v1/portfolios", headers=PROXY | session(**changes)).status_code == 401


def test_wrong_token_kind_and_unverified_credential_are_rejected() -> None:
    with (
        patch("portfolio_api.main.create_database_engine", return_value=None),
        TestClient(create_app(settings())) as client,
    ):
        for invalid in [session("template"), {"Authorization": "Bearer invalid"}]:
            assert client.get("/v1/portfolios", headers=PROXY | invalid).status_code == 401


def test_partial_configuration_cannot_open_access() -> None:
    config = settings()
    config.clerk_owner_user_id = None
    with (
        patch("portfolio_api.main.create_database_engine", return_value=None),
        TestClient(create_app(config)) as client,
    ):
        assert client.get("/v1/portfolios", headers=PROXY | session()).status_code == 503
        assert client.get("/health/live").status_code == 200


def test_agent_credential_remains_scoped_and_reviewer_needs_owner_session() -> None:
    path = "/v1/model-revision-proposals"
    agent = {"X-Model-Proposal-Token": "agent-" * 8}
    reviewer = {"X-Model-Proposal-Token": "review-" * 8}
    with (
        patch("portfolio_api.main.create_database_engine", return_value=None),
        TestClient(create_app(settings())) as client,
    ):
        assert client.get("/v1/portfolios", headers=PROXY | agent).status_code == 401
        assert client.get(path, headers=reviewer).status_code == 401
        assert client.get(path, headers=reviewer | session(sub="user_member")).status_code == 403
        assert client.get(path, headers=reviewer | session()).status_code == 503  # No test DB.
        assert client.post(path, headers=agent, json={}).status_code in (422, 503)
        assert (
            client.get(path, headers=agent | {"X-Observation-Proposal-Token": "other"}).status_code
            == 401
        )
