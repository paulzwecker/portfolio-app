"""Preview or append one reviewed historical ECB currency/window using the market worker."""

from __future__ import annotations

import argparse
import asyncio
import json
from datetime import UTC, date, datetime

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from portfolio_api.database import create_database_engine
from portfolio_api.database_write_target import (
    CLOUD_MARKET_WRITE_OPERATION,
    verify_database_read_target,
    verify_database_write_target,
)
from portfolio_api.domain.models import FxObservation, MarketDataBatch
from portfolio_api.ecb_reference import (
    ECB_PAIRS,
    ECB_PROVIDER_ID,
    MAX_WINDOW_DAYS,
    build_ecb_fx_report,
)
from portfolio_api.health import check_readiness
from portfolio_api.market_data_ingestion import apply_provider_import
from portfolio_api.market_data_startup import ADVISORY_LOCK_KEY, ADVISORY_LOCK_NAMESPACE
from portfolio_api.migrations import expected_heads
from portfolio_api.settings import Settings


class HistoricalFxError(ValueError):
    """An operator-visible historical FX check failed."""


def backfill(
    session: Session, *, currency: str, start: date, end: date, apply_digest: str | None
) -> dict[str, object]:
    if (currency, "EUR") not in ECB_PAIRS:
        raise HistoricalFxError("Unsupported ECB pair")
    if end >= datetime.now(UTC).date() or not 1 <= (end - start).days + 1 <= MAX_WINDOW_DAYS:
        raise HistoricalFxError("Select a closed, historical window of at most 366 days")
    report = asyncio.run(
        build_ecb_fx_report(session, start_date=start, end_date=end, fx_pairs={(currency, "EUR")})
    )
    if len(report["plans"]) != 1 or report["fx_fetch_failures"]:
        raise HistoricalFxError("Official source unavailable")
    plan = report["plans"][0]
    if not plan["fx"] or plan["report"]["rejected_pairs"]:
        raise HistoricalFxError("No verified ECB observations")
    digest = plan["batch"]["source_digest"]
    if apply_digest is not None and digest != apply_digest:
        raise HistoricalFxError("Source changed since preview")
    if apply_digest is not None and not session.scalar(
        text("SELECT pg_try_advisory_xact_lock(:namespace,:key)"),
        {"namespace": ADVISORY_LOCK_NAMESPACE, "key": ADVISORY_LOCK_KEY},
    ):
        raise HistoricalFxError("Another market refresh is active")
    rates = {row["effective_at"]: row["source_ref"] for row in plan["fx"]}
    observed = session.execute(
        select(FxObservation.effective_at, FxObservation.source_ref).where(
            FxObservation.provider == ECB_PROVIDER_ID,
            FxObservation.base_currency == currency,
            FxObservation.quote_currency == "EUR",
            FxObservation.effective_at.in_(rates),
        )
    ).all()
    # Existing corrections require a separate historical source review.
    if any(rates[day] != source_ref for day, source_ref in observed):
        raise HistoricalFxError("Conflicting ECB history already exists in this window")
    exists = session.scalar(
        select(MarketDataBatch.id).where(
            MarketDataBatch.source_digest == digest,
            MarketDataBatch.normalizer_version == plan["batch"]["normalizer_version"],
        )
    )
    missing = len(rates) - len({day for day, _ in observed})
    if exists and missing:
        raise HistoricalFxError("Stored source batch has incomplete FX rows")
    result: dict[str, object] = {
        "status": "PREVIEW",
        "currency": currency,
        "source_digest": digest,
        "source_rows": len(rates),
        "missing_rows": missing,
        "batch_present": exists is not None,
        "warnings": len(plan["report"]["normalization_warnings"]),
    }
    if apply_digest is not None:
        applied = apply_provider_import(session, report)
        receipt = applied["persistence"]["batches"][0]
        written = applied["persistence"]["inserted_totals"]["fx_observations"]
        if written != missing:
            raise HistoricalFxError("Inserted FX count differs from preview")
        result.update(status=receipt["status"], inserted=written)
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--currency", required=True, choices=sorted(base for base, _ in ECB_PAIRS))
    parser.add_argument("--start", type=date.fromisoformat, required=True)
    parser.add_argument("--end", type=date.fromisoformat, required=True)
    parser.add_argument("--apply-digest", help="Exact source digest returned by preview")
    args = parser.parse_args()
    settings = Settings()
    apply = args.apply_digest is not None
    engine = create_database_engine(
        settings,
        read_only=not apply,
        write_operation=CLOUD_MARKET_WRITE_OPERATION,
        write_operation_kind="ingestion",
    )
    if engine is None:
        print(json.dumps({"status": "BLOCKED", "reason": "DATABASE_URL_REQUIRED"}))
        return 2
    try:
        if apply:
            verify_database_write_target(engine)
        else:
            verify_database_read_target(
                engine, required_tables=("fx_observations", "market_data_batches")
            )
        if check_readiness(engine, expected_heads()).status != "ok":
            raise HistoricalFxError("Database schema is not current")
        with Session(engine) as session, session.begin():
            result = backfill(
                session,
                currency=args.currency,
                start=args.start,
                end=args.end,
                apply_digest=args.apply_digest,
            )
        print(json.dumps(result))
        return 0
    except HistoricalFxError as error:
        print(json.dumps({"status": "BLOCKED", "reason": str(error)}))
        return 2
    except Exception as error:
        print(json.dumps({"status": "BLOCKED", "error_type": type(error).__name__}))
        return 2
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
