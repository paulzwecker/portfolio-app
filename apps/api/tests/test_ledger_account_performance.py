"""Reconciled cash activity through the existing holdings publication and history endpoint."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any, cast
from uuid import UUID, uuid4

import pytest
from browser_server import fixture_application, fixture_settings
from fastapi.testclient import TestClient
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_portfolio_ledger import evidence
from test_portfolio_ledger_publication import command, preview, publish
from test_portfolio_ledger_reviews import accept, decide, stage, submit
from test_portfolio_ledger_storage import storage_engine as storage_engine

from portfolio_api import portfolio_ledger as ledger
from portfolio_api import portfolio_ledger_contracts as c
from portfolio_api.domain import schemas as s
from portfolio_api.domain import services
from portfolio_api.domain.models import Portfolio
from portfolio_api.ledger_account_performance import join_marks
from portfolio_api.performance_inputs import DailyAccountMark

AT = datetime(2024, 4, 3, 20, tzinfo=UTC)


def cash_packet(engine: Engine, foreign: bool) -> tuple[UUID, c.PortfolioLedgerPreviewCreate]:
    portfolio = Portfolio(name="Performance statement", base_currency="EUR")
    with Session(engine) as db, db.begin():
        db.add(portfolio)
        db.flush()
        services._record_holdings(
            db,
            portfolio.id,
            s.SnapshotCreate(
                effective_at=AT,
                completeness="COMPLETE",
                actor="LOCAL_USER",
                source="fixture",
                reason="Opening statement",
                positions=[],
                cash_positions=[s.CashInput(currency="EUR", balance="100")],
            ),
        )
        anchor = ledger.portfolio_ledger_anchor(db, portfolio.id)
    account_id = uuid4()
    currency = "USD" if foreign else "EUR"
    activities = [
        (1, "DEPOSIT", currency, 50),
        (3, "WITHDRAWAL", currency, 50 if foreign else 25),
        (4, "FEE", "EUR", 1),
    ]
    opening = c.LedgerOpeningAccount(
        account_id=account_id,
        name="Cash",
        kind="BROKERAGE",
        broker_name="Fixture",
        evidence=evidence("open"),
        positions=[],
        cash=[c.LedgerCashInput(currency="EUR", balance=Decimal(100))],
    )
    end_balances = [c.LedgerCashInput(currency="EUR", balance=Decimal(99 if foreign else 124))]
    if foreign:
        end_balances.append(c.LedgerCashInput(currency="USD", balance=Decimal(0)))
    packet = c.PortfolioLedgerPreviewCreate.model_validate(
        {
            "contract_version": "portfolio-ledger-preview-v1",
            "anchor_snapshot_id": anchor.snapshot.id,
            "anchor_sha256": anchor.anchor_sha256,
            "as_of": AT + timedelta(days=4),
            "accounts": [opening],
            "activity": [
                dict(
                    id=uuid4(),
                    account_id=account_id,
                    sequence=i,
                    kind=kind,
                    currency=ccy,
                    amount=str(amount),
                    effective_at=AT + timedelta(days=offset),
                    evidence=evidence(f"booking-{i}"),
                )
                for i, (offset, kind, ccy, amount) in enumerate(activities, 1)
            ],
            "ending_statement": {
                "effective_at": AT + timedelta(days=4),
                "accounts": [
                    dict(
                        account_id=account_id,
                        evidence=evidence("ending"),
                        positions=[],
                        cash=end_balances,
                    )
                ],
            },
        }
    )
    return anchor.portfolio_id, packet


def points(client: TestClient, pid: UUID) -> list[dict[str, Any]]:
    resp = client.get(f"/v1/portfolios/{pid}/gain-history")
    assert resp.status_code == 200
    return cast(list[dict[str, Any]], resp.json()["account_points"])


@pytest.mark.integration
@pytest.mark.parametrize("foreign", [False, True])
def test_account_values_follow_only_certified_published_cash_and_classified_flows(
    storage_engine: Engine, foreign: bool
) -> None:
    pid, packet = cash_packet(storage_engine, foreign)
    row = stage(storage_engine, pid, submit(storage_engine, pid, packet))
    decide(storage_engine, pid, row.id, accept(row))
    request = command(preview(storage_engine, pid, row.id)).model_copy(
        update={"statement_activity_complete": True}
    )
    with TestClient(fixture_application(storage_engine, fixture_settings())) as client:
        assert all(p["cumulative_return"] is None for p in points(client, pid))
        receipt = publish(storage_engine, pid, row.id, request)
        assert publish(storage_engine, pid, row.id, request).id == receipt.id
        pp = points(client, pid)
        assert len(pp) == 5
        assert pp[0]["cumulative_return"] is not None
        if foreign:
            assert pp[1]["portfolio_value"] is None and pp[1]["net_gain"] is None
            assert Decimal(pp[-1]["portfolio_value"]) == 99
            assert pp[-1]["net_gain"] is None and pp[-1]["cumulative_return"] is None
        else:
            assert [Decimal(p["portfolio_value"]) for p in pp] == [100, 150, 150, 125, 124]
            assert [Decimal(p["net_gain"]) for p in pp] == [0, 0, 0, 0, -1]
            assert [Decimal(p["cumulative_return"]) for p in pp] == [0, 0, 0, 0, Decimal("-0.008")]
            assert Decimal(pp[-1]["drawdown"]) == Decimal("-0.008")
        # A later unconfirmed extension preserves the certified prefix only.
        packet = packet.model_copy(deep=True)
        packet.as_of += timedelta(days=1)
        assert packet.ending_statement
        packet.ending_statement.effective_at = packet.as_of
        successor = stage(storage_engine, pid, submit(storage_engine, pid, packet, row.id))
        decide(storage_engine, pid, successor.id, accept(successor))
        new_receipt = publish(
            storage_engine, pid, successor.id, command(preview(storage_engine, pid, successor.id))
        )
        assert new_receipt.command.statement_activity_complete is None
        updated = points(client, pid)
        assert [p["cumulative_return"] for p in updated[:-1]] == [
            p["cumulative_return"] for p in pp
        ]
        assert updated[-1]["cumulative_return"] is None

        # A corrected source reference changes the identity of the complete statement packet.
        old = packet.activity[0]
        packet = packet.model_copy(deep=True)
        packet.activity[0].evidence = evidence("replacement-deposit-reference")
        packet.as_of += timedelta(days=1)
        assert packet.ending_statement
        packet.ending_statement.effective_at = packet.as_of
        edited = stage(storage_engine, pid, submit(storage_engine, pid, packet, successor.id))
        assert old.id in edited.changes.changed_activity_ids
        decide(storage_engine, pid, edited.id, accept(edited))
        publish(storage_engine, pid, edited.id, command(preview(storage_engine, pid, edited.id)))
        assert all(p["cumulative_return"] is None for p in points(client, pid))


def test_a_separate_published_history_requires_a_matching_opening_boundary() -> None:
    def mark(day: int, nav: int) -> DailyAccountMark:
        return DailyAccountMark(day=date(2024, 4, day), closing_nav=str(nav), net_external_flow="0")

    prefix = [mark(2, 80), mark(3, 100)]
    assert join_marks(prefix, [mark(3, 100), mark(4, 110)]) == (prefix + [mark(4, 110)], [])
    assert join_marks(prefix, [mark(3, 90), mark(4, 110)]) == (prefix, [mark(4, 110)])
    assert join_marks(prefix, [mark(5, 100), mark(6, 110)]) == (
        prefix,
        [mark(5, 100), mark(6, 110)],
    )


@pytest.mark.integration
def test_preclose_quote_cannot_value_later_trades_or_uncovered_boundaries(
    storage_engine: Engine,
) -> None:
    from test_portfolio_ledger_reviews import prepare

    from portfolio_api.holdings_close_history import CloseQuotes
    from portfolio_api.ledger_account_performance import _reconstruct

    pid, packet = prepare(storage_engine)
    candidate = stage(storage_engine, pid, submit(storage_engine, pid, packet))
    # Exercise the calculation on a fully typed trade and balanced receipt fixture.
    # Preserve the source account and listing while moving the boundary for this timing test.
    start = datetime(2024, 4, 1, 21, tzinfo=UTC)
    finish = datetime(2024, 4, 5, 15, tzinfo=UTC)
    trade = packet.activity[0].model_copy(update={"effective_at": start + timedelta(days=2)})
    sample = candidate.model_copy(
        update={"packet": packet.model_copy(update={"as_of": finish, "activity": [trade]})}
    )
    days = [start.date() + timedelta(days=i) for i in range(5)]
    prices = {v.listing_id: Decimal(25) for v in sample.preview.consumed_listings}
    quoted = {
        day: CloseQuotes(
            snapshot_id=sample.anchor_snapshot_id,
            known_at=finish,
            prices=prices,
            rates={"EUR": Decimal(1), "USD": Decimal("0.9")},
        )
        for day in days
    }
    marks = _reconstruct(sample, start, quoted, lambda *_: Decimal(1))
    # Opening after Monday's close, trade after Wednesday's close, Friday statement
    # cutoff before Friday's close. Only Tuesday and Thursday have eligible valuations.
    assert [mark.closing_nav is not None for mark in marks] == [False, True, False, True, False]
    assert all(mark.net_external_flow == 0 for mark in marks)


@pytest.mark.integration
def test_flow_fx_resolves_all_instants_with_as_of_revisions_and_quality(
    storage_engine: Engine,
) -> None:
    from portfolio_api.domain.models import FxObservation
    from portfolio_api.ledger_account_performance import _external_flow_rates

    def moment(offset: int) -> datetime:
        return AT + timedelta(hours=offset)

    with Session(storage_engine) as db, db.begin():

        def observe(
            effective: int,
            recorded: int,
            rate: str,
            *,
            supersedes: UUID | None = None,
            quality: str = "PASS",
            inverse: bool = False,
        ) -> UUID:
            row = FxObservation(
                base_currency="EUR" if inverse else "DKK",
                quote_currency="DKK" if inverse else "EUR",
                effective_at=moment(effective),
                recorded_at=moment(recorded),
                observed_at=moment(recorded),
                data_quality=quality,
                rate=Decimal(rate),
                supersedes_observation_id=supersedes,
                provider="TEST",
                source="fixture",
                actor="IMPORT",
                reason="test",
                source_ref=f"test:{uuid4()}",
            )
            db.add(row)
            db.flush()
            return row.id

        observe(-24, -23, "0.124")
        first = observe(0, 0, "0.125")
        corrected = observe(0, 3, "0.13", supersedes=first)
        observe(0, 5, "0.13", supersedes=corrected, quality="INVALID")
        observe(6, 6, "8", inverse=True)
        observe(6, 8, "0.127")  # Same effective date as the inverse, independently contradictory.
        instants = {("DKK", moment(i)) for i in [1, 4, 5, 6, 10, 170]}
        result = _external_flow_rates(db, instants | {("EUR", moment(10))})
        assert result == {
            ("DKK", moment(1)): Decimal("0.125"),
            ("DKK", moment(4)): Decimal("0.13"),
            ("DKK", moment(6)): Decimal("0.125"),
            ("EUR", moment(10)): Decimal(1),
        }
