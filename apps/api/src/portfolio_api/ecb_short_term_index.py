"""Read the ECB's compounded €STR index for historical EUR risk analytics."""

import csv
import io
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from time import monotonic
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, build_opener

from portfolio_api.ecb_reference import _NoRedirect

SERIES = "EST.B.EU000A2QQF08.CI"
SOURCE_URL = f"https://data.ecb.europa.eu/data/datasets/EST/{SERIES}"
MAX_BODY = 600_000


def parse_index(body: bytes, start: date, through: date) -> dict[date, Decimal]:
    if len(body) > MAX_BODY:
        raise ValueError("€STR response exceeds the expected bound")
    reader = csv.DictReader(io.StringIO(body.decode("utf-8-sig")))
    required = {"KEY", "TIME_PERIOD", "OBS_VALUE", "OBS_STATUS"}
    if not required.issubset(reader.fieldnames or []):
        raise ValueError("Missing €STR series fields")
    result: dict[date, Decimal] = {}
    for row in reader:
        if row["KEY"] != SERIES:
            raise ValueError("Unexpected ECB series")
        day = date.fromisoformat(row["TIME_PERIOD"])
        if not start <= day <= through:
            raise ValueError("ECB observation outside the requested period")
        if not row["OBS_VALUE"] or row["OBS_STATUS"] != "A":
            continue
        value = Decimal(row["OBS_VALUE"])
        if not value.is_finite() or value <= 0 or (day in result and result[day] != value):
            raise ValueError("Conflicting or invalid ECB index observation")
        result[day] = value
    return result


@lru_cache(maxsize=8)
def _read_index(through: date, cache_bucket: int) -> dict[date, Decimal]:
    # One common request serves all three UI periods. The time bucket also bounds
    # how long a failed retrieval is reused.
    start = through - timedelta(weeks=157)
    query = urlencode({"startPeriod": start, "endPeriod": through, "format": "csvdata"})
    request = Request(
        f"https://data-api.ecb.europa.eu/service/data/EST/{SERIES.removeprefix('EST.')}?{query}",
        headers={"Accept": "text/csv", "User-Agent": "PortfolioResearch EUR risk metrics/1.0"},
    )
    try:
        with build_opener(_NoRedirect()).open(request, timeout=4) as response:
            return parse_index(response.read(MAX_BODY + 1), start, through)
    except (URLError, OSError, ValueError, InvalidOperation, TypeError, csv.Error):
        return {}


def compounded_estr(through: date) -> dict[date, Decimal]:
    return _read_index(through, int(monotonic() // 600))
