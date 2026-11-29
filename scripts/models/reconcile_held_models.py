"""Reconcile the five remaining held-company workbooks on their published share bases."""

import argparse
import hashlib
import json
from decimal import Decimal
from pathlib import Path

from portfolio_api.source_scenario import source_calculation

D = Decimal


CAPTURE_HASHES = {
    "P-AMD-tail.json": "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
    "P-AMD.json": "17d4256a382a3be9c4dbb227609bdf5c26ceecdf49c9138e134d4f8c13a19a44",
    "P-MELI-tail.json": "1e4a82c0cc55b49e188cab9666fa857a3d3bba54743639317fc1522393ac173e",
    "P-MELI.json": "475e2b7c79a76f779dea27e55efe7b9d9bfc34aac6c50eb9a58af25bb1d6d286",
    "P-MORN-tail.json": "afd6679e915e1696d6df2df213eb5d2c0d268cbadb7715b7648820863912739c",
    "P-MORN.json": "4ef4c73c75bae0e2ecb0217aafd9cf04e391035a62993bbb4bb8bf50a86e7686",
    "P-SPGI-CIQ.json": "3a57685dd89620791c681768f628931abd643bec629b49103ad14bd2138c5911",
    "P-SPGI-tail.json": "dddb42507ca5faf3975bd29868e20bb537ee9c8cea56f088abb051d136fee5d2",
    "P-SPGI.json": "5bc3db3f0f79f2524d615f3392712af854d700cf0fb927146a35b4d83aabc39a",
    "W-TSM-tail.json": "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
    "W-TSM.json": "1dda5963faa7c86aff808017ad7b29015d511afb4ff81643f70973af27b36719",
    "published-corrected.json": "7f104fc0fb0c0662e5eb983ea978693904fc6497aa38f1aaa15917a24eb90d26",
}


def verify_capture(directory):
    for filename, expected in CAPTURE_HASHES.items():
        if hashlib.sha256((directory / filename).read_bytes()).hexdigest() != expected:
            raise ValueError(f"Source capture changed: {filename}")


def sheet(folder, key):
    cells = json.loads((folder / (key + ".json")).read_text(), parse_float=D)
    tail = folder / (key + "-tail.json")
    if tail.exists():
        cells.update(json.loads(tail.read_text(), parse_float=D))
    return lambda address: D(cells[address][0])


def reconcile(folder, key, publication):
    s = sheet(folder, key)
    ciq = sheet(folder, "P-SPGI-CIQ") if key == "P-SPGI" else None
    outputs, _, _ = source_calculation(key, s, ciq)
    for field, value in outputs.items():
        difference = abs(value - D(publication["outputs"][field]))
        tolerance = D("1e-7")
        if key == "W-TSM":
            tolerance = D(".001") if field.endswith("_fv") else D(".00001")
        if difference > tolerance:
            raise ValueError(
                f"{key} {field} difference {difference} exceeds {tolerance}"
            )
    return outputs


def prepare(folder, key, publication):
    from portfolio_api.source_scenario import SourceScenarioInput

    captured = {}
    component = {}

    def record(tab, destination):
        read = sheet(folder, tab)

        def get(address):
            value = read(address)
            destination[address] = str(value)
            return value

        return get

    src = record(key, captured)
    ciq = record("P-SPGI-CIQ", component) if key == "P-SPGI" else None
    source_calculation(key, src, ciq)
    if key == "P-MORN":
        # Preserve the separately reviewed scenario returns, equity bridge and operating inputs.
        for case in "BCD":
            for row in (276, 277, 278, 279, 280, 281, 282, 286):
                src(case + str(row))
    return SourceScenarioInput(
        profile=key,
        cells=captured,
        component_cells=component,
        ordinary_per_receipt=5 if key == "W-TSM" else 1,
        source_currency_per_usd="32.935" if key == "W-TSM" else "1",
        conversion_source="https://www.cbc.gov.tw/en/lp-700-2-1-20.html"
        if key == "W-TSM"
        else None,
        conversion_date="2026-11-27" if key == "W-TSM" else None,
    )


def stage(session, key, publication, inputs):
    from datetime import UTC, datetime
    from hashlib import sha256
    from uuid import UUID

    from portfolio_api.domain import services
    from portfolio_api.domain.models import (
        FinancialModel,
        FinancialModelOutput,
        FinancialModelRevision,
        Listing,
        Security,
        SourceScenarioAssumptions,
    )
    from portfolio_api.return_semantics import DEFINITION_ID_BY_CODE
    from portfolio_api.source_scenario import (
        MODEL_TYPE,
        PROFILES,
        calculate_source_scenario,
    )
    from sqlalchemy import select

    company_id = UUID(publication["company_id"])
    services.company(session, company_id, lock=True)
    listing = session.get(Listing, UUID(publication["listing_id"]))
    if (
        not listing
        or listing.ticker != publication["ticker"]
        or listing.currency != "USD"
        or session.get(Security, listing.security_id).company_id != company_id
    ):
        raise ValueError(
            "Publication does not match the canonical company and USD listing"
        )
    payload = inputs.model_dump(mode="json")
    digest = sha256(
        json.dumps(
            [key, publication["source"], str(company_id), str(listing.id), payload],
            sort_keys=True,
        ).encode()
    ).hexdigest()
    model = session.scalar(
        select(FinancialModel).where(
            FinancialModel.company_id == company_id,
            FinancialModel.valuation_listing_id == listing.id,
            FinancialModel.model_type == MODEL_TYPE,
        )
    )
    if model:
        revision = session.get(FinancialModelRevision, model.current_revision_id)
        if (
            revision is None
            or revision.contract_digest != digest
            or session.get(SourceScenarioAssumptions, revision.id).inputs != payload
        ):
            raise ValueError("A different accepted revision already exists")
        return model
    title, method = PROFILES[key]
    model = FinancialModel(
        company_id=company_id,
        valuation_listing_id=listing.id,
        model_type=MODEL_TYPE,
        model_name=title,
        model_currency="USD",
        source_model_key=key,
    )
    session.add(model)
    session.flush()
    revision = FinancialModelRevision(
        model_id=model.id,
        model_type=MODEL_TYPE,
        revision_number=1,
        methodology_version="1.0.0",
        source_revision_id=key + "-" + digest,
        contract_digest=digest,
        actor="IMPORT",
        source=publication["source"],
        rationale=title,
        effective_at=datetime(2026, 11, 29, tzinfo=UTC),
    )
    session.add(revision)
    session.flush()
    session.add(SourceScenarioAssumptions(revision_id=revision.id, inputs=payload))
    quote, _ = services._latest_listing_market_price(session, listing)
    calculation = calculate_source_scenario(
        inputs, model_currency="USD", market_price=quote
    )
    from dataclasses import asdict

    values = asdict(calculation)
    del values["scenarios"]
    session.add(
        FinancialModelOutput(
            revision_id=revision.id,
            model_currency="USD",
            return_methodology_id=DEFINITION_ID_BY_CODE[method],
            forward_fundamental_cagr=publication["outputs"]["forward_fundamental_cagr"],
            **values,
        )
    )
    session.flush()
    model.current_revision_id = revision.id
    session.flush()
    return model


def morningstar_operating(folder, publication):
    """Map the separately retained operating DCF into the standard editable archetype."""
    from datetime import UTC, datetime

    from portfolio_api.domain import schemas
    from portfolio_api.financial_models import (
        MarketPriceInput,
        _irr,
        calculate_ufcf_dcf,
    )
    from portfolio_api.return_semantics import UFCF_ENTERPRISE_HMODEL_IRR

    read = sheet(folder, "P-MORN")

    def cell(address):
        return read(address).quantize(D("1e-18"))

    base_fields = (
        "base_revenue",
        "base_ebit_margin",
        "base_tax_rate",
        "base_da_to_revenue",
        "base_capex_to_revenue",
        "base_nwc_to_revenue",
        "net_cash_debt",
        "diluted_shares",
    )
    base = {field: cell("B" + str(row)) for row, field in enumerate(base_fields, 17)}
    fields = (
        "revenue_growth",
        "ebit_margin",
        "da_to_revenue",
        "capex_to_revenue",
        "nwc_to_revenue",
        "tax_rate",
        "discount_rate",
    )
    cases = []
    for i, name in enumerate(("BEAR", "BASE", "BULL")):
        c = "BCD"[i]
        probability = (
            cell("BA" + str(7 + i))
            if i < 2
            else 1 - sum(x["probability"] for x in cases)
        )
        cases.append(
            {
                "scenario": name,
                "probability": probability,
                "terminal_growth": cell(c + "205"),
                "year10_ufcf_growth": cell(c + "210"),
                "rationale": "Morningstar underlying operating DCF, separate from reviewed valuation marks.",
                "years": [
                    {
                        "forecast_year": j,
                        **{f: cell(col + str(r)) for r, f in enumerate(fields, 16)},
                    }
                    for j, col in enumerate(("EFGHI", "JKLMN", "OPQRS")[i], 1)
                ],
                "tail_ufcf_growth": [
                    {"forecast_year": y, "ufcf_growth": cell(c + str(200 + y))}
                    for y in range(6, 11)
                ],
            }
        )
    request = schemas.FinancialModelCreate.model_validate(
        {
            "source_model_key": "P-MORN-OPERATING",
            "model_name": "Morningstar operating DCF cross-check",
            "model_currency": "USD",
            "valuation_listing_id": publication["listing_id"],
            "initial_revision": {
                "base": base,
                "scenarios": cases,
                "actor": "IMPORT",
                "effective_at": datetime(2026, 11, 29, tzinfo=UTC),
                "base_revision_id": None,
                "source_revision_id": "P-MORN-OPERATING-"
                + CAPTURE_HASHES["P-MORN.json"],
                "source": publication["source"],
                "rationale": "Workbook operating DCF, independently repriced. The reviewed scenario valuation is a separate model.",
            },
        }
    )
    calc = calculate_ufcf_dcf(
        request.initial_revision,
        model_currency="USD",
        market_price=MarketPriceInput(None, cell("B4"), "USD", None, "FRESH"),
        return_methodology_code=UFCF_ENTERPRISE_HMODEL_IRR,
    )
    for actual, expected in zip(
        (calc.bear_fv, calc.base_fv, calc.bull_fv, calc.expected_cash_flow_irr),
        [cell(c + "202") for c in "LMN"]
        + [_irr([cell(c + "212") for c in "PQRSTUVWXYZ"])],
        strict=True,
    ):
        if actual is None or expected is None or abs(actual - expected) > D("1e-7"):
            raise ValueError(
                "Morningstar operating DCF differs from the workbook cash flow or valuation"
            )
    return request


def stage_operating(session, publication, request):
    from uuid import UUID

    from portfolio_api.domain import queries, services
    from portfolio_api.domain.models import FinancialModel
    from portfolio_api.return_semantics import UFCF_ENTERPRISE_HMODEL_IRR
    from sqlalchemy import select

    company_id = UUID(publication["company_id"])
    services.company(session, company_id, lock=True)
    existing = session.scalar(
        select(FinancialModel).where(
            FinancialModel.company_id == company_id,
            FinancialModel.valuation_listing_id == request.valuation_listing_id,
            FinancialModel.model_type == request.model_type,
        )
    )
    if existing:
        read = queries.financial_model(session, existing.id)
        from portfolio_api.current_model_calculation import dcf_inputs_for_revision
        from portfolio_api.domain.models import FinancialModelRevision

        stored = dcf_inputs_for_revision(
            session, session.get(FinancialModelRevision, existing.current_revision_id)
        )
        expected = request.initial_revision
        if (
            existing.source_model_key != request.source_model_key
            or read.current_revision.source_revision_id != expected.source_revision_id
            or stored.base.model_dump() != expected.base.model_dump()
            or sorted(stored.scenarios, key=lambda x: x.scenario)
            != sorted(expected.scenarios, key=lambda x: x.scenario)
        ):
            raise ValueError("A different operating DCF is already accepted")
        return existing
    return services.create_financial_model(
        session, company_id, request, return_methodology_code=UFCF_ENTERPRISE_HMODEL_IRR
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument(
        "--database",
        action="store_true",
        help="Stage all five in one rollback-only transaction",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Commit all six verified revisions for five companies",
    )
    args = parser.parse_args()
    if args.apply and not args.database:
        parser.error("--apply requires --database")
    verify_capture(args.directory)
    requests = []
    published = json.loads((args.directory / "published-corrected.json").read_text())
    for key in ("P-AMD", "P-SPGI", "P-MELI", "P-MORN", "W-TSM"):
        reconcile(args.directory, key, published[key])
        requests.append(
            (key, published[key], prepare(args.directory, key, published[key]))
        )
    operating = morningstar_operating(args.directory, published["P-MORN"])
    if args.database:
        from portfolio_api.database import create_database_engine
        from portfolio_api.settings import Settings
        from sqlalchemy.orm import Session

        engine = create_database_engine(
            Settings(),
            write_operation="source_scenario_import",
            write_operation_kind="import",
        )
        with Session(engine) as session:
            for request in requests:
                model = stage(session, *request)
                print(request[0], model.current_revision_id)
            stage_operating(session, published["P-MORN"], operating)
            if args.apply:
                session.commit()
    print("Five source reconciliations passed.")


if __name__ == "__main__":
    main()
