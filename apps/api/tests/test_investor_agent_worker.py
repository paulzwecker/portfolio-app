from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_return_hurdle import seed_model

from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import record_holdings
from portfolio_api.investor_agent_worker import RefreshProgress, refresh_changed_analyses
from portfolio_api.investor_agents import run_investor_agent, watched_agent_scopes
from portfolio_api.market_expectations import MarketExpectationsResult
from portfolio_api.return_semantics import OWNER_CASH_FLOW_EQUITY_IRR


@pytest.mark.integration
def test_changed_sources_refresh_enrolled_scopes_once_and_catch_up_after_sleep(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db, db.begin():
        portfolio = m.Portfolio(name="Synthetic exposure pilot", base_currency="EUR")
        db.add(portfolio)
        db.flush()
        model_id, _, listing_id = seed_model(db, OWNER_CASH_FLOW_EQUITY_IRR)
        portfolio_id = portfolio.id
        db.execute(text("SELECT pg_stat_force_next_flush()"))

    progress = RefreshProgress()
    refresh_changed_analyses(postgres_engine, progress)
    with Session(postgres_engine) as db, db.begin():
        assert db.scalar(select(m.InvestorAgentRun.id)) is None
        run_investor_agent(db, "MARKET_EXPECTATIONS", model_id, trigger="MANUAL")
        run_investor_agent(db, "SHARED_EXPOSURES", portfolio_id, trigger="MANUAL")
    refresh_changed_analyses(postgres_engine, progress)
    assert len(progress.checked) == 2

    at = datetime.now(UTC)
    with Session(postgres_engine) as db, db.begin():
        snapshot = record_holdings(
            db,
            portfolio_id,
            s.SnapshotCreate(
                completeness="COMPLETE",
                effective_at=at,
                actor=m.Actor.LOCAL_USER,
                reason="Synthetic holding",
                positions=[s.PositionInput(listing_id=listing_id, quantity=Decimal(1))],
            ),
        )
        snapshot_id = snapshot.id
        db.execute(text("SELECT pg_stat_force_next_flush()"))

    refresh_changed_analyses(postgres_engine, progress)
    refresh_changed_analyses(postgres_engine, progress)
    with Session(postgres_engine) as db:
        events = db.scalars(
            select(m.InvestorAgentRun)
            .where(m.InvestorAgentRun.portfolio_id == portfolio_id)
            .order_by(m.InvestorAgentRun.sequence)
        ).all()
        assert [row.trigger for row in events] == ["MANUAL", "INPUT_CHANGE"]
        assert events[-1].result["holding_count"] == 1
        assert events[-1].result["snapshot_id"] == str(snapshot_id)

    # The API was asleep when a new close arrived for the model's exact listing.
    with Session(postgres_engine) as db, db.begin():
        price = m.PriceObservation(
            listing_id=listing_id,
            price_kind="DAILY_CLOSE",
            market_date=at.replace(hour=0, minute=0, second=0, microsecond=0),
            observed_at=at,
            recorded_at=at,
            provider_close=Decimal(7),
            split_adjusted_close=Decimal(7),
            currency="USD",
            provider_currency="USD",
            source_price_multiplier=Decimal(1),
            provider="YAHOO_FINANCE",
            provider_symbol="SYNTH",
            adjustment_basis="split-adjusted-close",
            data_quality="PASS",
            source_ref="https://source.example/close",
        )
        db.add(price)
        db.flush()
        price_id = price.id
    refresh_changed_analyses(postgres_engine, RefreshProgress(), now=at + timedelta(minutes=5))
    with Session(postgres_engine) as db:
        events = db.scalars(
            select(m.InvestorAgentRun)
            .where(m.InvestorAgentRun.model_id == model_id)
            .order_by(m.InvestorAgentRun.sequence)
        ).all()
        assert [row.trigger for row in events] == ["MANUAL", "INPUT_CHANGE"]
        old, new = (MarketExpectationsResult.model_validate(event.result) for event in events)
        assert old.market_price and old.market_price.observation_id is None
        assert new.market_price and new.market_price.status == "AVAILABLE"
        assert new.market_price.listing_id == listing_id
        assert new.market_price.observation_id == price_id
        assert new.market_price.model_reference_price == Decimal(7)


@pytest.mark.integration
def test_busy_subject_yields_to_next_and_is_retried_after_lock_releases(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db, db.begin():
        for name in ("First fixture", "Second fixture"):
            portfolio = m.Portfolio(name=name, base_currency="EUR")
            db.add(portfolio)
            db.flush()
            run_investor_agent(db, "SHARED_EXPOSURES", portfolio.id, trigger="MANUAL")
        first, second = watched_agent_scopes(db)

    progress = RefreshProgress()
    with Session(postgres_engine) as busy, busy.begin():
        run_investor_agent(busy, *first, trigger="MANUAL")
        refresh_changed_analyses(postgres_engine, progress, limit=1)
        assert progress.last_scope == first and not progress.checked
        refresh_changed_analyses(postgres_engine, progress, limit=1)
        assert set(progress.checked) == {second}
    refresh_changed_analyses(postgres_engine, progress, limit=1)
    assert set(progress.checked) == {first, second}
    with Session(postgres_engine) as db:
        assert db.scalars(select(m.InvestorAgentRun.trigger)).all() == ["MANUAL", "MANUAL"]
