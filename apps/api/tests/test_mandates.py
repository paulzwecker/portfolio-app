import json
from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_release_drafts import published_booking

from portfolio_api import mandates, strategy_agent
from portfolio_api.company_agent_context import company_agent_context
from portfolio_api.domain import models as m
from portfolio_api.domain.schemas import MandateCreate, StrategyEdit
from portfolio_api.main import create_app

document = {
    "horizon_years": 10,
    "annual_return_pct": "12.5",
    "markdown": "## Risk\n\n- Stress FX\n- **Check debt**",
    "max_position_pct": "7.25",
}


def test_mandate_document_requires_only_horizon_return_and_prose() -> None:
    data = {k: v for k, v in document.items() if k != "max_position_pct"}
    value = MandateCreate.model_validate(dict(base_version=0, reason="Initial", rules=data))
    assert value.rules.model_dump(exclude_none=True, mode="json") == data
    indented = {**data, "markdown": "    Preserve indentation\n"}
    exact = MandateCreate.model_validate(dict(base_version=0, reason="Initial", rules=indented))
    assert exact.rules.model_dump(exclude_none=True, mode="json") == indented
    for changes in (
        {"horizon_years": 0},
        {"annual_return_pct": "-1"},
        {"max_position_pct": "0"},
        {"max_position_pct": "101"},
        {"max_position_pct": "1.001"},
        {"markdown": "  "},
        {"markdown": "a\x00b"},
        {"markdown": "x" * 24001},
        {"risk": "ambiguous legacy field"},
    ):
        with pytest.raises(ValidationError):
            MandateCreate.model_validate(
                dict(base_version=0, reason="Initial", rules={**data, **changes})
            )


def test_agent_edits_are_exact_unique_and_non_overlapping() -> None:
    def edit(text: str) -> StrategyEdit:
        return StrategyEdit(before=text, after="New")

    strategy_agent.validate_edits("", [edit("")])
    strategy_agent.validate_edits("  A  B", [edit("  A"), edit("  B")])
    for parts in ([""], ["A"], ["missing"], ["AB", "BA"], ["BA", "AB"]):
        with pytest.raises(ValueError):
            strategy_agent.validate_edits("ABA", [edit(k) for k in parts])


@pytest.mark.integration
def test_portfolio_strategy_and_review_provenance(postgres_engine: Engine) -> None:
    settings, portfolio, assessment, model, base, passage = published_booking(
        postgres_engine, "CHANGE"
    )
    settings = settings.model_copy(
        update={
            "earnings_agent_model": "test-editor",
            "earnings_agent_api_key": SecretStr("test"),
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
        discussion = path + "/discuss"
        message = dict(
            base_version=1,
            draft_version=3,
            markdown="  Review FX",
            question="Clarify",
            mode="suggest",
        )
        changes = [dict(before="  Review FX", after="Stress FX")]
        with patch(
            "portfolio_api.earnings_release_agent.complete",
            return_value=json.dumps(dict(reply="Clarified", edits=changes)),
        ) as provider:
            assert (
                client.post(
                    discussion, json=message, headers={"X-Model-Proposal-Token": "wrong"}
                ).status_code
                == 401
            )
            assert client.post(discussion, json={**message, "base_version": 0}).status_code == 409
            provider.assert_not_called()
            result = client.post(discussion, json=message)
            assert result.status_code == 200 and result.json()["edits"] == changes
            assert result.json()["draft_version"] == 3
            stream = {"Accept": "application/x-ndjson"}
            streamed = client.post(discussion, json=message, headers=stream)
            frames = [json.loads(line) for line in streamed.text.splitlines()]
            assert frames == [
                {"event": "generating"},
                {"event": "checking"},
                {"event": "result", "status": 200, "data": result.json()},
            ]
            provider.side_effect = TimeoutError()
            timeout = client.post(discussion, json=message, headers=stream)
            assert json.loads(timeout.text.splitlines()[-1])["status"] == 504
            provider.side_effect = None
            assert "reviewer_id" not in provider.call_args.args[2]
            assert client.post(discussion, json={**message, "mode": "ask"}).status_code == 503
            assert client.post(discussion, json={**message, "markdown": "other"}).status_code == 503
            provider.return_value = json.dumps(dict(reply="Discussion", edits=[]))
            assert client.post(discussion, json={**message, "mode": "ask"}).status_code == 200
            assert client.get(path).json()["revisions"] == [first]
        updated = client.post(
            path,
            json=dict(
                base_version=1,
                rules=document,
                agent_edits=changes,
                reason="Additional currency exposure",
            ),
        )
        assert [r["version"] for r in updated.json()["revisions"]] == [2, 1]
        assert updated.json()["revisions"][1] == first
        assert client.get(path).json()["agent_edits"] == {"2": changes}
        assert client.get(path).json()["agent_available"]
        active = client.get(workspace).json()["mandate"]
        assert active["version"] == 2 and active["rules"] == document
        assert client.post(path, json={**payload, "base_version": 1}).status_code == 409
        with Session(postgres_engine) as db:
            context_doc = company_agent_context(db, company_id, portfolio).mandate
            assert context_doc is not None
            assert context_doc.model_dump(mode="json")["rules"] == document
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
            assert context["rules"] == document and context["version"] == 2
            assert "reason" not in context and "reviewer_id" not in context
        assert len(client.get(workspace).json()["history"]) == 2
        with Session(postgres_engine) as db:
            assert (
                company_agent_context(db, company_id, portfolio, known_at=prior.recorded_at).mandate
                == prior
            )
            assert company_agent_context(db, company_id, data_universe_only=True).mandate is None
            assert db.get_one(m.FinancialModel, model).current_revision_id == base
            with patch(
                "portfolio_api.earnings_release_agent.complete",
                side_effect=lambda *_: publish_next(),
            ):

                def publish_next() -> str:
                    with Session(postgres_engine) as other, other.begin():
                        mandates.publish(
                            other,
                            portfolio,
                            MandateCreate.model_validate(
                                dict(base_version=3, rules=document, reason="Later")
                            ),
                            "reviewer",
                        )
                    return json.dumps(dict(reply="No longer current", edits=[]))

                assert (
                    client.post(discussion, json={**message, "base_version": 3}).status_code == 409
                )
            db.delete(db.get_one(m.InvestmentMandate, (portfolio, 1)))
            with pytest.raises(ValueError, match="append-only|immutable"):
                db.flush()
