"""Review the two frozen owner-cash-flow workbooks and import both revisions atomically."""

import argparse
import hashlib
import json
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path
from uuid import UUID
from zipfile import ZipFile

from portfolio_api.company_agent_context import company_agent_context
from portfolio_api.database import create_database_engine
from portfolio_api.domain import queries, schemas, services
from portfolio_api.domain.models import FinancialModel, Listing
from portfolio_api.financial_model_archetypes import calculate_owner_cash_flow
from portfolio_api.financial_models import MarketPriceInput
from portfolio_api.settings import Settings
from sqlalchemy import select
from sqlalchemy.orm import Session

SOURCE_HASHES = {
    "W-DLO.basis.json": "d6f7fa433417967d4e27fdd279c46c2e2a4ee1ef1baecae3083bac11b5c10d8f",
    "W-RDDT.basis.json": "4a040c8499c94c508f157e268d54ed32eba3e9134befaaf0b2a042154de073c9",
    "published-corrected.json": "7f104fc0fb0c0662e5eb983ea978693904fc6497aa38f1aaa15917a24eb90d26",
}
TOLERANCE = Decimal("1e-7")
PRECISION = Decimal("1e-18")


def read_capture(archive, name):
    data = archive.read(name)
    if hashlib.sha256(data).hexdigest() != SOURCE_HASHES[name]:
        raise ValueError(f"Changed workbook capture: {name}")
    return json.loads(data, parse_float=Decimal, parse_int=Decimal)


def checked(actual, expected, label):
    if actual is None or abs(actual - Decimal(expected)) > TOLERANCE:
        raise ValueError(f"Workbook parity failed for {label}")


def review(archive, key, publication):
    filename = key + ".basis.json"
    cells = {}
    for grid in read_capture(archive, filename):
        for row, line in enumerate(grid["rowData"], int(grid.get("startRow", 0)) + 1):
            for col, cell in enumerate(
                line.get("values", []), int(grid.get("startColumn", 0)) + 1
            ):
                value = cell.get("effectiveValue", {}).get("numberValue")
                if value is not None:
                    cells[row, col] = value
    if key == "W-DLO":
        base_rev, base_shares, net_cash, price = [cells[r, 2] for r in (6, 8, 14, 7)]
        revenue_row, cash_row, step, prob_row, flow_row, flow_col = 47, 51, 6, 67, 38, 2
    else:
        base_rev, base_shares, net_cash, price = [cells[r, 2] for r in (6, 8, 9, 5)]
        revenue_row, cash_row, step, prob_row, flow_row, flow_col = (
            28,
            37,
            14,
            17,
            167,
            3,
        )
    cases = []
    for i, case in enumerate(("BEAR", "BASE", "BULL")):
        last = base_rev
        years = []
        for y in range(10):
            revenue = cells[revenue_row + i * step, y + 2]
            cash = cells[cash_row + i * step, y + 2]
            years.append(
                {
                    "forecast_year": y + 1,
                    "revenue_growth": (revenue / last - 1).quantize(PRECISION),
                    "owner_cash_flow_margin": (cash / revenue).quantize(PRECISION),
                    "diluted_shares": cells[cash_row + i * step + 1, y + 2].quantize(
                        PRECISION
                    ),
                }
            )
            last = revenue
        cases.append(
            {
                "scenario": case,
                "probability": cells[prob_row, i + 2],
                "required_return": cells[prob_row + 1, i + 2],
                "terminal_growth": cells[prob_row + 2, i + 2],
                "rationale": f"{key} {case} forecast. Revenue, owner cash and shares use workbook rows "
                f"{revenue_row + i * step}, {cash_row + i * step} and {cash_row + i * step + 1}.",
                "years": years,
            }
        )
    inputs = schemas.OwnerCashFlowInput.model_validate(
        {
            "base": {
                "base_revenue": base_rev,
                "diluted_shares": base_shares,
                "net_cash": net_cash,
            },
            "scenarios": cases,
        }
    )
    calculation = calculate_owner_cash_flow(
        inputs,
        model_currency="USD",
        market_price=MarketPriceInput(None, price, "USD", None, "FRESH"),
    )
    outputs = publication["outputs"]
    for field in (
        "bear_fv",
        "base_fv",
        "bull_fv",
        "weighted_fv",
        "weighted_upside",
        "expected_cash_flow_irr",
        "expected_excess",
        "hurdle",
        "bear_probability",
        "base_probability",
        "bull_probability",
    ):
        checked(getattr(calculation, field), outputs[field], field)
    stream = [Decimal(0)] * 10
    for i, scenario in enumerate(calculation.scenarios):
        for j, projection in enumerate(scenario.projections):
            shares = cells[cash_row + i * step + 1, j + 2]
            checked(projection.revenue, cells[revenue_row + i * step, j + 2], "revenue")
            checked(
                projection.owner_cash_flow,
                cells[cash_row + i * step, j + 2],
                "owner cash flow",
            )
            checked(
                projection.owner_cash_flow_per_share,
                cells[cash_row + i * step, j + 2] / shares,
                "annual flow per share",
            )
            stream[j] += scenario.probability * projection.owner_cash_flow_per_share
        stream[-1] += scenario.probability * (
            scenario.terminal_value_per_share + net_cash / shares
        )
    for j, flow in enumerate(stream):
        checked(flow, cells[flow_row, flow_col + j], f"year {j + 1} return stream")
    revision = schemas.OwnerCashFlowRevisionCreate(
        **inputs.model_dump(),
        base_revision_id=None,
        source_revision_id=f"{key}-{SOURCE_HASHES[filename]}",
        actor="IMPORT",
        effective_at=datetime(2026, 11, 28, 22, 50, tzinfo=UTC),
        source=publication["source"],
        rationale="Reconciled workbook cash flows and annual diluted shares; terminal shares determine fair value per share.",
    )
    return schemas.OwnerCashFlowModelCreate(
        model_name=key + " owner cash flow",
        valuation_listing_id=UUID(publication["listing_id"]),
        model_currency="USD",
        source_model_key=key,
        initial_revision=revision,
    )


def stage(session, publication, request):
    company = UUID(publication["company_id"])
    services.company(session, company, lock=True)
    listing = session.get(Listing, request.valuation_listing_id)
    if listing is None or (listing.ticker, listing.currency) != (
        publication["ticker"],
        request.model_currency,
    ):
        raise ValueError("Listing differs from the source publication")
    existing = session.scalar(
        select(FinancialModel).where(
            FinancialModel.company_id == company,
            FinancialModel.valuation_listing_id == listing.id,
            FinancialModel.model_type == "OWNER_CASH_FLOW_10Y",
        )
    )
    model = existing or services.create_owner_cash_flow_model(session, company, request)
    read = queries.extended_financial_model(session, model.id)
    revision = read.current_revision
    expected = request.initial_revision
    if (
        model.source_model_key != request.source_model_key
        or revision.source_revision_id != expected.source_revision_id
        or revision.base != expected.base
        or sorted(revision.scenarios, key=lambda c: c.scenario)
        != sorted(expected.scenarios, key=lambda c: c.scenario)
    ):
        raise ValueError("Existing revision differs from reviewed workbook")
    outputs = revision.outputs
    for field in ("bear_fv", "base_fv", "bull_fv", "weighted_fv"):
        checked(getattr(outputs, field), publication["outputs"][field], field)
    if outputs.expected_cash_flow_irr is None:
        raise ValueError(
            "A fresh exact-listing price is required to publish a reviewable return"
        )
    recalculated = calculate_owner_cash_flow(
        expected,
        model_currency=request.model_currency,
        market_price=MarketPriceInput(
            outputs.price_observation_id,
            outputs.current_price,
            request.model_currency,
            outputs.price_effective_at,
            "FRESH",
        ),
    )
    checked(
        outputs.expected_cash_flow_irr,
        recalculated.expected_cash_flow_irr,
        "stored IRR",
    )
    context = company_agent_context(session, company)
    matching = [item for item in context.native_models if item.model_id == read.id]
    if (
        len(matching) != 1
        or matching[0].accepted_revision.id != revision.id
        or matching[0].accepted_revision.outputs != outputs
    ):
        raise ValueError(
            "Analyst context did not return the verified revision and outputs"
        )
    return read


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument(
        "--database",
        action="store_true",
        help="Rehearse both revisions on the configured target",
    )
    parser.add_argument("--apply", action="store_true", help="Commit both revisions")
    args = parser.parse_args()
    if args.apply and not args.database:
        parser.error("--apply requires --database")
    with ZipFile(args.archive) as archive:
        published = read_capture(archive, "published-corrected.json")
        requests = [
            (published[k], review(archive, k, published[k]))
            for k in ("W-DLO", "W-RDDT")
        ]
    if args.database:
        engine = create_database_engine(
            Settings(),
            write_operation="owner_share_path_import",
            write_operation_kind="import",
        )
        if engine is None:
            parser.error("Configure the database target")
        with Session(engine) as session:
            for publication, request in requests:
                read = stage(session, publication, request)
                print(
                    request.source_model_key,
                    read.current_revision_id,
                    read.current_revision.outputs.price_status,
                )
            if args.apply:
                session.commit()
    else:
        print("Both source models passed workbook parity.")


if __name__ == "__main__":
    main()
