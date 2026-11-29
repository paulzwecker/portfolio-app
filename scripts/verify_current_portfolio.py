"""Operational readback of the API's production valuation logic, reporting counts only."""
from datetime import UTC, datetime
import os
from uuid import UUID
from sqlalchemy import select
from sqlalchemy.orm import Session
from portfolio_api.database import create_database_engine
from portfolio_api.current_model_calculation import current_native_model_calculations
from portfolio_api.domain import queries, models
from portfolio_api.settings import Settings

engine = create_database_engine(Settings(), read_only=True)
at = datetime.now(UTC)
with Session(engine) as session:
    overview = queries.overview(session, UUID(os.environ["PORTFOLIO_ID"]))
    print("Overview readback:", overview.valuation_status, "gaps:", len(overview.valuation_gaps),
          "base total available:", overview.base_market_value is not None, flush=True)
    ids = session.scalars(select(models.FinancialModel.company_id).distinct()).all()
    outputs = [row.outputs for cid in ids for row in current_native_model_calculations(
        session, cid, as_of=at.date(), known_at=at)]
    print("Model readback:", len(outputs), "complete:", sum(row.status == "COMPLETE" for row in outputs),
          "fresh:", sum(row.price_status == "FRESH" for row in outputs), flush=True)
