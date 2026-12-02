"""Owner confirmation edits and retries exercise the private API and real PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
from typing import Any
from uuid import UUID

import pytest
from browser_server import fixture_application, fixture_settings
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_portfolio_ledger_api import source

from portfolio_api.database_write_target import (
    ACTIVITY_WRITE_OPERATION,
    HOLDINGS_CONFIRMATION_WRITE_OPERATION,
    DatabaseWriteTargetError,
    _write_permission_scope,
)
from portfolio_api.domain import queries, routes
from portfolio_api.domain.models import HoldingSnapshot, Listing
from portfolio_api.settings import Settings


@pytest.mark.integration
def test_private_owner_confirmation_round_trip(
    postgres_engine: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    portfolio_id = source(postgres_engine)
    with Session(postgres_engine) as session, session.begin():
        baseline = session.scalars(select(HoldingSnapshot)).one()
        previous = queries.snapshot_read(session, baseline)
        security_id = session.scalars(select(Listing.security_id)).first()
        new_listing = Listing(security_id=security_id, ticker="NEW", venue="XLON", currency="GBP")
        session.add(new_listing)
        session.flush()
        new_listing_id = str(new_listing.id)
    settings = fixture_settings().model_copy(
        update={
            "app_env": "production",
            "database_target_environment": "production",
            "api_access_token": SecretStr("private-test-proxy"),
            "model_proposal_reviewer_id": "test-owner",
            "model_proposal_reviewer_token": SecretStr("test-owner-token"),
        }
    )
    operations: list[str] = []

    def authorize_engine(settings: Settings, *, write_operation: str) -> Engine:
        operations.append(write_operation)
        return postgres_engine

    monkeypatch.setattr(routes, "create_database_engine", authorize_engine)
    payload: dict[str, Any] = {
        "expected_snapshot_id": str(previous.id),
        "reason": "Checked broker statement",
        "positions": [p.model_dump(mode="json") for p in previous.positions],
        "cash_positions": [c.model_dump(mode="json") for c in previous.cash_positions],
    }
    payload["positions"][0]["quantity"] = "0"
    payload["cash_positions"][0]["balance"] = "32.3300000001"
    payload["positions"].append({"listing_id": new_listing_id, "quantity": "0.001"})
    payload["cash_positions"].append({"currency": "GBP", "balance": "0.02"})
    path = f"/v1/portfolios/{portfolio_id}/holding-confirmations"
    with TestClient(fixture_application(postgres_engine, settings)) as client:
        assert client.post(path, json=payload).status_code == 401
        headers = {"X-API-Access-Token": "private-test-proxy"}
        assert client.post(path, headers=headers, json=payload).status_code == 401
        assert operations == []
        headers["X-Model-Proposal-Token"] = "test-owner-token"
        assert (
            client.post(path, headers=headers, json={**payload, "actor": "IMPORT"}).status_code
            == 422
        )
        assert (
            client.post(path, headers=headers, json={**payload, "cash_positions": []}).status_code
            == 422
        )

        def submit() -> dict[str, Any]:
            response = client.post(path, headers=headers, json=payload)
            assert response.status_code == 201
            receipt = response.json()
            assert isinstance(receipt, dict)
            return receipt

        with ThreadPoolExecutor(max_workers=2) as workers:
            a, b = list(workers.map(lambda _: submit(), range(2)))
        assert a["id"] == b["id"]
        assert a["actor"] == "LOCAL_USER"
        assert a["source"] == "web-holdings-confirmation"
        assert (
            client.post(path, headers=headers, json={**payload, "reason": "Other edit"}).status_code
            == 409
        )
        assert set(operations) == {HOLDINGS_CONFIRMATION_WRITE_OPERATION}
    with Session(postgres_engine) as session:
        assert session.scalar(select(func.count()).select_from(HoldingSnapshot)) == 2
        stored = queries.overview(session, portfolio_id).snapshot
        assert stored is not None and stored.id == UUID(a["id"])
        assert any(str(p.listing_id) == new_listing_id for p in stored.positions)
        assert any(
            c.currency == "GBP" and str(c.balance) == "0.0200000000" for c in stored.cash_positions
        )
        assert any(p.quantity == 0 for p in stored.positions)
        assert any(str(c.balance) == "32.3300000001" for c in stored.cash_positions)


def test_owner_operations_verify_append_only_tables_and_required_row_locks() -> None:
    for operation, appended, locked in [
        (
            HOLDINGS_CONFIRMATION_WRITE_OPERATION,
            {"holding_snapshots", "holding_positions", "holding_cash_positions"},
            {"portfolios"},
        ),
        (
            ACTIVITY_WRITE_OPERATION,
            {"portfolio_activity_captures", "portfolio_transaction_corrections"},
            {"portfolios", "listings", "securities"},
        ),
    ]:
        grants = _write_permission_scope(operation, "application")
        assert grants is not None
        assert {name for name, verbs in grants.items() if "INSERT" in verbs} == appended
        assert {name for name, verbs in grants.items() if "UPDATE" in verbs} == locked
        assert all("DELETE" not in verbs for verbs in grants.values())
        with pytest.raises(DatabaseWriteTargetError, match="write_permission_scope_mismatch"):
            _write_permission_scope(operation, "ingestion")
