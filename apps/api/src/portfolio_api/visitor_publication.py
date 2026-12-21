"""Read-only publication of approved investor prose. Raw Markdown is never a data source."""

import hashlib
import json
import re
import unicodedata
from datetime import date
from urllib.parse import urlsplit
from uuid import UUID

from portfolio_api import paper_data
from portfolio_api.domain import schemas as s


def public_key(value: UUID) -> str:
    """A stable address, independent of ticker changes and distinct share classes."""
    return hashlib.sha256(value.bytes).hexdigest()[:20]


def series_key(key: str) -> str:
    # Preserve the cadence needed by PaperFigure, never the underlying database keys.
    prefix = key.split(":")[0]
    cadence = next((f":{v}" for v in ("annual", "quarterly") if f":{v}:" in key), "")
    return f"{prefix}{cadence}:" + hashlib.sha256(key.encode()).hexdigest()[:20]


_ID = re.compile(r"(?i)\b(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-f0-9]{32,})\b")
_PRIVATE = re.compile(
    r"(?i)\b(?:depot\w*|stück(?:zahl)?|kontostand|einstand\w*|kaufkurs|kaufwert|"
    r"ich (?:halte|besitze|kaufte)|mein(?:e[nrsm]?)? (?:kauf|bestand|position|portfolio)|"
    r"(?:i|we) (?:own|hold|bought|sold|paid|invested|purchased)|"
    r"(?:my|our) (?:holdings?|portfolio|position|shares?|account|investment)|"
    r"portfolio (?:value|size|balance|nav)|cash balance|account balance|"
    r"entry price|cost basis|purchase price|number of shares held|shares held|"
    r"client secret|bearer|password|api[_ -]?key|user_\w+|(?:pk|sk)_(?:live|test)_\w+)\b"
    r"|\d[\d.,]*\s*(?:shares|aktien|units)\b|@|[a-z]{2}\d{2}(?:\s?\d){12,}"
)
_LINK = re.compile(r"(?i)(?:[a-z][a-z0-9+.-]*://|www\.|mailto:|data:)\S+")
_FENCE = re.compile(r"^```portfolio[ \t]*\n(.*?)\n```[ \t]*$", re.M | re.S)
_HIDDEN = "[Private passage omitted]"


def label(value: str, fallback: str = "Unavailable") -> str:
    value = unicodedata.normalize("NFKC", value).strip()
    if not value or _ID.search(value) or _LINK.search(value) or _PRIVATE.search(value):
        return fallback
    return value[:240]


def filing_link(value: str) -> str | None:
    try:
        parts = urlsplit(value)
    except ValueError:
        return None
    if (
        parts.scheme != "https"
        or parts.netloc not in {"www.sec.gov", "www.syensqo.com", "cdn.financialreports.eu"}
        or parts.query
        or parts.fragment
        or "\\" in value
        or _PRIVATE.search(value)
        or any(c.isspace() or not c.isprintable() for c in value)
        or (parts.netloc == "www.sec.gov" and not parts.path.startswith("/Archives/edgar/"))
    ):
        return None
    return value


def _figure(raw: str, keys: dict[str, str]) -> str:
    try:
        spec = json.loads(raw)
        if not isinstance(spec, dict) or spec.get("kind") != "chart":
            return ""
        refs = spec["keys"]
        if not isinstance(refs, list) or not 1 <= len(refs) <= 10 or len(set(refs)) != len(refs):
            return ""
        title = spec.get("title")
        if not isinstance(title, str):
            return ""
        chart: dict[str, object] = {
            "kind": "chart",
            "title": label(title[:160], "Financial history"),
            "keys": [keys[ref] for ref in refs],
        }
        if spec.get("type") in ("line", "bar", "area"):
            chart["type"] = spec["type"]
        elif spec.get("bars") is True:
            chart["type"] = "bar"
        limit = spec.get("limit")
        if type(limit) is int and 1 <= limit <= 1300:
            chart["limit"] = limit
        for field in ("from", "to"):
            if field in spec:
                chart[field] = date.fromisoformat(spec[field]).isoformat()
        if "from" in spec and "to" in spec and spec["from"] > spec["to"]:
            return ""
        return "```portfolio\n" + json.dumps(chart, ensure_ascii=False) + "\n```"
    except (ValueError, KeyError, TypeError, RecursionError):
        return ""


def _passage(text: str) -> str:
    text = re.sub(r"<!--.*?(?:-->|\Z)", "", text, flags=re.S)
    text = re.sub(r"!?\[([^\]\n]*)\]\([^)\n]*\)", r"\1", text)
    text = re.sub(r"(?m)^\s*\[[^\]\n]+\]:[^\n]*", "", text)
    text = _LINK.sub("", text)
    text = re.sub(r"<[^>\n]*>", "", text)
    # Drop a whole paragraph (including a complete table) rather than masking a
    # number and leaving the rest of the same personal disclosure intact.
    parts = []
    for p in re.split(r"\n\s*\n", text):
        plain = re.sub(r"[*_#|~\s]+", " ", p)
        if _PRIVATE.search(p) or _PRIVATE.search(plain) or _ID.search(p) or "```" in p:
            parts.append(_HIDDEN)
        elif p.strip():
            parts.append(p.strip())
    return "\n\n".join(parts)


def prose(markdown: str | None, keys: dict[str, str]) -> str:
    if not markdown:
        return ""
    text = unicodedata.normalize("NFKC", markdown).replace("\r\n", "\n")
    parts = _FENCE.split(text)
    return "\n\n".join(
        filter(
            None,
            (
                (_figure(chunk, keys) or "[Chart unavailable for this listing]")
                if i % 2
                else _passage(chunk)
                for i, chunk in enumerate(parts)
            ),
        )
    )


class VisitorObservation(s.Contract):
    day: date
    value: s.FixedDecimal
    source: str


class VisitorSeries(s.Contract):
    key: str
    label: str
    unit: str
    points: list[VisitorObservation]


def publish_series(series: list[paper_data.Series]) -> list[VisitorSeries]:
    names = {
        "annual": "Reported",
        "quarterly": "Reported",
        "actual": "Reported",
        "estimate": "Consensus",
        "guidance": "Guidance",
        "model": "Accepted model",
        "segment": "Operating data",
        "price": "Daily close",
        "fair": "Accepted fair value",
    }
    result = []
    for row in series:
        group = row.key.split(":")[0]
        if group not in names or not row.points:
            continue
        result.append(
            VisitorSeries(
                key=series_key(row.key),
                label=label(row.label),
                unit=label(row.unit),
                points=[
                    VisitorObservation(day=p.day, value=p.value, source=names[group])
                    for p in row.points
                ],
            )
        )
    return result
