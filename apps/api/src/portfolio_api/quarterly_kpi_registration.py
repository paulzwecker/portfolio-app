"""Turn an analyst's quarterly disclosure registration into a reviewable KPI pack."""

import argparse
import hashlib
import json
import os
import re
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Annotated, Any, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field

from portfolio_api.data_universe_public_evidence import _ReleaseHTML
from portfolio_api.data_universe_shadow import EvidencePackV1
from portfolio_api.operating_kpi_pilot import PLAN, _build_source_pack, _fetch_issuer_html
from portfolio_api.source_documents import _download_sec_json

Index = Annotated[int, Field(ge=0, le=10000, strict=True)]
Phrase = Annotated[str, Field(min_length=4, max_length=500)]


class Registration(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    ticker: str
    url: Annotated[str, Field(max_length=1500)]
    sha256: Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
    period_start: date
    period_end: date
    fiscal_year: int
    fiscal_quarter: Annotated[int, Field(ge=1, le=4)]
    published: date
    source_type: Literal["SEC_10Q", "SEC_10K", "SEC_EARNINGS_RELEASE", "EARNINGS_RELEASE"]
    period_heading: Phrase
    locators: dict[str, tuple[Index, Index, Index] | Phrase]
    expected_values: dict[str, Decimal]
    labels: dict[str, Phrase] = Field(default_factory=dict)
    omissions: dict[str, Phrase] = Field(default_factory=dict)


def load_registration(path: Path) -> Registration:
    if path.stat().st_size > 48_000:
        raise ValueError("Oversized analyst registration")
    return Registration.model_validate_json(path.read_bytes())


def validate_registration(
    reg: Registration, authored_at: datetime, *, allow_empty: bool = False
) -> None:
    plan = PLAN.get(reg.ticker)
    if not plan:
        raise ValueError("Unknown issuer")
    previous = max(plan["sources"], key=lambda row: row["period_end"])
    prior_end = date.fromisoformat(previous["period_end"])
    q = previous.get("fiscal_quarter", prior_end.month // 3)
    y = previous.get("fiscal_year", prior_end.year)
    quarters = 4 * (reg.fiscal_year - y) + reg.fiscal_quarter - q
    days = (reg.period_end - prior_end).days
    if (
        quarters < 1
        or abs(days - quarters * 365.25 / 4) > 12
        or not 76 <= (reg.period_end - reg.period_start).days <= 105
        or (quarters == 1 and (reg.period_start - prior_end).days != 1)
        or not reg.period_end <= reg.published <= authored_at.date()
        or authored_at.date() > datetime.now(UTC).date()
    ):
        raise ValueError("Invalid quarterly reporting period or publication chronology")
    keys = set(reg.locators)
    if (
        (not keys and not allow_empty)
        or keys != set(reg.expected_values)
        or not set(reg.labels) <= keys
        or (keys & reg.omissions.keys() or keys | reg.omissions.keys() != plan["metrics"].keys())
    ):
        raise ValueError("Account for each existing metric with a value or a reason for omission")
    validate_origin(reg.ticker, reg.url, reg.source_type)
    if reg.url in {s["url"] for s in plan["sources"]}:
        raise ValueError("Disclosure is already registered")


def validate_origin(ticker: str, url: str, source_type: str) -> None:
    parsed = urlsplit(url)
    reference = urlsplit(PLAN[ticker]["sources"][0]["url"])
    if (
        parsed.scheme != "https"
        or parsed.netloc != reference.netloc
        or parsed.query
        or parsed.fragment
        or not url.isascii()
        or any(seg in ("", ".", "..") for seg in parsed.path[1:].split("/"))
        or not re.fullmatch(r"/[A-Za-z0-9._/-]+", parsed.path)
    ):
        raise ValueError("Disclosure must use the registered issuer origin and a plain path")
    if parsed.netloc == "www.sec.gov":
        cik = reference.path.lower().split("/edgar/data/")[1].split("/")[0]
        if not source_type.startswith("SEC_") or not re.fullmatch(
            rf"/Archives/edgar/data/{cik}/[0-9]{{18}}/[A-Za-z0-9_-]+[.]html?", parsed.path, re.I
        ):
            raise ValueError("Disclosure must identify the same SEC issuer")
    else:
        prefix = {
            "UBER": "/news-events/news/press-release-details/",
            "ADYEN": "/press-and-media/",
        }.get(ticker)
        if not prefix or not parsed.path.startswith(prefix) or source_type != "EARNINGS_RELEASE":
            raise ValueError("Expected the issuer's registered release section")


def verify_accession(reg: Registration, index: bytes) -> None:
    cik, accession, filename = urlsplit(reg.url).path.split("/")[-3:]
    metadata = json.loads(index)
    filings = metadata["filings"]["recent"]
    numbers = filings["accessionNumber"]
    dashed = f"{accession[:10]}-{accession[10:12]}-{accession[12:]}"
    if int(metadata["cik"]) != int(cik) or numbers.count(dashed) != 1:
        raise ValueError("Accession is absent from the issuer's SEC submissions")
    i = numbers.index(dashed)
    forms = {"SEC_10Q": {"10-Q"}, "SEC_10K": {"10-K"}, "SEC_EARNINGS_RELEASE": {"6-K", "8-K"}}
    if filings["form"][i] not in forms[reg.source_type] or (
        filings["filingDate"][i] != reg.published.isoformat()
    ):
        raise ValueError("Form or publication date differs from SEC submissions")
    if reg.source_type != "SEC_EARNINGS_RELEASE" and (
        filings["reportDate"][i] != reg.period_end.isoformat()
        or filings["primaryDocument"][i] != filename
    ):
        raise ValueError("SEC reporting period or primary document differs")


def registered_pack(
    reg: Registration,
    authored_at: datetime,
    html: bytes | None = None,
    *,
    allow_empty: bool = False,
) -> tuple[EvidencePackV1, dict[str, Any]]:
    validate_registration(reg, authored_at, allow_empty=allow_empty)
    if html is None:
        html = _fetch_issuer_html(reg.ticker, reg.url)
        if reg.source_type.startswith("SEC_"):
            cik = urlsplit(reg.url).path.split("/")[-3].zfill(10)
            index = _download_sec_json(
                f"https://data.sec.gov/submissions/CIK{cik}.json", os.environ["SEC_USER_AGENT"]
            )
            verify_accession(reg, index)
    source = reg.model_dump(mode="json")
    pack = _build_source_pack(reg.ticker, source, html, authored_at)
    parsed = _ReleaseHTML()
    parsed.feed(html.decode("utf-8-sig"))
    visible = " ".join(" ".join(parsed.visible).split()).casefold()
    if reg.source_type == "EARNINGS_RELEASE":
        publication = reg.published
        date_text = rf"{publication:%B} 0?{publication.day}(?:st|nd|rd|th)?,? {publication.year}"
        if not re.search(date_text, visible, re.I) and publication.isoformat() not in visible:
            raise ValueError("Publication date missing from the issuer release")
    heading = reg.period_heading.casefold()
    ordinal = ("First", "Second", "Third", "Fourth")[reg.fiscal_quarter - 1]
    if heading not in visible or not any(
        token.casefold() in heading
        for token in (
            reg.period_end.isoformat(),
            f"{reg.period_end:%B} {reg.period_end.day}, {reg.period_end.year}",
            f"Q{reg.fiscal_quarter} {reg.fiscal_year}",
            f"{ordinal} Quarter {reg.fiscal_year}",
        )
    ):
        raise ValueError("The issuer's disclosure must contain the specified quarter heading")
    if {r.metric_key: r.value for r in pack.kpi_observations} != reg.expected_values:
        raise ValueError("Reported values differ from the analyst registration")
    review_note = (
        f"Analyst review of {reg.ticker} FY{reg.fiscal_year} Q{reg.fiscal_quarter}. "
        f"Source heading: {reg.period_heading}. Source SHA-256: {reg.sha256}."
    )
    for key, locator in sorted(reg.locators.items()):
        if isinstance(locator, str):
            review_note += f" {key}: {locator}."
        else:
            table, row, column = locator
            label = reg.labels.get(key, PLAN[reg.ticker]["metrics"][key]["label"])
            review_note += f" {key}: {label} (table {table}, row {row}, cell {column})."
    for key, reason in sorted(reg.omissions.items()):
        review_note += f" Omitted {key}: {reason}."
    if len(review_note) > 2000:
        raise ValueError("Shorten the registration evidence notes to fit the proposal review note")
    return pack, {
        "review_note": review_note,
        "status": "SOURCE_MATCHED",
        "profile": "ANALYST_QUARTERLY_KPIS",
        "source_reference": reg.url,
        "source_sha256": hashlib.sha256(html).hexdigest(),
        "checked_at": datetime.now(UTC).isoformat(),
        "period_heading": reg.period_heading,
        "facts_checked": list(reg.expected_values),
        "omissions": reg.omissions,
        "locators": source["locators"],
        "labels": reg.labels,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--registration", type=Path, required=True)
    parser.add_argument("--authored-at", type=datetime.fromisoformat, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    pack, _ = registered_pack(load_registration(args.registration), args.authored_at)
    with args.output.open("x", encoding="utf-8") as stream:
        stream.write(pack.model_dump_json(indent=2) + "\n")


if __name__ == "__main__":
    main()
