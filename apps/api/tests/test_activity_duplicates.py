"""A manual entry, screenshot and broker history can describe the same settled booking."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date
from threading import Barrier
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_activity_captures import BASE, DRAFT
from test_portfolio_ledger_reviews import accept, decide, prepare, stage, submit

from portfolio_api import activity_captures as cap
from portfolio_api import portfolio_ledger
from portfolio_api import portfolio_ledger_contracts as ledger
from portfolio_api.domain.models import HoldingReturnReview, PortfolioActivityCapture
from portfolio_api.domain.services import DomainError


def test_screenshot_hash_compatibility_and_manual_source_review() -> None:
    portfolio_id = uuid4()
    fields = {**BASE, "kind": "DEPOSIT", "amount": "10", "broker_reference": None}
    old_screenshot = DRAFT.validate_python(fields)
    manual = DRAFT.validate_python({**fields, "source_method": "MANUAL"})
    expected = portfolio_ledger._digest(
        {
            "version": "broker-booking-v1",
            "portfolio_id": str(portfolio_id),
            "draft": fields,
            "listing": None,
        }
    )
    assert cap._review(portfolio_id, old_screenshot, None).review_sha256 == expected
    assert cap._review(portfolio_id, manual, None).review_sha256 != expected
    assert cap._booking_digest(old_screenshot) == cap._booking_digest(manual)


@pytest.mark.integration
def test_cross_method_race_requires_current_duplicate_acknowledgement(
    postgres_engine: Engine,
) -> None:
    portfolio_id, _ = prepare(postgres_engine)
    race = Barrier(2)
    fields = {**BASE, "kind": "DEPOSIT", "amount": "97.10"}
    drafts = [
        DRAFT.validate_python(fields),
        DRAFT.validate_python(
            {
                **fields,
                "source_sha256": "2" * 64,
                "source_method": "MANUAL",
                "account_label": "Another label for my account",
            }
        ),
    ]

    def approve(draft: cap.ActivityDraft) -> UUID | None:
        with Session(postgres_engine) as session:
            review = cap.preview_capture(session, portfolio_id, draft)
            assert review.possible_duplicate_id is None
            value = cap.CaptureApproval(draft=draft, expected_review_sha256=review.review_sha256)
        race.wait(timeout=10)
        try:
            with Session(postgres_engine) as session, session.begin():
                return cap.approve_capture(session, portfolio_id, value).id
        except DomainError as exc:
            assert exc.status == 409 and "matching booking" in exc.detail
            return None

    with ThreadPoolExecutor(max_workers=2) as workers:
        outcomes = list(workers.map(approve, drafts))
    assert outcomes.count(None) == 1
    winner = next(value for value in outcomes if value is not None)
    with Session(postgres_engine) as session, session.begin():
        assert session.scalar(select(func.count()).select_from(PortfolioActivityCapture)) == 1
        loser = drafts[outcomes.index(None)]
        preview = cap.preview_capture(session, portfolio_id, loser)
        assert preview.possible_duplicate_id == winner and preview.possible_duplicate_origin is None
        command = cap.CaptureApproval(
            draft=loser,
            expected_review_sha256=preview.review_sha256,
            acknowledged_duplicate_id=winner,
        )
        saved = cap.approve_capture(session, portfolio_id, command)
        assert saved.id != winner
        assert cap.approve_capture(session, portfolio_id, command).id == saved.id

        third = DRAFT.validate_python({**fields, "source_sha256": "3" * 64})
        third_preview = cap.preview_capture(session, portfolio_id, third)
        assert third_preview.possible_duplicate_id == saved.id
        stale_ack = cap.CaptureApproval(
            draft=third,
            expected_review_sha256=third_preview.review_sha256,
            acknowledged_duplicate_id=winner,
        )
        with pytest.raises(DomainError, match="matching booking"):
            cap.approve_capture(session, portfolio_id, stale_ack)


@pytest.mark.integration
def test_prior_accepted_buy_already_in_history_requires_review(postgres_engine: Engine) -> None:
    portfolio_id, packet = prepare(postgres_engine)
    current = stage(postgres_engine, portfolio_id, submit(postgres_engine, portfolio_id, packet))
    decide(postgres_engine, portfolio_id, current.id, accept(current))
    item = packet.activity[0]
    assert isinstance(item, ledger.LedgerTrade)
    draft = DRAFT.validate_python(
        {
            **BASE,
            "kind": item.kind,
            "source_method": "MANUAL",
            "currency": item.currency,
            "listing_id": item.listing_id,
            "quantity": item.quantity,
            "gross_cash": item.gross_cash,
            "fees": item.fees,
            "taxes": item.taxes,
            "booking_date": item.effective_at.date(),
        }
    )
    with Session(postgres_engine) as session, session.begin():
        preview = cap.preview_capture(session, portfolio_id, draft)
        assert preview.possible_duplicate_id == item.id
        assert preview.possible_duplicate_origin == "ACCEPTED_LEDGER"
        command = cap.CaptureApproval(draft=draft, expected_review_sha256=preview.review_sha256)
        with pytest.raises(DomainError, match="matching booking") as error:
            cap.approve_capture(session, portfolio_id, command)
        assert error.value.status == 409
        assert session.scalar(select(func.count()).select_from(PortfolioActivityCapture)) == 0


@pytest.mark.integration
def test_duplicate_check_recognizes_imported_base_currency_share_movement(
    postgres_engine: Engine,
) -> None:
    portfolio_id, packet = prepare(postgres_engine)
    settlement = date(2024, 1, 3)
    item = packet.activity[0]
    assert isinstance(item, ledger.LedgerTrade)
    with Session(postgres_engine) as session, session.begin():
        session.add(
            HoldingReturnReview(
                portfolio_id=portfolio_id,
                listing_id=item.listing_id,
                through=settlement,
                evidence={
                    "currency": "EUR",
                    "quote_currency": "USD",
                    "close": "12",
                    "quote_units_per_base": "1.1",
                    "price_ref": "price",
                    "fx_ref": "fx",
                    "broker_ref": "statement",
                    "split_refs": [],
                    "activities": [
                        {
                            "kind": "BUY",
                            "amount": "10",
                            "shares": "1",
                            "day": settlement.isoformat(),
                        }
                    ],
                },
            )
        )
    draft = DRAFT.validate_python(
        {
            **BASE,
            "kind": "BUY",
            "currency": "USD",
            "listing_id": item.listing_id,
            "quantity": "1",
            "gross_cash": "11",
            "fees": "0",
            "taxes": "0",
        }
    )
    with Session(postgres_engine) as session:
        preview = cap.preview_capture(session, portfolio_id, draft)
        assert preview.possible_duplicate_id is not None
        assert preview.possible_duplicate_origin == "BROKER_HISTORY"
        distinct = DRAFT.validate_python({**draft.model_dump(), "quantity": "2"})
        assert cap.preview_capture(session, portfolio_id, distinct).possible_duplicate_id is None
