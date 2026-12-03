"""Synthetic coverage for the bounded, frozen cloud market correction path."""

import hashlib
import json
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any, cast
from unittest.mock import Mock, patch
from urllib.error import URLError
from urllib.parse import parse_qs, unquote, urlsplit
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_market_data_bootstrap import (
    _crosswalk,
    _fx_payload,
    _listing_payload,
    _mapping,
    _seed_canonical_scope,
)

from portfolio_api.database import Base
from portfolio_api.domain import queries, schemas, services
from portfolio_api.domain.models import (
    Actor,
    CashPosition,
    Company,
    CurrentLifecycle,
    ExternalIngestionRun,
    ExternalRawPayload,
    FinancialModel,
    FinancialModelRevision,
    HoldingPosition,
    HoldingSnapshot,
    LifecycleEvent,
    Listing,
    Portfolio,
    PriceObservation,
    Security,
)
from portfolio_api.external_data import ExternalDataDomain
from portfolio_api.external_ingestion import run_scheduled
from portfolio_api.holdings_close_dates import NEW_YORK, latest_closed_weekday
from portfolio_api.main import create_app
from portfolio_api.market_data_bootstrap import MarketDataBootstrapError
from portfolio_api.market_data_startup import run_cloud_incremental_refresh, run_startup_refresh
from portfolio_api.market_sessions import listing_close_session
from portfolio_api.settings import Settings
from portfolio_api.yahoo_finance import FX_SYMBOLS, YahooFinanceProvider, YahooListingCrosswalk


@pytest.fixture
def market_scope(
    postgres_engine: Engine,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Path:
    with Session(postgres_engine) as session, session.begin():
        company, security, listing = _seed_canonical_scope(session)
        crosswalk, _digest = _crosswalk(_mapping(company.id, security.id, listing.id))
    path = tmp_path / "synthetic-crosswalk.json"
    path.write_text(crosswalk.model_dump_json(), encoding="utf-8")
    monkeypatch.setattr("portfolio_api.market_data_startup.CROSSWALK_PATH", path)
    return path


def table_counts(engine: Engine) -> dict[str, int | None]:
    with Session(engine) as session:
        return {
            table.name: session.scalar(select(func.count()).select_from(table))
            for table in Base.metadata.sorted_tables
        }


@pytest.mark.integration
def test_cloud_correction_pins_ninety_day_scope_and_required_fx_without_writes(
    postgres_engine: Engine,
    market_scope: Path,
) -> None:
    settings = Settings(
        _env_file=None, database_url=None, database_target_environment="development"
    )
    before = table_counts(postgres_engine)
    scheduled = Mock(return_value={"status": "COMPLETE"})
    with (
        patch("portfolio_api.market_data_startup.run_scheduled", scheduled),
        Session(postgres_engine) as session,
    ):
        result = run_cloud_incremental_refresh(session, settings, datetime.now(UTC))
    assert result["status"] == "COMPLETE"
    assert result["subject_count"] == 2
    assert result["provider_http_attempt_upper_bound"] == 8
    arguments = scheduled.call_args.kwargs
    assert (arguments["end_date"] - arguments["start_date"]).days + 1 == 90
    assert arguments["listing_key_filter"] == {("NASDAQ", "SYNTH")}
    assert arguments["fx_pair_filter"] == {("USD", "EUR")}
    frozen, digest = arguments["frozen_yahoo_crosswalk"]
    assert frozen.mappings[0].ticker == "SYNTH"
    assert len(digest) == 64
    assert before == table_counts(postgres_engine)


@pytest.mark.integration
@pytest.mark.parametrize(
    "problem", ["identity", "budget", "mapping", "target", "baseline", "fx_mapping"]
)
def test_cloud_scope_fails_before_claims_or_provider_calls(
    postgres_engine: Engine,
    market_scope: Path,
    monkeypatch: pytest.MonkeyPatch,
    problem: str,
) -> None:
    import json

    payload = json.loads(market_scope.read_text(encoding="utf-8"))
    if problem == "identity":
        payload["mappings"][0]["canonical_company_id"] = str(uuid4())
    elif problem == "mapping":
        payload["mappings"] = []
    elif problem == "budget":
        monkeypatch.setattr("portfolio_api.market_data_startup.CLOUD_MAX_SUBJECTS", 1)
    elif problem == "fx_mapping":
        monkeypatch.delitem(FX_SYMBOLS, ("USD", "EUR"))
    market_scope.write_text(json.dumps(payload), encoding="utf-8")
    settings = Settings(
        _env_file=None,
        database_url=None,
        database_target_environment=(
            None
            if problem == "target"
            else "production"
            if problem == "baseline"
            else "development"
        ),
    )
    before = table_counts(postgres_engine)
    with (
        patch("portfolio_api.market_data_startup.run_scheduled") as scheduled,
        Session(postgres_engine) as session,
    ):
        result = run_cloud_incremental_refresh(session, settings, datetime.now(UTC))
    assert result["status"] == "BLOCKED"
    scheduled.assert_not_called()
    assert before == table_counts(postgres_engine)


def test_pinned_replay_refuses_changed_mapping_bytes_before_claims(tmp_path: Path) -> None:
    path = tmp_path / "changed-mapping.json"
    path.write_text("{}", encoding="utf-8")
    with (
        patch("portfolio_api.external_ingestion._claim_run") as claim,
        pytest.raises(ValueError, match="crosswalk changed"),
    ):
        run_scheduled(
            cast(Session, None),
            Settings(_env_file=None, database_url=None),
            replay_scope={"crosswalk_sha256": "a" * 64},
            yahoo_crosswalk_path=path,
        )
    claim.assert_not_called()


@pytest.mark.parametrize("replacement", [{"listing_key_filter": set()}, {"fx_pair_filter": set()}])
def test_frozen_replay_filters_cannot_be_replaced(replacement: dict[str, Any]) -> None:
    with (
        patch("portfolio_api.external_ingestion._claim_run") as claim,
        pytest.raises(ValueError, match="cannot replace"),
    ):
        run_scheduled(
            cast(Session, None),
            Settings(_env_file=None, database_url=None),
            replay_scope={"crosswalk_sha256": "a" * 64},
            **replacement,
        )
    claim.assert_not_called()


@pytest.mark.parametrize(
    "replacement",
    [
        {"domains": [ExternalDataDomain.REPORTED_FUNDAMENTALS]},
        {"request_nonce": uuid4()},
        {"replay_of_run_id": uuid4()},
        {"frozen_yahoo_crosswalk": None},
        {"listing_key_filter": None},
        {"fx_pair_filter": None},
    ],
)
def test_cloud_recovery_cannot_escape_its_original_yahoo_scope(
    replacement: dict[str, Any],
) -> None:
    crosswalk = _crosswalk(_mapping(uuid4(), uuid4(), uuid4()))
    arguments = {
        "domains": [ExternalDataDomain.MARKET_DATA],
        "frozen_yahoo_crosswalk": crosswalk,
        "listing_key_filter": set(),
        "fx_pair_filter": set(),
        **replacement,
    }
    with (
        patch("portfolio_api.external_ingestion._claim_run") as claim,
        pytest.raises(ValueError, match="original frozen Yahoo scope"),
    ):
        run_scheduled(
            cast(Session, None),
            Settings(_env_file=None, database_url=None),
            retry_failed=True,
            **arguments,
        )
    claim.assert_not_called()


def source_payload(symbol: str, at: datetime) -> bytes:
    payload = json.loads(_listing_payload() if symbol == "SYNTH" else _fx_payload())
    result = payload["chart"]["result"][0]
    shift = (at.date() - timedelta(days=1) - date(2026, 10, 5)).days * 86400
    result["timestamp"] = [stamp + shift for stamp in result["timestamp"]]
    result["meta"]["regularMarketTime"] = int((at - timedelta(minutes=1)).timestamp())
    result["events"] = {}
    return json.dumps(payload).encode()


@pytest.mark.integration
def test_fx_missing_close_is_visible_in_operations_without_ownership_changes(
    postgres_engine: Engine, market_scope: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    at = datetime.now(UTC) - timedelta(days=1)
    settings = Settings(
        _env_file=None, database_url=None, database_target_environment="development"
    )
    before = table_counts(postgres_engine)
    calls: list[str] = []

    def transport(url: str) -> bytes:
        symbol = unquote(urlsplit(url).path.rsplit("/", 1)[-1])
        calls.append(symbol)
        payload = json.loads(source_payload(symbol, at))
        if symbol == "EUR=X":
            payload["chart"]["result"][0]["indicators"]["quote"][0]["close"][1] = None
        return json.dumps(payload).encode()

    def provider(crosswalk: YahooListingCrosswalk) -> YahooFinanceProvider:
        return YahooFinanceProvider(crosswalk, transport=transport, retries=0)

    monkeypatch.setattr("portfolio_api.external_ingestion.YahooFinanceProvider", provider)
    with Session(postgres_engine) as session:
        result = run_cloud_incremental_refresh(session, settings, at)
    assert result["status"] == "PARTIAL"
    assert sorted(calls) == ["EUR=X", "SYNTH"]
    with Session(postgres_engine) as session:
        status = queries.market_refresh_status(session)
        fx = next(run for run in status.runs if run.domain == "FX")
        assert fx.status == "PARTIAL"
        domain_report = cast(dict[str, Any], fx.report["domain_report"])
        assert domain_report["normalization_warnings"][0]["code"] == "FX_ROWS_WITHOUT_CLOSE"
    with (
        patch("portfolio_api.main.create_database_engine", return_value=postgres_engine),
        TestClient(create_app(Settings(_env_file=None, database_url=None))) as client,
    ):
        response = client.get("/v1/market-data/status")
        assert response.status_code == 200
        api_fx = next(run for run in response.json()["runs"] if run["domain"] == "FX")
        assert api_fx["status"] == "PARTIAL"
        assert api_fx["report"]["domain_report"]["normalization_warnings"][0]["code"] == (
            "FX_ROWS_WITHOUT_CLOSE"
        )
    after = table_counts(postgres_engine)
    for name in ("companies", "securities", "listings", "holding_snapshots", "holding_positions"):
        assert after[name] == before[name]


@pytest.mark.integration
@pytest.mark.parametrize("fx_outage", [False, True])
def test_actual_cloud_import_drives_portfolio_and_operations_without_rewriting_ownership(
    postgres_engine: Engine,
    market_scope: Path,
    monkeypatch: pytest.MonkeyPatch,
    fx_outage: bool,
) -> None:
    at = datetime.now(UTC) - timedelta(days=1)
    settings = Settings(
        _env_file=None, database_url=None, database_target_environment="development"
    )
    with Session(postgres_engine) as session, session.begin():
        portfolio = session.scalars(select(Portfolio)).one()
        company = session.scalars(select(Company)).one()
        listing = session.scalars(select(Listing)).one()
        snapshot = services.record_holdings(
            session,
            portfolio.id,
            schemas.SnapshotCreate(
                effective_at=at - timedelta(days=2),
                actor=Actor.IMPORT,
                reason="Synthetic cloud valuation",
                source="synthetic-cloud-test",
                completeness="COMPLETE",
                positions=[schemas.PositionInput(listing_id=listing.id, quantity=Decimal("2.5"))],
                cash_positions=[
                    schemas.CashInput(currency="EUR", balance=Decimal("10")),
                    schemas.CashInput(currency="USD", balance=Decimal("5")),
                ],
            ),
        )
        target = services.create_targets(
            session,
            portfolio.id,
            schemas.TargetCreate(
                effective_at=at - timedelta(days=2),
                actor=Actor.IMPORT,
                reason="Synthetic target",
                allocations=[schemas.AllocationInput(company_id=company.id, weight=Decimal("0.5"))],
            ),
        )
        services.accept_targets(session, portfolio.id, target.id)
        portfolio_id, snapshot_id = portfolio.id, snapshot.id
    with Session(postgres_engine) as session:
        before = queries.overview(session, portfolio_id)
        assert before.base_market_value is None
        assert before.snapshot is not None and before.target_revision is not None
        original_snapshot = before.snapshot.model_dump()
        original_target = before.target_revision.model_dump()

    calls: list[str] = []

    def transport(url: str) -> bytes:
        parts = urlsplit(url)
        parameters = parse_qs(parts.query)
        assert "range" not in parameters
        assert int(parameters["period2"][0]) - int(parameters["period1"][0]) == 90 * 86400
        symbol = unquote(parts.path.rsplit("/", 1)[-1])
        assert symbol in {"SYNTH", "EUR=X"}
        calls.append(symbol)
        if fx_outage and symbol == "EUR=X":
            raise URLError("Synthetic FX outage")
        return source_payload(symbol, at)

    def provider(crosswalk: YahooListingCrosswalk) -> YahooFinanceProvider:
        return YahooFinanceProvider(crosswalk, transport=transport, retries=0)

    monkeypatch.setattr("portfolio_api.external_ingestion.YahooFinanceProvider", provider)
    with patch("portfolio_api.external_ingestion.load_yahoo_crosswalk") as reload:
        reload.side_effect = AssertionError("Frozen mapping must not be loaded again")
        with Session(postgres_engine) as session:
            first = run_cloud_incremental_refresh(session, settings, at)
        counts = table_counts(postgres_engine)
        postgres_engine.dispose()
        with Session(postgres_engine) as session:
            second = run_cloud_incremental_refresh(session, settings, at)
    assert second["status"] == first["status"]
    assert len(calls) == 2
    assert counts == table_counts(postgres_engine)
    assert first["status"] == ("FAILED" if fx_outage else "COMPLETE")
    digest = hashlib.sha256(market_scope.read_bytes()).hexdigest()
    with Session(postgres_engine) as session:
        after = queries.overview(session, portfolio_id)
        assert after.snapshot is not None and after.snapshot.id == snapshot_id
        assert after.snapshot.model_dump() == original_snapshot
        assert (
            after.target_revision is not None
            and after.target_revision.model_dump() == original_target
        )
        assert after.valuation_status == ("INCOMPLETE_FX_COVERAGE" if fx_outage else "VALUED")
        assert after.base_market_value == (None if fx_outage else Decimal("291.75"))
        runs = list(session.scalars(select(ExternalIngestionRun)))
        assert len(runs) == 3
        assert all(run.request_scope["crosswalk_sha256"] == digest for run in runs)
        fx = next(run for run in runs if run.domain == "FX")
        assert fx.request_scope["required_fx_pairs"] == [["USD", "EUR"]]

    with (
        patch("portfolio_api.main.create_database_engine", return_value=postgres_engine),
        TestClient(
            create_app(
                Settings(
                    _env_file=None, database_url=None, app_env="development", api_access_token=None
                )
            )
        ) as client,
    ):
        response = client.get(f"/v1/portfolios/{portfolio_id}/overview")
        assert response.status_code == 200
        value = response.json()["base_market_value"]
        if fx_outage:
            assert value is None
        else:
            assert isinstance(value, str) and Decimal(value) == Decimal("291.75")
        operations = client.get("/v1/recurring-operations/status")
        assert operations.status_code == 200
        assert operations.json()["market_data"]["state"] == (
            "PARTIAL" if fx_outage else "AVAILABLE"
        )
    assert counts == table_counts(postgres_engine)
    if fx_outage:
        fx_outage = False
        at += timedelta(days=1)
        with Session(postgres_engine) as session:
            recovered = run_cloud_incremental_refresh(session, settings, at)
        assert recovered["status"] == "COMPLETE"
        assert len(calls) == 4
        with Session(postgres_engine) as session:
            restored = queries.overview(session, portfolio_id)
            assert restored.valuation_status == "VALUED"
            assert restored.base_market_value == Decimal("291.75")
            assert (
                restored.snapshot is not None
                and restored.snapshot.model_dump() == original_snapshot
            )
            assert restored.target_revision is not None
            assert restored.target_revision.model_dump() == original_target
            assert queries.market_refresh_status(session).state == "AVAILABLE"


@pytest.mark.integration
def test_mapping_capture_is_immutable_during_fetch_and_invalid_next_source_is_blocked(
    postgres_engine: Engine,
    market_scope: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    at = datetime.now(UTC)
    original = market_scope.read_bytes()
    digest = hashlib.sha256(original).hexdigest()
    settings = Settings(
        _env_file=None, database_url=None, database_target_environment="development"
    )
    calls: list[str] = []

    def transport(url: str) -> bytes:
        symbol = unquote(urlsplit(url).path.rsplit("/", 1)[-1])
        calls.append(symbol)
        return source_payload(symbol, at)

    def provider(crosswalk: YahooListingCrosswalk) -> YahooFinanceProvider:
        assert crosswalk == YahooListingCrosswalk.model_validate_json(original)
        market_scope.write_text("{}", encoding="utf-8")
        return YahooFinanceProvider(crosswalk, transport=transport, retries=0)

    monkeypatch.setattr("portfolio_api.external_ingestion.YahooFinanceProvider", provider)
    with patch(
        "portfolio_api.market_data_startup.create_database_engine", return_value=postgres_engine
    ):
        result = run_startup_refresh(
            settings,
            cloud_incremental=True,
            allow_local_proxy_bypass=False,
            ready_wait_seconds=1,
            ready_poll_seconds=0,
        )
    assert result["status"] == "COMPLETE"
    assert set(calls) == {"SYNTH", "EUR=X"}
    with Session(postgres_engine) as session:
        runs = session.scalars(select(ExternalIngestionRun)).all()
        assert all(run.request_scope["crosswalk_sha256"] == digest for run in runs)
    before = table_counts(postgres_engine)
    with Session(postgres_engine) as session, pytest.raises(MarketDataBootstrapError):
        run_cloud_incremental_refresh(session, settings, at)
    assert before == table_counts(postgres_engine)
    assert len(calls) == 2


@pytest.mark.integration
def test_legacy_universe_gaps_remain_visible_outside_explicit_cloud_listing_scope(
    postgres_engine: Engine,
    market_scope: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    at = datetime.now(UTC)
    with Session(postgres_engine) as session, session.begin():
        company = Company(name="Synthetic unlisted Watchlist company")
        session.add(company)
        session.flush()
        event = LifecycleEvent(
            company_id=company.id,
            sequence=1,
            previous_state=None,
            new_state="WATCHLIST",
            effective_at=at - timedelta(days=1),
            actor=Actor.IMPORT,
            reason="Synthetic missing-listing coverage",
            source="synthetic-cloud-test",
        )
        session.add(event)
        session.flush()
        session.add(CurrentLifecycle(company_id=company.id, event_id=event.id))

    def transport(url: str) -> bytes:
        return source_payload(unquote(urlsplit(url).path.rsplit("/", 1)[-1]), at)

    def provider(crosswalk: YahooListingCrosswalk) -> YahooFinanceProvider:
        return YahooFinanceProvider(crosswalk, transport=transport, retries=0)

    monkeypatch.setattr("portfolio_api.external_ingestion.YahooFinanceProvider", provider)
    raw = market_scope.read_bytes()
    frozen = (YahooListingCrosswalk.model_validate_json(raw), hashlib.sha256(raw).hexdigest())
    settings = Settings(
        _env_file=None, database_url=None, database_target_environment="development"
    )
    with Session(postgres_engine) as session:
        legacy = run_scheduled(
            session,
            settings,
            domains=[ExternalDataDomain.MARKET_DATA, ExternalDataDomain.FX],
            start_date=at.date() - timedelta(days=89),
            end_date=at.date(),
            lookback_days=90,
            run_date=at.date(),
            frozen_yahoo_crosswalk=frozen,
            fx_pair_filter={("USD", "EUR")},
        )
    assert legacy["status"] == "PARTIAL"
    with Session(postgres_engine) as session:
        scoped = run_cloud_incremental_refresh(session, settings, at)
    assert scoped["status"] == "COMPLETE"


@pytest.mark.integration
def test_model_only_company_refreshes_its_exact_listing_once(
    postgres_engine: Engine, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    at = datetime.now(UTC)
    with Session(postgres_engine) as session, session.begin():
        company = Company(name="Synthetic Example Corporation")
        session.add(company)
        session.flush()
        security = Security(
            company_id=company.id, name="Synthetic common", security_type="COMMON_STOCK"
        )
        session.add(security)
        session.flush()
        listing = Listing(security_id=security.id, venue="NASDAQ", ticker="SYNTH", currency="USD")
        sibling = Listing(security_id=security.id, venue="OTHER", ticker="SYNTH", currency="USD")
        session.add_all([listing, sibling])
        session.flush()
        model = FinancialModel(
            company_id=company.id,
            valuation_listing_id=listing.id,
            model_type="UFCF_DCF_10Y_FADE",
            model_name="Synthetic",
            model_currency="USD",
        )
        session.add(model)
        session.flush()
        revision = FinancialModelRevision(
            model_id=model.id,
            model_type=model.model_type,
            revision_number=1,
            methodology_version="fixture-v1",
            actor="IMPORT",
            rationale="Synthetic",
            effective_at=at,
        )
        session.add(revision)
        session.flush()
        model.current_revision_id = revision.id
        company_id, listing_id = company.id, listing.id
        crosswalk, _ = _crosswalk(_mapping(company_id, security.id, listing_id))

    path = tmp_path / "crosswalk.json"
    path.write_text(crosswalk.model_dump_json(), encoding="utf-8")
    monkeypatch.setattr("portfolio_api.market_data_startup.CROSSWALK_PATH", path)
    transport = Mock(return_value=source_payload("SYNTH", at))
    monkeypatch.setattr(
        "portfolio_api.external_ingestion.YahooFinanceProvider",
        lambda cw: YahooFinanceProvider(cw, transport=transport, retries=0),
    )
    settings = Settings(
        _env_file=None, database_url=None, database_target_environment="development"
    )
    for slot in ("09:45", "09:45", "11:15"):
        with Session(postgres_engine) as session:
            report = run_cloud_incremental_refresh(
                session, settings, at, company_id=company_id, refresh_slot=slot
            )
            assert report["status"] == "COMPLETE"
            assert report["subject_count"] == 1
    assert transport.call_count == 2
    start = at.date() - timedelta(days=800)
    with Session(postgres_engine) as session:
        history = run_cloud_incremental_refresh(
            session,
            settings,
            at,
            company_id=company_id,
            refresh_slot="backfill",
            history_start=start,
        )
        assert history["status"] == "COMPLETE"
        assert history["correction_days"] == 801
        assert history["subject_count"] == 1
    assert transport.call_count == 3
    with Session(postgres_engine) as session:
        prices = session.scalars(select(PriceObservation)).all()
        assert {p.listing_id for p in prices} == {listing_id}
        assert sum(p.price_kind == "CURRENT_QUOTE" for p in prices) == 1
        assert session.scalar(select(func.count()).select_from(FinancialModelRevision)) == 1


@pytest.mark.integration
def test_holdings_close_uses_exact_snapshot_listing_and_excludes_fx(
    postgres_engine: Engine, market_scope: Path
) -> None:
    with Session(postgres_engine) as session, session.begin():
        portfolio = session.scalars(select(Portfolio)).one()
        portfolio_id = portfolio.id
        listing = session.scalars(select(Listing)).one()
        held_id = listing.id
        session.add(
            Listing(security_id=listing.security_id, venue="OTHER", ticker="SYNTH", currency="USD")
        )

    settings = Settings(
        _env_file=None, database_url=None, database_target_environment="development"
    )
    scheduled = Mock(return_value={"status": "COMPLETE"})
    with (
        patch("portfolio_api.market_data_startup.run_scheduled", scheduled),
        Session(postgres_engine) as session,
    ):
        result = run_cloud_incremental_refresh(
            session, settings, datetime.now(UTC), portfolio_id=portfolio_id
        )
        assert result["status"] == "COMPLETE"
        assert scheduled.call_args.kwargs["frozen_listing_ids"] == {held_id}
        assert scheduled.call_args.kwargs["domains"] == [ExternalDataDomain.MARKET_DATA]
        assert scheduled.call_args.kwargs["fx_pair_filter"] == set()

    with Session(postgres_engine) as session:
        result = run_cloud_incremental_refresh(
            session, settings, datetime.now(UTC), portfolio_id=uuid4()
        )
        assert result["failure_code"] == "COMPLETE_SNAPSHOT_REQUIRED"


@pytest.mark.integration
def test_holdings_fx_freezes_listing_and_cash_currencies(
    postgres_engine: Engine, market_scope: Path
) -> None:
    with Session(postgres_engine) as session, session.begin():
        snapshot = session.scalars(select(HoldingSnapshot)).one()
        portfolio_id = snapshot.portfolio_id
        session.info["new_snapshot_ids"] = {snapshot.id}
        session.add_all(
            [
                CashPosition(snapshot_id=snapshot.id, currency="DKK", balance=1),
                CashPosition(snapshot_id=snapshot.id, currency="JPY", balance=0),
            ]
        )
        session.flush()

    settings = Settings(
        _env_file=None,
        database_url=None,
        database_target_environment="development",
        fx_provider="ECB_REFERENCE",
    )
    with (
        patch(
            "portfolio_api.market_data_startup.run_scheduled", return_value={"status": "COMPLETE"}
        ) as scheduled,
        Session(postgres_engine) as session,
    ):
        result = run_cloud_incremental_refresh(
            session,
            settings,
            datetime.now(UTC),
            portfolio_id=portfolio_id,
            holdings_fx_only=True,
            refresh_slot="holdings-dispatch-123",
        )
        assert result["status"] == "COMPLETE"
        assert scheduled.call_args.kwargs["domains"] == [ExternalDataDomain.FX]
        assert scheduled.call_args.kwargs["fx_pair_filter"] == {("USD", "EUR"), ("DKK", "EUR")}
        assert scheduled.call_args.kwargs["market_refresh_slot"] == "holdings-dispatch-123"


@pytest.mark.integration
def test_next_morning_close_recovers_missing_final_bar_then_reuses_verified_inputs(
    postgres_engine: Engine, market_scope: Path
) -> None:
    now = datetime.now(UTC)
    day = listing_close_session(latest_closed_weekday(now - timedelta(days=1)), "NASDAQ", now)
    close = datetime.combine(day, datetime.min.time().replace(hour=16), NEW_YORK)
    with Session(postgres_engine) as db, db.begin():
        portfolio_id = db.scalars(select(Portfolio.id)).one()
        listing_id = db.scalars(select(Listing.id)).one()
        stamp = close - timedelta(hours=2)
        snapshot = HoldingSnapshot(
            portfolio_id=portfolio_id,
            actor="LOCAL_USER",
            completeness="COMPLETE",
            effective_at=stamp,
            recorded_at=stamp,
            reason="Synthetic balance confirmation",
        )
        later = HoldingSnapshot(
            portfolio_id=portfolio_id,
            actor="LOCAL_USER",
            completeness="COMPLETE",
            effective_at=close + timedelta(hours=2),
            recorded_at=close + timedelta(hours=2),
            reason="A later balance must not replace the target session's holdings",
        )
        db.add_all([snapshot, later])
        db.flush()
        db.info["new_snapshot_ids"] = {snapshot.id}
        db.add(HoldingPosition(snapshot_id=snapshot.id, listing_id=listing_id, quantity=1))

    settings = Settings(
        _env_file=None, database_url=None, database_target_environment="development"
    )
    source = json.loads(source_payload("SYNTH", close + timedelta(days=1)))
    bars = source["chart"]["result"][0]
    bars["meta"]["regularMarketTime"] = int(close.timestamp())  # quote for the target session
    # Reproduce Yahoo's long-range null even after its one-session response publishes the bar.
    exact_available = False

    def sparse_source(url: str) -> bytes:
        params = parse_qs(urlsplit(url).query)
        exact = int(params["period2"][0]) - int(params["period1"][0]) == 86_400
        bars["indicators"]["quote"][0]["close"][-1] = 121.25 if exact and exact_available else None
        return json.dumps(source).encode()

    transport = Mock(side_effect=sparse_source)
    with patch(
        "portfolio_api.external_ingestion.YahooFinanceProvider",
        side_effect=lambda cw: YahooFinanceProvider(cw, transport=transport, retries=0),
    ):

        def collect(cycle: int) -> dict[str, object]:
            with Session(postgres_engine) as db:
                return run_cloud_incremental_refresh(
                    db,
                    settings,
                    datetime.now(UTC),
                    portfolio_id=portfolio_id,
                    close_cycle=cycle,
                    close_date=day,
                    refresh_slot=f"held-fixture-{cycle}",
                )

        first = collect(501)
        assert first["close_history"] == "MISSING_HELD_CLOSE"
        assert transport.call_count == 2
        exact_available = True
        second = collect(502)
        assert second["close_history"] == "READY"
        assert transport.call_count == 4
        before = table_counts(postgres_engine)
        third = collect(503)
        assert third["close_history"] == "READY" and third["reused_provider_run"] is True
        assert transport.call_count == 4
        assert table_counts(postgres_engine) == before
        with Session(postgres_engine) as db:
            obtained = db.scalars(
                select(PriceObservation).where(
                    PriceObservation.price_kind == "DAILY_CLOSE",
                    PriceObservation.market_date == datetime.combine(day, datetime.min.time(), UTC),
                )
            ).one()
            assert obtained.listing_id == listing_id
            raw = db.scalars(select(ExternalRawPayload)).all()
            assert any(r.batch_id == obtained.batch_id for r in raw)
            assert len({r.payload_sha256 for r in raw}) >= 2
            successful = db.scalars(
                select(ExternalIngestionRun).where(
                    ExternalIngestionRun.domain == "MARKET_DATA",
                    ExternalIngestionRun.status == "COMPLETE",
                )
            ).one()
            details = successful.report["domain_report"]
            assert isinstance(details, dict)
            assert details["held_close_coverage"] == {
                "required": 1,
                "received": 1,
                "one_day_requests": 1,
            }
            assert any(
                w["code"] == "PRICE_ROWS_WITHOUT_CLOSE" for w in details["normalization_warnings"]
            )


@pytest.mark.parametrize("offset", [-91, 1, 15])
def test_close_date_refuses_open_or_unbounded_windows_before_provider_access(offset: int) -> None:
    now = datetime(2026, 12, 3, 10, tzinfo=UTC)
    session = Mock(spec=Session)
    session.in_transaction.return_value = False
    result = run_cloud_incremental_refresh(
        session,
        Settings(_env_file=None, database_target_environment="development"),
        now,
        portfolio_id=uuid4(),
        close_cycle=123,
        close_date=latest_closed_weekday(now) + timedelta(days=offset),
    )
    assert result["failure_code"] == "INVALID_CLOSE_DATE"
    session.scalar.assert_not_called()
