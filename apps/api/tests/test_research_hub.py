from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_release_drafts import published_booking

from portfolio_api import review_workspace as ws
from portfolio_api.assumption_reviews import review_history, review_queue
from portfolio_api.domain import models as m
from portfolio_api.earnings_calendar import earnings_calendar


@pytest.mark.integration
def test_active_reviews_and_read_only_history(postgres_engine: Engine) -> None:
    settings, portfolio, assessment, model, base, _ = published_booking(
        postgres_engine, "INSUFFICIENT_EVIDENCE"
    )
    note = ws.ReviewNote(
        reasoning="Quarterly volumes alone do not establish annual revenue growth.",
        counterargument="The volume gain could persist.",
        falsifier="Comparable annual revenue shows a sustained change.",
        next_check="Full-year revenue reconciliation",
    )
    with Session(postgres_engine) as db, db.begin():
        (item,) = review_queue(db, portfolio).items
        assert item.report.assessment_id == assessment
        assert item.replacement is None and not item.draft
        assert not review_history(db, portfolio).threads
        db.add(
            m.SourceDocument(
                company_id=item.report.company_id,
                provider_id="sec_edgar",
                source_name="SEC",
                title="Test filing",
                external_identifier="test-10-q",
                canonical_url="https://example.org/results",
                filed_at=date(2025, 2, 4),
                period_end=date(2024, 12, 31),
                source_form="10-Q",
                document_type="10-Q",
            )
        )
        db.flush()
        for scope in (portfolio, None):
            (event,) = earnings_calendar(db, "2025-02", scope).events
            assert event.assumptions and not event.captured_at
            assert not event.expected and not event.actuals
        for source, period in [("results", 31), ("other", 31), ("results", 30)]:
            db.add(
                m.ModelInputEvidence(
                    revision_id=base,
                    metric="Revenue",
                    kind="REPORTED_ACTUAL",
                    as_of=date(2025, 2, 4),
                    period_end=date(2024, 12, period),
                    fiscal_period="Q4",
                    value=Decimal("10"),
                    unit="USD",
                    basis="GAAP",
                    publisher="Test issuer " + source,
                    source_url="https://example.org/" + source,
                    locator="Income statement",
                )
            )
        db.flush()
        (filing,) = earnings_calendar(db, "2025-02", portfolio).events
        (actual,) = filing.actuals
        assert actual.metric == "Revenue" and actual.value == 10
        ws.workspace(
            db,
            settings,
            portfolio,
            assessment,
            ws.ReviewCommand(revision_id=base, version=0, action="retain", note=note),
        )
    with Session(postgres_engine) as db:
        assert not review_queue(db, portfolio).items
        (thread,) = review_history(db, portfolio).threads
        assert thread.steps[0].note == note
        assert thread.model_id == model


@pytest.mark.integration
def test_release_proposal_without_discussion(postgres_engine: Engine) -> None:
    _, portfolio, assessment, _, _, _ = published_booking(postgres_engine, "CHANGE")
    with Session(postgres_engine) as db:
        (item,) = review_queue(db, portfolio).items
        assert item.value == Decimal("0.08") and item.replacement == Decimal("0.21")
        assert item.draft == {}
        (thread,) = review_history(db, portfolio).threads
        assert thread.assessment_id == assessment
        (step,) = thread.steps
        assert step.proposal_id and step.action == "release_proposal"
        assert list(step.changes.values()) == [Decimal("0.21")]


@pytest.mark.integration
def test_chat_view_and_undo_across_reloads(postgres_engine: Engine) -> None:
    import json
    from unittest.mock import patch
    from uuid import uuid4

    from test_model_narrative import publish, request

    from portfolio_api.domain.services import DomainError
    from portfolio_api.investment_thesis import publish_investment_thesis_revision

    settings, portfolio, assessment, model_id, base, passage = published_booking(
        postgres_engine, "INSUFFICIENT_EVIDENCE"
    )
    with Session(postgres_engine) as db, db.begin():
        model = db.get_one(m.FinancialModel, model_id)
        condition = request(db, model)
        publish(db, condition)
        point = condition.claims[0]
        brief = condition.model_copy(
            update={
                "stream_key": f"model-brief:{model_id}:{base}",
                "uncertainty": "Revisit if direct sales fall.",
                "claims": [point.model_copy(update={"evidence": point.evidence[1:]})],
            }
        )
        with pytest.raises(DomainError, match="authenticated reviewer"):
            publish_investment_thesis_revision(db, brief)
        with pytest.raises(DomainError, match="current revision"):
            publish(
                db, brief.model_copy(update={"stream_key": f"model-brief:{model_id}:{uuid4()}"})
            )
        with pytest.raises(DomainError, match="thesis breaker"):
            publish(db, brief.model_copy(update={"uncertainty": None}))
        saved, _ = publish(db, brief)
        brief_id = saved.id
        workspace = ws.workspace(db, settings, portfolio, assessment)
        assert workspace.context.brief and workspace.context.brief.id == saved.id
        assert workspace.context.case_inputs["BASE"].probability > 0
        assert "Retention table, page 6" in workspace.context.conditions[0]
        assert "Revisit if renewal rates" in workspace.context.conditions[0]
        assert model.current_revision_id == base

    def send(version: int, action: ws.Action, **data: object) -> ws.ReviewWorkspace:
        with Session(postgres_engine) as db, db.begin():
            cmd = ws.ReviewCommand.model_validate(
                dict(version=version, action=action, revision_id=base, **data)
            )
            return ws.workspace(db, settings, portfolio, assessment, cmd)

    key = "BASE.revenue_growth.1"
    with pytest.raises(DomainError, match="Investment case changed"):
        send(0, "ask", brief_id=None, message="Outdated question")
    one = send(0, "edit", brief_id=brief_id, changes={key: "0.16"})
    assert one.can_undo and not one.can_redo
    view = {"driver": "ebit_margin", "scenario": "BEAR"}
    reply = dict(
        reasoning="Inspect the margin trend",
        counterargument="Pricing",
        falsifier="Costs fall",
        next_check="Next quarter",
        quote=passage,
        changes={},
        view=view,
    )
    with patch("portfolio_api.earnings_release_agent.complete", side_effect=TimeoutError()):
        with pytest.raises(DomainError, match="timed out") as failed:
            send(1, "ask", message="Show bear margins")
        assert failed.value.status == 504
    with patch(
        "portfolio_api.earnings_release_agent.complete", return_value=json.dumps(reply)
    ) as chat:
        result = send(
            1,
            "ask",
            message="Show bear margins",
            view={"scenario": "BASE", "driver": "revenue_growth"},
        )
        assert chat.call_args.args[2]["current_view"]["scenario"] == "BASE"
        shared = chat.call_args.args[2]["model_context"]
        assert shared["rationale"]
        assert shared["brief"]["uncertainty"] == "Revisit if direct sales fall."
        assert "author_id" not in shared["brief"]
        assert len(shared["brief"]["claims"][0]["evidence"]) == 1
        assert shared["conditions"] == result.context.conditions
        assert any(
            e["note"] == "Retention table, page 6" for e in shared["brief"]["claims"][0]["evidence"]
        )
        assert result.history[-1].view == ws.ReviewView.model_validate(view)
        assert result.draft == one.draft
    two = send(2, "edit", changes={key: "0.19"})
    assert send(3, "undo").draft == one.draft
    assert not send(4, "undo").draft
    assert send(5, "redo").draft == one.draft
    assert send(6, "redo").draft == two.draft
    send(7, "undo")
    assert not send(8, "edit", changes={key: "0.21"}).can_redo
    with pytest.raises(DomainError, match="No matching"):
        send(9, "redo")
    with Session(postgres_engine) as db:
        (item,) = review_queue(db, portfolio).items
        assert item.draft == {key: Decimal("0.21")} and item.version == 9
        assert item.updated_at and item.recorded_at <= item.updated_at


def test_review_history_keeps_only_comparable_annual_ratios() -> None:
    from portfolio_api.domain.schemas import ReportedFundamentalPeriodRead
    from portfolio_api.review_context import annual_ratios

    def fact(
        year: int, metric: str, amount: str, currency: str = "USD"
    ) -> ReportedFundamentalPeriodRead:
        return ReportedFundamentalPeriodRead.model_validate(
            dict(
                metric=metric,
                statement="CASH_FLOW_STATEMENT"
                if metric == "CAPITAL_EXPENDITURES"
                else "INCOME_STATEMENT",
                period_start=f"{year}-01-01T00:00:00Z",
                period_end=f"{year}-12-31T00:00:00Z",
                period_type="ANNUAL",
                fiscal_year=year,
                fiscal_period="FY",
                currency=currency,
                unit="currency",
                value=amount,
                selection_status="AVAILABLE",
                selected_observation=None,
                observations=[],
            )
        )

    years = annual_ratios(
        [
            fact(2022, "REVENUE", "100"),
            fact(2023, "REVENUE", "120"),
            fact(2023, "CAPITAL_EXPENDITURES", "-12"),
            fact(2023, "OPERATING_INCOME", "-6"),
            fact(2024, "REVENUE", "150", "EUR"),
            fact(2024, "OPERATING_INCOME", "30"),
            fact(2024, "CAPITAL_EXPENDITURES", "12", "EUR").model_copy(
                update={"selection_status": "CONFLICT"}
            ),
            fact(2026, "REVENUE", "250", "EUR"),
        ]
    )
    assert years[1].ratios == {
        "revenue_growth": Decimal("0.2"),
        "ebit_margin": Decimal("-0.05"),
        "capex_to_revenue": Decimal("0.1"),
    }
    assert not years[2].ratios
    assert not years[3].ratios
