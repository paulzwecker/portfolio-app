"""Private journal API over imported, captured and accepted activity."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from browser_server import fixture_application, fixture_settings
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_activity_captures import BASE
from test_portfolio_ledger_reviews import accept, decide, prepare, stage, submit

from portfolio_api import activity_captures as cap
from portfolio_api import portfolio_ledger_contracts as c
from portfolio_api.domain.models import HoldingReturnReview, PortfolioTransactionCorrection

pytestmark = pytest.mark.integration


def test_edit_capture_retains_source_replays_and_detects_concurrent_changes(
    postgres_engine: Engine,
) -> None:
    pid, _ = prepare(postgres_engine)
    base = f"/v1/portfolios/{pid}"
    draft = {**BASE, "kind": "DEPOSIT", "amount": "125", "source_method": "MANUAL"}
    with TestClient(fixture_application(postgres_engine, fixture_settings())) as client:
        preview = client.post(base + "/activity-captures/preview", json=draft).json()
        saved = client.post(
            base + "/activity-captures",
            json={
                "draft": draft,
                "expected_review_sha256": preview["review_sha256"],
            },
        ).json()
        path = base + "/transactions/" + saved["id"]
        row = client.get(path).json()
        assert row["source"] == "CAPTURE" and row["revision"] == 0
        assert row["original"] == saved["draft"] and row["revisions"] == []
        assert (
            client.get(base + "/transactions?kind=DEPOSIT").json()["items"][0]["id"] == saved["id"]
        )
        changed = {**draft, "amount": "123.45"}
        request = {"expected_version_sha256": row["version_sha256"], "draft": changed}
        reviewed = client.post(path + "/corrections/preview", json=request).json()
        assert reviewed["cash_effect"] == "123.45"
        command = {
            **request,
            "reason": "Checked the bank statement",
            "expected_review_sha256": reviewed["review_sha256"],
        }
        assert (
            client.post(
                path + "/corrections", json={**command, "expected_review_sha256": "a" * 64}
            ).status_code
            == 409
        )
        with ThreadPoolExecutor(max_workers=2) as pool:
            replies = list(
                pool.map(lambda _: client.post(path + "/corrections", json=command), range(2))
            )
        assert [x.status_code for x in replies] == [200, 200]
        updated = replies[0].json()
        assert updated == replies[1].json() == client.get(path).json()
        assert updated["revision"] == 1 and updated["original"] == saved["draft"]
        assert (
            updated["cash_effect"] == "123.45"
            and updated["revisions"][0]["reason"] == command["reason"]
        )
        assert (
            client.post(
                path + "/corrections", json={**command, "draft": {**changed, "amount": "120"}}
            ).status_code
            == 409
        )
        stale_change = {
            **command,
            "expected_version_sha256": updated["version_sha256"],
            "draft": {**changed, "source_sha256": "f" * 64},
        }
        assert client.post(path + "/corrections", json=stale_change).status_code == 422
        assert client.get(base + "/activity-captures/" + saved["id"]).json() == saved
        picker = client.get(base + "/activity-captures").json()["items"][0]
        assert picker["revision"] == 1 and picker["cash_effect"] == "123.45"
        assert client.get(f"/v1/portfolios/{uuid4()}/transactions/{saved['id']}").status_code == 404
    with Session(postgres_engine) as session:
        assert session.scalar(select(func.count()).select_from(PortfolioTransactionCorrection)) == 1
        amended = cap.CaptureReceipt.model_validate(picker)
        item = c.LedgerCashActivity(
            id=amended.id,
            account_id=uuid4(),
            sequence=1,
            effective_at="2024-01-03T14:00:00Z",
            evidence=c.LedgerEvidence(
                source_sha256="b" * 64, source_record_id=f"booking:{amended.id}"
            ),
            kind="DEPOSIT",
            currency="EUR",
            amount=Decimal("123.45"),
        )
        assert cap._matches_ledger_item(amended, item)
        item.evidence.source_sha256 = amended.draft.source_sha256
        assert not cap._matches_ledger_item(amended, item)


def test_historical_corrections_survive_next_cumulative_review(postgres_engine: Engine) -> None:
    pid, packet = prepare(postgres_engine)
    listing = packet.accounts[0].positions[0].listing_id
    original = {
        "kind": "BUY",
        "day": "2024-01-01",
        "shares": "2.00",
        "amount": "123.1234567890123456",
    }
    dividend = {"kind": "DIVIDEND", "day": "2024-01-03", "amount": "4.50"}
    evidence = {
        "currency": "EUR",
        "quote_currency": "USD",
        "close": "55",
        "quote_units_per_base": "1.0",
        "broker_ref": "fixture",
        "price_ref": "fixture",
        "fx_ref": "fixture",
        "split_refs": [],
        "activities": [original, dividend],
    }

    def save(through: date, entries: list[dict[str, str]]) -> None:
        with Session(postgres_engine) as db, db.begin():
            db.add(
                HoldingReturnReview(
                    portfolio_id=pid,
                    listing_id=listing,
                    through=through,
                    evidence={**evidence, "activities": entries},
                )
            )

    save(date(2024, 1, 7), [original, dividend])
    path = f"/v1/portfolios/{pid}/transactions"
    with TestClient(fixture_application(postgres_engine, fixture_settings())) as client:
        first = client.get(path + "?limit=1").json()
        assert first["has_more"] and first["items"][0]["draft"]["kind"] == "DIVIDEND"
        bought = client.get(path + "?kind=BUY").json()["items"][0]
        assert bought["cash_effect"] == "-123.1234567890123456"
        assert (
            bought["draft"]["currency"] == "EUR" and str(listing) == bought["listing"]["listing_id"]
        )
        save(date(2024, 2, 7), [{**original, "shares": "2"}, dividend, dividend])
        assert client.get(path + "?kind=BUY").json()["items"][0]["id"] == bought["id"]
        dividends = client.get(path + "?kind=DIVIDEND").json()["items"]
        assert len({d["id"] for d in dividends}) == 2
        item = path + "/" + bought["id"]
        amended = {**bought["draft"], "amount": "124.0000000000000001"}
        command = {
            "draft": amended,
            "expected_version_sha256": bought["version_sha256"],
            "reason": "Settlement statement adjustment",
        }
        corrected = client.post(item + "/corrections", json=command)
        assert (
            corrected.status_code == 200
            and corrected.json()["cash_effect"] == "-124.0000000000000001"
        )
        assert client.post(item + "/corrections", json=command).json() == corrected.json()
        duplicate = {
            **command,
            "draft": dividends[0]["draft"],
            "expected_version_sha256": corrected.json()["version_sha256"],
        }
        assert client.post(item + "/corrections", json=duplicate).status_code == 409
        save(date(2024, 3, 7), [dividend])
        archived = client.get(item).json()
        assert (
            archived["source_superseded"] and archived["original"] == corrected.json()["original"]
        )
        assert client.get(path + "?kind=BUY").json()["items"][0]["source_superseded"]
        assert (
            client.post(
                item + "/corrections", json={**duplicate, "draft": {**amended, "amount": "125"}}
            ).status_code
            == 409
        )


def test_accepted_packet_is_inspectable_and_keeps_its_review_boundary(
    postgres_engine: Engine,
) -> None:
    pid, packet = prepare(postgres_engine)
    candidate = stage(postgres_engine, pid, submit(postgres_engine, pid, packet))
    decide(postgres_engine, pid, candidate.id, accept(candidate))
    path = f"/v1/portfolios/{pid}/transactions"
    with TestClient(fixture_application(postgres_engine, fixture_settings())) as client:
        rows = client.get(path).json()["items"]
        assert rows and {UUID(r["id"]) for r in rows} == {item.id for item in packet.activity}
        assert all(r["source"] == "LEDGER" for r in rows)
        first = rows[0]
        assert client.get(path + "/" + first["id"]).json()["original"] == first["draft"]
        change = {
            "expected_version_sha256": first["version_sha256"],
            "reason": "Test boundary",
            "draft": {**BASE, "kind": "DEPOSIT", "amount": "2"},
        }
        assert (
            client.post(path + "/" + first["id"] + "/corrections", json=change).status_code == 409
        )


def test_trade_settled_in_another_currency_requires_explicit_confirmation(
    postgres_engine: Engine,
) -> None:
    pid, packet = prepare(postgres_engine)
    listing = packet.accounts[0].positions[0].listing_id
    path = f"/v1/portfolios/{pid}/activity-captures"
    with TestClient(fixture_application(postgres_engine, fixture_settings())) as client:
        anchor = client.get(f"/v1/portfolios/{pid}/ledger/anchor").json()
        quote = next(
            row["currency"] for row in anchor["listings"] if row["listing_id"] == str(listing)
        )
        settlement = "EUR" if quote != "EUR" else "USD"
        draft: dict[str, object] = {
            **BASE,
            "kind": "BUY",
            "listing_id": str(listing),
            "quantity": "2",
            "gross_cash": "125.50",
            "fees": "1",
            "taxes": "0",
            "currency": settlement,
        }
        assert client.post(path + "/preview", json=draft).status_code == 422
        draft["settlement_currency_confirmed"] = True
        preview = client.post(path + "/preview", json=draft)
        assert preview.status_code == 200 and preview.json()["cash_effect"] == "-126.50"
        saved = client.post(
            path, json={"draft": draft, "expected_review_sha256": preview.json()["review_sha256"]}
        ).json()
        receipt = cap.CaptureReceipt.model_validate(saved)
        assert (
            receipt.draft.currency == settlement
            and receipt.listing
            and receipt.listing.currency == quote
        )
        assert receipt.quantity_effect == Decimal(2)
        assert client.get(path + "/" + str(receipt.id)).json() == saved
        item = c.LedgerTrade(
            id=receipt.id,
            account_id=uuid4(),
            sequence=1,
            effective_at="2024-01-03T14:00:00Z",
            evidence=c.LedgerEvidence(
                source_sha256=receipt.draft.source_sha256, source_record_id="booking"
            ),
            kind="BUY",
            currency=settlement,
            listing_id=listing,
            gross_cash=Decimal("125.50"),
            fees=Decimal(1),
            taxes=Decimal(0),
            quantity=Decimal(2),
            trade_date=date(2024, 1, 3),
            settlement_date=date(2024, 1, 3),
        )
        assert not cap._matches_ledger_item(receipt, item)


def test_reconciled_capture_keeps_amendment_history_and_independent_source(
    postgres_engine: Engine,
) -> None:
    pid, packet = prepare(postgres_engine)
    item = packet.activity[0]
    assert isinstance(item, c.LedgerTrade)
    base = f"/v1/portfolios/{pid}"
    draft = {
        **BASE,
        "kind": item.kind,
        "listing_id": str(item.listing_id),
        "booking_date": item.effective_at.date().isoformat(),
        "currency": item.currency,
        "quantity": str(item.quantity),
        "fees": str(item.fees),
        "taxes": str(item.taxes),
        "gross_cash": str(item.gross_cash + 1),
    }
    with TestClient(fixture_application(postgres_engine, fixture_settings())) as client:
        preview = client.post(base + "/activity-captures/preview", json=draft).json()
        receipt = client.post(
            base + "/activity-captures",
            json={"draft": draft, "expected_review_sha256": preview["review_sha256"]},
        ).json()
        tid = receipt["id"]
        path = base + "/transactions/" + tid
        initial = client.get(path).json()
        command = {
            "draft": {**draft, "gross_cash": str(item.gross_cash)},
            "expected_version_sha256": initial["version_sha256"],
            "reason": "Reviewed statement",
        }
        preview = client.post(
            path + "/corrections/preview",
            json={
                "draft": command["draft"],
                "expected_version_sha256": initial["version_sha256"],
            },
        ).json()
        command["expected_review_sha256"] = preview["review_sha256"]
        amended = client.post(path + "/corrections", json=command).json()
        item.id = UUID(tid)
        item.evidence = c.LedgerEvidence(source_sha256="7" * 64, source_record_id=f"booking:{tid}")
        candidate = stage(postgres_engine, pid, submit(postgres_engine, pid, packet))
        decide(postgres_engine, pid, candidate.id, accept(candidate))
        current = client.get(path).json()
        assert current["source"] == "LEDGER" and current["draft"]["id"] == tid
        assert current["capture_history"] == {
            "original": receipt["draft"],
            "revisions": amended["revisions"],
        }
        assert current["cash_effect"] == amended["cash_effect"]
        assert [r["id"] for r in client.get(base + "/transactions").json()["items"]].count(tid) == 1


def test_current_accepted_legacy_net_dividend_replays_with_exact_fields_only(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    from test_portfolio_ledger_income_api import income_source

    from portfolio_api.domain import services

    pid, packet = income_source(postgres_engine)
    dividend = packet.activity[0]
    assert isinstance(dividend, c.LedgerDividend)
    draft = cap.NetDividendBooking(
        kind="DIVIDEND",
        account_label="Fixture",
        booking_date=dividend.effective_at.date(),
        listing_id=dividend.listing_id,
        currency=dividend.currency,
        source_sha256="6" * 64,
        net_cash=dividend.gross_cash - dividend.fees - dividend.taxes,
    )
    with Session(postgres_engine) as session, session.begin():
        review = cap.preview_capture(session, pid, draft)
        receipt = cap.approve_capture(
            session,
            pid,
            cap.CaptureApproval(draft=draft, expected_review_sha256=review.review_sha256),
        )
    dividend.id = receipt.id
    dividend.evidence = c.LedgerEvidence(
        source_sha256=draft.source_sha256, source_record_id=f"booking:{receipt.id}"
    )
    with Session(postgres_engine) as session, pytest.raises(services.DomainError, match="differs"):
        cap.validate_ledger_sources(session, pid, packet)
    # Represent a genuine prior release acceptance without touching persisted hashes or packets.
    with monkeypatch.context() as legacy:
        legacy.setattr(cap, "_matches_ledger_item", lambda *_: True)
        candidate = stage(postgres_engine, pid, submit(postgres_engine, pid, packet))
        decide(postgres_engine, pid, candidate.id, accept(candidate))
    with Session(postgres_engine) as session:
        cap.validate_ledger_sources(session, pid, packet)
        dividend.fees += Decimal("0.01")
        with pytest.raises(services.DomainError, match="differs"):
            cap.validate_ledger_sources(session, pid, packet)


def test_full_export_owns_journal_cutoff_and_preserves_distinct_rows(
    postgres_engine: Engine,
) -> None:
    from test_parqet_import import AS_OF, ISIN, document

    from portfolio_api.domain.models import Portfolio
    from portfolio_api.parqet_import import import_export

    pid, _ = prepare(postgres_engine)
    base = f"/v1/portfolios/{pid}"
    deposit = {**BASE, "kind": "DEPOSIT", "amount": "100", "booking_date": "2025-06-01"}
    unmapped_buy = {"notes": "private text must never leave the source"}
    balance = {
        "type": "TransferIn",
        "assettype": "Cash",
        "identifier": "",
        "holding": "private-cash-reference",
    }
    source = document(unmapped_buy, balance, balance, dict(balance, type="Interest"))

    def replace(payload: bytes) -> None:
        with Session(postgres_engine) as db, db.begin():
            preview = import_export(db, pid, payload, {ISIN: None}, AS_OF)
            import_export(
                db, pid, payload, {ISIN: None}, AS_OF, expected_sha256=str(preview["review_sha256"])
            )

    with TestClient(fixture_application(postgres_engine, fixture_settings())) as client:
        preview = client.post(base + "/activity-captures/preview", json=deposit).json()
        saved = client.post(
            base + "/activity-captures",
            json={"draft": deposit, "expected_review_sha256": preview["review_sha256"]},
        ).json()
        path = base + "/transactions"
        assert client.get(path).json()["items"][0]["id"] == saved["id"]
        replace(source)
        result = client.get(path)
        assert (
            result.status_code == 200
            and "private text" not in result.text
            and "private-cash-reference" not in result.text
        )
        rows = result.json()["items"]
        assert len(rows) == len({row["id"] for row in rows}) == 4
        assert {row["source"] for row in rows} == {"PARQET_EXPORT"}
        assert all(row["effective_at"] is not None for row in rows)
        history_sha256 = result.json()["history_sha256"]
        for offset in (0, 1):
            page = client.get(path, params={"limit": 1, "offset": offset}).json()
            assert page["history_sha256"] == history_sha256
            assert page["items"] == [rows[offset]] and page["has_more"]
        assert client.get(path + "/" + saved["id"]).json()["source_superseded"]
        buys = client.get(path + "?kind=BUY").json()["items"]
        assert len(buys) == 1 and buys[0]["listing"] is None and buys[0]["draft"]["isin"] == ISIN
        assert Decimal(buys[0]["cash_effect"]) == -100
        assert Decimal(buys[0]["quantity_effect"]) == Decimal("0.399792")
        assert len(client.get(path + "?kind=INTEREST").json()["items"]) == 1
        deposits = client.get(path + "?kind=DEPOSIT").json()["items"]
        assert len(deposits) == 2
        item = path + "/" + deposits[0]["id"]
        detail = client.get(item).json()
        assert detail["original"] == detail["draft"] and not detail["source_superseded"]
        command = {
            "draft": dict(deposit, amount="42"),
            "expected_version_sha256": detail["version_sha256"],
            "reason": "Check source",
        }
        assert client.post(item + "/corrections", json=command).status_code == 409
        draft = dict(deposit, source_sha256="b" * 64)
        candidate = client.post(base + "/activity-captures/preview", json=draft).json()
        assert candidate["possible_duplicate_id"] in {row["id"] for row in deposits}
        assert candidate["possible_duplicate_origin"] == "BROKER_HISTORY"
        assert (
            client.post(
                base + "/activity-captures",
                json={"draft": draft, "expected_review_sha256": candidate["review_sha256"]},
            ).status_code
            == 409
        )
        replace(document(unmapped_buy, balance))
        replacement = client.get(path).json()
        assert len(replacement["items"]) == 2
        assert replacement["history_sha256"] != history_sha256
        assert client.get(item).json()["source_superseded"]
        with Session(postgres_engine) as db, db.begin():
            extra = Portfolio(name="Other", base_currency="EUR")
            db.add(extra)
            db.flush()
            other = extra.id
        assert client.get(f"/v1/portfolios/{other}/transactions/{detail['id']}").status_code == 404


def test_reviewed_export_amendment_preserves_original_and_replays_as_of(
    postgres_engine: Engine,
) -> None:
    from datetime import UTC, datetime

    from test_parqet_import import AS_OF, ISIN, document

    from portfolio_api import parqet_import
    from portfolio_api import transaction_history as journal

    pid, _ = prepare(postgres_engine)
    raw = document({})
    with Session(postgres_engine) as db, db.begin():
        preview = parqet_import.import_export(db, pid, raw, {ISIN: None}, AS_OF)
        parqet_import.import_export(
            db, pid, raw, {ISIN: None}, AS_OF, expected_sha256=str(preview["review_sha256"])
        )
    before = datetime.now(UTC)
    with TestClient(fixture_application(postgres_engine, fixture_settings())) as client:
        base = f"/v1/portfolios/{pid}/transactions"
        row = client.get(base).json()["items"][0]
        path = base + "/" + row["id"]
        original = row["draft"]
        draft = dict(
            original, kind="SELL", currency="USD", gross_cash="123.50", fees="1.25", taxes="0.05"
        )
        request = {"draft": draft, "expected_version_sha256": row["version_sha256"]}
        review = client.post(path + "/corrections/preview", json=request)
        assert review.status_code == 200, review.text
        assert Decimal(review.json()["cash_effect"]) == Decimal("122.20")
        command = {
            **request,
            "expected_review_sha256": review.json()["review_sha256"],
            "reason": "Correct settled USD sale",
        }
        saved = client.post(path + "/corrections", json=command)
        assert saved.status_code == 200, saved.text
        detail = saved.json()
        assert detail["revision"] == 1 and detail["original"] == original
        assert detail["draft"]["currency"] == "USD"
        assert client.post(path + "/corrections", json=command).json() == detail
        latest = client.get(base).json()["items"][0]
        assert latest["version_sha256"] == detail["version_sha256"]
        assert latest["effective_at"] == row["effective_at"]
        assert Decimal(latest["quantity_effect"]) == -Decimal(str(original["quantity"]))
        assert client.post(path + "/corrections/preview", json=request).status_code == 409
    with Session(postgres_engine) as db:
        receipt = parqet_import.latest_export(db, pid)
        assert receipt is not None
        [actual] = journal.effective_export_activities(db, receipt, datetime.now(UTC))
        [earlier] = journal.effective_export_activities(db, receipt, before)
        [immutable] = parqet_import.export_activities(db, receipt.id)
        assert (
            actual.kind == "SELL"
            and actual.currency == "USD"
            and actual.cash_effect == Decimal("122.20")
        )
        assert earlier.kind == immutable.kind == "BUY" and immutable.currency == "EUR"
        assert not db.dirty
