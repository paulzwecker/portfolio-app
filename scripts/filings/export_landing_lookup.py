"""Export the public filing lookup from the reviewed quarterly KPI tables.

From the repository root, regenerate the formatted web asset with:
    python scripts/filings/export_landing_lookup.py | node_modules/.bin/prettier \
        --parser json > apps/web/public/landing/filing-lookup.json
The figures use the issuer's reporting scale. Personal portfolio data is never read.
"""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PLANS = ROOT / "apps/api/src/portfolio_api"
DOCS = ROOT / "docs"

# Each question accompanies the first operating driver in the published coverage table.
ISSUERS = {
    "ADYEN": (
        "Adyen",
        ["ADYEN.AS", "ADYEY"],
        "How much of the change in payment volume flows through to revenue at your "
        "assumed take rate?",
    ),
    "AMD": (
        "Advanced Micro Devices",
        [],
        "Does Data Center revenue support the accelerator demand in your forecast, "
        "and at what margin?",
    ),
    "AMZN": (
        "Amazon",
        ["Amazon.com"],
        "Does AWS demand support the infrastructure spending built into your cash-flow forecast?",
    ),
    "ASML": (
        "ASML",
        ["ASML.AS", "ASML Holding"],
        "Would the number of systems sold change your shipment forecast, or would "
        "you first check the mix of EUV and DUV tools?",
    ),
    "BKNG": (
        "Booking Holdings",
        ["Booking", "Booking.com"],
        "How much of your revenue forecast depends on room nights, and how much on "
        "revenue earned per night?",
    ),
    "CELH": (
        "Celsius Holdings",
        ["Celsius"],
        "How much of North American revenue reflects underlying demand versus "
        "acquisitions or distributor orders?",
    ),
    "CPRT": (
        "Copart",
        [],
        "Does the service revenue figure change your assumptions for vehicles sold "
        "or fees per vehicle?",
    ),
    "DLO": (
        "dLocal",
        [],
        "At the take rate in your model, how much revenue would the reported "
        "payment volume generate?",
    ),
    "GOOGL": (
        "Alphabet",
        ["GOOG", "Google"],
        "How much of Google Cloud’s sales growth would carry into operating profit "
        "at your assumed margin?",
    ),
    "HIMS": (
        "Hims & Hers Health",
        ["Hims", "Hims and Hers"],
        "Does the ending subscriber count support the customer base in your "
        "next-quarter revenue forecast?",
    ),
    "ISRG": (
        "Intuitive Surgical",
        [],
        "How do reported procedure volumes compare with the utilization rate "
        "assumed for your installed system base?",
    ),
    "MA": (
        "Mastercard",
        [],
        "Does growth in switched transactions support the processing-volume growth "
        "in your forecast?",
    ),
    "MELI": (
        "MercadoLibre",
        ["Mercado Libre"],
        "How much marketplace revenue would this merchandise volume generate at "
        "your assumed take rate?",
    ),
    "MORN": (
        "Morningstar",
        [],
        "Does license revenue support the renewal and pricing assumptions in your "
        "subscription forecast?",
    ),
    "MSCI": (
        "MSCI",
        ["MSCI Inc."],
        "How much of the quarter-end annualized run rate would convert into revenue "
        "over the next year?",
    ),
    "MSFT": (
        "Microsoft",
        [],
        "How quickly must remaining contracted revenue convert to sales to meet "
        "your cloud growth forecast?",
    ),
    "NOVO-B": (
        "Novo Nordisk",
        ["NVO", "NOVO-B.CO", "NOVO B"],
        "Would injectable Wegovy sales change your assumptions about demand or the "
        "shift to oral treatment?",
    ),
    "RDDT": (
        "Reddit",
        [],
        "Given the reported audience, how much revenue per user does your "
        "advertising forecast require?",
    ),
    "SPGI": (
        "S&P Global",
        ["S and P Global"],
        "Does ratings transaction revenue point to a change in debt issuance or in "
        "your assumed fees per issue?",
    ),
    "TSM": (
        "Taiwan Semiconductor Manufacturing Company",
        ["TSMC", "2330.TW", "2330"],
        "How sensitive is your margin forecast to the share of wafer revenue coming "
        "from 3nm chips?",
    ),
    "UBER": (
        "Uber Technologies",
        ["Uber"],
        "Would these trips require more active consumers or more frequent use than "
        "your forecast assumes?",
    ),
}

PILOT_ROWS = {
    "BKNG": (
        "Booking room nights, millions",
        "Booked room nights",
        "million room nights",
    ),
    "UBER": ("Uber platform trips, millions", "Platform trips", "million trips"),
}


# Illustrative equations with compatible units. Each coefficient comes from the
# visitor. A quarter's operating driver alone does not determine a valuation.
TAKE_RATES = {
    "ADYEN": "Payment services net revenue",
    "DLO": "Payment-processing revenue",
    "MELI": "GMV-linked marketplace revenue",
}
SEGMENT_MARGINS = {
    "AMD": "Data Center",
    "AMZN": "AWS",
    "GOOGL": "Google Cloud",
}
UNIT_ECONOMICS = {
    "ASML": (
        "Average selling price per new system",
        "EUR million per system",
        "New-system sales",
        "EUR million",
    ),
    "BKNG": (
        "Revenue per booked room night",
        "USD per room night",
        "Room-night-linked revenue",
        "USD million",
    ),
    "ISRG": (
        "Instruments and accessories revenue per procedure",
        "USD per procedure",
        "Procedure-linked instruments and accessories revenue",
        "USD thousand",
    ),
    "RDDT": (
        "Quarterly revenue per daily active unique",
        "USD per user",
        "Quarterly revenue",
        "USD million",
    ),
    "UBER": (
        "Revenue per completed trip",
        "USD per trip",
        "Trip-linked revenue",
        "USD million",
    ),
}


def sensitivity(ticker, unit):
    if ticker in TAKE_RATES:
        return {
            "parameter": "Revenue take rate",
            "operation": "percent",
            "inputUnit": "%",
            "output": TAKE_RATES[ticker],
            "unit": unit,
        }
    if ticker in SEGMENT_MARGINS:
        segment = SEGMENT_MARGINS[ticker]
        return {
            "parameter": f"{segment} operating margin",
            "operation": "percent",
            "inputUnit": "%",
            "output": f"{segment} operating profit",
            "unit": unit,
            "allowNegative": True,
        }
    if ticker == "MSFT":
        return {
            "parameter": "Contracted revenue recognized within 12 months",
            "operation": "percent",
            "inputUnit": "%",
            "output": "Next 12 months’ revenue from existing contracts",
            "unit": unit,
        }
    if ticker in UNIT_ECONOMICS:
        parameter, input_unit, output, output_unit = UNIT_ECONOMICS[ticker]
        return {
            "parameter": parameter,
            "operation": "multiply",
            "inputUnit": input_unit,
            "output": output,
            "unit": output_unit,
        }
    return None


def source_locator(source, key, selection, observation):
    label = source.get("labels", {}).get(key, selection["label"])
    locator = source["locators"][key]
    if isinstance(locator, str):
        passage = locator.replace("{value}", str(observation))
        return f"{source.get('heading', 'Filing text')} · “{passage}”"
    # reviewed_value() uses zero-based coordinates and removes blank and
    # currency-only cells before indexing a row. Its first cell is the row label.
    table, row, cell = locator
    return (
        f"“{label}” · HTML table {table + 1}, row {row + 1}, cell {cell + 1} "
        "(counting the label and excluding blank and currency-only cells)."
    )


def cells(line):
    return [cell.strip() for cell in line.strip("|").split("|")]


def value(cell):
    number = cell.replace(",", "")
    if number == "—":
        return None
    return float(number) if "." in number else int(number)


def covered_driver(ticker, plan, section):
    lines = [line for line in section.splitlines() if line.startswith("|")]
    metric, unit, *values = cells(lines[2])
    key = next(
        key
        for key, selection in plan["metrics"].items()
        if selection["definition"]["display_name"] == metric
    )
    selection = plan["metrics"][key]
    periods = []
    by_url = {s["url"]: s for s in plan["sources"]}
    for header, cell in zip(cells(lines[0])[2:], values, strict=True):
        link = re.fullmatch(r"\[(.+?) · (\d{4}-\d{2}-\d{2})\]\((https://[^)]+)\)", header)
        if not link:
            raise ValueError(f"{ticker}: invalid source header {header!r}")
        label, end, url = link.groups()
        observation = value(cell)
        if ticker == "ADYEN" and label == "H1 report" and observation is None:
            # Publication date of the linked press release. The archived full PDF is later.
            published = "2026-08-13"
            period = "FY 2026 Q2 · H1 report only"
            locator = (
                "H1 2026 key metrics · €803.8 billion of processed volume covers January–June. "
                "The release gives no standalone Q2 figure."
            )
        else:
            source = by_url[url]
            period = f"FY {source['fiscal_year']} Q{source['fiscal_quarter']}"
            if end != source["period_end"] or label != period.replace("FY ", "FY"):
                raise ValueError(f"{ticker}: period in the KPI table and source plan differ")
            published = source["published"]
            locator = source_locator(source, key, selection, observation)
        periods.append(
            {
                "period": period,
                "end": end,
                "published": published,
                "url": url,
                "value": observation,
                "locator": locator,
            }
        )
    unit = {
        "subscribers thousand": "thousand subscribers",
        "procedures thousand": "thousand procedures",
        "users million": "million users",
    }.get(unit, unit)
    return metric, unit, periods


def pilot_driver(ticker, plan, pilot):
    row, metric, unit = PILOT_ROWS[ticker]
    table = [cells(line) for line in pilot.splitlines() if line.startswith("|")]
    values = next(c[1:] for c in table if c[0] == row)
    periods = []
    for label, source, cell in zip(table[0][1:], plan["sources"], values, strict=True):
        quarter, year = label.split()
        end = source["period_end"]
        if end[:4] != year or int(end[5:7]) != int(quarter[1:]) * 3:
            raise ValueError(f"{ticker}: period in pilot table differs from source plan")
        periods.append(
            {
                "period": f"FY {year} {quarter}",
                "end": end,
                "published": source["published"],
                "url": source["url"],
                "value": value(cell),
                "locator": (
                    f"MD&A · “Room nights”, {year} three-month column (millions)."
                    if ticker == "BKNG"
                    else (
                        "Operating metrics table with monthly active platform consumers · "
                        f"“Trips”, {year} three-month column (millions)."
                    )
                ),
            }
        )
    return metric, unit, periods


def catalog():
    coverage_plan = json.loads((PLANS / "quarterly_kpi_issuers.json").read_text())
    pilot_plan = json.loads((PLANS / "operating_kpi_pilot.json").read_text())
    coverage = (DOCS / "quarterly-kpi-coverage.md").read_text()
    pilot = (DOCS / "quarterly-kpi-pilot.md").read_text()
    sections = {s.splitlines()[0]: s for s in coverage.split("\n## ")[1:]}
    issuers = []
    for ticker, (name, aliases, question) in ISSUERS.items():
        if ticker in pilot_plan:
            metric, unit, periods = pilot_driver(ticker, pilot_plan[ticker], pilot)
        else:
            metric, unit, periods = covered_driver(ticker, coverage_plan[ticker], sections[ticker])
        equation = sensitivity(ticker, unit)
        issuers.append(
            {
                "ticker": ticker,
                "name": name,
                "aliases": aliases,
                "metric": metric,
                "unit": unit,
                "question": question,
                **({"sensitivity": equation} if equation else {}),
                "periods": periods,
            }
        )
    return {"issuers": issuers}


if __name__ == "__main__":
    print(json.dumps(catalog(), indent=2, ensure_ascii=False))
