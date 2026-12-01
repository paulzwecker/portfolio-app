from datetime import UTC, datetime
from decimal import Decimal
from uuid import uuid4

import pytest

from portfolio_api.domain import schemas as s
from portfolio_api.portfolio_exposures import Geography, Technology, portfolio_exposures, profiles


def position(ticker: str, venue: str, value: str | None, quantity: str = "1") -> s.HoldingContext:
    return s.HoldingContext(
        listing_id=uuid4(),
        security_id=uuid4(),
        currency="EUR",
        latest_price=None,
        price_date=None,
        price_observed_at=None,
        price_currency=None,
        fx_rate=None,
        fx_effective_at=None,
        native_market_value=None,
        ticker=ticker,
        venue=venue,
        security_name=ticker,
        quantity=Decimal(quantity),
        base_market_value=Decimal(value) if value is not None else None,
        valuation_status="VALUED" if value is not None else "FX_UNAVAILABLE",
    )


def company(name: str, *rows: s.HoldingContext) -> s.CompanyPortfolioContext:
    return s.CompanyPortfolioContext(
        company=s.CompanyRead(
            id=uuid4(),
            name=name,
            created_at=datetime.now(UTC),
            is_demo=True,
            lifecycle=None,
            lifecycle_event_id=None,
        ),
        positions=list(rows),
        target_weight=None,
        current_market_value=None,
        current_market_currency=None,
        current_weight=None,
        allocation_gap=None,
    )


def fixture_overview(
    companies: list[s.CompanyPortfolioContext], standalone_positions: list[s.HoldingContext]
) -> s.PortfolioOverview:
    return s.PortfolioOverview(
        portfolio=s.PortfolioRead(
            id=uuid4(),
            name="Test portfolio",
            created_at=datetime.now(UTC),
            base_currency="EUR",
            is_demo=True,
        ),
        snapshot=None,
        target_revision=None,
        valuation_currency="EUR",
        valuation_gaps=[],
        base_market_value=None,
        companies=companies,
        standalone_positions=standalone_positions,
        cash_valuations=[
            s.CashValuation(
                currency="EUR",
                balance=Decimal(100),
                base_market_value=Decimal(100),
                fx_rate=None,
                fx_effective_at=None,
                valuation_status="VALUED",
            )
        ],
    )


def test_lookthrough_uses_base_market_values_and_preserves_every_residual(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = dict(
        sourceUrl="https://issuer.example/report",
        sourceLabel="Annual report",
        basis="Customer location",
    )
    geo = Geography.model_validate(
        {**source, "period": "2025-12-31", "shares": {"United States": "0.29"}}
    )
    tech = Technology.model_validate({**source, "category": "Payments"})
    monkeypatch.setattr(
        "portfolio_api.portfolio_exposures.profiles", lambda: ({"NYSE:MA": geo}, {"NYSE:MA": tech})
    )
    overview = fixture_overview(
        companies=[
            company("Mastercard", position("MA", "NYSE", "80")),
            company("Different issuer", position("MA", "OTHER", "10")),
            company("Awaiting FX", position("AMD", "NASDAQ", None)),
            company("Exited", position("CPRT", "NASDAQ", None, "0")),
            company("Target only"),
        ],
        standalone_positions=[position("ETF", "XETRA", "10")],
    )
    result = portfolio_exposures(overview)
    known, unknown = sorted(result.country.slices, key=lambda row: row.unknown)
    assert known.label == "United States"
    assert known.value == 23.2
    assert known.weight == pytest.approx(0.232)
    assert known.contributors[0].holding_share == 0.29
    assert known.contributors[0].source_url and known.contributors[0].period
    assert unknown.label == "Country unallocated"
    assert unknown.weight == pytest.approx(0.768)
    assert sorted(c.weight for c in unknown.contributors) == pytest.approx([0.1, 0.1, 0.568])
    assert result.country.coverage == known.weight
    assert result.technology.coverage == 0.8
    assert result.technology.slices[0].label == "Payments"
    for chart in (result.country, result.technology):
        assert chart.unvalued_count == 1
        assert chart.total_value == 100
        assert sum(row.weight for row in chart.slices) == pytest.approx(1.0)
        assert all(
            sum(c.weight for c in row.contributors) == pytest.approx(row.weight)
            for row in chart.slices
        )


def test_empty_and_region_only_disclosures() -> None:
    overview = fixture_overview(
        companies=[company("Celsius", position("CELH", "NASDAQ", None))], standalone_positions=[]
    )
    missing = portfolio_exposures(overview).country
    assert missing.total_value == 0 and missing.slices == [] and missing.unvalued_count == 1
    overview.companies[0].positions = [position("CELH", "NASDAQ", "23")]
    residual = portfolio_exposures(overview).country
    assert residual.coverage == 0 and residual.slices[0].unknown
    assert residual.slices[0].contributors[0].source_url


def test_catalogs_supply_sources_and_valid_shares() -> None:
    countries, technologies = profiles()
    assert countries and technologies
    for listing, record in countries.items():
        assert ":" in listing and record.period and record.basis and record.source_url
        assert sum(record.shares.values()) <= 1
    for listing, tech in technologies.items():
        assert ":" in listing and tech.category and tech.basis and tech.source_url
    with pytest.raises(ValueError, match="reconcile"):
        Geography.model_validate(
            dict(
                sourceUrl="https://example.com/report",
                sourceLabel="Annual report",
                basis="Sales",
                period="FY2025",
                shares={"US": "0.8", "UK": "0.3"},
            )
        )
