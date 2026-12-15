import json
from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_release_drafts import published_booking

from portfolio_api import mandates
from portfolio_api.company_agent_context import company_agent_context
from portfolio_api.domain import models as m
from portfolio_api.domain.schemas import MandateCreate
from portfolio_api.main import create_app


@pytest.mark.integration
def test_portfolio_strategy_and_review_provenance(postgres_engine: Engine) -> None:
    settings, portfolio, assessment, model, base, passage = published_booking(
        postgres_engine, "CHANGE"
    )
    settings = settings.model_copy(
        update={
            "model_proposal_reviewer_id": "investor",
            "model_proposal_reviewer_token": SecretStr("test"),
        }
    )
    # Exercise screening for a candidate without an earnings record or model.
    with Session(postgres_engine) as db, db.begin():
        candidate = m.Company(name="Screening candidate", reporting_currency="USD")
        db.add(candidate)
        db.flush()
        company_id = candidate.id
    path = f"/v1/portfolios/{portfolio}/strategy"
    workspace = f"/v1/portfolios/{portfolio}/earnings-inbox/workspaces/{assessment}"
    rules = dict(
        horizon_years=8,
        annual_return_pct="12.5",
        screening="Recurring sales",
        quality="High returns",
        durability="Check switching costs",
        valuation="Stress margins",
        pipeline="Revisit after results",
        risk="Check debt",
        sizing="Limit exposures",
    )
    payload = dict(base_version=0, rules=rules, reason="Opening mandate")
    with (
        patch("portfolio_api.main.create_database_engine", return_value=postgres_engine),
        TestClient(create_app(settings), headers={"X-Model-Proposal-Token": "test"}) as client,
    ):
        assert client.get(path).json()["revisions"] == []
        assert (
            client.post(path, json=payload, headers={"X-Model-Proposal-Token": "bad"}).status_code
            == 401
        )
        assert (
            client.post(path, json={**payload, "rules": {**rules, "risk": "   "}}).status_code
            == 422
        )
        assert client.post(path, json=payload).status_code == 201
        assert client.post(path, json=payload).status_code == 409
        assert client.post(path, json={**payload, "base_version": 1}).status_code == 422
        assert client.get(f"/v1/portfolios/{uuid4()}/strategy").status_code == 404
        first = client.get(workspace).json()["mandate"]
        assert first["rules"] == rules and first["version"] == 1
        edit = dict(
            revision_id=str(base),
            version=0,
            action="edit",
            changes={"BASE.revenue_growth.1": "0.18"},
        )
        assert client.post(workspace, json=edit).status_code == 409
        assert client.post(workspace, json={**edit, "mandate_version": 1}).status_code == 200
        proposal = dict(
            revision_id=str(base),
            version=1,
            action="propose",
            mandate_version=1,
            note=dict(
                reasoning="Normalize seasonal growth",
                counterargument="Lasting demand",
                falsifier="Growth persists after the holiday shift",
                next_check="Q4 release",
            ),
        )
        assert client.post(workspace, json=proposal).status_code == 422
        saved = client.post(workspace, json={**proposal, "strategy_reason": "Check leverage first"})
        turn = saved.json()["history"][-1]
        assert turn["mandate_version"] == 1 and turn["proposal_id"]
        with Session(postgres_engine) as db:
            prior = mandates.current(db, portfolio)
            assert prior is not None
            assert mandates.current(db, portfolio, prior.recorded_at - timedelta(seconds=1)) is None
        updated = client.post(
            path,
            json=dict(
                base_version=1,
                rules={**rules, "risk": "Stress FX"},
                reason="Additional currency exposure",
            ),
        )
        assert [r["version"] for r in updated.json()["revisions"]] == [2, 1]
        assert client.get(workspace).json()["mandate"]["version"] == 2
        detail = client.get(f"/v1/model-revision-proposals/{turn['proposal_id']}").json()
        assert detail["mandate"] == first
        assert "Strategy v1 · Check leverage first" in detail["proposal"]["rationale"]
        steps = client.get(f"/v1/portfolios/{portfolio}/assumption-history").json()["threads"]
        assert any(
            step["strategy_reason"] == "Check leverage first"
            for thread in steps
            for step in thread["steps"]
        )

        # A publication in another transaction while the agent is thinking invalidates its reply.
        def publish_during_call(*args: object) -> str:
            with Session(postgres_engine) as other, other.begin():
                mandates.publish(
                    other,
                    portfolio,
                    MandateCreate.model_validate(
                        dict(base_version=2, rules=rules, reason="Reinstate earlier rules")
                    ),
                    "reviewer",
                )
            return json.dumps(
                dict(
                    reasoning="Inspect the margin trend",
                    counterargument="Pricing",
                    falsifier="Costs fall",
                    next_check="Q4 results",
                    quote=passage,
                    changes={},
                )
            )

        with patch(
            "portfolio_api.earnings_release_agent.complete", side_effect=publish_during_call
        ) as chat:
            response = client.post(
                workspace,
                json=dict(
                    revision_id=str(base),
                    version=2,
                    action="ask",
                    mandate_version=2,
                    message="Assess leverage",
                ),
            )
            assert response.status_code == 409
            context = chat.call_args.args[2]["investment_mandate"]
            assert context["rules"]["risk"] == "Stress FX" and context["version"] == 2
            assert "reason" not in context and "reviewer_id" not in context
        assert len(client.get(workspace).json()["history"]) == 2
        with Session(postgres_engine) as db:
            assert (
                company_agent_context(db, company_id, portfolio, known_at=prior.recorded_at).mandate
                == prior
            )
            assert company_agent_context(db, company_id, data_universe_only=True).mandate is None
            assert db.get_one(m.FinancialModel, model).current_revision_id == base
            db.delete(db.get_one(m.InvestmentMandate, (portfolio, 1)))
            with pytest.raises(ValueError, match="append-only|immutable"):
                db.flush()
