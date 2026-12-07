"""Reproduce the Microsoft capex sensitivity with Portfolio's native methodology.

From the portfolio-app root, with the locked apps/api Python environment installed:
    export PYTHONPATH=apps/api/src
    apps/api/.venv/bin/python scripts/models/replay_microsoft_capex.py > replay.json

Reads public constants, imports the app calculator, prints its model inputs and outputs.
No database, credentials, market-data call or account is used.
"""

import json
from decimal import Decimal
from hashlib import sha256
from pathlib import Path

from portfolio_api import financial_models
from portfolio_api.domain.schemas import DcfCalculationInput
from portfolio_api.financial_models import MarketPriceInput, calculate_ufcf_dcf
from portfolio_api.return_semantics import UFCF_ENTERPRISE_IRR

D = Decimal
STATEMENTS = {
    "FY2025": {"revenue_usd_m": 281724, "cash_additions_to_ppe_usd_m": 64551},
    "FY2026": {"revenue_usd_m": 331839, "cash_additions_to_ppe_usd_m": 115948},
}
SHARES_M = 7453  # FY2026 weighted-average diluted shares, in millions
PRICE = D("250")  # round illustrative test price, not a quote
Q = D("0.000000000000000001")  # maximum precision accepted by native schema


def ratio(year):
    data = STATEMENTS[year]
    return (D(data["cash_additions_to_ppe_usd_m"]) / D(data["revenue_usd_m"])).quantize(Q)


def native_inputs(first_year_capex):
    base = {
        "base_revenue": STATEMENTS["FY2026"]["revenue_usd_m"],
        "base_ebit_margin": "0.45",
        "base_tax_rate": "0.20",
        "base_da_to_revenue": "0.12",
        "base_capex_to_revenue": ratio("FY2026"),
        "base_nwc_to_revenue": "0",
        "net_cash_debt": "0",
        "diluted_shares": SHARES_M,
    }
    scenarios = []
    for name, probability, growth, margin in (
        ("BEAR", "0.25", "0.08", "0.40"),
        ("BASE", "0.50", "0.10", "0.45"),
        ("BULL", "0.25", "0.12", "0.50"),
    ):
        scenarios.append(
            {
                "scenario": name,
                "rationale": "Illustrative operating case to isolate forecast Year 1 cash capex.",
                "probability": probability,
                "terminal_growth": "0.03",
                "year10_ufcf_growth": "0.03",
                "years": [
                    {
                        "forecast_year": y,
                        "revenue_growth": growth,
                        "ebit_margin": margin,
                        "tax_rate": "0.20",
                        "da_to_revenue": "0.12",
                        "nwc_to_revenue": "0",
                        "capex_to_revenue": first_year_capex if y == 1 else ratio("FY2025"),
                        "discount_rate": "0.10",
                    }
                    for y in range(1, 6)
                ],
            }
        )
    return DcfCalculationInput.model_validate({"base": base, "scenarios": scenarios})


def native_result(inputs, price):
    return calculate_ufcf_dcf(
        inputs,
        model_currency="USD",
        market_price=MarketPriceInput(None, price, "USD", None, "FRESH"),
        return_methodology_code=UFCF_ENTERPRISE_IRR,
    )


def maximum_entry(inputs):
    """Use whole-cent trial prices and the actual native enterprise IRR rule."""

    def trial(cents):
        price = D(cents) / 100
        result = native_result(inputs, price)
        assert result.expected_cash_flow_irr is not None
        return {
            "price_usd": price,
            "enterprise_irr": result.expected_cash_flow_irr,
            "meets_hurdle": result.expected_cash_flow_irr >= result.hurdle,
        }

    low, high = 100, 10000
    assert trial(low)["meets_hurdle"]
    while trial(high)["meets_hurdle"]:
        low, high = high, high * 2
    while low + 1 < high:
        middle = (low + high) // 2
        if trial(middle)["meets_hurdle"]:
            low = middle
        else:
            high = middle
    boundary, next_cent = trial(low), trial(high)
    assert boundary["meets_hurdle"] and not next_cent["meets_hurdle"]
    return {"last_qualifying_cent": boundary, "next_cent": next_cent}


def calculate(year):
    inputs = native_inputs(ratio(year))
    result = native_result(inputs, PRICE)
    base_case = next(row for row in result.scenarios if row.scenario == "BASE")
    y1 = base_case.projections[0]
    return {
        "input": inputs.model_dump(mode="json"),
        "output": {
            name: getattr(result, name)
            for name in (
                "bear_fv",
                "base_fv",
                "bull_fv",
                "weighted_fv",
                "current_price",
                "expected_cash_flow_irr",
                "hurdle",
                "expected_excess",
                "status",
            )
        },
        "fixed_10_percent_hurdle": maximum_entry(inputs),
        "base_forecast_year_1": {
            "revenue": y1.revenue,
            "capex": y1.capex,
            "unlevered_free_cash_flow": y1.unlevered_free_cash_flow,
        },
    }


if __name__ == "__main__":
    cases = {"prior_ratio": calculate("FY2025"), "revised_ratio": calculate("FY2026")}
    old_limit = cases["prior_ratio"]["fixed_10_percent_hurdle"]["last_qualifying_cent"]["price_usd"]
    new_limit = cases["revised_ratio"]["fixed_10_percent_hurdle"]["last_qualifying_cent"][
        "price_usd"
    ]
    print(
        json.dumps(
            {
                "title": "Microsoft annual cash capex: isolated forecast Year 1 sensitivity",
                "classification": (
                    "Reproducible retrospective using a hypothetical model. No accepted "
                    "revision, position, order or return is represented."
                ),
                "fiscal_year_end": "2026-06-30",
                "filing_date": "2026-07-29",
                "source": (
                    "https://www.sec.gov/Archives/edgar/data/789019/000119312526323660/msft-20260630.htm"
                ),
                "reported": STATEMENTS,
                "fy2026_weighted_average_diluted_shares_m": SHARES_M,
                "forecast": (
                    "FY2026 is the common base in both runs. Forecast Year 1 represents "
                    "FY2027. The only independent change is Year 1 capex/revenue in all three "
                    "scenarios. Later years use the prior reference path in both runs so the "
                    "sensitivity does not assume the capital-spending surge persists. Neither "
                    "run is a recorded point-in-time portfolio model."
                ),
                "assumptions": (
                    "Illustrative annual revenue growth 8/10/12%; EBIT margins 40/45/50%; "
                    "25/50/25% weights; tax 20%; D&A/revenue 12%; NWC and net cash/debt zero. "
                    "Fixed $250 test share price; all scenarios use 10% discount rates and 3% "
                    "terminal/Year 10 growth. The native method fades cash flow in years "
                    "6–10."
                ),
                "units": (
                    "Reported statements, model revenue, capex, and UFCF are USD millions; "
                    "diluted shares in millions. Fair values in USD/share. IRR, hurdle and "
                    "excess are decimal annual rates. Expected cash-flow IRR is an enterprise "
                    "UFCF return, not shareholder total return."
                ),
                "engine": "apps/api/src/portfolio_api/financial_models.py::calculate_ufcf_dcf",
                "engine_sha256": sha256(Path(financial_models.__file__).read_bytes()).hexdigest(),
                "return_methodology_code": UFCF_ENTERPRISE_IRR,
                "cases": cases,
                "changed_eligibility_at_fixed_rule": {
                    "rule": (
                        "Enterprise expected cash-flow IRR >= 10% at a whole-cent "
                        "hypothetical share price."
                    ),
                    "inclusive_low_usd": new_limit + D(".01"),
                    "inclusive_high_usd": old_limit,
                    "outcome": (
                        "Every hypothetical cent price in this interval clears the same 10% "
                        "hurdle with the older Year 1 capex and fails it with the revised "
                        "capex. The $250 test quote fails both."
                    ),
                },
            },
            default=str,
            indent=2,
        )
    )
