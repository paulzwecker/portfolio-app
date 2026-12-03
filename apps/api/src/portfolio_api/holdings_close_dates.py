"""Dates shared by the scheduler and the held-close collector."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

NEW_YORK = ZoneInfo("America/New_York")


def latest_closed_weekday(at: datetime) -> date:
    if at.utcoffset() is None:
        raise ValueError("A timezone-aware instant is required.")
    local = at.astimezone(NEW_YORK)
    day = local.date()
    if local.time() < time(16):
        day -= timedelta(days=1)
    while day.weekday() > 4:
        day -= timedelta(days=1)
    return day
