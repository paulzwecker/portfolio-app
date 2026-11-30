from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_expectations import observation, proposed, seed

from portfolio_api import scheduled_expectations as scheduled
from portfolio_api.database_write_target import DatabaseWriteTargetError, _write_permission_scope
from portfolio_api.domain import models as m
from portfolio_api.earnings_expectations import CoverageGap, capture_expectations, list_captures
from portfolio_api.earnings_result_discovery import Subject
from portfolio_api.settings import Settings


def test_latest_vintages_normalize_only_compatible_series_and_keep_ties() -> None:
    def row(
        day: int,
        fiscal_label: str = "Q4 2026",
        unit: str = "EUR million",
        basis: str = "Nominal group revenue",
        publisher: str = "Provider A",
        value: str = "100",
    ) -> m.ModelInputEvidence:
        return m.ModelInputEvidence(
            id=uuid4(),
            metric="Revenue",
            kind="ANALYST_CONSENSUS",
            period_end=date(2026, 12, 31),
            fiscal_period=fiscal_label,
            unit=unit,
            basis=basis,
            publisher=publisher,
            as_of=date(2026, 11, day),
            value=Decimal(value),
        )

    old = row(1)
    latest = row(2, "FY2026Q4", "EUR billion", publisher="provider a", value="0.12")
    same_day_conflict = row(2, value="140")
    separate = [
        row(1, unit="USD million"),
        row(1, basis="Constant currency group revenue"),
        row(1, publisher="Provider B"),
        row(1, fiscal_label="FY2026"),
    ]
    expected = sorted(r.id for r in [latest, same_day_conflict, *separate])
    assert scheduled.latest_forecasts([latest, old, *separate, same_day_conflict]) == expected
    assert scheduled.latest_forecasts([old, same_day_conflict, *separate, latest]) == expected


def test_scheduled_role_can_append_documents_and_snapshots_only() -> None:
    scope = _write_permission_scope("scheduled_earnings_expectations", "ingestion")
    assert scope
    assert {t for t, actions in scope.items() if "INSERT" in actions} == {
        "earnings_expectation_captures",
        "source_documents",
    }
    assert not any({"UPDATE", "DELETE"} & actions for actions in scope.values())
    assert "earnings_release_drafts" in scope
    assert "model_input_evidence" in scope
    assert "expectation_review_decisions" not in scope
    with pytest.raises(DatabaseWriteTargetError):
        _write_permission_scope("scheduled_earnings_expectations", "application")


@pytest.mark.integration
def test_scheduled_vintage_preserves_manual_scope_and_history(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    with Session(postgres_engine) as db, db.begin():
        model = seed(db)
        listing = db.get(m.Listing, model.valuation_listing_id)
        assert listing is not None
        subject = Subject(model.company_id, listing.security_id, "TEST:CASE")
        now = datetime.now(UTC)
        report_end = now.date() + timedelta(days=20)
        report_date = now.date() + timedelta(days=40)
        calendar_url = "https://issuer.example/calendar"
        monkeypatch.setitem(
            scheduled.CONFIRMED,
            subject.listing,
            scheduled.ReportDate(report_end, report_date, calendar_url),
        )
        assert scheduled.capture_upcoming(db, subject, now)["without_stored_forecast"] == 1
        original = observation(db, model, "ANALYST_CONSENSUS", report_end)
        original.as_of = now.date() - timedelta(days=2)
        db.flush()
        form = proposed(model, [original.id]).model_copy(
            update={
                "reporting_period_end": report_end,
                "expected_release_date": report_date,
                "release_source_url": calendar_url,
                "gaps": [
                    CoverageGap(
                        metric="Margin",
                        kind="MANAGEMENT_GUIDANCE",
                        fiscal_period="FY",
                        period_end=report_end,
                        source_url="https://issuer.example/outlook",
                        reason="No quantitative margin outlook in the release.",
                    )
                ],
            }
        )
        first = capture_expectations(db, model.company_id, form)
        assert scheduled.capture_upcoming(db, subject, datetime.now(UTC))["replayed"] == 1
        records = list_captures(db, model.company_id, model.id, listing.id)
        assert [r.id for r in records] == [first.id]
        updated = observation(db, model, "ANALYST_CONSENSUS", report_end, value="21")
        assert scheduled.capture_upcoming(db, subject, datetime.now(UTC))["captured"] == 1
        assert scheduled.capture_upcoming(db, subject, datetime.now(UTC))["replayed"] == 1
        latest, prior = list_captures(db, model.company_id, model.id, listing.id)
        assert prior.id == first.id
        assert [o.id for o in latest.observations] == [updated.id]
        assert [o.id for o in prior.observations] == [original.id]
        assert latest.gaps == prior.gaps
        assert latest.gaps[0].checked_at is not None
        assert model.current_revision_id == first.revision_id

        interim = observation(
            db,
            model,
            "REPORTED_ACTUAL",
            now.date() - timedelta(days=85),
            value="19",
            fiscal_period="Q3",
        )
        assert scheduled.capture_upcoming(db, subject, datetime.now(UTC))["captured"] == 1
        assert scheduled.capture_upcoming(db, subject, datetime.now(UTC))["replayed"] == 1
        enriched, historical, manual = list_captures(db, model.company_id, model.id, listing.id)
        assert enriched.observations == historical.observations
        assert [o.id for o in enriched.context_actuals] == [interim.id]
        assert manual.context_actuals == historical.context_actuals == []
        assert manual.gaps == historical.gaps == enriched.gaps

        # Another provider reporting the same metric does not resolve the issuer's checked gap.
        other = observation(db, model, "MANAGEMENT_GUIDANCE", report_end, value="17")
        other.metric = "Margin"
        other.source_url = "https://analyst.example/outlook"
        db.flush()
        assert scheduled.capture_upcoming(db, subject, datetime.now(UTC))["captured"] == 1
        with_other = list_captures(db, model.company_id, model.id, listing.id)[0]
        assert with_other.gaps == manual.gaps

        # A new quantitative observation on the checked source closes that gap in a new vintage.
        outlook = observation(db, model, "MANAGEMENT_GUIDANCE", report_end, value="18")
        outlook.metric = "Margin"
        outlook.source_url = manual.gaps[0].source_url
        db.flush()
        assert scheduled.capture_upcoming(db, subject, datetime.now(UTC))["captured"] == 1
        assert scheduled.capture_upcoming(db, subject, datetime.now(UTC))["replayed"] == 1
        records = list_captures(db, model.company_id, model.id, listing.id)
        assert records[0].gaps == []
        assert {o.id for o in records[0].observations} == {other.id, outlook.id, updated.id}
        assert records[-1].gaps == manual.gaps

        # The known earnings release supersedes a now-stale calendar, even without numeric actuals.
        db.add(
            m.SourceDocument(
                company_id=model.company_id,
                provider_id="issuer",
                external_identifier="early-release",
                source_name="Synthetic issuer",
                title="Quarterly results",
                document_type="EARNINGS_RELEASE",
                canonical_url="https://issuer.example/results",
                period_end=report_end,
                published_at=report_end + timedelta(days=1),
            )
        )
        db.flush()
        assert scheduled.capture_upcoming(db, subject, now + timedelta(days=25)) == {
            "already_released": 1
        }
        assert list_captures(db, model.company_id, model.id, listing.id) == records


@pytest.mark.integration
def test_discovery_failure_isolates_the_issuer_and_does_not_freeze_blind(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    subjects = [Subject(uuid4(), uuid4(), f"TEST:{ticker}") for ticker in ["ONE", "TWO"]]
    monkeypatch.setattr(scheduled, "held_subjects", lambda db, portfolio: subjects)

    def discover(db: Session, subject: Subject, settings: Settings) -> tuple[int, int]:
        if subject == subjects[0]:
            raise ValueError("Issuer returned an invalid source")
        return (0, 1)

    seen: list[Subject] = []

    def freeze(db: Session, subject: Subject, now: datetime) -> None:
        seen.append(subject)

    monkeypatch.setattr(scheduled, "discover_results", discover)
    monkeypatch.setattr(scheduled, "capture_upcoming", freeze)
    counts = scheduled.run(postgres_engine, uuid4(), Settings())
    assert counts["failed"] == 1
    assert counts["checked"] == 1
    assert seen == [subjects[1]]
