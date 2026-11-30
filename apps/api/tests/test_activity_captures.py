"""Private booking imports require a fresh exact preview and never publish balances."""

from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from typing import cast
from uuid import UUID, uuid4

import pytest
from alembic import command as alembic_command
from browser_server import fixture_application, fixture_settings
from fastapi.testclient import TestClient
from pydantic import SecretStr, TypeAdapter, ValidationError
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_portfolio_ledger_api import baseline
from test_portfolio_ledger_reviews import prepare

from portfolio_api import activity_captures as capture
from portfolio_api import portfolio_ledger_contracts as c
from portfolio_api.domain import services
from portfolio_api.domain.models import Portfolio, PortfolioActivityCapture
from portfolio_api.migrations import alembic_config

SOURCE = "1" * 64
BASE = {
    "source_sha256": SOURCE,
    "account_label": "Demo account",
    "booking_date": "2024-01-03",
    "currency": "EUR",
}
DRAFT: TypeAdapter[capture.ActivityDraft] = TypeAdapter(capture.ActivityDraft)


@pytest.mark.parametrize(
    ("kind", "cash", "quantity"),
    [
        ("BUY", "-11.50", "2.5"),
        ("SELL", "8.50", "-2.5"),
        ("DIVIDEND", "8.50", None),
        ("DEPOSIT", "10", None),
        ("WITHDRAWAL", "-10", None),
        ("TAX", "-10", None),
        ("FEE", "-10", None),
    ],
)
def test_booking_effects_use_exact_observed_components(
    kind: str, cash: str, quantity: str | None
) -> None:
    fields: dict[str, object] = {**BASE, "kind": kind}
    if kind in {"BUY", "SELL", "DIVIDEND"}:
        fields.update(listing_id=str(uuid4()), gross_cash="10", fees="1.25", taxes="0.25")
        if kind != "DIVIDEND":
            fields["quantity"] = "2.5"
    else:
        fields["amount"] = "10"
    review = capture._review(uuid4(), DRAFT.validate_python(fields), None)
    assert review.cash_effect == Decimal(cash)
    assert review.quantity_effect == (Decimal(quantity) if quantity else None)


@pytest.mark.parametrize(
    "changes",
    [
        {"gross_cash": 1.1},
        {"quantity": "0"},
        {"fees": None},
        {"source_sha256": "invalid"},
        {"trade_date": "2024-01-04"},
        {"settlement_date": "2024-01-04"},
        {"amount": "4"},
        {"kind": "DIVIDEND", "taxes": "11"},
        {"account_label": "   "},
    ],
)
def test_invalid_booking_is_rejected(changes: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        DRAFT.validate_python(
            {
                **BASE,
                "kind": "BUY",
                "listing_id": str(uuid4()),
                "quantity": "2",
                "gross_cash": "10",
                "fees": "0",
                "taxes": "0",
                **changes,
            }
        )


@pytest.mark.integration
def test_approval_is_isolated_replayable_and_flags_recrops(postgres_engine: Engine) -> None:
    portfolio_id, packet = prepare(postgres_engine)
    before = baseline(postgres_engine, portfolio_id)
    path = f"/v1/portfolios/{portfolio_id}/activity-captures"
    listing = packet.accounts[0].positions[0].listing_id
    cash = {**BASE, "kind": "DEPOSIT", "amount": "10.00", "broker_reference": "demo-1"}
    with TestClient(fixture_application(postgres_engine, fixture_settings())) as client:
        preview = client.post(path + "/preview", json=cash)
        assert preview.status_code == 200 and preview.json()["cash_effect"] == "10.00"
        assert client.get(path).json() == {"items": [], "has_more": False}
        cmd = {"draft": cash, "expected_review_sha256": preview.json()["review_sha256"]}
        assert client.post(path, json={**cmd, "draft": {**cash, "amount": "9"}}).status_code == 409
        saved = client.post(path, json=cmd)
        assert saved.status_code == 200
        receipt = saved.json()
        assert client.post(path, json=cmd).json() == receipt
        assert (
            client.post(path + "/preview", json={**cash, "amount": "10"}).json()["existing_id"]
            == receipt["id"]
        )
        assert client.post(path + "/preview", json={**cash, "amount": "11"}).status_code == 409
        recrop = {**cash, "source_sha256": "2" * 64}
        assert client.post(path + "/preview", json=recrop).json()["existing_id"] == receipt["id"]
        assert client.post(path + "/preview", json={**recrop, "amount": "11"}).status_code == 409
        separate = {**recrop, "broker_reference": "demo-2"}
        warning = client.post(path + "/preview", json=separate).json()
        assert warning["possible_duplicate_id"] == receipt["id"]
        second = {"draft": separate, "expected_review_sha256": warning["review_sha256"]}
        assert client.post(path, json=second).status_code == 409
        assert (
            client.post(
                path, json={**second, "acknowledged_duplicate_id": receipt["id"]}
            ).status_code
            == 200
        )
        assert client.get(path + "?limit=1").json()["has_more"]
        assert client.get(path + "?limit=1&offset=1").json()["items"] == [receipt]
        security = {
            **BASE,
            "source_sha256": "3" * 64,
            "kind": "DIVIDEND",
            "listing_id": str(listing),
            "gross_cash": "9.2",
            "fees": "0",
            "taxes": "1.2",
        }
        checked = client.post(path + "/preview", json=security)
        assert checked.status_code == 200 and checked.json()["cash_effect"] == "8.0"
        assert checked.json()["listing"]["listing_id"] == str(listing)
        approved = client.post(
            path,
            json={"draft": security, "expected_review_sha256": checked.json()["review_sha256"]},
        )
        assert approved.status_code == 200 and approved.json()["quantity_effect"] is None
        assert (
            client.post(
                path + "/preview",
                json={
                    **security,
                    "source_sha256": "4" * 64,
                    "kind": "BUY",
                    "quantity": "1",
                    "currency": "ZZZ",
                },
            ).status_code
            == 422
        )
        assert (
            client.post(
                path + "/preview",
                json={**security, "source_sha256": "4" * 64, "listing_id": str(uuid4())},
            ).status_code
            == 422
        )
        assert client.get(f"/v1/portfolios/{uuid4()}/activity-captures").status_code == 404
    after = baseline(postgres_engine, portfolio_id)
    before_counts = cast(dict[str, int], before["counts"])
    cast(dict[str, int], after["counts"])["portfolio_activity_captures"] -= 3
    assert before_counts["portfolio_activity_captures"] == 0 and after == before
    with Session(postgres_engine) as session:
        approved_row = session.get(PortfolioActivityCapture, UUID(receipt["id"]))
        assert approved_row
        session.delete(approved_row)
        with pytest.raises(ValueError, match="append-only"):
            session.flush()


@pytest.mark.integration
def test_no_opening_required_and_concurrent_same_source_is_one_receipt(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as session, session.begin():
        portfolio = Portfolio(name="Demo account", base_currency="EUR")
        session.add(portfolio)
        session.flush()
        portfolio_id = portfolio.id
    booking = DRAFT.validate_python({**BASE, "kind": "WITHDRAWAL", "amount": "0.0000000001"})
    with Session(postgres_engine) as session:
        review = capture.preview_capture(session, portfolio_id, booking)
    command = capture.CaptureApproval(draft=booking, expected_review_sha256=review.review_sha256)

    def approve() -> UUID:
        with Session(postgres_engine) as session, session.begin():
            return capture.approve_capture(session, portfolio_id, command).id

    with ThreadPoolExecutor(max_workers=2) as workers:
        calls = [workers.submit(approve) for _ in range(2)]
        assert len({call.result(timeout=10) for call in calls}) == 1
    with Session(postgres_engine) as session:
        assert session.scalar(select(func.count()).select_from(PortfolioActivityCapture)) == 1
    settings = fixture_settings().model_copy(
        update={
            "app_env": "production",
            "api_access_token": SecretStr("private-test-proxy"),
            "database_production_writes_authorized": False,
        }
    )
    path = f"/v1/portfolios/{portfolio_id}/activity-captures"
    with TestClient(fixture_application(postgres_engine, settings)) as client:
        assert client.get(path).status_code == 401
        headers = {"x-api-access-token": "private-test-proxy"}
        assert client.get(path, headers=headers).status_code == 200
        assert (
            client.post(path, headers=headers, json=command.model_dump(mode="json")).status_code
            == 403
        )
    with postgres_engine.begin() as connection:
        config = alembic_config()
        config.attributes["connection"] = connection
        with pytest.raises(RuntimeError, match="Approved broker activity remains"):
            alembic_command.downgrade(config, "f8194e6c2ad0")


@pytest.mark.integration
def test_net_only_dividend_readback_and_handoff_preserve_source_and_reject_wrong_breakdown(
    postgres_engine: Engine,
) -> None:
    from test_portfolio_ledger_income_api import income_source

    portfolio_id, packet = income_source(postgres_engine)
    item = packet.activity[0]
    assert isinstance(item, c.LedgerDividend)
    net = item.gross_cash - item.fees - item.taxes
    draft = {
        **BASE,
        "kind": "DIVIDEND",
        "currency": item.currency,
        "booking_date": item.effective_at.date().isoformat(),
        "listing_id": str(item.listing_id),
        "net_cash": str(net),
    }
    path = f"/v1/portfolios/{portfolio_id}/activity-captures"
    with TestClient(fixture_application(postgres_engine, fixture_settings())) as client:
        for conflict in ("gross_cash", "fees", "taxes"):
            assert client.post(path + "/preview", json={**draft, conflict: "0"}).status_code == 422
        preview = client.post(path + "/preview", json=draft)
        assert preview.status_code == 200 and Decimal(preview.json()["cash_effect"]) == net
        receipt = client.post(
            path, json={"draft": draft, "expected_review_sha256": preview.json()["review_sha256"]}
        ).json()
        assert "gross_cash" not in receipt["draft"] and receipt["draft"]["net_cash"]
        assert client.get(path + "/" + receipt["id"]).json() == receipt
        assert (
            client.get(f"/v1/portfolios/{uuid4()}/activity-captures/{receipt['id']}").status_code
            == 404
        )
        gross = {k: v for k, v in draft.items() if k != "net_cash"}
        warning = client.post(
            path + "/preview",
            json={
                **gross,
                "source_sha256": "a" * 64,
                "gross_cash": str(item.gross_cash),
                "fees": str(item.fees),
                "taxes": str(item.taxes),
            },
        ).json()
        assert warning["possible_duplicate_id"] == receipt["id"]
    # Manually sourced historical packet remains independently replayable even
    # if its document is later used to approve a new capture.
    old = item.evidence
    with Session(postgres_engine) as session:
        item.evidence = c.LedgerEvidence(source_sha256=SOURCE, source_record_id="legacy-row")
        capture.validate_ledger_sources(session, portfolio_id, packet)
        item.id = UUID(receipt["id"])
        item.evidence = old.model_copy(update={"source_record_id": "booking:" + receipt["id"]})
        capture.validate_ledger_sources(session, portfolio_id, packet)
        with pytest.raises(services.DomainError, match="does not match"):
            capture.validate_ledger_sources(session, uuid4(), packet)
        item.taxes += Decimal("0.01")
        with pytest.raises(services.DomainError, match="differs"):
            capture.validate_ledger_sources(session, portfolio_id, packet)
