"""Discover results and freeze held-model expectations before a confirmed release."""

import argparse
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from portfolio_api.database import create_database_engine
from portfolio_api.domain import models as m
from portfolio_api.domain.services import DomainError
from portfolio_api.earnings_expectations import (
    CoverageGap,
    ExpectationCaptureCreate,
    ExpectationCaptureRead,
    FiscalAnchor,
    capture_expectations,
    known_result,
    list_captures,
    prior_context_ids,
)
from portfolio_api.earnings_measurements import fiscal_period, label_key, measurement_unit
from portfolio_api.earnings_result_discovery import Subject, discover_results, held_subjects
from portfolio_api.review_year import year_mappings
from portfolio_api.settings import Settings


@dataclass(frozen=True)
class ReportDate:
    period_end: date
    release: date
    calendar_url: str
    year_one_anchor: FiscalAnchor | None = None


# Public issuer-confirmed dates. Later calendar confirmations can also be captured in Reviews.
CONFIRMED = {
    "AMS:ADYEN": ReportDate(
        date(2026, 12, 31),
        date(2027, 2, 11),
        "https://investors.adyen.com/events/earnings-call-h2-2026",
    ),
    "AMS:ASML": ReportDate(
        date(2026, 12, 31),
        date(2027, 1, 27),
        "https://www.sec.gov/Archives/edgar/data/937966/000162828026048235/statutoryinterimreport20.htm",
    ),
}


def latest_forecasts(rows: Sequence[m.ModelInputEvidence]) -> list[UUID]:
    """Retain each provider/definition's latest dated vintage, including same-day conflicts."""
    by_series: dict[tuple[object, ...], list[m.ModelInputEvidence]] = {}
    for row in rows:
        key = (
            label_key(row.metric),
            row.kind,
            row.period_end,
            fiscal_period(row.fiscal_period) or label_key(row.fiscal_period),
            measurement_unit(row.unit)[0],
            label_key(row.basis),
            label_key(row.publisher),
        )
        bucket = by_series.setdefault(key, [])
        if bucket and row.as_of < bucket[0].as_of:
            continue
        if bucket and row.as_of > bucket[0].as_of:
            bucket.clear()
        bucket.append(row)
    return sorted(row.id for bucket in by_series.values() for row in bucket)


def _gap_key(value: CoverageGap | m.ModelInputEvidence) -> tuple[object, ...]:
    return (
        label_key(value.metric),
        value.kind,
        value.period_end,
        fiscal_period(value.fiscal_period) or label_key(value.fiscal_period),
        value.source_url,
    )


def _checked_scope(
    prior: Sequence[ExpectationCaptureRead], forecasts: Sequence[m.ModelInputEvidence]
) -> tuple[list[UUID], list[CoverageGap]]:
    """A preserved source check retains its original time. Only a later finding resolves it."""
    checked: dict[tuple[object, ...], CoverageGap] = {}
    for capture in prior:
        for gap in capture.gaps:
            timestamp = gap.checked_at or capture.captured_at
            key = _gap_key(gap)
            existing = checked.get(key)
            if existing is None or existing.checked_at is None or timestamp > existing.checked_at:
                checked[key] = gap.model_copy(update={"checked_at": timestamp})
    resolved = {
        _gap_key(row)
        for row in forecasts
        if (source_gap := checked.get(_gap_key(row))) is not None
        and source_gap.checked_at is not None
        and row.retrieved_at >= source_gap.checked_at
    }
    open_gaps = {k: v for k, v in checked.items() if k not in resolved}
    # An older figure from the exact checked page remains in its historical capture.
    eligible = [row for row in forecasts if _gap_key(row) not in open_gaps]
    return latest_forecasts(eligible), list(open_gaps.values())


def _same_capture(snapshot: ExpectationCaptureRead, request: ExpectationCaptureCreate) -> bool:
    def gaps(items: list[CoverageGap]) -> list[str]:
        return sorted(g.model_dump_json() for g in items)

    return (
        snapshot.revision_id == request.revision_id
        and snapshot.reporting_period_end == request.reporting_period_end
        and snapshot.expected_release_date == request.expected_release_date
        and snapshot.release_source_url == request.release_source_url
        and snapshot.year_one_anchor == request.year_one_anchor
        and {x.id for x in snapshot.observations} == set(request.evidence_ids)
        and {x.id for x in snapshot.context_actuals} == set(request.context_actual_ids)
        and gaps(snapshot.gaps) == gaps(request.gaps)
    )


def capture_upcoming(db: Session, subject: Subject, now: datetime) -> Counter[str]:
    venue, ticker = subject.listing.split(":", 1)
    models = db.scalars(
        select(m.FinancialModel)
        .join(m.Listing, m.Listing.id == m.FinancialModel.valuation_listing_id)
        .where(
            m.FinancialModel.company_id == subject.company_id,
            m.Listing.security_id == subject.security_id,
            m.Listing.venue == venue,
            m.Listing.ticker == ticker,
            m.FinancialModel.current_revision_id.is_not(None),
            m.FinancialModel.model_type.in_(("UFCF_DCF_10Y_FADE", "OWNER_CASH_FLOW_10Y")),
        )
    ).all()
    counts: Counter[str] = Counter()
    for model in models:
        revision = model.current_revision_id
        if revision is None:
            continue
        events = {}
        if subject.listing in CONFIRMED:
            first = CONFIRMED[subject.listing]
            events[first.period_end] = first
        prior = list_captures(db, subject.company_id, model.id, model.valuation_listing_id)
        # A newer sourced calendar date for the same period supersedes its earlier calendar.
        for saved in reversed(prior):
            if saved.release_source_url:
                events[saved.reporting_period_end] = ReportDate(
                    saved.reporting_period_end,
                    saved.expected_release_date,
                    saved.release_source_url,
                    saved.year_one_anchor if saved.revision_id == revision else None,
                )
        upcoming = [event for event in events.values() if now.date() < event.release]
        if not upcoming:
            counts["calendar_needed"] += 1
            continue
        mapping = year_mappings(db, {revision}, now).get(revision)
        anchor = mapping.confirmed if mapping else None
        for event in upcoming:
            if known_result(
                db, subject.company_id, model.id, model.valuation_listing_id, event.period_end, now
            ):
                counts["already_released"] += 1
                continue
            forecasts = db.scalars(
                select(m.ModelInputEvidence).where(
                    m.ModelInputEvidence.revision_id == revision,
                    m.ModelInputEvidence.kind.in_(
                        ("ANALYST_ESTIMATE", "ANALYST_CONSENSUS", "MANAGEMENT_GUIDANCE")
                    ),
                    m.ModelInputEvidence.retrieved_at <= now,
                    m.ModelInputEvidence.as_of <= now.date(),
                    m.ModelInputEvidence.period_end.between(
                        event.period_end, event.period_end + timedelta(days=366)
                    ),
                )
            ).all()
            same_scope = [
                s
                for s in prior
                if s.revision_id == revision and s.reporting_period_end == event.period_end
            ]
            ids, gaps = _checked_scope(same_scope, forecasts)
            if not ids and not gaps:
                counts["without_stored_forecast"] += 1
                continue
            chosen = set(ids)
            metrics = {r.metric for r in forecasts if r.id in chosen} | {g.metric for g in gaps}
            context_ids = prior_context_ids(db, revision, event.period_end, metrics, now)
            request = ExpectationCaptureCreate(
                model_id=model.id,
                listing_id=model.valuation_listing_id,
                revision_id=revision,
                reporting_period_end=event.period_end,
                expected_release_date=event.release,
                release_source_url=event.calendar_url,
                year_one_anchor=FiscalAnchor(
                    period_end=anchor.period_end,
                    source_url=anchor.source_url,
                    locator=anchor.locator,
                )
                if anchor
                else (None if mapping and mapping.conflict else event.year_one_anchor),
                evidence_ids=ids,
                gaps=gaps,
                context_actual_ids=context_ids,
            )
            if any(_same_capture(s, request) for s in same_scope):
                counts["replayed"] += 1
                continue
            try:
                record = capture_expectations(db, subject.company_id, request)
            except DomainError as error:
                # An earlier-than-announced result or a date boundary can race the final insert.
                checked_at = datetime.now(UTC)
                if error.status == 409 and (
                    checked_at.date() >= event.release
                    or known_result(
                        db,
                        subject.company_id,
                        model.id,
                        model.valuation_listing_id,
                        event.period_end,
                        checked_at,
                    )
                ):
                    counts["already_released"] += 1
                    continue
                raise
            counts["replayed" if any(s.id == record.id for s in same_scope) else "captured"] += 1
    return counts


def run(engine: Engine, portfolio: UUID, settings: Settings) -> Counter[str]:
    with Session(engine) as db:
        subjects = held_subjects(db, portfolio)
    counts: Counter[str] = Counter()
    for subject in subjects:
        try:
            with Session(engine) as db, db.begin():
                new, unchanged = discover_results(db, subject, settings)
            counts.update(checked=1, new_releases=new, known_releases=unchanged)
            # Commit evidence of an early release before attempting a prospective snapshot.
            with Session(engine) as db, db.begin():
                frozen = capture_upcoming(db, subject, datetime.now(UTC))
            counts.update(frozen)
        except Exception as exc:
            counts["failed"] += 1
            print(subject.listing, "check failed:", type(exc).__name__)
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--portfolio", required=True, type=UUID)
    args = parser.parse_args()
    settings = Settings()
    if not (
        settings.recurring_operations_enabled and settings.earnings_expectation_captures_enabled
    ):
        parser.error("Scheduled earnings expectation capture is disabled")
    engine = create_database_engine(
        settings,
        write_operation="scheduled_earnings_expectations",
        write_operation_kind="ingestion",
    )
    if engine is None:
        parser.error("Database target is missing")
    try:
        counts = run(engine, args.portfolio, settings)
        print("Earnings expectations", dict(sorted(counts.items())))
        if counts["failed"]:
            raise SystemExit(1)
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
