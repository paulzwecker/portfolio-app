"""Discover held-company earnings releases from reviewed issuer and EDGAR sources."""

import calendar
import json
import re
from dataclasses import dataclass
from datetime import UTC, date, datetime
from html.parser import HTMLParser
from urllib.parse import urlsplit
from urllib.request import Request, build_opener

from portfolio_api.source_documents import SEC_ARCHIVES_BASE, SEC_SUBMISSIONS_BASE, _NoSecRedirects


@dataclass(frozen=True)
class Issuer:
    cik: str | None
    baseline: str
    baseline_date: date
    sec_listing: str | None = None


# Public issuer crosswalk and last reviewed release for the initial cohort.
ISSUERS = {
    "NASDAQ:BKNG": Issuer("0001075531", "0001075531-26-000044", date(2026, 11, 3)),
    "NASDAQ:GOOGL": Issuer("0001652044", "0001652044-26-000080", date(2026, 10, 28)),
    "NASDAQ:AMZN": Issuer("0001018724", "0001018724-26-000038", date(2026, 10, 29)),
    "NYSE:MA": Issuer("0001141391", "0001141391-26-000122", date(2026, 10, 29)),
    "NASDAQ:MSFT": Issuer("0000789019", "0001193125-26-436122", date(2026, 10, 28)),
}


# These dossiers are discovered without sending a release to the legacy DCF agent.
RESULT_ISSUERS = {
    "AMS:ADYEN": Issuer(None, "ADYEN-2026-Q3", date(2026, 10, 28)),
    # The EDGAR listing verifies the issuer. The model and quote stay in Amsterdam.
    "AMS:ASML": Issuer("0000937966", "0001628280-26-065813", date(2026, 10, 14), "NASDAQ:ASML"),
    "NASDAQ:DLO": Issuer("0001846832", "0001846832-26-000037", date(2026, 11, 12)),
}


BASELINE_SOURCES = {
    "NASDAQ:AMZN": (
        "https://ir.aboutamazon.com/news-release/news-release-details/2026/Ama"
        "zon-com-Announces-Third-Quarter-Results/"
    ),
    "NASDAQ:BKNG": (
        "https://www.bookingholdings.com/wp-content/uploads/2026/11/Q3-26-BKNG"
        "-Earnings-Release-Final.pdf"
    ),
    "NASDAQ:GOOGL": (
        "https://abc.xyz/investor/events/event-details/2026/2026-Q3-Earnings-C"
        "all-2026-Ujou16CTw9/default.aspx"
    ),
    "NYSE:MA": (
        "https://investor.mastercard.com/files/content_files/3Q26-Mastercard-Earnings-Release.pdf"
    ),
    "NASDAQ:MSFT": ("https://www.microsoft.com/en-us/investor/events/fy-2027/earnings-fy-2027-q1"),
}


@dataclass(frozen=True)
class Filing:
    accession: str
    filed: date
    folder: str
    issuer_url: str | None = None
    period_end: date | None = None
    body: str | None = None
    amendment: bool = False


def fetch(url: str, user_agent: str, *, max_bytes: int = 8_000_000) -> bytes:
    request = Request(url, headers={"User-Agent": user_agent, "Accept-Encoding": "identity"})
    with build_opener(_NoSecRedirects()).open(request, timeout=12) as response:
        result: bytes = response.read(max_bytes + 1)
    if len(result) > max_bytes:
        raise ValueError("Source response exceeds the release size limit")
    return result


def announcements(listing: str, user_agent: str, *, baseline_reviewed: bool) -> list[Filing]:
    issuer = RESULT_ISSUERS[listing] if listing in RESULT_ISSUERS else ISSUERS[listing]
    if listing == "AMS:ADYEN":
        cutoff = date(2026, 9, 30) if baseline_reviewed else date(2026, 6, 30)
        return adyen_announcements(user_agent, cutoff)
    if issuer.cik is None:
        raise ValueError("Missing SEC issuer identity")
    payload = json.loads(fetch(f"{SEC_SUBMISSIONS_BASE}/CIK{issuer.cik}.json", user_agent))
    identities = {
        f"{exchange.upper()}:{ticker}"
        for ticker, exchange in zip(payload["tickers"], payload["exchanges"], strict=True)
    }
    if (issuer.sec_listing or listing) not in identities or int(payload["cik"]) != int(issuer.cik):
        raise ValueError("SEC submissions identity differs from held listing")
    recent = payload["filings"]["recent"]
    result = []
    for index, (form, items, accession, filed) in enumerate(
        zip(
            recent["form"],
            recent["items"],
            recent["accessionNumber"],
            recent["filingDate"],
            strict=True,
        )
    ):
        day = date.fromisoformat(filed)
        if (
            day < issuer.baseline_date
            or day > datetime.now(UTC).date()
            or (baseline_reviewed and accession == issuer.baseline)
        ):
            continue
        end = None
        if listing in RESULT_ISSUERS:
            if form != "6-K" or not quarterly_sec_primary(
                listing.split(":")[1], recent["primaryDocument"][index]
            ):
                continue
            end = date.fromisoformat(recent["reportDate"][index])
            if end > day:
                raise ValueError("SEC report end follows filing date")
        elif form not in {"8-K", "8-K/A"} or "2.02" not in re.split(r"[,;\s]+", items):
            continue
        if not re.fullmatch(r"\d{10}-\d{2}-\d{6}", accession):
            raise ValueError("Invalid SEC accession")
        folder = f"{SEC_ARCHIVES_BASE}/{int(issuer.cik)}/{accession.replace('-', '')}/"
        result.append(Filing(accession, day, folder, period_end=end, amendment=form == "8-K/A"))
    return sorted(result, key=lambda item: (item.filed, item.accession))


def quarterly_sec_primary(ticker: str, filename: str) -> bool:
    # An AGM, buyback or other 6-K is not a new quarterly release.
    patterns = {
        "ASML": r"form6-kquarterlyfilings?\.html?",
        "DLO": r"dlo_6kx[1-4]qx20[0-9]{2}\.html?",
    }
    pattern = patterns.get(ticker)
    return pattern is not None and re.fullmatch(pattern, filename, re.I) is not None


class AdyenFinancials(HTMLParser):
    """Accept only period-labelled results links on the issuer's Financials index."""

    release = re.compile(
        r"https://www\.adyen\.com/press-and-media/adyen-publishes-"
        r"(q[1-4]|h[12])-(20[0-9]{2})-(?:business-update|financial-results)(?:-[a-z0-9-]+)?"
    )

    def __init__(self) -> None:
        super().__init__()
        self.urls: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        href = dict(attrs).get("href") or ""
        if tag == "a" and self.release.fullmatch(href):
            self.urls.add(href)


def adyen_announcements(
    user_agent: str, after: date, *, quarterly_only: bool = False
) -> list[Filing]:
    index = AdyenFinancials()
    index.feed(fetch("https://investors.adyen.com/financials", user_agent).decode("utf-8-sig"))
    if not index.urls:
        raise ValueError("Adyen financials index contained no recognised releases")
    result = []
    today = datetime.now(UTC).date()
    for url in sorted(index.urls):
        match = index.release.fullmatch(url)
        assert match is not None
        label, year = match[1].upper(), int(match[2])
        if quarterly_only and label[0] != "Q":
            continue
        month = int(label[1]) * (3 if label[0] == "Q" else 6)
        end = date(year, month, calendar.monthrange(year, month)[1])
        accession = f"ADYEN-{year}-{label}"
        if not after < end <= today:
            continue
        raw = fetch(url, user_agent)
        body = visible_text(raw)
        pub = re.search(
            r"Amsterdam\s*·\s*([a-z]+) (\d{1,2})(?:st|nd|rd|th)?, (20\d{2})", body, re.I
        )
        if pub is None or not re.search(
            rf"Adyen publishes {label} {year} (?:business update|financial results)", body, re.I
        ):
            raise ValueError("Could not verify Adyen release title and publication date")
        day = datetime.strptime(" ".join(pub.groups()), "%B %d %Y").date()
        if not end <= day <= today:
            raise ValueError("Adyen publication date outside the reported period or current date")
        result.append(Filing(accession, day, "", url, end, body))
    return sorted(result, key=lambda item: (item.filed, item.accession))


class ExhibitIndex(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.cells: list[str] = []
        self.href = ""
        self.cell = False
        self.files: list[tuple[str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "tr":
            self.cells = []
            self.href = ""
        elif tag == "td":
            self.cell = True
            self.cells.append("")
        elif tag == "a" and self.cell:
            self.href = dict(attrs).get("href") or ""

    def handle_data(self, data: str) -> None:
        if self.cell:
            self.cells[-1] += data

    def handle_endtag(self, tag: str) -> None:
        if tag == "td":
            self.cell = False
        elif tag == "tr" and len(self.cells) >= 4 and self.cells[3].strip().startswith("EX-99"):
            self.files.append((" ".join(self.cells[1:4]), self.href))


class ExhibitText(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []
        self.hidden = 0

    def handle_data(self, data: str) -> None:
        if not self.hidden:
            self.parts.append(data)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in {"style", "script", "ix:header", "head"}:
            self.hidden += 1
        if tag in {"p", "tr", "td", "div", "br", "li"}:
            self.parts.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag in {"style", "script", "ix:header", "head"}:
            self.hidden = max(0, self.hidden - 1)
        if tag in {"p", "td", "div", "tr", "li"}:
            self.parts.append(" ")


def release_url(filing: Filing, user_agent: str) -> str:
    if filing.issuer_url is not None:
        if not AdyenFinancials.release.fullmatch(filing.issuer_url):
            raise ValueError("Unexpected issuer URL")
        return filing.issuer_url
    index = ExhibitIndex()
    index.feed(fetch(f"{filing.folder}{filing.accession}-index.htm", user_agent).decode("utf-8"))
    candidates = [
        item
        for item in index.files
        if re.search(r"earnings|press[ ._-]?release|results|withguidance", item[0], re.I)
    ]
    if filing.folder.startswith(f"{SEC_ARCHIVES_BASE}/1846832/"):
        # dLocal's EX-99.3 and EX-99.4 are reports and presentations. EX-99.1 is the release.
        candidates = [row for row in candidates if row[0].split()[-1] == "EX-99.1"]
    if not candidates and len(index.files) == 1:
        candidates = index.files
    if len(candidates) != 1:
        raise ValueError("Earnings exhibit could not be identified uniquely")
    href = candidates[0][1]
    prefix = urlsplit(filing.folder).path
    filename = href.removeprefix(prefix)
    if not re.fullmatch(r"[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.html?", filename, re.I):
        raise ValueError("Unexpected earnings exhibit path")
    return filing.folder + filename


def visible_text(raw: bytes) -> str:
    parser = ExhibitText()
    parser.feed(raw.decode("utf-8-sig"))
    return " ".join("".join(parser.parts).split())


def release_text(filing: Filing, user_agent: str) -> tuple[str, str]:
    url = release_url(filing, user_agent)
    body = filing.body if filing.body is not None else visible_text(fetch(url, user_agent))
    if not re.search(r"quarter|financial results|year ended", body, re.I):
        raise ValueError("Exhibit does not contain identifiable financial results")
    return url, body
