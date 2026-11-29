"""Build repeatable quarterly KPI proposals from the analyst's selected public metrics."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
from urllib.request import Request, build_opener

from portfolio_api.data_universe_public_evidence import MAX_ISSUER_BYTES, _NoRedirect, _ReleaseHTML
from portfolio_api.data_universe_shadow import EvidencePackV1

PLAN = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))

ISSUERS = json.loads(
    Path(__file__).with_name("quarterly_kpi_issuers.json").read_text(encoding="utf-8")
)
PLAN.update(ISSUERS)


def document_limit(ticker: str) -> int:
    return 8_000_000 if ticker in ISSUERS else MAX_ISSUER_BYTES


def source_for(ticker: str, url: str) -> dict[str, Any]:
    for source in PLAN.get(ticker, {}).get("sources", []):
        if source["url"] == url:
            return dict(source)
    raise ValueError("Unregistered issuer disclosure")


def fetch(ticker: str, url: str) -> bytes:
    source_for(ticker, url)
    return _fetch_issuer_html(ticker, url)


def _fetch_issuer_html(ticker: str, url: str) -> bytes:
    agent = "PortfolioResearch/1.0 (quarterly KPI pilot)"
    if urlsplit(url).hostname == "www.sec.gov":
        agent = os.environ.get("SEC_USER_AGENT", "").strip()
        if "@" not in agent or len(agent) < 12:
            raise ValueError("SEC_USER_AGENT must identify the application and contact")
    request = Request(url, headers={"User-Agent": agent, "Accept": "text/html"})
    with build_opener(_NoRedirect).open(request, timeout=20) as response:
        if response.status != 200 or response.headers.get_content_type() != "text/html":
            raise ValueError("Expected an issuer HTML document")
        return bytes(response.read(document_limit(ticker) + 1))


def quarterly_value(tables: list[list[list[str]]], label: str, end: date, ticker: str) -> str:
    period = end.strftime("%B %d").lower()
    current_first = ticker == "BKNG"
    years = [str(end.year - 1), str(end.year)]
    if current_first:
        years.reverse()
    matches = []
    for table in tables:
        if ticker == "UBER" and not any(
            row and row[0].startswith("Monthly Active Platform Consumers") for row in table
        ):
            continue
        header = " ".join(cell.lower() for row in table[:5] for cell in row if cell)
        if not re.search(r"three months ended\s*" + period, header) or "in millions" not in header:
            continue
        duration = re.search(r"(three|six|nine|twelve) months ended|year ended", header)
        if duration is None or duration.group(1) != "three":
            raise ValueError(f"Quarter is not the first duration in the {label} table")
        columns = [cell for row in table[:5] for cell in row if cell in years]
        for row in table:
            if not row or row[0] != label:
                continue
            if columns[:2] != years:
                raise ValueError(f"Unrecognized fiscal columns for {label}")
            cells = [cell for cell in row[1:] if cell and cell != "$"]
            # Ignore year-to-date and growth columns only after verifying both actuals.
            if len(cells) < 2 or not all(
                re.fullmatch(r"\d{1,3}(?:,\d{3})*|\d+", c) for c in cells[:2]
            ):
                raise ValueError(f"Missing or ambiguous value for {label}")
            if len(cells) > 2 and cells[2] == "%":
                raise ValueError(f"Percentage in actuals columns for {label}")
            matches.append(cells[0 if current_first else 1].replace(",", ""))
    if len(matches) != 1:
        raise ValueError(f"Expected one comparable quarter for {label}")
    return matches[0]


def reviewed_value(
    tables: list[list[list[str]]], visible: str, locator: list[int] | str, label: str
) -> str:
    number = r"(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]+)?"
    if isinstance(locator, str):
        before, after = locator.split("{value}")
        matches = list(
            re.finditer(re.escape(before) + "(-?" + number + ")" + re.escape(after), visible, re.I)
        )
        if len(matches) != 1:
            raise ValueError(f"Expected one primary-source value for {label}")
        return matches[0].group(1).replace(",", "")
    table, row, column = locator
    try:
        cells = [c for c in tables[table][row] if c and c not in ("$", "€")]
        token = cells[column].rstrip("%").strip()
    except IndexError:
        raise ValueError(f"Missing reviewed table cell for {label}") from None
    if token.startswith("(") and token.endswith(")"):
        token = "-" + token[1:-1].strip()
    if cells[0] != label or not re.fullmatch("-?" + number, token):
        raise ValueError(f"Unexpected reviewed table row for {label}")
    return token.replace(",", "")


def build_pack(ticker: str, url: str, html: bytes, authored_at: datetime) -> EvidencePackV1:
    return _build_source_pack(ticker, source_for(ticker, url), html, authored_at)


def _build_source_pack(
    ticker: str, source: dict[str, Any], html: bytes, authored_at: datetime
) -> EvidencePackV1:
    url = source["url"]
    if not html or len(html) > document_limit(ticker):
        raise ValueError("Invalid primary document size")
    if source.get("sha256") and source["sha256"] != hashlib.sha256(html).hexdigest():
        raise ValueError("Primary filing differs from the reviewed accession")
    parser = _ReleaseHTML()
    parser.feed(html.decode("utf-8-sig"))
    end = date.fromisoformat(source["period_end"])
    start = (
        date.fromisoformat(source["period_start"])
        if "period_start" in source
        else end.replace(month=end.month - 2, day=1)
    )
    quarter = source.get("fiscal_quarter", end.month // 3)
    visible = " ".join(" ".join(parser.visible).split())
    if source.get("heading") and source["heading"].casefold() not in visible.casefold():
        raise ValueError("Quarter heading differs from the reviewed issuer update")
    if ticker == "UBER" and "locators" not in source:
        ordinal = ["First", "Second", "Third", "Fourth"][quarter - 1]
        expected = f"Uber Announces Results for {ordinal} Quarter {end.year}"
        published = date.fromisoformat(source["published"])
        if expected not in visible or published.strftime("%B %d, %Y") not in visible:
            raise ValueError("Uber issuer release title or date differs")
    if authored_at.date() < date.fromisoformat(source["published"]):
        raise ValueError("Authoring time precedes publication")
    definitions, actuals = [], []
    for key, selection in PLAN[ticker]["metrics"].items():
        if key in source.get("omissions", {}):
            continue
        definition = selection["definition"]
        label = source.get("labels", {}).get(key, selection["label"])
        value = (
            reviewed_value(parser.tables, visible, source["locators"][key], label)
            if "locators" in source
            else quarterly_value(parser.tables, label, end, ticker)
        )
        definitions.append({**definition, "metric_key": key, "source_reference": url})
        actuals.append(
            {
                "metric_key": key,
                "external_observation_id": f"{key}-{end}-reported",
                "period_type": "QUARTER",
                "fiscal_year": source.get("fiscal_year", end.year),
                "fiscal_quarter": quarter,
                "period_start": start,
                "period_end": end,
                "basis": definition["default_basis"],
                "scale": definition["canonical_scale"],
                "unit": definition["canonical_unit"],
                "currency": selection.get(
                    "currency", "USD" if definition["value_kind"] == "CURRENCY" else None
                ),
                "value": value,
                "value_qualifier": selection.get(
                    "qualifier", "APPROX" if ticker == "BKNG" else "EQ"
                ),
                "source_reference": url,
                "source_type": source.get(
                    "source_type", "SEC_10Q" if ticker == "BKNG" else "EARNINGS_RELEASE"
                ),
            }
        )
    return EvidencePackV1.model_validate(
        {
            "issuer_ticker": ticker,
            "source_reference": url,
            "source_published_on": source["published"],
            "authored_at": authored_at,
            "metric_definitions": definitions,
            "kpi_observations": actuals,
        }
    )


def uses_pilot(pack: EvidencePackV1) -> bool:
    keys = {d.metric_key for d in pack.metric_definitions}
    return bool(keys) and keys == set(PLAN.get(pack.issuer_ticker, {}).get("metrics", {}))


def verify_pack(pack: EvidencePackV1, html: bytes) -> dict[str, Any]:
    if build_pack(pack.issuer_ticker, pack.source_reference, html, pack.authored_at) != pack:
        raise ValueError("Quarterly proposal differs from the metric plan or issuer disclosure")
    return {
        "status": "SOURCE_MATCHED",
        "profile": "QUARTERLY_OPERATING_KPIS",
        "source_reference": pack.source_reference,
        "source_sha256": hashlib.sha256(html).hexdigest(),
        "checked_at": datetime.now(UTC).isoformat(),
        "facts_checked": [
            f"{row.metric_key}:{row.fiscal_year}Q{row.fiscal_quarter}"
            for row in pack.kpi_observations
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ticker", choices=PLAN)
    parser.add_argument("period_end", type=date.fromisoformat)
    parser.add_argument("--authored-at", type=datetime.fromisoformat, required=True)
    parser.add_argument("--source-html", type=Path, help="Use a retained copy of the official page")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    source = next(
        (s for s in PLAN[args.ticker]["sources"] if s["period_end"] == str(args.period_end)), None
    )
    if source is None:
        parser.error("Register the new quarterly disclosure before proposing observations")
    html = args.source_html.read_bytes() if args.source_html else fetch(args.ticker, source["url"])
    pack = build_pack(args.ticker, source["url"], html, args.authored_at)
    with args.output.open("x", encoding="utf-8") as stream:
        stream.write(pack.model_dump_json(indent=2) + "\n")


if __name__ == "__main__":
    main()
