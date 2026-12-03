"""Run one bounded cloud ingestion cycle and exit."""

from __future__ import annotations

import argparse
import json
from datetime import UTC, date, datetime
from uuid import UUID, uuid4

from portfolio_api.database import create_database_engine
from portfolio_api.market_data_startup import run_startup_refresh
from portfolio_api.recurring_operations import (
    JOB_CADENCES_SECONDS,
    _record_heartbeat,
    run_recurring_cycle,
)
from portfolio_api.settings import Settings

SUCCESS_STATUSES = frozenset({"COMPLETE", "SUCCEEDED", "SKIPPED", "NOT_DUE", "NOT_APPLICABLE"})
KNOWN_STATUSES = SUCCESS_STATUSES | {"PARTIAL", "FAILED", "BLOCKED", "DISABLED", "RUNNING"}


def _summary(report: dict[str, object]) -> dict[str, object]:
    """Keep source payloads and free-text errors out of the cloud command output."""
    status = report.get("operation_status", report.get("status"))
    result: dict[str, object] = {
        "status": status if isinstance(status, str) and status in KNOWN_STATUSES else "FAILED"
    }
    for field in ("error_type", "failure_code"):
        value = report.get(field)
        if isinstance(value, str) and value.isidentifier() and len(value) <= 80:
            result[field] = value
    # run_startup_refresh nests the sanitized domain outcomes inside its report.
    details = report.get("report", report)
    if not isinstance(details, dict):
        details = report
    close_history = details.get("close_history")
    if isinstance(close_history, str) and close_history.isidentifier() and len(close_history) <= 80:
        result["close_history"] = close_history
        if (
            close_history not in {"READY", "ALREADY_RECORDED"}
            and result["status"] in SUCCESS_STATUSES
        ):
            result["status"] = "PARTIAL"
    domains = details.get("domains")
    if isinstance(domains, list):
        result["domains"] = {
            row["domain"]: row["status"]
            for row in domains
            if isinstance(row, dict)
            and row.get("domain") in {"MARKET_DATA", "CORPORATE_ACTIONS", "FX"}
            and row.get("status") in KNOWN_STATUSES
        }
        for row in domains:
            if not isinstance(row, dict) or row.get("domain") != "MARKET_DATA":
                continue
            provider = row.get("report")
            facts = provider.get("domain_report") if isinstance(provider, dict) else None
            coverage = facts.get("held_close_coverage") if isinstance(facts, dict) else None
            if isinstance(coverage, dict) and all(
                type(coverage.get(key)) is int
                for key in ("required", "received", "one_day_requests")
            ):
                result["close_price_coverage"] = {
                    key: coverage[key] for key in ("required", "received", "one_day_requests")
                }
    if details.get("reused_provider_run") is True:
        result["reused_provider_run"] = True
    jobs = report.get("jobs")
    if "jobs" in report:
        summaries: list[dict[str, object]] = []
        if not isinstance(jobs, list):
            result["status"] = "FAILED"
            return result
        for job in jobs:
            if not isinstance(job, dict):
                result["status"] = "FAILED"
                continue
            name = job.get("job_name")
            known_job = isinstance(name, str) and name in JOB_CADENCES_SECONDS
            job_status = job.get("operation_status", job.get("status"))
            summaries.append(
                {
                    "job_name": name if known_job else "UNKNOWN",
                    "status": job_status
                    if known_job and isinstance(job_status, str) and job_status in KNOWN_STATUSES
                    else "FAILED",
                }
            )
        result["jobs"] = summaries
        if any(item["status"] not in SUCCESS_STATUSES for item in summaries):
            result["status"] = (
                "PARTIAL"
                if any(item["status"] in SUCCESS_STATUSES for item in summaries)
                else "FAILED"
            )
    manual = report.get("manual_request")
    if manual is not None:
        manual_status = manual.get("status") if isinstance(manual, dict) else None
        known_manual = (
            SUCCESS_STATUSES
            | {"IDLE", "DEFERRED", "REQUEST_NOT_READY"}
            | {"PARTIAL", "FAILED", "BLOCKED"}
        )
        safe_status = (
            manual_status
            if isinstance(manual_status, str) and manual_status in known_manual
            else "FAILED"
        )
        result["manual_request"] = {"status": safe_status}
        if safe_status not in SUCCESS_STATUSES | {"IDLE", "DEFERRED", "REQUEST_NOT_READY"}:
            result["status"] = "PARTIAL" if safe_status == "PARTIAL" else "FAILED"
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--scope",
        choices=(
            "market-data",
            "provider-data",
            "sec-data",
            "public-market-data",
            "all-operations",
        ),
        default="market-data",
        help="Market/FX by default. SEC-only also drains at most one queued SEC request.",
    )
    target = parser.add_mutually_exclusive_group()
    target.add_argument(
        "--portfolio-id", type=UUID, help="Refresh prices for exact positive holdings."
    )
    target.add_argument(
        "--company-id", type=UUID, help="Limit a market-data cycle to one tracked company."
    )
    parser.add_argument("--refresh-slot", help="Stable identity for an intraday market cycle.")
    parser.add_argument(
        "--holdings-fx-only",
        action="store_true",
        help="Refresh ECB rates for the selected holdings snapshot.",
    )
    parser.add_argument(
        "--close-cycle", type=int, help="Record a workflow run’s dated held-market inputs."
    )
    parser.add_argument(
        "--close-date", type=date.fromisoformat, help="Closed weekday to collect in New York."
    )
    parser.add_argument("--history-start", type=date.fromisoformat)
    args = parser.parse_args(argv)
    if args.close_cycle is not None and (
        args.close_cycle < 1 or args.portfolio_id is None or args.scope != "market-data"
    ):
        parser.error(
            "--close-cycle requires a positive run ID and --scope market-data --portfolio-id"
        )
    if args.close_date is not None and args.close_cycle is None:
        parser.error("--close-date requires --close-cycle")
    if args.holdings_fx_only and (args.portfolio_id is None or args.scope != "market-data"):
        parser.error("--holdings-fx-only requires --portfolio-id and --scope market-data")
    if args.history_start and (args.company_id is None or args.scope != "market-data"):
        parser.error("--history-start requires a single company in the market-data scope")
    if (
        args.portfolio_id is not None or args.company_id is not None or args.refresh_slot
    ) and args.scope != "market-data":
        parser.error("--company-id requires --scope market-data")
    settings = Settings()
    if not settings.cloud_ingestion_enabled:
        print(json.dumps({"status": "DISABLED", "reason": "CLOUD_INGESTION_ENABLED=false"}))
        return 0
    if not settings.recurring_operations_enabled:
        print(json.dumps({"status": "BLOCKED", "reason": "RECURRING_OPERATIONS_ENABLED=false"}))
        return 2

    reports: dict[str, object] = {}
    if args.scope not in {"sec-data", "public-market-data"}:
        try:
            reports["market_data"] = run_startup_refresh(
                settings,
                allow_local_proxy_bypass=False,
                cloud_incremental=True,
                company_id=args.company_id,
                portfolio_id=args.portfolio_id,
                holdings_fx_only=args.holdings_fx_only,
                refresh_slot=args.refresh_slot,
                history_start=args.history_start,
                **({"close_date": args.close_date} if args.close_date is not None else {}),
                **({"close_cycle": args.close_cycle} if args.close_cycle is not None else {}),
            )
        except Exception as error:
            reports["market_data"] = {"status": "FAILED", "error_type": type(error).__name__}

    if args.scope != "market-data":
        engine = None
        instance_id = uuid4()
        started_at = datetime.now(UTC)
        error_type: str | None = None
        try:
            engine = create_database_engine(
                settings,
                write_operation=(
                    "scheduled_sec_ingestion"
                    if args.scope == "sec-data"
                    else "cloud_cron_ingestion"
                ),
                write_operation_kind="ingestion",
            )
            if engine is None:
                reports["recurring_operations"] = {"status": "BLOCKED"}
            else:
                reports["recurring_operations"] = run_recurring_cycle(
                    settings,
                    engine=engine,
                    instance_id=instance_id,
                    process_started_at=started_at,
                    provider_only=args.scope == "provider-data",
                    sec_only=args.scope == "sec-data",
                    public_market_only=args.scope == "public-market-data",
                )
        except Exception as error:
            error_type = type(error).__name__
            reports["recurring_operations"] = {
                "status": "FAILED",
                "error_type": error_type,
            }
        finally:
            if engine is not None:
                try:
                    _record_heartbeat(
                        engine,
                        instance_id,
                        started_at=started_at,
                        now_at=datetime.now(UTC),
                        status="STOPPED",
                        error=error_type,
                        stopped=True,
                    )
                except Exception as error:
                    reports["heartbeat"] = {"status": "FAILED", "error_type": type(error).__name__}
                engine.dispose()

    summaries = {
        name: _summary(report) if isinstance(report, dict) else {"status": "FAILED"}
        for name, report in reports.items()
    }
    if args.close_cycle is not None:
        market = summaries["market_data"]
        if args.close_date is not None:
            market["close_date"] = args.close_date.isoformat()
        domains = market.get("domains")
        # A reviewed corporate action can need follow-up even when every final price is present.
        if (
            not args.holdings_fx_only
            and market["status"] == "PARTIAL"
            and market.get("close_history") in {"READY", "ALREADY_RECORDED"}
            and isinstance(domains, dict)
            and domains.get("MARKET_DATA") == "COMPLETE"
            and domains.get("CORPORATE_ACTIONS") == "PARTIAL"
            and set(domains) == {"MARKET_DATA", "CORPORATE_ACTIONS"}
        ):
            market["status"] = "COMPLETE"
        if "close_history" not in market:
            if market["status"] == "NOT_APPLICABLE":
                market["close_history"] = "NO_HELD_INPUTS_REQUIRED"
            else:
                market["close_history"] = "CLOSE_INPUTS_NOT_RECORDED"
                if market["status"] in SUCCESS_STATUSES:
                    market["status"] = "PARTIAL"
    print(json.dumps({"scope": args.scope, "operations": summaries}, sort_keys=True), flush=True)
    return int(any(report["status"] not in SUCCESS_STATUSES for report in summaries.values()))


if __name__ == "__main__":
    raise SystemExit(main())
