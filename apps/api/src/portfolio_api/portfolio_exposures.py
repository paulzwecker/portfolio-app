"""Attribute current base-currency position values using reviewed public disclosures."""

from collections import defaultdict
from decimal import Decimal
from functools import cache
from pathlib import Path
from typing import Annotated, Self

from pydantic import Field, TypeAdapter, model_validator

from portfolio_api.domain import schemas as s

ONE = Decimal(1)
UNALLOCATED = "Country unallocated"
UNCLASSIFIED = "Unclassified"


class IssuerSource(s.Contract):
    source_url: str = Field(alias="sourceUrl", pattern=r"^https://")
    source_label: s.Name = Field(alias="sourceLabel")
    basis: str = Field(min_length=1)


class Geography(IssuerSource):
    period: s.Name
    shares: dict[s.Name, Annotated[Decimal, Field(gt=0, le=1)]]

    @model_validator(mode="after")
    def reconcile(self) -> Self:
        if sum(self.shares.values()) > ONE or UNALLOCATED in self.shares:
            raise ValueError("Country allocations must reconcile to one issuer's revenue.")
        return self


class Technology(IssuerSource):
    category: s.Name


@cache
def profiles() -> tuple[dict[str, Geography], dict[str, Technology]]:
    root = Path(__file__).parent
    return (
        TypeAdapter(dict[str, Geography]).validate_json(
            (root / "exposure_geographies.json").read_bytes()
        ),
        TypeAdapter(dict[str, Technology]).validate_json(
            (root / "exposure_technologies.json").read_bytes()
        ),
    )


class Allocation:
    def __init__(self) -> None:
        self.values: dict[str, Decimal] = defaultdict(Decimal)
        self.holdings: dict[str, list[s.ExposureContributor]] = defaultdict(list)

    def add(
        self,
        label: str,
        share: Decimal,
        position_value: Decimal,
        denominator: Decimal,
        name: str,
        ticker: str,
        source: IssuerSource | None,
        fallback: str,
    ) -> None:
        attributed = position_value * share
        if attributed <= 0:
            return
        self.values[label] += attributed
        self.holdings[label].append(
            s.ExposureContributor(
                name=name,
                ticker=ticker,
                weight=float(attributed / denominator),
                holding_share=float(share) if isinstance(source, Geography) else None,
                period=source.period if isinstance(source, Geography) else None,
                source_url=source.source_url if source else None,
                source_label=source.source_label if source else None,
                basis=source.basis if source else fallback,
            )
        )

    def breakdown(self, total: Decimal, missing: int, residual: str) -> s.ExposureBreakdown:
        return s.ExposureBreakdown(
            total_value=float(total),
            unvalued_count=missing,
            coverage=float((total - self.values.get(residual, 0)) / total) if total else 0,
            slices=[
                s.ExposureSlice(
                    label=label,
                    unknown=label == residual,
                    weight=float(value / total),
                    value=float(value),
                    contributors=sorted(
                        self.holdings[label], key=lambda c: (-c.weight, c.name, c.ticker)
                    ),
                )
                for label, value in sorted(self.values.items(), key=lambda row: (-row[1], row[0]))
            ],
        )


def portfolio_exposures(overview: s.PortfolioOverview) -> s.PortfolioExposures:
    geographies, technologies = profiles()
    country = Allocation()
    technology = Allocation()
    missing = 0
    valued: list[tuple[str, s.HoldingContext, Decimal, bool]] = []
    positions = [
        (company.company.name, holding, True)
        for company in overview.companies
        for holding in company.positions
    ] + [(p.security_name, p, False) for p in overview.standalone_positions]
    for name, position, has_company in positions:
        if position.quantity is not None and position.quantity <= 0:
            continue
        value = position.base_market_value
        if position.quantity is None or value is None or position.valuation_status != "VALUED":
            missing += 1
        elif value > 0:
            valued.append((name, position, value, has_company))
    total = sum((value for _, _, value, _ in valued), Decimal(0))
    for name, position, value, has_company in valued:
        key = f"{position.venue}:{position.ticker}"
        geo = geographies.get(key) if has_company else None
        tech = technologies.get(key) if has_company else None
        fallback = (
            "This listing has no reviewed issuer profile."
            if has_company
            else "No reviewed look-through is available for this security."
        )
        shares = geo.shares if geo else {}
        for label, share in {**shares, UNALLOCATED: ONE - sum(shares.values())}.items():
            country.add(label, share, value, total, name, position.ticker, geo, fallback)
        technology.add(
            tech.category if tech else UNCLASSIFIED,
            ONE,
            value,
            total,
            name,
            position.ticker,
            tech,
            fallback,
        )
    return s.PortfolioExposures(
        country=country.breakdown(total, missing, UNALLOCATED),
        technology=technology.breakdown(total, missing, UNCLASSIFIED),
    )
