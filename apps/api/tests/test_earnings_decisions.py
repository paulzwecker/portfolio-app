"""Rehearse a pre-results per-share assumption through research and model proposal readback."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from unittest.mock import patch
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import DateTime, event, func, literal, select
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.orm import Mapper, Session
from synthetic_financial_fixtures import owner_cash_flow_fixture

from portfolio_api import earnings_comparison as compare
from portfolio_api import earnings_decisions as decide
from portfolio_api import earnings_expectations as capture
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain import services
from portfolio_api.earnings_inbox import earnings_inbox
from portfolio_api.earnings_measurements import decision_key
from portfolio_api.holding_earnings_publication import require_current_holding
from portfolio_api.model_revision_proposals import preview_model_revision_proposal

FY = date(2024, 12, 31)
CUTOFF = datetime(2025, 1, 9, 9, tzinfo=UTC)
DISCLOSED = datetime(2025, 2, 15, 12, tzinfo=UTC)
BASIS = "annual diluted common share count used for owner cash flow per share"
RELEASE = "https://issuer.example.test/2024/results"


@contextmanager
def historical_initial_revision() -> Iterator[None]:
    # Set the recorded timestamp at initial fixture insertion; immutable revisions are never edited.
    def stamp(
        mapper: Mapper[Any], connection: Connection, revision: m.FinancialModelRevision
    ) -> None:
        revision.recorded_at = datetime(2024, 12, 12, tzinfo=UTC)

    event.listen(m.FinancialModelRevision, "before_insert", stamp)
    try:
        yield
    finally:
        event.remove(m.FinancialModelRevision, "before_insert", stamp)


def test_wait_requires_missing_evidence_and_keep_has_no_replacement() -> None:
    data = dict(
        comparison=dict(actual_id=uuid4()),
        comparison_digest="a" * 64,
        rationale="r",
        reopen_trigger="FY filing",
    )
    with pytest.raises(ValidationError, match="missing evidence"):
        decide.DecisionInput.model_validate({**data, "outcome": "WAIT"})
    with pytest.raises(ValidationError, match="replacement"):
        decide.DecisionInput.model_validate({**data, "outcome": "KEEP", "replacement": "0.2"})


def test_source_mirrors_with_equivalent_period_labels_share_a_decision_stream() -> None:
    model = uuid4()
    event_key = "earnings/source/2024-12-31"
    fy = decision_key(model, event_key, "diluted   shares", "FY 2024", FY)
    assert decision_key(model, event_key, "Diluted Shares", "FY2024", FY) == fy
    q4 = decision_key(model, event_key, "Diluted shares", "FY2024 Q4", FY)
    assert decision_key(model, event_key, "Diluted shares", "Q4-FY2024", FY) == q4 != fy
    assert decision_key(model, event_key, "Diluted EPS", "FY2024", FY) != fy
    assert decision_key(uuid4(), event_key, "Diluted Shares", "FY2024", FY) != fy


@pytest.mark.integration
def test_frozen_share_path_reaches_one_pending_cited_proposal(postgres_engine: Engine) -> None:
    with Session(postgres_engine) as db, db.begin():
        company = services.create_company(
            db, s.CompanyCreate(name="Synthetic processor"), demo=True
        )
        security = services.create_security(
            db, company.id, s.SecurityCreate(name="Ordinary", security_type="COMMON_STOCK")
        )
        listing = services.create_listing(
            db, security.id, s.ListingCreate(ticker="SYNTH", venue="XNAS", currency="USD")
        )
        source = owner_cash_flow_fixture()["input"]
        for scenario in source["scenarios"]:
            for year in scenario["years"]:
                year["diluted_shares"] = str(
                    Decimal("0.30") + Decimal("0.01") * year["forecast_year"]
                )
        with historical_initial_revision():
            model = services.create_owner_cash_flow_model(
                db,
                company.id,
                s.OwnerCashFlowModelCreate.model_validate(
                    dict(
                        model_name="Processor owner cash flow",
                        valuation_listing_id=listing.id,
                        model_currency="USD",
                        initial_revision={
                            **source,
                            "base_revision_id": None,
                            "source_revision_id": None,
                            "actor": "LOCAL_USER",
                            "source": "Synthetic test",
                            "rationale": "Initial fixture",
                            "effective_at": datetime(2024, 12, 12, tzinfo=UTC),
                        },
                    )
                ),
            )
        portfolio = m.Portfolio(name="Synthetic held issuer", base_currency="USD")
        db.add(portfolio)
        db.flush()
        services.record_holdings(
            db,
            portfolio.id,
            s.SnapshotCreate.model_validate(
                {
                    "effective_at": datetime.now(UTC),
                    "actor": "IMPORT",
                    "reason": "Test",
                    "completeness": "COMPLETE",
                    "positions": [{"listing_id": listing.id, "quantity": "1"}],
                }
            ),
        )
        revision_id = model.current_revision_id
        common = dict(
            revision_id=revision_id,
            metric="Diluted shares",
            period_end=FY,
            fiscal_period="FY2024",
            unit="million shares",
            basis=BASIS,
            locator="Annual share count bridge, line 4",
        )
        expected = m.ModelInputEvidence(
            **common,
            kind="ANALYST_CONSENSUS",
            value=Decimal("310"),
            as_of=date(2025, 1, 7),
            retrieved_at=datetime(2025, 1, 8, tzinfo=UTC),
            publisher="Fixture consensus",
            source_url="https://sources.example.test/pre-release",
        )
        db.add(expected)
        db.flush()
        plan = capture.ExpectationCaptureCreate.model_validate(
            dict(
                model_id=model.id,
                listing_id=listing.id,
                revision_id=revision_id,
                reporting_period_end=FY,
                expected_release_date=DISCLOSED.date(),
                release_source_url="https://issuer.example.test/calendar",
                evidence_ids=[expected.id],
                year_one_anchor=dict(
                    period_end=FY,
                    source_url="https://issuer.example.test/baseline",
                    locator="Forecast year one",
                ),
            )
        )
        with patch.object(
            func,
            "statement_timestamp",
            return_value=literal(CUTOFF, type_=DateTime(timezone=True)),
        ):
            snapshot = capture.capture_expectations(db, company.id, plan)
        assert snapshot.captured_at == CUTOFF
        db.add(
            m.SourceDocument(
                company_id=company.id,
                security_id=security.id,
                provider_id="fixture",
                external_identifier="ANNUAL-1",
                source_name="Fixture IR",
                title="Full-year results",
                document_type="EARNINGS_RELEASE",
                canonical_url=RELEASE,
                period_end=FY,
                published_at=DISCLOSED.date(),
                actor="IMPORT",
                data_quality="PASS",
            )
        )
        actual = m.ModelInputEvidence(
            **common,
            kind="REPORTED_ACTUAL",
            value=Decimal("320"),
            as_of=DISCLOSED.date(),
            retrieved_at=DISCLOSED,
            publisher="Fixture IR",
            source_url=RELEASE,
        )
        db.add(actual)
        db.flush()
        row = compare.get_comparison(db, model.id, snapshot.id, actual.id, expected.id)
        assert row.status == "MATCHED" and row.field == "diluted_shares"
        selected = dict(
            comparison=dict(actual_id=actual.id, expectation_id=expected.id),
            comparison_digest=row.comparison_digest,
            rationale="Check the share-count bridge",
            reopen_trigger="The next issuer capital table",
        )
        wait = decide.DecisionInput.model_validate(
            {**selected, "outcome": "WAIT", "missing_evidence": "Dilution impact"}
        )
        first = decide.record_decision(db, company.id, snapshot.id, wait, "reviewer")
        assert first.proposal_id is None and first.accepted_value == Decimal("0.31")
        inbox = earnings_inbox(db, portfolio.id)
        assert inbox.listing_count == inbox.modeled_count == 1
        assert [(r.outcome, r.model_id, r.reopen_trigger) for r in inbox.rows] == [
            ("WAIT", model.id, "The next issuer capital table")
        ]
        revise = decide.DecisionInput.model_validate(
            {
                **selected,
                "outcome": "REVISE",
                "replacement": "0.32",
                "rationale": "The annual bridge supports a 320m diluted-share assumption",
            }
        )
        with pytest.raises(services.DomainError, match="another decision"):
            decide.record_decision(db, company.id, snapshot.id, revise, "reviewer")
        revise = revise.model_copy(update=dict(previous_decision_id=first.id))
        with pytest.raises(services.DomainError, match="comparison changed"):
            decide.record_decision(
                db,
                company.id,
                snapshot.id,
                revise.model_copy(update=dict(comparison_digest="b" * 64)),
                "reviewer",
            )
        result = decide.record_decision(db, company.id, snapshot.id, revise, "reviewer")
        assert result.previous_decision_id == first.id and result.proposal_id is not None
        assert decide.record_decision(db, company.id, snapshot.id, revise, "reviewer") == result
        assert decide.record_decision(db, company.id, snapshot.id, wait, "reviewer") == first
        assert [r.id for r in decide.list_decisions(db, company.id, snapshot.id)] == [
            result.id,
            first.id,
        ]
        assert db.scalar(select(func.count()).select_from(m.FinancialModelRevision)) == 1
        assert db.scalar(select(func.count()).select_from(m.AgentModelRevisionProposal)) == 1
        proposal = db.get(m.AgentModelRevisionProposal, result.proposal_id)
        assert proposal is not None and proposal.status == "PENDING"
        assert proposal.supporting_evidence[0]["reference_id"] == str(result.id)
        db.add(
            m.PriceObservation(
                listing_id=listing.id,
                market_date=datetime.now(UTC),
                provider_close=Decimal("1200"),
                split_adjusted_close=Decimal("1200"),
                currency="USD",
                provider="fixture",
                provider_symbol=listing.ticker,
                adjustment_basis="Fixture share basis",
                data_quality="PASS",
                source_ref="fixture-quote",
            )
        )
        db.flush()
        preview = preview_model_revision_proposal(db, result.proposal_id)
        assert preview.status == "READY" and len(preview.input_changes) == 1
        assert "diluted_shares" in preview.input_changes[0].field
        assert preview.current_outputs and preview.proposed_outputs
        # This owner-CF method prices fair value on the year-ten share base and the return
        # on the annual per-share path. A year-one-only dilution change has distinct impacts.
        assert preview.current_outputs["weighted_fv"] == preview.proposed_outputs["weighted_fv"]
        assert any(
            change.field == "BASE Year 1 owner cash flow per diluted share"
            for change in preview.output_changes
        )
        assert (
            preview.current_outputs["price_observation_id"]
            == preview.proposed_outputs["price_observation_id"]
        )
        assert (
            preview.current_outputs["expected_cash_flow_irr"]
            != preview.proposed_outputs["expected_cash_flow_irr"]
        )
        assert model.current_revision_id == revision_id
        current_rows = earnings_inbox(db, portfolio.id).rows
        assert len(current_rows) == 1
        assert current_rows[0].proposal_id == result.proposal_id
        assert current_rows[0].return_label == "Shareholder IRR"
        assert current_rows[0].irr_before != current_rows[0].irr_after
        # A partial snapshot leaves scope unchanged. The next complete exit removes this listing.
        db.add(
            m.HoldingSnapshot(
                portfolio_id=portfolio.id,
                completeness="PARTIAL",
                effective_at=datetime.now(UTC) + timedelta(minutes=1),
                actor="IMPORT",
                reason="fixture",
            )
        )
        db.flush()
        require_current_holding(db, listing.id)
        db.add(
            m.HoldingSnapshot(
                portfolio_id=portfolio.id,
                completeness="COMPLETE",
                effective_at=datetime.now(UTC) + timedelta(minutes=2),
                actor="IMPORT",
                reason="fixture",
            )
        )
        db.flush()
        with pytest.raises(services.DomainError, match="positive holding"):
            decide.record_decision(
                db,
                company.id,
                snapshot.id,
                revise.model_copy(update={"rationale": "Reopen after exit"}),
                "reviewer",
                held_reviewer_only=True,
            )
        assert (
            decide.record_decision(
                db, company.id, snapshot.id, revise, "reviewer", held_reviewer_only=True
            )
            == result
        )
