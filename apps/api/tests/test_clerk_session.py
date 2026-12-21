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


def test_visitor_projection_is_opt_in_bound_and_read_only() -> None:
    from datetime import UTC, datetime
    from decimal import Decimal
    from types import SimpleNamespace

    target = uuid4()
    engine = fixture_engine()
    add_portfolio(engine, target)
    config = production_settings(target)
    path = "/v1/visitor/portfolio"
    stock = SimpleNamespace(
        security_name="Example Stock",
        ticker="ABC",
        quantity=Decimal("65"),
        portfolio_weight=Decimal("0.083145"),
        base_market_value=Decimal("11235.67"),
    )
    fund = SimpleNamespace(
        security_name="Example ETF",
        ticker="ETF",
        quantity=Decimal(1),
        portfolio_weight=Decimal("0.1632"),
    )
    data = SimpleNamespace(
        snapshot=SimpleNamespace(completeness="COMPLETE"),
        market_data_through=datetime(2026, 12, 18, tzinfo=UTC),
        valuation_status="VALUED",
        companies=[SimpleNamespace(positions=[stock]), SimpleNamespace(positions=[])],
        standalone_positions=[fund, SimpleNamespace(quantity=0)],
        portfolio_id=target,
        cash_balances={"EUR": "1000"},
        notes="Private note",
    )
    with (
        patch("portfolio_api.main.create_database_engine", return_value=engine),
        patch("portfolio_api.visitor.queries.overview", return_value=data) as load,
        TestClient(create_app(config)) as client,
    ):
        assert client.get(path, headers=PROXY).status_code == 404
        config.portfolio_visitor_id = uuid4()
        assert client.get(path, headers=PROXY).status_code == 404
        config.portfolio_visitor_id = target
        assert client.get(path).status_code == 404
        assert client.get(path, headers={"X-API-Access-Token": "invalid"}).status_code == 401
        assert client.get(path, headers=PROXY | session()).status_code == 404
        assert client.get(path + "?portfolio_id=" + str(target), headers=PROXY).status_code == 404
        for method in ["POST", "PUT", "DELETE", "PATCH"]:
            assert client.request(method, path, headers=PROXY).status_code == 404
        assert client.get("/v1/portfolios", headers=PROXY).status_code == 401
        assert client.get(f"/v1/portfolios/{target}/overview", headers=PROXY).status_code == 401
        load.assert_not_called()
        result = client.get(path, headers=PROXY)
        assert result.status_code == 200
        assert "no-store" in result.headers["cache-control"]
        assert load.call_args.args[1] == target
        assert result.json() == {
            "market_date": "2026-12-18",
            "holdings": [
                {"name": "Example ETF", "ticker": "ETF", "weight_percent": "16.32"},
                {"name": "Example Stock", "ticker": "ABC", "weight_percent": "8.31"},
            ],
        }
        data.valuation_status = "INCOMPLETE_PRICE_COVERAGE"
        missing = client.get(path, headers=PROXY).json()["holdings"]
        assert all(row["weight_percent"] is None for row in missing)
        data.snapshot.completeness = "PARTIAL"
        assert client.get(path, headers=PROXY).status_code == 503
        data.snapshot.completeness = "COMPLETE"
        add_portfolio(engine, uuid4())
        assert client.get(path, headers=PROXY).status_code == 503
        assert load.call_count == 3
    engine.dispose()


def test_visitor_tabs_require_separate_consent_and_recheck_scope_on_cache_hits() -> None:
    from portfolio_api.domain.routes import ledger_session_for, session_for

    target = uuid4()
    engine = fixture_engine()
    add_portfolio(engine, target)
    config = production_settings(target)
    config.portfolio_visitor_id = target
    root = "/v1/visitor/portfolio/"
    app = create_app(config)
    app.dependency_overrides[ledger_session_for] = session_for
    with (
        patch("portfolio_api.main.create_database_engine", return_value=engine),
        patch(
            "portfolio_api.visitor_tabs.transaction_history.transactions", return_value=[]
        ) as load,
        TestClient(app) as client,
    ):
        for suffix in (
            "summary",
            "performance",
            "risk/1Y",
            "review",
            "calendar/2026-12",
            "transactions",
        ):
            assert client.get(root + suffix, headers=PROXY).status_code == 404
        path = root + "transactions"
        config.portfolio_visitor_tabs_id = uuid4()
        assert client.get(path, headers=PROXY).status_code == 404
        config.portfolio_visitor_tabs_id = target
        assert client.get(path).status_code == 404
        assert client.get(path, headers={"X-API-Access-Token": "wrong"}).status_code == 401
        assert client.get(path, headers=PROXY | session()).status_code == 404
        assert client.get(path + "?portfolio_id=" + str(target), headers=PROXY).status_code == 404
        for method in ("POST", "PUT", "DELETE", "PATCH", "HEAD"):
            assert client.request(method, path, headers=PROXY).status_code == 404
        for suffix in ("risk/2Y", "calendar/2040-00", "transactions/receipt", "summary/"):
            assert client.get(root + suffix, headers=PROXY).status_code == 401
        assert client.get(root + "calendar/2040-01", headers=PROXY).status_code == 404
        assert client.get("/v1/portfolios", headers=PROXY).status_code == 401
        load.assert_not_called()
        for _ in range(2):
            assert client.get(path, headers=PROXY).json() == {"items": []}
        assert load.call_count == 1
        assert load.call_args.args[1] == target
        config.portfolio_visitor_tabs_id = None
        assert client.get(path, headers=PROXY).status_code == 404
        config.portfolio_visitor_tabs_id = target
        config.portfolio_visitor_id = None
        assert client.get(path, headers=PROXY).status_code == 404
        config.portfolio_visitor_id = target
        add_portfolio(engine, uuid4())
        assert client.get(path, headers=PROXY).status_code == 503
        assert load.call_count == 1
    engine.dispose()


def test_visitor_projections_keep_only_relative_metrics_and_public_labels() -> None:
    from datetime import UTC, date, datetime
    from decimal import Decimal
    from types import SimpleNamespace as Row

    from portfolio_api.domain import schemas as s
    from portfolio_api.domain.routes import ledger_session_for, session_for
    from portfolio_api.portfolio_risk import RiskPoint

    target = uuid4()
    engine = fixture_engine()
    add_portfolio(engine, target)
    config = production_settings(target)
    config.portfolio_visitor_id = config.portfolio_visitor_tabs_id = target
    app = create_app(config)
    app.dependency_overrides[ledger_session_for] = session_for
    now = datetime.now(UTC)
    month = now.strftime("%Y-%m")
    first = date(2026, 1, 1)
    amount = Decimal("72389.51")
    asset = Row(
        security_name="Example",
        ticker="EX",
        quantity=Decimal("3819.35"),
        portfolio_weight=Decimal("0.10842"),
        base_market_value=amount,
        venue="TEST",
        valuation_status="VALUED",
        listing_id=target,
    )
    data = Row(
        snapshot=Row(completeness="COMPLETE"),
        market_data_through=now,
        valuation_status="VALUED",
        companies=[
            Row(
                company=Row(name="Example", id=target),
                positions=[asset],
                current_weight=asset.portfolio_weight,
                target_weight=Decimal("0.08"),
                allocation_gap=Decimal("-0.02842"),
            )
        ],
        standalone_positions=[],
        current_cash_weight=Decimal("0.01"),
        target_revision=Row(strategic_cash_weight=Decimal("0.05")),
        cash_allocation_gap=Decimal("0.04"),
        valuation_as_of=now,
        base_market_value=amount,
    )
    policy = Row(
        recorded_at=now,
        rules=s.MandateDocument(
            markdown="Private note €72389.51",
            annual_return_pct=Decimal("15"),
            horizon_years=10,
            max_position_pct=Decimal("9.50"),
        ),
    )
    kpi = s.PeriodMetrics(
        ttwror=Decimal("0.1245"),
        annualized_irr=None,
        max_drawdown=Decimal("-0.015"),
        net_dividends=amount,
    )
    history = Row(
        period_kpis=[
            s.PortfolioPeriodKpis(
                period="Week",
                start=first,
                end=date(2026, 1, 2),
                actual=kpi,
                shadow=kpi,
                actual_curve=[(None, None), (kpi.ttwror, kpi.max_drawdown)],
            )
        ]
    )
    point = RiskPoint(
        label="Example",
        ticker="EX",
        listing_id=target,
        annual_return=kpi.ttwror,
        annual_volatility=Decimal("0.194"),
        sharpe=Decimal("3.01"),
    )
    risk = Row(window="6M", through=first, portfolio=point, benchmark=point, holdings=[point])
    event = Row(
        company="Example",
        ticker="EX",
        expected=False,
        day=now.date(),
        period_end=first,
        form="Private note",
        title="Private title",
        url="private.example",
        actuals=[amount],
    )
    inbox = Row(
        rows=[
            Row(
                company="Example",
                published_at=first,
                url="private.example",
                outcome="KEEP",
                rationale="Private note",
                decision_note="Private",
            )
        ]
    )
    bookings = [
        Row(
            source_superseded=skip,
            id=target,
            cash_effect=amount,
            draft={"booking_date": "2026-06-22", "kind": kind, "amount": amount},
        )
        for kind, skip in (("BUY", False), ("SELL", False), ("SELL", True))
    ]
    bookings.append(
        Row(source_superseded=False, draft=Row(kind="BUY", booking_date=date(2026, 6, 6)))
    )
    module = "portfolio_api.visitor_tabs."
    with (
        patch("portfolio_api.main.create_database_engine", return_value=engine),
        patch(module + "queries.overview", return_value=data),
        patch(module + "mandates.current", return_value=policy),
        patch(module + "services.portfolio", return_value=Row(base_currency="EUR")),
        patch(module + "performance_history", return_value=history),
        patch(module + "portfolio_risk", return_value=risk) as load_risk,
        patch(module + "earnings_calendar.earnings_calendar", return_value=Row(events=[event])),
        patch(module + "earnings_inbox", return_value=inbox),
        patch(module + "transaction_history.transactions", return_value=bookings),
        TestClient(app) as client,
    ):
        results = {}
        for path in (
            "summary",
            "performance",
            "risk/6M",
            "calendar/" + month,
            "review",
            "transactions",
        ):
            response = client.get("/v1/visitor/portfolio/" + path, headers=PROXY)
            assert response.status_code == 200
            assert "no-store" in response.headers["cache-control"]
            for secret in (
                str(target),
                str(amount),
                "3819.35",
                "private",
                "quantity",
                "base_market_value",
                "portfolio_id",
                "sharpe",
                "2026-06-22",
                "horizon_years",
                "draft",
                "markdown",
            ):
                assert secret not in response.text.lower()
            results[path] = response.json()
        summary = results["summary"]
        assert summary["strategy"] == {
            "effective": now.date().isoformat(),
            "required_return": "15.00",
            "max_position": "9.50",
        }
        assert summary["top_five"] == "10.84"
        assert summary["cash"]["target"] == "5.00"
        assert summary["allocations"] == [
            {"name": "Example", "weight": "10.84", "target": "8.00", "gap": "-2.84"}
        ]
        assert summary["country"][0]["weight"] == "100.00"
        performance = results["performance"]["periods"][0]
        assert performance["points"] == [
            ["2026-01-01", None, None],
            ["2026-01-02", "12.45", "-1.50"],
        ]
        assert performance["benchmark"] == "12.45"
        assert performance["annualized_irr"] is None
        assert load_risk.call_args.kwargs["include_risk_free"] is False
        assert results["risk/6M"]["holdings"][0]["volatility"] == "19.40"
        assert results["calendar/" + month]["events"][0]["form"] == "Filing"
        assert results["review"]["items"] == [
            {"name": "Example", "published": "2026-01-01", "status": "Keep"}
        ]
        assert results["transactions"]["items"] == [
            {"month": "2026-06", "kind": "SELL", "share": "33.33"},
            {"month": "2026-06", "kind": "BUY", "share": "66.67"},
        ]
    engine.dispose()


def test_visitor_research_requires_bound_consent_and_no_session() -> None:
    from portfolio_api.domain.routes import ledger_session_for, session_for
    from portfolio_api.visitor_research import VisitorDirectory

    target = uuid4()
    engine = fixture_engine()
    add_portfolio(engine, target)
    config = production_settings(target)
    config.portfolio_visitor_id = config.portfolio_visitor_tabs_id = target
    root = "/v1/visitor/portfolio/"
    path = root + "directory"
    company = root + "companies/" + "a" * 20 + "/none"
    app = create_app(config)
    app.dependency_overrides[ledger_session_for] = session_for
    with (
        patch("portfolio_api.main.create_database_engine", return_value=engine),
        patch(
            "portfolio_api.visitor_research._directory", return_value=VisitorDirectory(issuers=[])
        ) as load,
        TestClient(app) as client,
    ):
        for setting in (None, uuid4()):
            config.portfolio_visitor_research_id = setting
            for url in (path, company, root + "comparison"):
                assert client.get(url, headers=PROXY).status_code == 404
        config.portfolio_visitor_research_id = target
        for url in (path, company, root + "comparison"):
            assert client.get(url).status_code == 404
            assert client.get(url, headers=PROXY | session()).status_code == 404
            assert client.get(url + "?portfolio=other", headers=PROXY).status_code == 404
            assert client.get(url, headers={"X-API-Access-Token": "wrong"}).status_code == 401
            for method in ("POST", "PUT", "DELETE", "PATCH", "HEAD"):
                assert client.request(method, url, headers=PROXY).status_code == 404
        for suffix in (
            "companies/" + str(target) + "/none",
            "directory/",
            "comparison/",
            "companies/" + "a" * 20 + "/notes",
        ):
            assert client.get(root + suffix, headers=PROXY).status_code == 401
        load.assert_not_called()
        for revision in (None, str(uuid4())):
            config.portfolio_visitor_text_revisions = revision
            response = client.get(path, headers=PROXY)
            assert response.headers["cache-control"] == "private, no-store"
            assert response.json() == {"issuers": []}
            assert bool(load.call_args.args[1]) == bool(revision)
        assert load.call_count == 2
        config.portfolio_visitor_tabs_id = None
        assert client.get(path, headers=PROXY).status_code == 404
        config.portfolio_visitor_tabs_id = target
        add_portfolio(engine, uuid4())
        assert client.get(path, headers=PROXY).status_code == 503
        assert load.call_count == 2
    engine.dispose()
