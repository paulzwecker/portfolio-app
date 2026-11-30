"""Numeric inputs available for explicit narrative links, keyed by accepted scenario and year."""

from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.domain import models as m
from portfolio_api.source_scenario import SourceScenarioInput

type Coordinates = tuple[str, int, str]
type Values = dict[Coordinates, Decimal]


def _collect(
    values: Values, scenario: str, year: int, record: object, fields: tuple[str, ...]
) -> None:
    for field in fields:
        value = getattr(record, field)
        if isinstance(value, Decimal):
            values[scenario, year, field] = value


def _source_values(inputs: SourceScenarioInput) -> Values:
    """Expose named inputs read directly by the reviewed source-scenario calculators."""
    values: Values = {}
    for i, scenario in enumerate(("BEAR", "BASE", "BULL")):
        column = "BCD"[i]
        cells = inputs.cells
        coordinates = {(0, "probability"): f"BA{7 + i}"}
        if inputs.profile in ("P-AMD", "P-SPGI"):
            terminal = "remainco_terminal_growth" if inputs.profile == "P-SPGI" else "terminal_growth"
            coordinates[0, terminal] = column + "205"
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
        elif inputs.profile == "P-MELI":
            first = 332 + 30 * i
            coordinates[0, "terminal_growth"] = column + "205"
            for year, col in enumerate("BCDEFGHIJK", 1):
                coordinates[year, "revenue_growth"] = col + str(first)
                coordinates[year, "loan_growth"] = col + str(first + 12)
        elif inputs.profile == "W-TSM":
            coordinates[0, "terminal_growth"] = "CDE"[i] + "91"
            for year, col in enumerate("BCDEFGHIJK", 1):
                coordinates[year, "revenue_growth"] = col + str(32 + i)
                coordinates[year, "ebit_margin"] = col + str(35 + i)
        for (year, field), cell in coordinates.items():
            if cell in cells:
                values[scenario, year, field] = cells[cell]
    return values


def revision_inputs(session: Session, model_type: str, revision_id: UUID) -> Values:
    values: Values = {}
    if model_type == "UFCF_DCF_10Y_FADE":
        dc = m.DcfScenarioAssumptions
        for dcf in session.scalars(select(dc).where(dc.revision_id == revision_id)):
            _collect(
                values,
                dcf.scenario,
                0,
                dcf,
                ("probability", "terminal_growth", "year10_ufcf_growth"),
            )
        for case, year in session.execute(
            select(dc.scenario, m.DcfYearAssumption)
            .join_from(dc, m.DcfYearAssumption)
            .where(dc.revision_id == revision_id)
        ):
            _collect(
                values,
                case,
                year.forecast_year,
                year,
                (
                    "revenue_growth",
                    "ebit_margin",
                    "tax_rate",
                    "da_to_revenue",
                    "capex_to_revenue",
                    "nwc_to_revenue",
                    "discount_rate",
                ),
            )
        for case, tail in session.execute(
            select(dc.scenario, m.DcfTailGrowthAssumption)
            .join_from(dc, m.DcfTailGrowthAssumption)
            .where(dc.revision_id == revision_id)
        ):
            _collect(values, case, tail.forecast_year, tail, ("ufcf_growth",))
    elif model_type == "OWNER_CASH_FLOW_10Y":
        oc = m.OwnerCashFlowScenarioAssumptions
        for owner in session.scalars(select(oc).where(oc.revision_id == revision_id)):
            _collect(
                values,
                owner.scenario,
                0,
                owner,
                ("probability", "required_return", "terminal_growth"),
            )
        for case, annual in session.execute(
            select(oc.scenario, m.OwnerCashFlowYearAssumption)
            .join_from(
                oc,
                m.OwnerCashFlowYearAssumption,
                oc.id == m.OwnerCashFlowYearAssumption.scenario_id,
            )
            .where(
                oc.revision_id == revision_id,
                m.OwnerCashFlowYearAssumption.revision_id == revision_id,
            )
        ):
            _collect(
                values,
                case,
                annual.forecast_year,
                annual,
                ("revenue_growth", "owner_cash_flow_margin", "diluted_shares"),
            )
    elif model_type == "RESIDUAL_INCOME_10Y_FADE":
        ri = m.ResidualIncomeScenarioAssumptions
        for residual in session.scalars(select(ri).where(ri.revision_id == revision_id)):
            _collect(
                values,
                residual.scenario,
                0,
                residual,
                ("probability", "starting_roe", "cost_of_equity", "terminal_growth", "mature_roe"),
            )
    elif model_type == "SOURCE_SCENARIO_V1":
        stored = session.get(m.SourceScenarioAssumptions, revision_id)
        if stored:
            values = _source_values(SourceScenarioInput.model_validate(stored.inputs))
    return values
