"""An investor can retain the model and link a year without manufacturing a forecast."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_release_drafts import published_booking
from test_forecast_accuracy import add_reported_revenue

from portfolio_api import mandates
from portfolio_api.assumption_reviews import review_history, review_queue
from portfolio_api.decision_evaluation import _scenario_evaluations
from portfolio_api.domain import models as m
from portfolio_api.domain import queries
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError
from portfolio_api.earnings_inbox import earnings_inbox
from portfolio_api.forecast_accuracy import company_forecast_accuracy, year_one_revenue
from portfolio_api.review_workspace import ReviewCommand, ReviewNote, workspace
from portfolio_api.review_year import ForecastYearLink, year_mappings


def test_y1_link_requires_a_matching_label_and_source() -> None:
    for source, year in (
        ("http://example.test/annual", 2027),
        ("https://example.test/annual", 2020),
    ):
        with pytest.raises(ValidationError):
            ForecastYearLink(
                fiscal_year=year,
                period_end=date(2027, 6, 30),
                source_url=source,
                locator="Full year",
            )


@pytest.mark.integration
def test_retention_and_fiscal_link_preserve_timing_and_scenario_basis(
    postgres_engine: Engine,
) -> None:
    settings, portfolio, report, model, revision, _ = published_booking(
        postgres_engine, "INSUFFICIENT_EVIDENCE"
    )
    year = datetime.now(UTC).year + 1
    end = date(year, 6, 30)
    link = ForecastYearLink(
        fiscal_year=year,
        period_end=end,
        source_url="https://example.test/annual",
        locator="Full-year assumptions",
        comparable_revenue=True,
    )
    note = ReviewNote(
        reasoning="The quarter is consistent with the annual plan.",
        counterargument="",
        falsifier="",
        next_check="Next results",
    )
    keep = ReviewCommand(
        revision_id=revision, version=0, action="retain", mandate_version=1, note=note
    )
    with Session(postgres_engine) as db, db.begin():
        mandates.publish(
            db,
            portfolio,
            s.MandateCreate.model_validate(
                dict(
                    base_version=0,
                    reason="Initial",
                    rules={
                        "markdown": "## Risk\n\nCheck recurring cash generation.",
                        "horizon_years": 10,
                        "annual_return_pct": "15",
                    },
                )
            ),
            "investor",
        )
        initial = workspace(db, settings, portfolio, report)
        assert initial.context.year_one and initial.context.year_one.confirmed is None
        with pytest.raises(DomainError, match="strategy"):
            workspace(
                db, settings, portfolio, report, keep.model_copy(update={"mandate_version": None})
            )
        saved = workspace(db, settings, portfolio, report, keep)
        assert saved.history[-1].mandate_version == 1 and saved.history[-1].strategy_reason is None
        assert saved.history[-1].note == note
        with pytest.raises(DomainError, match="already confirmed"):
            workspace(db, settings, portfolio, report, keep.model_copy(update={"version": 1}))
        assert not review_queue(db, portfolio).items
        cmd = ReviewCommand(
            revision_id=revision, version=1, action="link_year", year_one=link, mandate_version=1
        )
        first = workspace(
            db,
            settings,
            portfolio,
            report,
            cmd.model_copy(
                update={"year_one": link.model_copy(update={"comparable_revenue": False})}
            ),
        )
        assert first.context.year_one and first.context.year_one.confirmed
        created = first.context.year_one.confirmed.recorded_at
        assert year_mappings(db, {revision}, created - timedelta(microseconds=1)) == {}
        assert first.context.year_one_revenue and first.context.year_one_revenue.reason
        with pytest.raises(DomainError, match="already has"):
            workspace(
                db,
                settings,
                portfolio,
                report,
                cmd.model_copy(
                    update={
                        "version": 2,
                        "year_one": link.model_copy(update={"fiscal_year": year - 1}),
                    }
                ),
            )
        result = workspace(
            db,
            settings,
            portfolio,
            report,
            cmd.model_copy(update={"version": 2, "year_one_recorded_at": created}),
        )
        assert result.draft == {} and result.accepted == initial.accepted
        assert result.context.year_one and result.context.year_one.confirmed
        assert result.context.year_one.confirmed.period_end == end
        when = result.context.year_one.confirmed.recorded_at
        assert when > created and result.context.year_one.confirmed.comparable_revenue
        assert (
            year_mappings(db, {revision}, created)[revision].confirmed
            == first.context.year_one.confirmed
        )
        assert result.context.year_one_revenue and result.context.year_one_revenue.actual is None
        forecast = result.context.year_one_revenue.expected
        assert not review_queue(db, portfolio).items
        with pytest.raises(DomainError, match="forecast year changed"):
            workspace(
                db,
                settings,
                portfolio,
                report,
                keep.model_copy(update={"version": 3, "year_one_recorded_at": created}),
            )
        with pytest.raises(DomainError, match="already has"):
            workspace(db, settings, portfolio, report, cmd.model_copy(update={"version": 3}))
        assert not db.scalars(select(m.AgentModelRevisionProposal)).all()
    with Session(postgres_engine) as db, db.begin():
        history = review_history(db, portfolio).threads[0].steps
        assert (
            history[0].year_one is None
            and history[1].year_one == first.context.year_one.confirmed
            and history[2].year_one == result.context.year_one.confirmed
        )
        assert any(
            row.retention and row.retention.version == 1
            for row in earnings_inbox(db, portfolio).rows
        )
        company = db.get_one(m.FinancialModel, model).company_id
        release = datetime(year, 8, 1, tzinfo=UTC)
        interim = release - timedelta(days=7)
        add_reported_revenue(
            db,
            company,
            value=Decimal("1000"),
            filed_at=interim,
            observed_at=interim,
            recorded_at=interim,
            period_end=end,
            period_start=date(year, 4, 1),
            fiscal_year=year,
            fiscal_period="Q4",
            period_type="QUARTERLY",
            accession_suffix="2",
        )
        add_reported_revenue(
            db,
            company,
            value=forecast + Decimal("1000"),
            filed_at=release,
            observed_at=release,
            recorded_at=release,
            period_end=end,
            period_start=date(year - 1, 7, 1),
            fiscal_year=year,
        )
        db.flush()
        before = company_forecast_accuracy(
            db,
            company,
            fiscal_year=year,
            metric=m.ForecastAccuracyMetric.REVENUE,
            outcome_known_at=release - timedelta(days=1),
        )
        assert len(before.observations) == 3 and all(
            r.actual.value is None for r in before.observations
        )
        historical = company_forecast_accuracy(
            db,
            company,
            fiscal_year=year,
            metric=m.ForecastAccuracyMetric.REVENUE,
            outcome_known_at=created - timedelta(microseconds=1),
        )
        assert not historical.observations
        after = company_forecast_accuracy(
            db,
            company,
            fiscal_year=year,
            metric=m.ForecastAccuracyMetric.REVENUE,
            outcome_known_at=release + timedelta(days=1),
        )
        assert len(after.observations) == 3
        assert all(
            r.status == "SCENARIO_COMPARABLE"
            and r.forecast_known_at == when
            and r.error.signed_error is None
            for r in after.observations
        )
        evaluation = next(
            r
            for r in _scenario_evaluations(db, company, release + timedelta(days=1))
            if r.metric == "REVENUE" and r.forecast_year == 1
        )
        assert evaluation.actual_value == forecast + 1000 and evaluation.score_status == "AVAILABLE"
        cutoff = release + timedelta(days=1)
        facts = queries.company_reported_fundamentals(
            db,
            company,
            period_type="ANNUAL",
            as_of=cutoff.date(),
            known_at=cutoff,
            effective_cutoff=cutoff,
        )
        current = queries.financial_model(db, model)
        confirmed = result.context.year_one.confirmed
        comparison = year_one_revenue(current, confirmed, facts, cutoff)
        assert comparison and comparison.actual_minus_expected == 1000
        assert comparison.published_at == release
        for unavailable in (
            confirmed.model_copy(update={"recorded_at": interim}),
            confirmed.model_copy(update={"comparable_revenue": False}),
        ):
            comparison = year_one_revenue(current, unavailable, facts, cutoff)
            assert comparison and comparison.reason and comparison.actual is None
        # An independently dated capture disagrees. Neither source wins by recency.
        db.add(
            m.EarningsExpectationCapture(
                model_id=model,
                revision_id=revision,
                reporting_period_end=end,
                expected_release_date=release.date(),
                captured_at=release,
                request_digest=uuid4().hex * 2,
                snapshot={
                    "year_one_anchor": {
                        "period_end": date(year, 12, 31).isoformat(),
                        "source_url": "https://example.test/other",
                        "locator": "Other period",
                    }
                },
            )
        )
        db.flush()
        ambiguous = year_mappings(db, {revision}, release)[revision]
        assert ambiguous.conflict and not ambiguous.confirmed
        assert year_mappings(db, {revision}, when)[revision].confirmed


@pytest.mark.integration
def test_match_uses_the_operating_base_and_is_pinned_only_when_saved(
    postgres_engine: Engine,
) -> None:
    settings, portfolio, report, model_id, revision, _ = published_booking(
        postgres_engine, "INSUFFICIENT_EVIDENCE"
    )
    with Session(postgres_engine) as db, db.begin():
        model = queries.financial_model(db, model_id)
        as_of = model.current_revision.effective_at
        year = as_of.year - int(as_of.month < 8)
        end = date(year, 6, 30)
        value = model.current_revision.base.base_revenue * Decimal(1_000_000_000)
        for i in (0, 1):
            filed = datetime(year - i, 7, 10, tzinfo=UTC)
            add_reported_revenue(
                db,
                model.company_id,
                value=value - i,
                filed_at=filed,
                observed_at=filed,
                recorded_at=filed,
                period_start=date(year - i - 1, 7, 1),
                period_end=date(year - i, 6, 30),
                fiscal_year=year - i,
                accession_suffix=str(5 + i),
            )
        before = workspace(db, settings, portfolio, report)
        assert before.context.year_one and before.context.year_one.matched
        link = before.context.year_one.matched
        assert link.period_end == date(year + 1, 6, 30) and link.fiscal_year == year + 1
        assert not link.comparable_revenue and str(end) in link.locator
        assert year_mappings(db, {revision}, datetime.now(UTC)) == {}
        cmd = ReviewCommand(
            revision_id=revision,
            version=0,
            action="retain",
            year_one=link,
            note=ReviewNote(
                reasoning="The full-year plan remains credible.",
                next_check="Next quarter",
                counterargument="",
                falsifier="",
            ),
        )
        with pytest.raises(DomainError, match="match changed"):
            workspace(
                db,
                settings,
                portfolio,
                report,
                cmd.model_copy(
                    update={"year_one": link.model_copy(update={"comparable_revenue": True})}
                ),
            )
        saved = workspace(db, settings, portfolio, report, cmd)
        pinned = saved.history[-1].year_one
        assert pinned and pinned.period_end == link.period_end
        assert year_mappings(db, {revision}, datetime.now(UTC))[revision].confirmed == pinned
        assert saved.context.year_one and saved.context.year_one.confirmed == pinned
        assert not saved.context.year_one.matched
        assert not review_queue(db, portfolio).items
        from portfolio_api.review_year import match_year_one

        facts = queries.company_reported_fundamentals(
            db, model.company_id, period_type="ANNUAL", as_of=datetime.now(UTC).date()
        )
        periods = facts.periods
        assert match_year_one(model, periods) == link
        original = next(p for p in periods if p.period_end.date() == end)
        observation = original.selected_observation
        assert observation
        overrides: list[dict[str, object]] = [
            {"revision_context": "COMPARATIVE_REPORTED"},
            {"filed_at": as_of + timedelta(days=1)},
        ]
        for override in overrides:
            later = observation.model_copy(update=override)
            replaced = original.model_copy(update={"selected_observation": later})
            assert (
                match_year_one(model, [replaced if p is original else p for p in periods]) is None
            )
        for period in periods:
            for changes in (
                {"currency": "EUR"},
                {"period_type": "QUARTERLY"},
                {"selection_status": "CONFLICT"},
                {"period_start": None},
                {"value": value + 10} if period.period_end.date() == end else {"value": value},
            ):
                altered = [p.model_copy(update=changes) if p is period else p for p in periods]
                assert match_year_one(model, altered) is None
