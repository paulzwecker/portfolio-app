"""Resolve the holdings close from immutable workflow run metadata."""

import sys
from datetime import UTC, date, datetime, time, timedelta

from portfolio_api.holdings_close_dates import NEW_YORK, latest_closed_weekday


def close_date(created_at: datetime, schedule: str, requested: str) -> date:
    if created_at.utcoffset() is None:
        raise ValueError("The workflow creation timestamp must include its UTC offset.")
    if not schedule:
        latest = latest_closed_weekday(created_at)
        if not requested:
            return latest
        day = date.fromisoformat(requested)
        if day.isoformat() != requested or day.weekday() > 4 or day > latest:
            raise ValueError(
                "Expected a completed New York weekday in YYYY-MM-DD format."
            )
        return day

    # GitHub exposes the matching cron, but not a nominal trigger timestamp.
    # Resolve its last occurrence as of run creation, including delayed starts and reruns.
    zone = {"30 17 * * 1-5": NEW_YORK, "17 8 * * 2-6": UTC}[schedule]
    minute, hour, _, _, weekdays = schedule.split()
    first, last = map(int, weekdays.split("-"))
    local = created_at.astimezone(zone)
    tick = datetime.combine(local.date(), time(int(hour), int(minute)), zone)
    if tick > local:
        tick -= timedelta(days=1)
    while not first <= tick.isoweekday() <= last:
        tick -= timedelta(days=1)
    return latest_closed_weekday(tick)


if __name__ == "__main__":
    created, schedule, requested = sys.argv[1:]
    print(close_date(datetime.fromisoformat(created), schedule, requested))
