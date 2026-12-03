"""Preview or append a privately reconciled portfolio performance report."""

import argparse
import hashlib
import json
from datetime import timedelta
from itertools import pairwise
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from portfolio_api.database import create_database_engine
from portfolio_api.database_write_target import (
    DatabaseWriteTargetError,
    verify_database_read_target,
    verify_database_write_target,
)
from portfolio_api.domain.models import PortfolioGainHistory, now
from portfolio_api.domain.schemas import GainHistory
from portfolio_api.health import check_readiness
from portfolio_api.migrations import expected_heads
from portfolio_api.portfolio_performance import (
    PublishedAccountMarks,
    PublishedSecurityCapital,
    _security_growth,
    account_performance,
    apply_security_capital,
    gain_points_digest,
)
from portfolio_api.settings import Settings


class PublicationError(ValueError):
    """Safe operator diagnostic without source values."""


class ReviewedReport(GainHistory):
    security_capital_history: PublishedSecurityCapital | None = None
    account_history: PublishedAccountMarks | None = None


def _validate(raw: dict[str, Any], portfolio_id: UUID) -> ReviewedReport:
    report = ReviewedReport.model_validate(raw)
    if report.portfolio_id != portfolio_id:
        raise PublicationError("Portfolio does not match the selected portfolio.")
    if (
        report.securities_source == "TRANSACTIONS"
        or report.quantity_differences
        or report.has_published_securities
    ):
        raise PublicationError(
            "A calculated securities response cannot be published as source evidence."
        )
    if report.account_points or any(
        p.model_dump(exclude={"day", "gain"}, exclude_none=True) for p in report.points
    ):
        raise PublicationError(
            "Supply original gain points and source marks, never computed fields."
        )
    if report.security_capital_history is not None:
        marks = report.security_capital_history.marks
        apply_security_capital(report, report.security_capital_history)
        gains = {p.day: p.gain for p in report.points}
        for previous, current in pairwise(marks):
            start_gain, end_gain = gains[previous.day], gains[current.day]
            if (
                current.day - previous.day == timedelta(days=1)
                and start_gain is not None
                and end_gain is not None
                and previous.covered_market_value is not None
                and current.covered_market_value is not None
                and previous.cumulative_purchases is not None
                and current.cumulative_purchases is not None
                and _security_growth(previous, current, end_gain - start_gain) is None
            ):
                raise PublicationError(
                    "Complete source marks imply inconsistent securities proceeds."
                )
    return report


def _combine_marks(
    existing: PublishedAccountMarks | PublishedSecurityCapital | None,
    offered: PublishedAccountMarks | PublishedSecurityCapital,
) -> dict[str, Any]:
    incoming = offered.model_dump(mode="json")
    if existing is None:
        return incoming
    current = {row.day: row.model_dump() for row in existing.marks}
    combined = dict(current)
    for row in offered.marks:
        values = row.model_dump()
        previous = current.get(row.day)
        if previous is not None:
            for field, value in previous.items():
                if value is not None and values[field] is not None and value != values[field]:
                    raise PublicationError("An existing source mark would change.")
                if value is not None:
                    values[field] = value
        combined[row.day] = values
    if combined == current:
        incoming["source_ref"] = existing.source_ref
    elif existing.source_ref != offered.source_ref:
        references = existing.source_ref.splitlines() + offered.source_ref.splitlines()
        incoming["source_ref"] = "\n".join(dict.fromkeys(references))
    # Dump through the same contract to preserve exact decimal strings and ISO dates.
    incoming["marks"] = [combined[day] for day in sorted(combined)]
    return type(offered).model_validate(incoming).model_dump(mode="json")


def prepare_publication(
    current: dict[str, Any], incoming: dict[str, Any], portfolio_id: UUID
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Preserve existing data and add only verified, compatible report inputs."""
    before = _validate(current, portfolio_id)
    offered = _validate(incoming, portfolio_id)
    if offered.security_capital_history is None and offered.account_history is None:
        raise PublicationError("A sourced capital or whole-account history is required.")
    overlap = min(len(before.points), len(offered.points))
    if gain_points_digest(before.points[:overlap]) != gain_points_digest(offered.points[:overlap]):
        raise PublicationError("Overlapping published gains or dates differ.")
    if offered.excluded != before.excluded:
        raise PublicationError("The covered securities exclusions differ.")

    result = dict(current)
    if len(offered.points) > len(before.points):
        if offered.security_capital_history is None:
            raise PublicationError("A gain-series extension requires bound capital evidence.")
        marked_days = {
            mark.day
            for mark in offered.security_capital_history.marks
            if mark.covered_market_value is not None and mark.cumulative_purchases is not None
        }
        if any(p.gain is not None and p.day not in marked_days for p in offered.points[overlap:]):
            raise PublicationError("Each new gain needs dated market value and purchase evidence.")
        result.update(
            points=current["points"] + incoming["points"][overlap:],
            open_positions=offered.open_positions,
            closed_positions=offered.closed_positions,
            provisional=offered.provisional,
        )
    elif len(offered.points) == len(before.points) and (
        offered.open_positions != before.open_positions
        or offered.closed_positions != before.closed_positions
        or offered.provisional != before.provisional
    ):
        raise PublicationError("The reviewed scope differs from the published gain series.")
    if offered.security_capital_history is not None:
        capital = _combine_marks(before.security_capital_history, offered.security_capital_history)
        # A retry of an older packet can enrich earlier dates without truncating later gains.
        if len(before.points) > len(offered.points):
            capital["gain_points_sha256"] = gain_points_digest(before.points)
        result["security_capital_history"] = capital
    if offered.account_history is not None:
        result["account_history"] = _combine_marks(before.account_history, offered.account_history)

    checked = _validate(result, portfolio_id)
    account = account_performance(checked.account_history.marks) if checked.account_history else {}
    encoded = json.dumps(result, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()
    return result, {
        "report_sha256": hashlib.sha256(encoded).hexdigest(),
        "gain_points_sha256": gain_points_digest(checked.points),
        "gain_days": len(checked.points),
        "gains_through": str(checked.points[-1].day) if checked.points else None,
        "capital_days": sum(p.covered_market_value is not None for p in checked.points),
        "purchase_return_days": sum(p.return_on_purchases is not None for p in checked.points),
        "securities_return_days": sum(
            p.covered_cumulative_return is not None for p in checked.points
        ),
        "securities_drawdown_days": sum(p.covered_drawdown is not None for p in checked.points),
        "account_value_days": sum(p.portfolio_value is not None for p in account.values()),
        "account_return_days": sum(p.cumulative_return is not None for p in account.values()),
    }


def publish(
    db: Session,
    portfolio_id: UUID,
    incoming: dict[str, Any],
    *,
    expected_sha256: str | None = None,
) -> dict[str, Any]:
    """Preview by default. An apply re-reads the latest version under the portfolio lock."""
    if expected_sha256 is not None:
        db.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
            {"key": f"portfolio-performance:{portfolio_id}"},
        )
    latest = db.scalar(
        select(PortfolioGainHistory)
        .where(PortfolioGainHistory.portfolio_id == portfolio_id)
        .order_by(PortfolioGainHistory.recorded_at.desc())
        .limit(1)
    )
    if latest is None:
        raise PublicationError("No reviewed securities baseline exists for this portfolio.")
    result, receipt = prepare_publication(latest.report, incoming, portfolio_id)
    if result == latest.report:
        return {**receipt, "outcome": "already_published"}
    if expected_sha256 is None:
        return {**receipt, "outcome": "ready"}
    if expected_sha256 != receipt["report_sha256"]:
        raise PublicationError("The preview digest changed. Preview the latest version again.")
    at = max(now(), latest.recorded_at + timedelta(microseconds=1))
    db.add(PortfolioGainHistory(portfolio_id=portfolio_id, recorded_at=at, report=result))
    db.flush()
    return {**receipt, "outcome": "published"}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--portfolio-id", type=UUID, required=True)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--expected-sha256")
    args = parser.parse_args(argv)
    if args.apply != (args.expected_sha256 is not None):
        parser.error("--apply and --expected-sha256 must be supplied together")
    try:
        private_report = json.loads(args.report.read_bytes())
        if not isinstance(private_report, dict):
            raise PublicationError("Expected a single JSON report.")
        engine = create_database_engine(
            Settings(),
            write_operation="portfolio_performance_publication",
            write_operation_kind="import",
            read_only=not args.apply,
        )
        if engine is None:
            raise PublicationError("Database connection is unavailable.")
        try:
            if args.apply:
                verify_database_write_target(engine)
            else:
                verify_database_read_target(engine, required_tables=("portfolio_gain_histories",))
            if check_readiness(engine, expected_heads()).status != "ok":
                raise PublicationError("The target database schema is not current.")
            with Session(engine) as db, db.begin():
                receipt = publish(
                    db, args.portfolio_id, private_report, expected_sha256=args.expected_sha256
                )
        finally:
            engine.dispose()
    except PublicationError as exc:
        parser.exit(1, f"{exc}\n")
    except (OSError, ValueError, SQLAlchemyError, DatabaseWriteTargetError) as exc:
        # Pydantic and database exceptions can include a private input row. Emit only the class.
        parser.exit(1, f"Performance publication failed ({type(exc).__name__}).\n")
    print(json.dumps(receipt, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
