"""Retrospective session dates for replaying the effective journal at read time."""

from bisect import bisect_right
from datetime import date, timedelta
from functools import lru_cache

from dateutil.easter import easter  # type: ignore[import-untyped]

DAY = timedelta(days=1)
# Repository venue codes and their ISO 10383 MICs. Unsupported venues require
# direct evidence on the valuation date, even on a weekend.
VENUES = {
    "AMS": "XAMS",
    "ARCX": "XNYS",  # NYSE Arca equities follow the US cash-equity sessions.
    "ASX": "XASX",
    "BIT": "XMIL",
    "CPH": "XCSE",
    "ETR": "XETR",
    "LON": "XLON",
    "NASDAQ": "XNAS",
    "NYSE": "XNYS",
    "PAR": "XPAR",
    "XETRA": "XETR",
}


@lru_cache(maxsize=128)
def _sessions(mic: str, year: int) -> tuple[date, ...]:
    from exchange_calendars import get_calendar  # type: ignore[import-untyped]
    from exchange_calendars.errors import CalendarError  # type: ignore[import-untyped]

    try:
        calendar = get_calendar(mic, start=date(year, 1, 1), end=date(year, 12, 31))
    except (CalendarError, ValueError, OverflowError):
        # The maintained calendar has no supported schedule for this range.
        return ()
    return tuple(stamp.date() for stamp in calendar.sessions)


@lru_cache(maxsize=65536)
def closing_session(venue: str, day: date) -> date:
    mic = VENUES.get(venue, venue)
    if len(mic) != 4 or not mic.isascii() or not mic.isalpha():
        return day
    sessions = _sessions(mic, day.year)
    if not sessions:
        return day
    i = bisect_right(sessions, day)
    if i:
        return sessions[i - 1]
    prior = _sessions(mic, day.year - 1)
    return prior[-1] if prior else day


@lru_cache(maxsize=16384)
def ecb_session(day: date) -> date:
    # The current TARGET closing-day convention applies from 2002. Older
    # periods need a same-day reference rate unless independently supported.
    while day.year >= 2002:
        sunday = easter(day.year)
        if (
            day.weekday() < 5
            and (day.month, day.day) not in {(1, 1), (5, 1), (12, 25), (12, 26)}
            and day not in (sunday - 2 * DAY, sunday + DAY)
        ):
            break
        day -= DAY
    return day
