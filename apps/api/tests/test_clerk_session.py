"""Isolated test issuer, no Clerk account or database required."""

from time import time
from unittest.mock import patch
from uuid import UUID, uuid4

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import Request
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.pool import StaticPool

from portfolio_api.clerk_session import prepare_owner_binding
from portfolio_api.domain.models import Portfolio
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
    typ = str(overrides.pop("typ", "JWT"))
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
        + jwt.encode(claims, KEY, algorithm="RS256", headers={"cat": category, "typ": typ})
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


def production_settings(target: UUID) -> Settings:
    config = settings()
    config.app_env = "production"
    config.database_target_environment = "production"
    config.clerk_owner_portfolio_id = target
    config.investor_agent_refresh_enabled = False
    return config


def fixture_engine() -> Engine:
    engine = create_engine(
        "sqlite+pysqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Portfolio.metadata.tables["portfolios"].create(engine)
    return engine


def add_portfolio(engine: Engine, target: UUID, *, demo: bool = False) -> None:
    with engine.begin() as connection:
        connection.execute(
            Portfolio.metadata.tables["portfolios"].insert(),
            {"id": target, "name": "Private fixture", "base_currency": "EUR", "is_demo": demo},
        )


def test_production_session_is_bound_to_the_existing_portfolio() -> None:
    target, other = uuid4(), uuid4()
    engine = fixture_engine()
    add_portfolio(engine, target)
    config = production_settings(target)
    with (
        patch("portfolio_api.main.create_database_engine", return_value=engine),
        TestClient(create_app(config)) as client,
    ):
        path = "/v1/portfolios"
        owner = PROXY | session()
        assert client.get(path, headers=PROXY).status_code == 401
        assert client.get(path, headers=PROXY | session(sub="user_other")).status_code == 403
        assert client.get(f"{path}/{other}/gain-history", headers=owner).status_code == 403
        query = f"{path}?portfolio_id={other}&portfolio_id={target}"
        assert client.get(query, headers=owner).status_code == 403
        assert client.post(path, headers=owner, json={}).status_code == 403
        result = client.get(path, headers=owner)
        assert result.status_code == 200
        assert [row["id"] for row in result.json()] == [str(target)]
        add_portfolio(engine, other)
        blocked = client.get(path, headers=owner)
        assert blocked.status_code == 503
        assert str(other) not in blocked.text and "Private fixture" not in blocked.text
        assert client.get("/health/live").status_code == 200


def test_proxy_issuer_requires_exact_configuration_and_same_session_checks() -> None:
    target = uuid4()
    engine = fixture_engine()
    add_portfolio(engine, target)
    config = production_settings(target)
    direct, proxy = "https://clerk.apps.example.test", ORIGIN + "/__clerk"
    config.clerk_issuer = direct
    with (
        patch("portfolio_api.main.create_database_engine", return_value=engine),
        TestClient(create_app(config)) as client,
    ):
        path = "/v1/portfolios"
        assert client.get(path, headers=PROXY | session(iss=proxy)).status_code == 401
        config.clerk_issuer = f"{direct},{proxy}"
        prepare_owner_binding(config, engine)
        for issuer in (direct, proxy):
            for typ in ("", "JWT"):
                headers = PROXY | session(iss=issuer, typ=typ)
                response = client.get(path, headers=headers)
                assert response.status_code == 200
                assert [row["id"] for row in response.json()] == [str(target)]
        for invalid in (
            session(iss=proxy + "/"),
            session(iss=proxy + ".invalid"),
            session(iss=ORIGIN),
            session(iss=proxy, azp=direct),
            session(iss=proxy, typ="at+jwt"),
            session("cl_B7d4PD222AAA", iss=proxy, typ=""),
            session(iss=proxy, act={"sub": "other"}),
        ):
            assert client.get(path, headers=PROXY | invalid).status_code == 401
        member = PROXY | session(iss=proxy, sub="user_member")
        assert client.get(path, headers=member).status_code == 403
        for invalid_issuer in (
            f"{direct},https://other.example.test/__clerk",
            f"{ISSUER},{proxy}",
            f"{direct},{proxy},https://other.example.test",
            f"{direct},{ORIGIN}/different",
        ):
            config.clerk_issuer = invalid_issuer
            with pytest.raises(RuntimeError, match="owner binding"):
                prepare_owner_binding(config, engine)


@pytest.mark.parametrize(
    "invalid",
    ["empty", "wrong", "demo", "multiple", "no_target", "no_owner", "test_issuer", "key", "env"],
)
def test_production_startup_rejects_an_invalid_binding(invalid: str) -> None:
    target = uuid4()
    config = production_settings(target)
    engine = fixture_engine()
    if invalid != "empty":
        add_portfolio(engine, target, demo=invalid == "demo")
    if invalid == "wrong":
        config.clerk_owner_portfolio_id = uuid4()
    if invalid == "multiple":
        add_portfolio(engine, uuid4())
    if invalid == "no_target":
        config.clerk_owner_portfolio_id = None
    if invalid == "no_owner":
        config.clerk_owner_user_id = None
    if invalid == "test_issuer":
        config.clerk_issuer = "https://example.clerk.accounts.dev"
    if invalid == "key":
        config.clerk_jwt_key = "-----BEGIN PUBLIC KEY-----invalid"
    if invalid == "env":
        config.app_env = "preview"
    with pytest.raises(RuntimeError, match="Production Clerk owner") as error:
        prepare_owner_binding(config, engine)
    assert str(target) not in str(error.value)
    engine.dispose()


def test_portfolio_id_alone_does_not_restore_the_legacy_gate() -> None:
    config = production_settings(uuid4())
    config.clerk_owner_user_id = config.clerk_issuer = None
    config.clerk_jwt_key = config.clerk_allowed_origins = None
    with (
        patch("portfolio_api.main.create_database_engine", return_value=None),
        pytest.raises(RuntimeError, match="Production Clerk owner"),
        TestClient(create_app(config)),
    ):
        pytest.fail("A partial production configuration must prevent startup.")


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
