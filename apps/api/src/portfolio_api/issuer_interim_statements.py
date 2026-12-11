"""Read the reported columns of reviewed issuer interim statements."""

import re
import subprocess
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from portfolio_api.domain.models import FundamentalMetric as Metric


@dataclass(frozen=True)
class ReportedCell:
    metric: Metric
    label: str
    page: int
    row: str
    value: Decimal
    is_instant: bool = False
    unit: str = "EUR"


@dataclass(frozen=True)
class StatementPage:
    number: int
    lines: tuple[str, ...]

    def row(
        self,
        label: str,
        metric: Metric,
        columns: int,
        power: int,
        *,
        instant: bool = False,
        note_column: bool = False,
        unit: str = "EUR",
    ) -> ReportedCell:
        matching = []
        for line in self.lines:
            cells = re.split(r" {2,}", line.strip())
            if cells[0].casefold() == label.casefold():
                if (
                    note_column
                    and len(cells) == columns + 2
                    and re.fullmatch(r"\d+(?:[.,]\d+)*", cells[1])
                ):
                    cells.pop(1)
                if len(cells) != columns + 1:
                    raise ValueError(
                        f"{label} statement column count changed on page {self.number}"
                    )
                matching.append((line, cells[1]))
        if len(matching) != 1:
            raise ValueError(f"Expected one reported {label} row on page {self.number}")
        line, value = matching[0]
        return ReportedCell(
            metric, label, self.number, line.strip(), _amount(value, power), instant, unit
        )


def _amount(raw: str, power: int) -> Decimal:
    value = raw.strip().replace("−", "-")
    if value in {"—", "–", "-"}:
        return Decimal(0)
    if value.startswith("(") and value.endswith(")"):
        value = "-" + value[1:-1]
    if not re.fullmatch(r"-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?", value):
        raise ValueError("Invalid reported statement amount")
    return Decimal(value.replace(",", "")).scaleb(power)


def _find_page(
    pages: list[str], title: str, required_header: str, required_unit: str
) -> StatementPage:
    matches = [
        StatementPage(i, tuple(page.splitlines()))
        for i, page in enumerate(pages, start=1)
        if re.search(rf"^[ 	]*{re.escape(title)}(?:[ 	]+IFRS)?[ 	]*$", page, re.MULTILINE)
        and re.search(required_header, page)
        and required_unit in page
    ]
    if len(matches) != 1:
        raise ValueError(f"Expected one consolidated {title} page with the reviewed columns")
    return matches[0]


def _adyen(pages: list[str], period_end: date, period_label: str) -> tuple[ReportedCell, ...]:
    year = period_end.year
    if not any("company number 34259528" in page for page in pages):
        raise ValueError("Adyen interim report issuer differs")
    duration_header = rf"{period_label} {year}\s+{period_label} {year - 1}"
    close_date = "June 30" if period_label == "H1" else "December 31"
    if period_end.month != (6 if period_label == "H1" else 12):
        raise ValueError("Adyen report half-year differs")
    unit = "EUR thousands"
    income = _find_page(
        pages, "Consolidated statement of comprehensive income", duration_header, unit
    )
    cash_flow = _find_page(pages, "Consolidated statement of cash flows", duration_header, unit)
    instant = _find_page(
        pages,
        "Consolidated balance sheet",
        rf"{close_date}, {year}\s*December 31, {year - 1}",
        unit,
    )
    return (
        income.row("Non-interest revenue", Metric.REVENUE, 2, 3, note_column=True),
        income.row(
            "Income before net finance income and income taxes",
            Metric.OPERATING_INCOME,
            2,
            3,
            note_column=True,
        ),
        income.row("Net income for the period", Metric.NET_INCOME, 2, 3, note_column=True),
        cash_flow.row(
            "Net cash flows from operating activities",
            Metric.OPERATING_CASH_FLOW,
            2,
            3,
            note_column=True,
        ),
        cash_flow.row(
            "Purchases of plant and equipment", Metric.CAPITAL_EXPENDITURES, 2, 3, note_column=True
        ),
        instant.row(
            "Cash and cash equivalents",
            Metric.CASH_AND_CASH_EQUIVALENTS,
            2,
            3,
            instant=True,
            note_column=True,
        ),
    )


def _syensqo(pages: list[str], period_end: date, period_label: str) -> tuple[ReportedCell, ...]:
    year = period_end.year
    start = [
        i
        for i, page in enumerate(pages)
        if re.search(
            r"^\s*INTERIM CONDENSED CONSOLIDATED FINANCIAL STATEMENTS\s*(?:\[\*\]|\(\*\))\s*$",
            page,
            re.MULTILINE,
        )
        and "Consolidated income statement" in page
    ]
    if len(start) != 1 or not any(
        "Syensqo is a public limited liability company" in page for page in pages
    ):
        raise ValueError("Syensqo interim consolidated statement section was not found")
    # Keep PDF page numbering while excluding adjusted tables in the preceding review.
    pages = ["" for _ in range(start[0])] + pages[start[0] : start[0] + 5]
    ytd = {"Q2": "H1", "Q3": "9M"}.get(period_label)
    columns = rf"{period_label} {year}\s+{period_label} {year - 1}"
    if ytd:
        columns += rf"\s+{ytd} {year}\s+{ytd} {year - 1}"
    column_count = 4 if ytd else 2
    unit = "(in € million)"
    income = _find_page(pages, "Consolidated income statement", columns, unit)
    for index, line in enumerate(income.lines):
        if line.startswith("Consolidated statement of comprehensive income"):
            income = StatementPage(income.number, income.lines[:index])
            break
    cash_flow = _find_page(pages, "Consolidated statement of cash flows", columns, unit)
    instant_header = {
        "Q1": f"March 31, {year}",
        "Q2": f"June 30, {year}",
        "Q3": f"Sept 30, {year}",
    }[period_label]
    instant = _find_page(
        pages,
        "Consolidated statement of financial position",
        rf"{instant_header}\s+Dec 31,\s*{year - 1}",
        unit,
    )
    current_liabilities = next(
        i for i, line in enumerate(instant.lines) if line.startswith("Non-current liabilities ")
    )
    before = StatementPage(instant.number, instant.lines[:current_liabilities])
    after = StatementPage(instant.number, instant.lines[current_liabilities + 1 :])
    debt_labels = [
        re.split(r" {2,}", line.strip())[0]
        for line in instant.lines
        if re.match(r"\s*Financial debt(?: \[\d+\])?\s{2,}", line)
    ]
    if len(debt_labels) != 2:
        raise ValueError("Syensqo financial debt rows changed")
    return (
        income.row("Sales", Metric.REVENUE, column_count, 6),
        income.row("Gross Profit", Metric.GROSS_PROFIT, column_count, 6),
        income.row("EBIT", Metric.OPERATING_INCOME, column_count, 6),
        income.row("Profit / (loss) for the period", Metric.NET_INCOME, column_count, 6),
        income.row(
            "Weighted average of number of outstanding shares, diluted",
            Metric.DILUTED_WEIGHTED_AVERAGE_SHARES,
            column_count,
            0,
            unit="shares",
        ),
        cash_flow.row(
            "Cash flow from operating activities", Metric.OPERATING_CASH_FLOW, column_count, 6
        ),
        cash_flow.row(
            "of which property, plant and equipment", Metric.CAPITAL_EXPENDITURES, column_count, 6
        ),
        instant.row(
            "Cash & cash equivalents", Metric.CASH_AND_CASH_EQUIVALENTS, 2, 6, instant=True
        ),
        before.row(debt_labels[0], Metric.NONCURRENT_DEBT, 2, 6, instant=True),
        after.row(debt_labels[1], Metric.CURRENT_DEBT, 2, 6, instant=True),
    )


def extract_interim(
    payload: bytes,
    layout: str,
    period_end: date,
    period_label: str,
) -> tuple[ReportedCell, ...]:
    if not payload.startswith(b"%PDF-"):
        raise ValueError("The reviewed interim source is not a PDF")
    try:
        process = subprocess.run(
            ["pdftotext", "-layout", "-enc", "UTF-8", "-", "-"],
            input=payload,
            capture_output=True,
            check=True,
            timeout=45,
        )
        pages = process.stdout.decode("utf-8").split("\f")
    except (subprocess.SubprocessError, UnicodeError) as error:
        raise ValueError("Could not read the reviewed interim PDF") from error
    if layout == "adyen" and period_label in {"H1", "H2"}:
        return _adyen(pages, period_end, period_label)
    if layout == "syensqo":
        return _syensqo(pages, period_end, period_label)
    raise ValueError("Unrecognised issuer interim report layout")
