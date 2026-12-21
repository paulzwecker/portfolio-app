"""Explicit, read-only projection of the owner's current securities."""

from datetime import date
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, Request, Response

from portfolio_api.domain import queries
from portfolio_api.domain.routes import Db
from portfolio_api.domain.schemas import Contract, FixedDecimal, PortfolioOverview

VISITOR_PATH = "/v1/visitor/portfolio"


class VisitorHolding(Contract):
    name: str
    ticker: str
    weight_percent: FixedDecimal | None


class VisitorPortfolio(Contract):
    market_date: date | None
    holdings: list[VisitorHolding]


def project_holdings(overview: PortfolioOverview) -> VisitorPortfolio:
    if not overview.snapshot or overview.snapshot.completeness != "COMPLETE":
        raise HTTPException(503, "Portfolio unavailable.")
    positions = [position for company in overview.companies for position in company.positions]
    positions.extend(overview.standalone_positions)
    rows = []
    for position in positions:
        if position.quantity is None or position.quantity <= 0:
            continue
        weight = position.portfolio_weight if overview.valuation_status == "VALUED" else None
        rows.append(
            VisitorHolding(
                name=position.security_name,
                ticker=position.ticker,
                weight_percent=(weight * 100).quantize(Decimal("0.01"))
                if weight is not None
                else None,
            )
        )
    rows.sort(key=lambda row: (-(row.weight_percent or Decimal(0)), row.name, row.ticker))
    return VisitorPortfolio(
        market_date=overview.market_data_through.date() if overview.market_data_through else None,
        holdings=rows,
    )


def visitor_portfolio(request: Request, response: Response, db: Db) -> VisitorPortfolio:
    target = getattr(request.state, "visitor_portfolio_id", None)
    if not isinstance(target, UUID):
        raise HTTPException(404, "Portfolio not shared.")
    response.headers["Cache-Control"] = "private, no-store"
    return project_holdings(queries.overview(db, target))
