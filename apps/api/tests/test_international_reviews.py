"""Fictional numbers for two reporting calendars. Never call a provider or a real agent."""

from datetime import UTC, date, datetime
from decimal import Decimal
from unittest.mock import patch
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from synthetic_financial_fixtures import dcf_fixture

from portfolio_api import earnings_release_agent
from portfolio_api import review_workspace as ws
from portfolio_api.assumption_reviews import review_history, review_queue
from portfolio_api.domain import models as m
from portfolio_api.domain import queries, services
from portfolio_api.domain import schemas as s
from portfolio_api.earnings_inbox import earnings_inbox
from portfolio_api.earnings_release_review import held_model
from portfolio_api.earnings_review_packet import bind_assessment
from portfolio_api.main import create_app
from portfolio_api.model_revision_proposals import preview_model_revision_proposal
from portfolio_api.research_forecasts import publish_research_revision
from portfolio_api.settings import Settings


@pytest.mark.integration
@pytest.mark.parametrize(
    ("ticker", "period", "end", "other", "metric", "kind"),
    [
        (
            "ASML",
            "Q3 2025",
            date(2025, 9, 28),
            "9M 2025",
            "asml.installed_base_sales",
            "MANAGEMENT_GUIDANCE",
        ),
        ("ADYEN", "Q3 2025", date(2025, 9, 30), "9M 2025", "net_revenue", "ANALYST_CONSENSUS"),
        ("ADYEN", "H1 2025", date(2025, 6, 30), "Q2 2025", "processed_volume", "ANALYST_ESTIMATE"),
    ],
)
def test_international_assessment_to_decision(
    postgres_engine: Engine, ticker: str, period: str, end: date, other: str, metric: str, kind: str
) -> None:
    settings = Settings(database_url=None)
    with (
        patch("portfolio_api.main.create_database_engine", return_value=postgres_engine),
        TestClient(create_app(settings)) as client,
    ):
        company = client.post(
            "/v1/companies", json={"name": "Synthetic issuer", "reporting_currency": "EUR"}
        ).json()["id"]
        security = client.post(
            f"/v1/companies/{company}/securities",
            json={"name": "Synthetic ordinary", "security_type": "COMMON_STOCK"},
        ).json()["id"]
        listing = client.post(
            f"/v1/securities/{security}/listings",
            json={"venue": "AMS", "ticker": ticker, "currency": "EUR"},
        ).json()["id"]
        result = client.post(
            f"/v1/companies/{company}/financial-models",
            json=dict(
                model_type="UFCF_DCF_10Y_FADE",
                model_name="Synthetic DCF",
                valuation_listing_id=listing,
                model_currency="EUR",
                source_model_key="TEST",
                initial_revision=dcf_fixture()["input"],
            ),
        )
        assert result.status_code == 201, result.text
        model_id = UUID(result.json()["id"])
        revision = UUID(result.json()["current_revision_id"])
    url = f"https://issuer.example/{ticker}/results"
    passage = "Service activity grew in the reported period."
    publication = date(2025, 10, 15) if ticker == "ASML" else None
    with Session(postgres_engine) as db, db.begin():
        portfolio = m.Portfolio(name="Reference", base_currency="EUR")
        db.add(portfolio)
        db.flush()
        pid = portfolio.id
        services._record_holdings(
            db,
            pid,
            s.SnapshotCreate.model_validate(
                dict(
                    completeness="COMPLETE",
                    effective_at=datetime.now(UTC),
                    actor="IMPORT",
                    reason="Position",
                    positions=[dict(listing_id=listing, quantity=1)],
                )
            ),
        )
        packet = bind_assessment(
            queries.financial_model(db, model_id),
            dict(
                listing="AMS:" + ticker,
                revision_number=1,
                contract_type="ResearchRevisionContractV1",
                contract_version="1.2.0",
                author_id="test",
                source_id="issuer-fixture",
                source_reference=url,
                observed_at=datetime.now(UTC),
                rationale="Assess annual implications.",
                uncertainty="Review full-year mix.",
                assessments=[
                    dict(assessment_type="BUSINESS_OUTLOOK", narrative="Review the period.")
                ],
                evidence=[
                    dict(
                        source_name="Business update",
                        source_url=url,
                        excerpt=passage,
                        published_at=publication,
                    )
                ],
                earnings_review=dict(
                    period=period,
                    period_end=end,
                    driver="revenue_growth",
                    conclusion="RETAIN",
                    comparable_period="Operating result versus annual sales",
                    accepted_base_year_one="0.08",
                ),
            ),
        )
        assessment = publish_research_revision(db, packet)[0].id
        for label, source, value, unit in [
            (period.replace("Q3 ", "Q3 FY"), "REPORTED_ACTUAL", "12", "EUR million"),
            (period, kind, "11", "EUR million"),
            (other, "REPORTED_ACTUAL", "999", "EUR million"),
            (period, kind, "888", "USD million"),
        ]:
            db.add(
                m.ModelInputEvidence(
                    revision_id=revision,
                    metric=metric,
                    kind=source,
                    period_end=end,
                    fiscal_period=label,
                    as_of=date(2025, 10, 15) if source == "REPORTED_ACTUAL" else date(2025, 6, 1),
                    retrieved_at=datetime(2025, 11, 1, tzinfo=UTC),
                    value=Decimal(value),
                    unit=unit,
                    basis="Sales, synthetic",
                    publisher="Test",
                    source_url=url,
                    locator="Reported results",
                )
            )
    note = ws.ReviewNote(
        reasoning="Test a sales bridge",
        counterargument="Volume mix",
        falsifier="Lower sales",
        next_check="Full-year results",
    )
    key = "BASE.revenue_growth.1"
    with Session(postgres_engine) as db, db.begin():
        (item,) = review_queue(db, pid).items
        row = item.report
        assert row.listing == "AMS:" + ticker and row.assessment_id == assessment
        assert row.assumption_review_available and not row.release_check_available
        assert row.published_at == publication and row.url == url
        with pytest.raises(services.DomainError, match="outside"):
            held_model(db, pid, UUID(listing))
        view = ws.workspace(db, settings, pid, assessment)
        assert not view.draft and view.accepted[key] == Decimal("0.08")
        assert view.impact.currency == "EUR"
        facts = view.context.period_evidence
        assert facts and facts.period_end == end
        assert [x.value for x in facts.observations] == [11, 12]
        assert all(x.metric == metric and x.revision_id == revision for x in facts.observations)
        answer = ws.ReviewAnswer(**note.model_dump(), quote=passage, changes={})
        with patch.object(
            earnings_release_agent, "complete", return_value=answer.model_dump_json()
        ) as agent:
            ws.workspace(
                db,
                settings,
                pid,
                assessment,
                ws.ReviewCommand(
                    revision_id=revision,
                    version=0,
                    action="ask",
                    message="Is this a year-one driver?",
                ),
            )
            ctx = agent.call_args.args[2]
            assert ctx["model_context"]["period_evidence"] == facts.model_dump(mode="json")
            assert ctx["published_at"] == (publication.isoformat() if publication else None)
    with Session(postgres_engine) as db, db.begin():
        if ticker == "ASML":
            updated = ws.workspace(
                db,
                settings,
                pid,
                assessment,
                ws.ReviewCommand(
                    revision_id=revision, version=1, action="edit", changes={key: "0.09"}
                ),
            )
            assert updated.impact.before.weighted != updated.impact.after.weighted
            submitted = ws.workspace(
                db,
                settings,
                pid,
                assessment,
                ws.ReviewCommand(revision_id=revision, version=2, action="propose", note=note),
            )
            proposal = submitted.history[-1].proposal_id
            assert proposal and preview_model_revision_proposal(db, proposal).status == "READY"
        else:
            ws.workspace(
                db,
                settings,
                pid,
                assessment,
                ws.ReviewCommand(revision_id=revision, version=1, action="retain", note=note),
            )
            assert not review_queue(db, pid).items
            decision = earnings_inbox(db, pid).rows[0].retention
            assert decision and decision.next_check == note.next_check
            assert not db.scalars(select(m.AgentModelRevisionProposal)).all()
        assert review_history(db, pid).threads[0].assessment_id == assessment
        assert db.get_one(m.FinancialModel, model_id).current_revision_id == revision
