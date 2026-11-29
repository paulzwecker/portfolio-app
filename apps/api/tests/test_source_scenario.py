from decimal import Decimal

from portfolio_api.financial_models import MarketPriceInput
from portfolio_api.source_scenario import SourceScenarioInput, calculate_source_scenario


def test_reviewed_marks_reprice_upside_and_preserve_dated_return() -> None:
    inputs = SourceScenarioInput.model_validate(
        {
            "profile": "P-MORN",
            "ordinary_per_receipt": 1,
            "source_currency_per_usd": 1,
            "component_cells": {},
            "cells": {
                "B285": 10,
                "C285": 20,
                "D285": 30,
                "AA212": ".16",
                "AB212": ".09",
                "BA7": ".25",
                "BA8": ".5",
                "BA9": ".25",
            },
        }
    )
    for quote, upside in ((10, 1), (20, 0)):
        result = calculate_source_scenario(
            inputs,
            model_currency="USD",
            market_price=MarketPriceInput(None, Decimal(quote), "USD", None, "FRESH"),
        )
        assert result.weighted_fv == 20
        assert result.weighted_upside == upside
        assert result.expected_cash_flow_irr is None
        assert result.irr_unavailable_reason
        assert inputs.cells["AA212"] == Decimal(".16")
    stale = calculate_source_scenario(
        inputs,
        model_currency="USD",
        market_price=MarketPriceInput(None, Decimal(10), "USD", None, "STALE"),
    )
    assert stale.weighted_upside is None and stale.weighted_fv == 20
