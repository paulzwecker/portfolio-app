"""Replay ASML FY2025 gross margins against management's preceding quarterly outlook.

From the app repository: PYTHONPATH=apps/api/src python scripts/models/replay_asml_margin_band.py
Inputs are transcribed public releases. The as-of dates reconstruct the historical
sequence for the native comparison; they are not historical Portfolio capture receipts.
"""

import json
from datetime import UTC, date, datetime, time
from decimal import Decimal
from uuid import NAMESPACE_URL, uuid5

from portfolio_api.earnings_comparison import ReleaseRead, _review_row
from portfolio_api.earnings_expectations import (
    CapturedObservation,
    ExpectationCaptureRead,
)

IR = "https://investor.asml.com/news-releases/news-release-details/"
PERIODS = [
    # Fiscal end, guidance date/slug, result date/slug, low, high, reported margin.
    (
        "2025-03-30",
        "2025-01-29",
        "q4-2024",
        "2025-04-16",
        "q1-2025",
        "52",
        "53",
        "54.0",
    ),
    (
        "2025-06-29",
        "2025-04-16",
        "q1-2025",
        "2025-07-16",
        "q2-2025",
        "50",
        "53",
        "53.7",
    ),
    (
        "2025-09-28",
        "2025-07-16",
        "q2-2025",
        "2025-10-15",
        "q3-2025",
        "50",
        "52",
        "51.6",
    ),
    (
        "2025-12-31",
        "2025-10-15",
        "q3-2025",
        "2026-01-28",
        "q4-2025",
        "51",
        "53",
        "52.2",
    ),
]


def replay():
    records = []
    for number, (
        end,
        forecast_date,
        forecast,
        release_date,
        result,
        low,
        high,
        reported,
    ) in enumerate(PERIODS, 1):
        start_day, result_day = (
            date.fromisoformat(forecast_date),
            date.fromisoformat(release_date),
        )
        floor, ceiling = Decimal(low), Decimal(high)
        end_date, period = date.fromisoformat(end), f"Q{number} 2025"
        start_url = f"{IR}{forecast}-financial-results"
        result_url = f"{IR}{result}-financial-results"
        # Repeatable fixture identities, independent of production accounts or holdings.
        identity = uuid5(NAMESPACE_URL, result_url + "#margin-replay")
        shared = {
            "revision_id": identity,
            "metric": "Gross margin",
            "fiscal_period": period,
            "period_end": end_date,
            "unit": "percent",
            "basis": "consolidated US GAAP gross margin",
            "publisher": "ASML",
        }
        start = datetime.combine(start_day, time.min, tzinfo=UTC)
        expected = CapturedObservation(
            **shared,
            id=uuid5(identity, "midpoint"),
            as_of=start_day,
            retrieved_at=start,
            kind="MANAGEMENT_GUIDANCE",
            source_url=start_url,
            value=(floor + ceiling) / 2,
            locator="Next-quarter outlook, midpoint of gross margin range",
        )
        actual = CapturedObservation(
            **shared,
            id=uuid5(identity, "actual"),
            as_of=result_day,
            retrieved_at=datetime.combine(result_day, time.min, tzinfo=UTC),
            kind="REPORTED_ACTUAL",
            source_url=result_url,
            value=Decimal(reported),
            locator="Quarterly financial summary, gross margin (%)",
        )
        capture = ExpectationCaptureRead(
            id=identity,
            company_id=identity,
            model_id=identity,
            listing_id=identity,
            revision_id=identity,
            model_type="UFCF_DCF_10Y_FADE",
            reporting_period_end=end_date,
            expected_release_date=result_day,
            release_source_url=start_url,
            year_one_anchor=None,
            captured_at=start,
            assumptions=[],
            observations=[expected],
            gaps=[],
        )
        release = ReleaseRead(
            event_key=f"ASML/{end}",
            source_url=result_url,
            published_at=result_day,
            period_end=end_date,
            title=period,
        )
        row = _review_row(capture, release, result_day, actual, expected, [actual], [])
        if row.status != "CONTEXT_ONLY" or row.delta is None or row.field is not None:
            raise ValueError(f"Period failed comparable quarterly context check: {period}")
        half_width = (ceiling - floor) / 2
        exception = abs(row.delta) > half_width
        records.append(
            {
                "quarter": period,
                "fiscal_end": end,
                "guidance_date": forecast_date,
                "guidance_source": start_url,
                "lower_pct": low,
                "upper_pct": high,
                "result_date": release_date,
                "result_source": result_url,
                "actual_pct": reported,
                "native_comparison_status": row.status,
                "difference_from_midpoint_pp": str(row.delta),
                "rule_flags_review": exception,
            }
        )
    return {
        "scope": "All four ASML FY2025 quarters, management's preceding gross margin range",
        "method": (
            "Retrospective transcription of issuer inputs with reconstructed capture dates. "
            "Portfolio's earnings comparison computes the like-for-like delta. Flag if its "
            "absolute value exceeds half the published range width. This replay measures the "
            "fixed rule on supplied figures."
        ),
        "quarters": records,
        "outside_range": sum(rec["rule_flags_review"] for rec in records),
    }


if __name__ == "__main__":
    print(json.dumps(replay(), indent=2))
