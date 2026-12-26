from datetime import UTC, datetime, time, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_return_hurdle import seed_model

from portfolio_api import execution_review_agent
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain import services
from portfolio_api.execution_review import (
    ExecutionAgentBatch,
    ExecutionAgentChoice,
    ExecutionEvidence,
    ExecutionReviewRead,
    ExecutionReviewRow,
    allocation_for_proposal,
    allowed_paces,
    priority_companies,
    urgency_for,
)
from portfolio_api.execution_review_worker import process_execution_review
from portfolio_api.holdings_close_dates import latest_closed_weekday
from portfolio_api.holdings_close_history import record_close_inputs
from portfolio_api.main import create_app
from portfolio_api.market_sessions import listing_close_session
from portfolio_api.return_semantics import UFCF_ENTERPRISE_IRR
from portfolio_api.settings import Settings


def _row(ticker: str, gap: str, baseline: m.ExecutionPace) -> ExecutionReviewRow:
    return ExecutionReviewRow(
        company_id=uuid4(),
        company_name=ticker,
        ticker=ticker,
        listing_id=uuid4(),
        current_weight=Decimal(".08"),
        target_weight=Decimal(".05"),
        gap=Decimal(gap),
        baseline_pace=baseline,
        baseline_reason="Synthetic calculator result",
        allowed_paces=allowed_paces(baseline, Decimal(".05")),
        evidence=[ExecutionEvidence(key="model", label="Valuation", detail="A verified model")],
    )


def _choice(row: ExecutionReviewRow, pace: m.ExecutionPace) -> ExecutionAgentChoice:
    return ExecutionAgentChoice(
        company_id=row.company_id,
        pace=pace,
        rationale="Stage the reduction while the valuation remains supportive.",
        next_check="the closing valuation changes materially.",
        evidence_keys=["model"],
    )


def test_agent_can_slow_an_eligible_pace_and_cannot_override_the_guardrails() -> None:
    row = _row("ALFA", "-.03", m.ExecutionPace.NORMAL_TRIM)
    review = _choice(row, m.ExecutionPace.PATIENT_TRIM)
    apply = execution_review_agent.apply_agent_batch
    assert apply((row,), ExecutionAgentBatch(recommendations=[review])) == {row.company_id: review}
    for changed in (
        review.model_copy(update={"pace": m.ExecutionPace.TRIM_FASTER}),
        review.model_copy(update={"pace": m.ExecutionPace.BUILD}),
        review.model_copy(update={"evidence_keys": ["unknown"]}),
        review.model_copy(update={"company_id": uuid4()}),
    ):
        with pytest.raises(ValueError):
            apply((row,), ExecutionAgentBatch(recommendations=[changed]))
    with pytest.raises(ValueError):
        apply((row,), ExecutionAgentBatch(recommendations=[review, review]))
    with pytest.raises(ValueError):
        apply((row,), ExecutionAgentBatch(recommendations=[]))
    assert m.ExecutionPace.NORMAL_EXIT in allowed_paces(m.ExecutionPace.TRIM_FASTER, Decimal(0))
    assert allowed_paces(m.ExecutionPace.WAIT_LIMIT, Decimal(".04")) == [m.ExecutionPace.WAIT_LIMIT]


def test_priorities_are_bounded_and_stable_across_input_order() -> None:
    rows = [
        _row(ticker, gap, pace)
        for ticker, gap, pace in (
            ("WAIT", ".40", m.ExecutionPace.WAIT_LIMIT),
            ("ZZZ", ".04", m.ExecutionPace.ACCELERATE),
            ("AAA", "-.04", m.ExecutionPace.TRIM_FASTER),
            ("BIG", "-.09", m.ExecutionPace.NORMAL_TRIM),
            ("MID", "-.05", m.ExecutionPace.NORMAL_TRIM),
            ("SML", "-.02", m.ExecutionPace.NORMAL_TRIM),
            ("TINY", "-.01", m.ExecutionPace.NORMAL_TRIM),
        )
    ]
    for row in rows:
        assert row.baseline_pace is not None
        row.recommendation = _choice(row, row.baseline_pace)
        row.urgency = urgency_for(row.baseline_pace)
    expected = [rows[index].company_id for index in (2, 1, 3, 4, 5)]
    assert priority_companies(rows) == priority_companies(list(reversed(rows))) == expected


def _ingestion_run(domain: str, provider: str, at: datetime) -> m.ExternalIngestionRun:
    return m.ExternalIngestionRun(
        domain=domain,
        provider_id=provider,
        idempotency_key=str(uuid4()),
        started_at=at,
        requested_at=at,
        finished_at=at,
        status="COMPLETE",
        request_scope={},
        report={},
    )


def _holdings_and_close(engine: Engine, at: datetime) -> tuple[UUID, UUID, UUID, UUID]:
    day = latest_closed_weekday(at)
    dated = datetime.combine(day, time.min, tzinfo=UTC)
    # Unchanged positions must still work with a verified close weeks later.
    confirmed_at = dated - timedelta(days=12)
    with Session(engine, expire_on_commit=False) as db:
        model_id, _, main_listing = seed_model(db, UFCF_ENTERPRISE_IRR, effective=confirmed_at)
        issuer = db.get_one(m.FinancialModel, model_id).company_id
        other = m.Company(name="Unallocated fixture")
        portfolio = m.Portfolio(name="Execution review fixture", base_currency="EUR")
        db.add_all([other, portfolio])
        db.flush()
        stock = m.Security(company_id=other.id, security_type="COMMON_STOCK", name="Other stock")
        fund = m.Security(security_type="ETF", name="Fixture fund")
        holdings = m.HoldingSnapshot(
            portfolio_id=portfolio.id,
            effective_at=confirmed_at,
            recorded_at=confirmed_at,
            actor="LOCAL_USER",
            reason="Confirm synthetic positions",
            completeness="COMPLETE",
        )
        target = m.TargetRevision(
            portfolio_id=portfolio.id,
            effective_at=confirmed_at,
            recorded_at=confirmed_at,
            status="DRAFT",
            actor="LOCAL_USER",
            reason="Initial target",
        )
        price_batch = m.MarketDataBatch(
            provider_id="YAHOO_FINANCE",
            source_kind="PROVIDER_RESPONSE",
            source_digest="1" * 64,
            recorded_at=at,
            provider_summary={},
            reconciliation={},
        )
        fx_batch = m.MarketDataBatch(
            provider_id="ECB_REFERENCE",
            source_kind="PROVIDER_RESPONSE",
            source_digest="2" * 64,
            recorded_at=at,
            provider_summary={},
            reconciliation={},
        )
        market_run = _ingestion_run("MARKET_DATA", "YAHOO_FINANCE", at)
        fx_run = _ingestion_run("FX", "ECB_REFERENCE", at)
        db.add_all([stock, fund, holdings, target, price_batch, fx_batch, market_run, fx_run])
        db.flush()
        listed_stock = m.Listing(security_id=stock.id, ticker="NOGO", venue="NYSE", currency="USD")
        listed_fund = m.Listing(security_id=fund.id, ticker="FUND", venue="NYSE", currency="USD")
        db.add_all([listed_stock, listed_fund])
        db.flush()
        db.info["new_snapshot_ids"] = {holdings.id}
        db.add(m.TargetAllocation(revision_id=target.id, company_id=issuer, weight=Decimal(".05")))
        db.add(m.CashPosition(snapshot_id=holdings.id, currency="EUR", balance=Decimal(40)))
        for listing_id, price in (
            (main_listing, Decimal(7)),
            (listed_stock.id, Decimal(2)),
            (listed_fund.id, Decimal(1)),
        ):
            listing = db.get_one(m.Listing, listing_id)
            # A venue may be closed on the weekday used for the portfolio and FX.
            session_day = listing_close_session(day, listing.venue, at)
            db.add(m.HoldingPosition(snapshot_id=holdings.id, listing_id=listing_id, quantity=5))
            db.add(
                m.PriceObservation(
                    listing_id=listing_id,
                    batch_id=price_batch.id,
                    price_kind="DAILY_CLOSE",
                    market_date=datetime.combine(session_day, time.min, tzinfo=UTC),
                    observed_at=at,
                    recorded_at=at,
                    provider_close=price,
                    split_adjusted_close=price,
                    currency="USD",
                    provider_currency="USD",
                    provider="YAHOO_FINANCE",
                    provider_symbol=listing.ticker,
                    adjustment_basis="split-adjusted-close",
                    data_quality="PASS",
                    source_ref=f"fixture:price:{listing_id}",
                )
            )
        db.add(
            m.PriceRegimeSnapshot(
                listing_id=main_listing,
                batch_id=price_batch.id,
                as_of=dated,
                regime="SIDEWAYS",
                data_quality="PASS",
                methodology_version="synthetic",
                source_ref="test",
            )
        )
        db.add(
            m.FxObservation(
                base_currency="USD",
                quote_currency="EUR",
                rate=Decimal(".8"),
                effective_at=dated,
                observed_at=at,
                recorded_at=at,
                batch_id=fx_batch.id,
                data_quality="PASS",
                actor="IMPORT",
                provider="ECB_REFERENCE",
                source="synthetic",
                reason="Test closing rate",
                source_ref="test",
            )
        )
        db.flush()
        services.accept_targets(db, portfolio.id, target.id)
        db.commit()
        assert (
            record_close_inputs(
                db,
                {
                    "domains": [
                        {
                            "domain": "MARKET_DATA",
                            "status": "COMPLETE",
                            "run_id": str(market_run.id),
                        }
                    ]
                },
                holdings,
                100,
                "MARKET_DATA",
                at,
                at,
            )
            == "READY"
        )
        return portfolio.id, issuer, holdings.id, fx_run.id


def _confirm_fx(postgres_engine: Engine, holdings_id: UUID, fx_run_id: UUID, at: datetime) -> None:
    with Session(postgres_engine) as db:
        holdings = db.get_one(m.HoldingSnapshot, holdings_id)
        assert (
            record_close_inputs(
                db,
                {"domains": [{"domain": "FX", "status": "COMPLETE", "run_id": str(fx_run_id)}]},
                holdings,
                100,
                "FX",
                at,
                at,
            )
            == "READY"
        )


@pytest.mark.integration
def test_allocation_requires_verified_close_and_matching_revision(postgres_engine: Engine) -> None:
    at = datetime.now(UTC)
    portfolio_id, issuer_id, holdings_id, fx_run_id = _holdings_and_close(postgres_engine, at)
    with Session(postgres_engine) as db:
        model = db.scalars(
            select(m.FinancialModel).where(m.FinancialModel.company_id == issuer_id)
        ).one()
        proposal = m.AgentModelRevisionProposal(
            id=uuid4(),
            status="ACCEPTED",
            company_id=issuer_id,
            model_id=model.id,
            valuation_listing_id=model.valuation_listing_id,
            accepted_revision_id=model.current_revision_id,
        )
        blocked = allocation_for_proposal(db, portfolio_id, proposal)
        assert blocked.pace is None and blocked.current_weight is None and blocked.gap is None
        assert "verified closing prices and required FX" in blocked.reason

    _confirm_fx(postgres_engine, holdings_id, fx_run_id, at)
    with Session(postgres_engine) as db:
        result = allocation_for_proposal(db, portfolio_id, proposal)
        assert result.pace == m.ExecutionPace.NORMAL_TRIM
        assert result.current_weight == Decimal(".35")
        assert result.target_weight == Decimal(".05")
        assert result.gap == Decimal("-.30")
        proposal.valuation_listing_id = uuid4()
        mismatch = allocation_for_proposal(db, portfolio_id, proposal)
        assert mismatch.pace is None and "different model or valuation listing" in mismatch.reason
        proposal.valuation_listing_id = result.valuation_listing_id
        proposal.accepted_revision_id = uuid4()
        stale = allocation_for_proposal(db, portfolio_id, proposal)
        assert stale.pace is None and "newer model revision" in stale.reason


@pytest.mark.integration
def test_execution_pipeline_waits_for_fx_and_reruns_only_on_new_inputs(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    at = datetime.now(UTC)
    portfolio_id, issuer_id, holdings_id, fx_run_id = _holdings_and_close(postgres_engine, at)
    token = "synthetic-reviewer-key-" + "0" * 32
    settings = Settings(
        _env_file=None,
        database_url=None,
        database_target_environment="development",
        database_local_test_writes_authorized=True,
        execution_review_enabled=True,
        execution_review_api_key="test-key",
        execution_review_model="test-analyst",
        model_proposal_reviewer_token=token,
        model_proposal_reviewer_id="test-reviewer",
    )
    monkeypatch.setattr(
        "portfolio_api.main.create_database_engine", lambda *a, **k: postgres_engine
    )
    calls: list[tuple[UUID, ...]] = []
    change_during_review = False

    def review_agent(
        _settings: Settings, rows: tuple[ExecutionReviewRow, ...]
    ) -> tuple[str, ExecutionAgentBatch]:
        calls.append(tuple(row.company_id for row in rows))
        assert len(rows) == 1
        row = rows[0]
        assert row.inputs and row.inputs.expected_irr is not None
        assert row.inputs.price == Decimal("7")
        assert row.baseline_pace == m.ExecutionPace.NORMAL_TRIM
        if change_during_review:
            with Session(postgres_engine) as db, db.begin():
                _record_score(db, issuer_id, Decimal("3"))
        return "test-analyst", ExecutionAgentBatch(
            recommendations=[_choice(row, m.ExecutionPace.PATIENT_TRIM)]
        )

    monkeypatch.setattr(execution_review_agent, "_recommend", review_agent)
    path = f"/v1/portfolios/{portfolio_id}/agents/execution-review"
    with TestClient(create_app(settings)) as client:
        assert client.get(path).json()["state"] == "NOT_RUN"
        assert client.post(path, json={}).status_code == 401
        headers = {"X-Model-Proposal-Token": token}
        request = client.post(path, json={}, headers=headers)
        assert request.status_code == 202, request.text
        assert request.json()["state"] == "QUEUED"
        assert client.post(path, json={}, headers=headers).json()["state"] == "QUEUED"
        process_execution_review(postgres_engine, settings)
        blocked = ExecutionReviewRead.model_validate(client.get(path).json())
        assert blocked.state == "CURRENT" and blocked.result and blocked.result.blocker
        assert blocked.current is not None
        blocked_run_id = blocked.current.id
        assert "verified closing prices and required FX" in blocked.result.blocker
        assert not calls and not blocked.result.priority_company_ids

        _confirm_fx(postgres_engine, holdings_id, fx_run_id, at)
        assert client.get(path).json()["state"] == "OUTDATED"
        process_execution_review(postgres_engine, settings)
        current = ExecutionReviewRead.model_validate(client.get(path).json())
        assert current.state == "CURRENT", current.model_dump_json()
        assert current.result and current.result.priority_company_ids == [issuer_id]
        assert [row.ticker for row in current.result.rows] == ["HURDLE", "NOGO"]
        assert current.result.rows[1].target_weight is None
        assert not current.result.rows[1].recommendation
        assert calls == [(issuer_id,)]
        assert client.post(path, json={}, headers=headers).json()["state"] == "CURRENT"
        process_execution_review(postgres_engine, settings)
        assert calls == [(issuer_id,)]

        with Session(postgres_engine) as db, db.begin():
            observed = datetime.now(UTC)
            db.add(
                m.PriceObservation(
                    listing_id=current.result.rows[0].listing_id,
                    price_kind="CURRENT_QUOTE",
                    market_date=datetime.combine(
                        current.result.market_session, time(1), tzinfo=UTC
                    ),
                    observed_at=observed,
                    recorded_at=observed,
                    provider_close=Decimal(25),
                    split_adjusted_close=Decimal(25),
                    currency="USD",
                    provider_currency="USD",
                    provider="YAHOO_FINANCE",
                    provider_symbol="HURDLE",
                    adjustment_basis="split-adjusted-close",
                    data_quality="PASS",
                    source_ref="fixture:intraday",
                )
            )
        assert client.get(path).json()["state"] == "CURRENT"
        process_execution_review(postgres_engine, settings)
        assert calls == [(issuer_id,)]

        with Session(postgres_engine) as db, db.begin():
            _record_score(db, issuer_id, Decimal("2"))
        change_during_review = True
        process_execution_review(postgres_engine, settings)
        stale = ExecutionReviewRead.model_validate(client.get(path).json())
        assert stale.state == "OUTDATED" and stale.history[0].status == "SUPERSEDED"
        change_during_review = False
        process_execution_review(postgres_engine, settings)
        final = ExecutionReviewRead.model_validate(client.get(path).json())
        assert final.state == "CURRENT" and final.result
        assert any(e.key == "score_risk" for e in final.result.rows[0].evidence)
        assert final.history[0].trigger == "INPUT_CHANGE"
        assert len(calls) == 3
        earlier = ExecutionReviewRead.model_validate(
            client.get(path, params={"run_id": str(blocked_run_id)}).json()
        )
        assert earlier.state == "HISTORICAL" and earlier.result and earlier.result.blocker
        assert client.get(path, params={"run_id": str(uuid4())}).status_code == 404
    with Session(postgres_engine) as db:
        assert db.scalar(select(func.count(m.HoldingSnapshot.id))) == 1
        assert db.scalar(select(func.count(m.TargetRevision.id))) == 1
        assert db.scalar(select(func.count(m.FinancialModelRevision.id))) == 1


def _record_score(db: Session, issuer_id: UUID, score: Decimal) -> None:
    previous = db.scalar(
        select(m.ScoreAssessment.id)
        .join(m.ScoreDefinition)
        .where(m.ScoreAssessment.company_id == issuer_id, m.ScoreDefinition.dimension == "RISK")
        .order_by(m.ScoreAssessment.recorded_at.desc())
        .limit(1)
    )
    services.create_score_assessment(
        db,
        issuer_id,
        s.ScoreAssessmentCreate(
            dimension="RISK",
            score=score,
            status="ASSESSED",
            effective_at=datetime.now(UTC),
            actor="LOCAL_USER",
            rationale="Synthetic evidence.",
            superseded_assessment_id=previous,
        ),
    )
