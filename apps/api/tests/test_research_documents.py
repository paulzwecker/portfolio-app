import json
from datetime import UTC, datetime
from io import BytesIO
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_release_drafts import published_booking
from test_model_narrative import publish, request

from portfolio_api.domain import models as m
from portfolio_api.main import create_app


@pytest.mark.integration
def test_thesis_document_and_review_discussion(postgres_engine: Engine) -> None:
    settings, portfolio, assessment, model_id, base, _ = published_booking(
        postgres_engine, "INSUFFICIENT_EVIDENCE"
    )
    settings = settings.model_copy(
        update={
            "earnings_agent_model": "test",
            "model_light": "small",
            "model_medium": "middle",
            "model_hard": "large",
            "reason_light": "low",
            "reason_medium": "medium",
            "reason_hard": "high",
            "earnings_agent_api_key": SecretStr("test"),
            "model_proposal_reviewer_id": "reviewer",
            "model_proposal_reviewer_token": SecretStr("test"),
        }
    )
    with Session(postgres_engine) as db, db.begin():
        model = db.get_one(m.FinancialModel, model_id)
        company = model.company_id
        lid = model.valuation_listing_id
        condition = request(db, model)
        claim = condition.claims[0]
        brief = condition.model_copy(
            update={
                "stream_key": f"model-brief:{model_id}:{base}",
                "uncertainty": "Review sales.",
                "claims": [claim.model_copy(update={"evidence": claim.evidence[1:]})],
            }
        )
        row, _ = publish(db, brief)
        prior = str(row.id)
    root = f"/v1/companies/{company}"
    edit = root + "/thesis/edit"
    discuss = root + "/documents/discuss"
    with (
        patch("portfolio_api.main.create_database_engine", return_value=postgres_engine),
        TestClient(create_app(settings), headers={"X-Model-Proposal-Token": "test"}) as client,
    ):
        chart = f"{root}/paper-data/{lid}"
        data = client.get(chart)
        assert data.status_code == 200, data.text
        assert data.json()["company_id"] == str(company)
        assert any(f["revision"] == str(base) for f in data.json()["models"])
        historic = client.get(chart, params={"revision_id": prior})
        assert historic.status_code == 200
        assert historic.json()["revision_id"] == prior
        assert client.get(chart, params={"revision_id": str(base)}).status_code == 404
        assert client.get(f"{root}/paper-data/{base}").status_code == 404
        question = dict(
            document="Company thesis",
            section="Thesis breaker",
            stream_key=brief.stream_key,
            base_id=prior,
            base_version=1,
            draft_version=3,
            markdown="Review sales.",
            question="Specify timing.",
            context="Annual results",
            limit=500,
            mode="suggest",
        )
        body = dict(
            stream_key=brief.stream_key,
            base_id=prior,
            thesis_statement="## Sales\n\nRecurring growth.",
            rationale="Renewals",
            uncertainty="Review sales annually.",
            claims={
                claim.claim_key: dict(
                    statement="Growth depends on retention.", uncertainty=claim.uncertainty
                )
            },
        )
        headers = {"X-Model-Proposal-Token": "wrong"}
        assert client.post(edit, json=body, headers=headers).status_code == 401
        with patch(
            "portfolio_api.earnings_release_agent.complete",
            return_value=json.dumps(
                dict(reply="Add timing.", edits=[dict(before="sales", after="sales annually")])
            ),
        ) as call:
            assert client.post(discuss, json=question, headers=headers).status_code == 401
            call.assert_not_called()
            res = client.post(discuss, json=question)
            assert res.status_code == 200, res.text
            facts = json.loads(call.call_args.args[2]["context"].splitlines()[0])
            assert facts["accepted_model"]["revision"] == str(base)
            assert facts["accepted_model"]["recorded_outputs"]["weighted_fv"]
            assert facts["accepted_model"]["selected_assumptions"]
            assert res.json()["base_id"] == prior and res.json()["company_id"] == str(company)
            assert client.post(discuss, json={**question, "mode": "ask"}).status_code == 503
            assert client.post(discuss, json={**question, "limit": 14}).status_code == 503
            stream = {"Accept": "application/x-ndjson"}
            failed = client.post(discuss, json={**question, "mode": "ask"}, headers=stream)
            assert json.loads(failed.text.splitlines()[-1])["status"] == 503
        comparison = {
            **question,
            "compare_models": True,
            "section": "Investment paper",
            "markdown": "# Issuer\n\nReview sales.",
            "question": "Rewrite the entire paper",
        }
        content = json.dumps(
            dict(reply="Review sales", edits=[dict(section=0, after="New evidence.")])
        )
        envelope = {
            "model": "fixture",
            "choices": [{"finish_reason": "stop", "message": {"content": content}}],
        }
        with patch("portfolio_api.agent_router.build_opener") as provider:
            provider.return_value.open.side_effect = lambda *a, **kw: BytesIO(
                json.dumps(envelope).encode()
            )
            assert client.post(discuss, json=comparison, headers=headers).status_code == 401
            assert client.post(discuss, json={**comparison, "base_version": 2}).status_code == 409
            provider.assert_not_called()
            res = client.post(discuss, json=comparison)
            assert res.status_code == 200, res.text
            assert not res.json()["edits"] and res.json()["agent"] is None
            variants = res.json()["comparisons"]
            assert len(variants) == 3
            assert all(
                v["agent"]["reasoning"] == "medium" and v["agent"]["comparison"] for v in variants
            )
            calls = [json.loads(c.args[0].data) for c in provider.return_value.open.call_args_list]
            assert {c["model"] for c in calls} == {"small", "middle", "large"}
            assert all(c["messages"] == calls[0]["messages"] for c in calls)
            assert str(base) in calls[0]["messages"][1]["content"]
            provider.return_value.open.reset_mock()
            res = client.post(discuss, json=comparison, headers=stream)
            frames = [json.loads(line) for line in res.text.splitlines()]
            assert frames[:-1] == [
                {"event": "generating"},
                *[{"event": "finished_one"}] * 3,
                {"event": "checking"},
            ]
            assert frames[-1]["status"] == 200 and frames[-1]["event"] == "result"
            assert len(frames[-1]["data"]["comparisons"]) == 3
            assert provider.return_value.open.call_count == 3

        assert client.post(edit, json={**body, "author_id": "agent"}).status_code == 422
        assert client.post(edit, json={**body, "claims": {}}).status_code == 409
        assert client.post(edit, json={**body, "uncertainty": None}).status_code == 422
        response = client.post(edit, json=body)
        assert response.status_code == 201, response.text
        new = response.json()["revision"]
        assert new["author_id"] == "reviewer" and new["revision_number"] == 2
        evidence = new["claims"][0]["evidence"]
        assert sum(e["source_name"] == "Model narrative review" for e in evidence) == 1
        assert any(e["source_url"] for e in evidence)
        assert client.post(edit, json=body).status_code == 409
        assert client.post(discuss, json=question).status_code == 409
        created = client.post(
            edit,
            json={
                **body,
                "stream_key": "company-thesis",
                "base_id": None,
                "claims": {},
                "new_breakers": [{"statement": "Loss of pricing power."}],
            },
        )
        assert created.status_code == 201, created.text
        assert created.json()["revision"]["claims"][0]["claim_type"] == "THESIS_BREAKER"
        view = client.get(
            f"/v1/portfolios/{portfolio}/earnings-inbox/workspaces/{assessment}"
        ).json()
        assert view["context"]["brief"]["id"] == new["id"]
        assert view["revision_id"] == str(base) and not view["history"]

        with Session(postgres_engine) as db, db.begin():
            latest_model = db.get_one(m.FinancialModel, model_id)
            revision = m.FinancialModelRevision(
                model_id=model_id,
                model_type=latest_model.model_type,
                revision_number=2,
                base_revision_id=base,
                effective_at=datetime.now(UTC),
                methodology_version="fixture",
                actor="LOCAL_USER",
                rationale="Lower organic growth",
            )
            db.add(revision)
            db.flush()
            latest_model.current_revision_id = revision.id
            target = str(revision.id)
        update = {
            **body,
            "base_id": new["id"],
            "rationale": "Lower organic growth challenges the prior renewal assumption.",
            "target_model_revision_id": target,
        }
        stale = {**update, "target_model_revision_id": str(base)}
        assert client.post(edit, json=stale).status_code == 409
        response = client.post(edit, json=update)
        assert response.status_code == 201, response.text
        moved = response.json()["revision"]
        assert moved["stream_key"] == f"model-brief:{model_id}:{target}"
        assert moved["revision_number"] == 1
        assert moved["source_reference"] == "thesis-revision:" + new["id"]
        assert any(e["source_url"] for e in moved["claims"][0]["evidence"])
        assert client.post(edit, json=update).status_code == 409
        archive = client.get(f"{root}/paper-data/{lid}?revision_id={prior}").json()
        assert all(model["revision"] != target for model in archive["models"])


@pytest.mark.parametrize(
    "after",
    [
        "# Title\n\n## Rationale\n\nNo link.",
        "# Title\n\n[source](https://example.test/)",
        "# Title\n\n## Rationale\n\n[source](https://example.test/)\n![image](url)",
    ],
)
def test_preserve_paper_structure_and_citations(after: str) -> None:
    from portfolio_api import strategy_agent as agent

    original = "# Title\n\n## Rationale\n\n[source](https://example.test/)"
    question = agent.ResearchQuestion(
        base_version=1,
        draft_version=1,
        mode="suggest",
        question="Check this thesis.",
        markdown=original,
        document="Company thesis",
        section="Investment paper",
        context="",
        limit=24000,
    )
    reply = agent.StrategyAnswer.model_validate(
        {"reply": "Update", "edits": [{"before": original, "after": after}]}
    )
    with pytest.raises(ValueError):
        agent.check_paper_edits(question, reply)


def test_full_paper_suggestions_use_server_anchors_and_keep_review_controls() -> None:
    from portfolio_api import strategy_agent as agent
    from portfolio_api.domain.services import DomainError
    from portfolio_api.settings import Settings

    settings = Settings.model_construct(
        earnings_agent_model="test", earnings_agent_api_key=SecretStr("local")
    )
    text = "# Issuer\n\nOriginal opening.\n\n" + "\n\n".join(
        f"## {heading}\n\nOriginal [source](https://example.test/{i})."
        for i, heading in enumerate(
            (
                "Rationale",
                "Thesis breakers",
                "Growth",
                "Risks",
                "Competition",
                "Sales",
                "Returns",
                "Margins",
                "Monitoring",
            )
        )
    )
    request_body = agent.ResearchQuestion(
        base_version=1,
        draft_version=1,
        mode="suggest",
        question="Rewrite the paper in professional English.",
        markdown=text,
        document="Company thesis",
        section="Investment paper",
        context="",
        limit=24000,
    )
    parts = agent.paper_parts(text)
    edits = [
        dict(section=i, after=body.replace("Original", "Revised").strip())
        for i, (_, body) in enumerate(parts)
    ]
    with patch("portfolio_api.earnings_release_agent.complete") as call:
        call.return_value = json.dumps(dict(reply="Revised the case.", edits=edits[::-1]))
        answer = agent.write(settings, request_body)
        assert call.call_args.args[3].task == "paper"
        assert len(call.call_args.args[2]["sections"]) == 10
        assert len(answer.edits) == 8
        revised = text
        for change in answer.edits:
            revised = revised.replace(change.before, change.after)
        assert revised == text.replace("Original", "Revised")
        for bad in [
            [dict(section=0, after="## Added top-level chapter")],
            [dict(section=1, after="Lost the original citation.")],
            [dict(section=-1, after="Unknown")],
            [edits[0], edits[0]],
        ]:
            call.return_value = json.dumps(dict(reply="Change", edits=bad))
            with pytest.raises(DomainError) as invalid:
                agent.write(settings, request_body)
            assert invalid.value.status == 503
        call.side_effect = TimeoutError()
        with pytest.raises(DomainError) as timeout:
            agent.write(settings, request_body)
        assert timeout.value.status == 504
        assert request_body.markdown == text


def test_chart_amount_units_are_not_interchangeable() -> None:
    from decimal import Decimal

    from portfolio_api.paper_data import scaled

    assert scaled("USD million", Decimal("3")) == ("USD", Decimal("3000000"))
    assert scaled("USD billion", Decimal("0.003")) == ("USD", Decimal("3000000"))
    assert scaled("USD per share", Decimal("3")) == ("USD per share", Decimal("3"))
