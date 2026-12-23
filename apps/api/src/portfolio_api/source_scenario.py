"""Source-aligned native scenario calculations; coordinates identify frozen assumptions."""

from collections.abc import Callable
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from portfolio_api.financial_model_archetypes import ArchetypeCalculation, _market_state
from portfolio_api.financial_models import MarketPriceInput, _irr

type ReadCell = Callable[[str], Decimal]
type Scenario = tuple[Decimal, list[Decimal], Decimal]
D = Decimal
CASES = ("bear", "base", "bull")
MODEL_TYPE = "SOURCE_SCENARIO_V1"
PROFILES = {
    "P-AMD": ("Enterprise DCF with separate entry shares", "UFCF_ENTERPRISE_HMODEL_IRR"),
    "P-SPGI": ("RemainCo and Capital IQ Pro sum of the parts", "UFCF_ENTERPRISE_IRR"),
    "P-MELI": ("Credit-capital owner cash flow", "OWNER_CASH_FLOW_EQUITY_IRR"),
    "W-TSM": ("Ordinary-share owner cash flow per USD ADR", "OWNER_CASH_FLOW_EQUITY_IRR"),
    "P-MORN": ("Reviewed valuation scenarios", "REVIEWED_EQUITY_RETURN"),
}


class SourceScenarioInput(BaseModel):
    profile: Literal["P-AMD", "P-SPGI", "P-MELI", "W-TSM", "P-MORN"]
    cells: dict[str, Decimal]
    component_cells: dict[str, Decimal]
    ordinary_per_receipt: Decimal = Field(gt=0)
    source_currency_per_usd: Decimal = Field(gt=0)
    conversion_source: str | None = None
    conversion_date: str | None = None


def source_coordinates(inputs: SourceScenarioInput) -> dict[tuple[str, int, str], str]:
    """Expose named inputs read directly by the reviewed source-scenario calculators."""
    values: dict[tuple[str, int, str], str] = {}
    for i, scenario in enumerate(("BEAR", "BASE", "BULL")):
        column = "BCD"[i]
        coordinates = {(0, "probability"): f"BA{7 + i}"}
        if inputs.profile in ("P-AMD", "P-SPGI"):
            field = "remainco_terminal_growth" if inputs.profile == "P-SPGI" else "terminal_growth"
            coordinates[0, field] = column + "205"
            for year, col in enumerate(("EFGHI", "JKLMN", "OPQRS")[i], 1):
                for row, field in enumerate(
                    (
                        "revenue_growth",
                        "ebit_margin",
                        "da_to_revenue",
                        "capex_to_revenue",
                        "nwc_to_revenue",
                        "tax_rate",
                        "discount_rate",
                    ),
                    16,
                ):
                    key = f"remainco_{field}" if inputs.profile == "P-SPGI" else field
                    coordinates[year, key] = col + str(row)
                if inputs.profile == "P-SPGI":
                    coordinates[year, "ciq_revenue_growth"] = column + str(29 + year)
                    coordinates[year, "ciq_ebit_margin"] = column + str(34 + year)
        elif inputs.profile == "P-MELI":
            first = 332 + 30 * i
            coordinates[0, "terminal_growth"] = column + "205"
            for year, col in enumerate("BCDEFGHIJK", 1):
                coordinates[year, "revenue_growth"] = col + str(first)
                coordinates[year, "ebit_margin"] = col + str(first + 2)
                coordinates[year, "capex_to_revenue"] = col + str(first + 8)
                coordinates[year, "loan_capital"] = col + str(first + 14)
                coordinates[year, "loan_growth"] = col + str(first + 12)
        elif inputs.profile == "W-TSM":
            coordinates[0, "terminal_growth"] = "CDE"[i] + "91"
            for year, col in enumerate("BCDEFGHIJK", 1):
                coordinates[year, "revenue_growth"] = col + str(32 + i)
                coordinates[year, "ebit_margin"] = col + str(35 + i)
                coordinates[year, "capex_to_revenue"] = col + str(39 + i)
        for (year, field), cell in coordinates.items():
            cells = inputs.component_cells if field.startswith("ciq_") else inputs.cells
            if cell in cells:
                values[scenario, year, field] = cell
    return values


def pv(flows: list[Decimal], terminal: Decimal, rate: Decimal) -> Decimal:
    return sum(cf / (1 + rate) ** y for y, cf in enumerate(flows, 1)) + terminal / (
        1 + rate
    ) ** len(flows)


def enterprise(s: ReadCell, ciq: ReadCell | None, index: int) -> Scenario:
    col = "BCD"[index]
    rate, growth, end = [s(col + str(r)) for r in (204, 205, 210)]
    revenue = s("B17")
    working = revenue * s("B22")
    flows = []
    for c in ("EFGHI", "JKLMN", "OPQRS")[index]:
        revenue *= 1 + s(c + "16")
        next_working = revenue * s(c + "20")
        margin = s(c + "17") * (1 - s(c + "21")) + s(c + "18") - s(c + "19")
        flows.append(revenue * margin - (next_working - working))
        working = next_working
    for row in range(206, 211):
        flows.append(flows[-1] * (1 + s(col + str(row))))
    gordon = flows[-1] * (1 + growth) / (rate - growth)
    terminal = gordon + flows[-1] * D("2.5") * (end - growth) / (rate - growth)
    value = (pv(flows, terminal, rate) + s("B23")) / s("B24") / s("B16")
    for year, c in enumerate("EFGHI", 1):
        annual_rate = s(chr(ord(c) + index * 5) + "22")
        value += (
            flows[year - 1]
            * ((1 + annual_rate) ** -year - (1 + rate) ** -year)
            / s("B24")
            / s("B16")
        )
    if ciq:
        revenue = ciq("B21")
        cf = []
        for year in range(5):
            revenue *= 1 + ciq(col + str(30 + year))
            margin = ciq(col + str(35 + year)) * (1 - ciq("B23")) + ciq("B24") - ciq("B25")
            cf.append(revenue * margin)
        start_growth = cf[-1] / cf[-2] - 1
        for step in range(1, 6):
            fade_growth = start_growth + (ciq(col + "42") - start_growth) * step / 5
            cf.append(cf[-1] * (1 + fade_growth))
        r, g, e = [ciq(col + str(y)) for y in (40, 41, 42)]
        tv = cf[-1] * (1 + g + D("2.5") * (e - g)) / (r - g)
        value += (pv(cf, tv, r) + ciq("B8") - ciq("B9")) * ciq("B7") / ciq("B6")
        flows = [x + y for x, y in zip(flows, cf, strict=True)]
        flows[0] -= ciq("B9")
        flows[-1] += terminal + tv
        cost = s("B4") * s("B24") * s("B16") - s("B243")
    else:
        flows[-1] += gordon
        cost = s("B4") * s("B25") * s("B16") - s("B23")
    return value, [-cost, *flows], rate


def credit(s: ReadCell, index: int) -> Scenario:
    col = "BCD"[index]
    rate, g = s(col + "204"), s(col + "205")
    first = 332 + 30 * index
    revenue, loans = s("B17"), s("B430")
    working = revenue * s("B432")
    flows = []
    for c in "BCDEFGHIJK":

        def metric(offset: int, c: str = c) -> Decimal:
            return s(c + str(first + offset))

        revenue *= 1 + metric(0)
        new_working = revenue * metric(10)
        new_loans = loans * (1 + metric(12))
        cash = revenue * (metric(2) * (1 - metric(4)) + metric(6) - metric(8))
        cash -= new_working - working + (new_loans - loans) * metric(14)
        flows.append(cash / s("B24"))
        working, loans = new_working, new_loans
    premium = s("B431") * max(D(0), flows[-1] / flows[-2] - 1 - g)
    terminal = flows[-1] * (1 + g + premium) / (rate - g)
    value = pv(flows, terminal, rate) + s("B433") / s("B24")
    flows[-1] += terminal
    return value, [-s("B4"), *flows], rate


def semiconductor(s: ReadCell, index: int) -> Scenario:
    rate = s("BCD"[index] + "85")
    growth = s("CDE"[index] + "91")
    revenue = s("B" + str((47, 58, 70)[index])) / (1 + s("B" + str(32 + index)))
    flows = []
    for c in "BCDEFGHIJK":
        prior = revenue
        revenue *= 1 + s(c + str(32 + index))
        cash = revenue * (
            s(c + str(35 + index)) * (1 - s(c + "43")) + s(c + "38") - s(c + str(39 + index))
        )
        cash -= (revenue - prior) * s(c + "42")
        flows.append(cash / s("B16"))
    terminal = flows[-1] * (1 + growth) / (rate - growth)
    net_cash = s("B15") / s("B16")
    value = pv(flows, terminal, rate) + net_cash
    flows[-1] += terminal + net_cash
    # The valuation summary records its own reference quote through its published upside.
    reference = s("E83") / (1 + s("E84"))
    return value, [-reference, *flows], rate


def source_calculation(
    key: str, s: ReadCell, ciq: ReadCell | None = None
) -> tuple[dict[str, Decimal], list[Decimal], list[Scenario]]:
    results: list[Scenario] = []
    for i in range(3):
        if key == "P-MORN":
            result: Scenario = s("BCD"[i] + "285"), [], s("AB212")
        elif key == "P-MELI":
            result = credit(s, i)
        elif key == "W-TSM":
            result = semiconductor(s, i)
        else:
            result = enterprise(s, ciq, i)
        results.append(result)
    probs = [s("BA" + str(i)) for i in (7, 8, 9)]
    if min(probs) < 0 or max(probs) > 1 or abs(sum(probs, D(0)) - 1) > D("1e-14"):
        raise ValueError("Scenario probabilities must sum to one")
    weighted = sum((p * row[0] for p, row in zip(probs, results, strict=True)), D(0))
    hurdle = sum((p * row[2] for p, row in zip(probs, results, strict=True)), D(0))
    streams = zip(*(row[1] for row in results), strict=True)
    irr = (
        s("AA212")
        if key == "P-MORN"
        else _irr([sum(p * f for p, f in zip(probs, year, strict=True)) for year in streams])
    )
    if irr is None:
        raise ValueError("Source return stream has no conventional root")
    outputs = {case + "_fv": r[0] for case, r in zip(CASES, results, strict=True)}
    outputs.update(
        weighted_fv=weighted,
        expected_cash_flow_irr=irr,
        hurdle=hurdle,
        expected_excess=irr - hurdle,
    )
    return outputs, probs, results


def calculate_source_scenario(
    inputs: SourceScenarioInput, *, model_currency: str, market_price: MarketPriceInput
) -> ArchetypeCalculation:
    s = inputs.cells.__getitem__
    outputs, probs, results = source_calculation(
        inputs.profile, s, inputs.component_cells.__getitem__ if inputs.component_cells else None
    )
    factor = inputs.ordinary_per_receipt / inputs.source_currency_per_usd
    state, reason, usable = _market_state(model_currency, market_price)
    values = {field: val * factor for field, val in outputs.items() if field.endswith("_fv")}
    quote = market_price.price
    irr = upside = None
    irr_reason = reason
    if usable and quote is not None:
        upside = values["weighted_fv"] / quote - 1
        if inputs.profile == "P-MORN":
            irr_reason = (
                "Reviewed September 2, 2026. The source publishes a fixed return "
                "without a repricing cash-flow stream."
            )
        else:
            if inputs.profile in ("P-AMD", "P-SPGI"):
                shares = s("B25") if inputs.profile == "P-AMD" else s("B24")
                cash = s("B23") if inputs.profile == "P-AMD" else s("B243")
                entry = quote * shares * s("B16") - cash
            else:
                entry = quote / factor
            flows = [
                sum((p * row[1][y] for p, row in zip(probs, results, strict=True)), D(0))
                for y in range(1, 11)
            ]
            irr = _irr([-entry, *flows]) if entry > 0 else None
            if irr is None:
                irr_reason = "No conventional return root at the listing quote."
    return ArchetypeCalculation(
        scenarios=(),
        **values,
        **{c + "_probability": p for c, p in zip(CASES, probs, strict=True)},
        weighted_upside=upside,
        expected_cash_flow_irr=irr,
        hurdle=outputs["hurdle"],
        expected_excess=irr - outputs["hurdle"] if irr is not None else None,
        status="COMPLETE" if irr is not None else "PARTIAL",
        price_status=state,
        price_unavailable_reason=reason,
        irr_unavailable_reason=irr_reason,
        current_price=quote,
        price_effective_at=market_price.effective_at,
        price_observation_id=market_price.observation_id,
    )
