import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime
from decimal import Decimal
from threading import Barrier
from unittest.mock import patch
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import func, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from synthetic_financial_fixtures import dcf_fixture

from portfolio_api import earnings_release_agent as release_agent
from portfolio_api import earnings_release_review as review
from portfolio_api import earnings_release_source as source
from portfolio_api import review_workspace as ws
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain import services
from portfolio_api.earnings_release_agent import Analysis
from portfolio_api.main import create_app
from portfolio_api.settings import Settings


def test_sec_discovery_checks_listing_and_distinguishes_amendments(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    issuer = source.ISSUERS["NASDAQ:BKNG"]
    recent = dict(
        form=["8-K", "8-K/A", "8-K"],
        items=["2.02", "2.02,9.01", "9.01"],
        accessionNumber=[issuer.baseline, "0001075531-26-000045", "0001075531-26-000046"],
        filingDate=["2026-11-03"] * 3,
    )
    data = dict(cik=issuer.cik, tickers=["BKNG"], exchanges=["Nasdaq"], filings=dict(recent=recent))
    monkeypatch.setattr(source, "fetch", lambda *_: json.dumps(data).encode())
    assert len(source.announcements("NASDAQ:BKNG", "test", baseline_reviewed=False)) == 2
    filings = source.announcements("NASDAQ:BKNG", "test", baseline_reviewed=True)
    assert [x.accession for x in filings] == ["0001075531-26-000045"]
    assert filings[0].amendment
    data["exchanges"] = ["NYSE"]
    with pytest.raises(ValueError, match="identity"):
        source.announcements("NASDAQ:BKNG", "test", baseline_reviewed=True)


def published_booking(
    postgres_engine: Engine, decision: str
) -> tuple[Settings, UUID, UUID, UUID, UUID, str]:
    settings = Settings(database_url=None, sec_user_agent="Test research contact")
    with (
        patch("portfolio_api.main.create_database_engine", return_value=postgres_engine),
        TestClient(create_app(settings)) as client,
    ):
        company = client.post(
            "/v1/companies", json={"name": "Synthetic", "reporting_currency": "USD"}
        ).json()["id"]
        sec = client.post(
            f"/v1/companies/{company}/securities",
            json={"name": "Synthetic", "security_type": "COMMON_STOCK"},
        ).json()["id"]
        listing = UUID(
            client.post(
                f"/v1/securities/{sec}/listings",
                json={"venue": "NASDAQ", "ticker": "BKNG", "currency": "USD"},
            ).json()["id"]
        )
        res = client.post(
            f"/v1/companies/{company}/financial-models",
            json=dict(
                model_type="UFCF_DCF_10Y_FADE",
                model_name="Synthetic DCF",
                valuation_listing_id=str(listing),
                model_currency="USD",
                source_model_key="TEST",
                initial_revision=dcf_fixture()["input"],
            ),
        )
        assert res.status_code == 201, res.text
        mid = UUID(res.json()["id"])
        revision = UUID(res.json()["current_revision_id"])
    with Session(postgres_engine) as db, db.begin():
        port = m.Portfolio(name="Portfolio", base_currency="USD")
        db.add(port)
        db.flush()
        portfolio = port.id
        snapshot = services._record_holdings(
            db,
            portfolio,
            s.SnapshotCreate.model_validate(
                dict(
                    completeness="COMPLETE",
                    effective_at=datetime.now(UTC),
                    actor="IMPORT",
                    reason="Test",
                    positions=[dict(listing_id=listing, quantity=1)],
                )
            ),
        ).id
        db.add(
            m.ResearchRevision(
                company_id=UUID(company),
                stream_key="launch",
                contract_version="1.2.0",
                revision_number=1,
                external_revision_id="1",
                author_id="test",
                source_id="test",
                source_reference=source.BASELINE_SOURCES["NASDAQ:BKNG"],
                rationale="Prior review",
                status="PUBLISHED",
                observed_at=datetime.now(UTC),
                content_fingerprint="1" * 64,
                earnings_review={"listing_id": str(listing)},
            )
        )
    filing = source.Filing(
        "0001075531-26-000099",
        date(2026, 11, 18),
        "https://www.sec.gov/Archives/edgar/data/1075531/test/",
    )
    result = Analysis(
        driver="revenue_growth",
        conclusion=decision,
        period="Synthetic Q3",
        period_end=date(2026, 9, 30),
        comparable_period="Next fiscal year",
        passage="Management expects annual growth of 21 percent.",
        rationale="Annual guidance supports an updated forecast.",
        uncertainty="Guidance may change.",
        replacement=Decimal("0.21") if decision == "CHANGE" else None,
    )
    with (
        patch.object(source, "announcements", return_value=[filing]),
        patch.object(
            source, "release_text", return_value=(filing.folder + "results.htm", result.passage)
        ),
        patch.object(release_agent, "assess", return_value=result) as agent,
    ):
        with Session(postgres_engine) as db, db.begin():
            review.check_release(db, settings, portfolio, listing)
        with Session(postgres_engine) as db, db.begin():
            review.check_release(db, settings, portfolio, listing)
            (draft,) = review.pending(db, portfolio)
            assert db.get_one(m.FinancialModel, mid).current_revision_id == revision
            assert not db.scalars(select(m.AgentModelRevisionProposal)).all()
            assert draft.conclusion == decision and not draft.amendment
            preview = review.preview_draft(db, portfolio, draft.id, snapshot)
            assert preview.uncertainty == result.uncertainty
            assert preview.digest == review.preview_draft(db, portfolio, draft.id, snapshot).digest
            assert preview.items[0].passage == result.passage
            if decision == "CHANGE":
                change = preview.impact
                assert (
                    change
                    and change.accepted == Decimal("0.08")
                    and change.replacement == Decimal("0.21")
                )
                assert change.before.weighted < change.after.weighted
                assert change.before.base < change.after.base
                assert (
                    change.before.bear == change.after.bear
                    and change.before.bull == change.after.bull
                )
                assert change.before.irr is None and change.after.irr is None
                assert (
                    review.sensitivity(
                        db,
                        portfolio,
                        listing,
                        review.SensitivityRequest(
                            snapshot_id=snapshot, revision_id=revision, growth_percent=Decimal("21")
                        ),
                    )
                    == change
                )
                with pytest.raises(services.DomainError, match="changed"):
                    review.sensitivity(
                        db,
                        portfolio,
                        listing,
                        review.SensitivityRequest(
                            snapshot_id=snapshot, revision_id=uuid4(), growth_percent=Decimal("21")
                        ),
                    )
            else:
                assert preview.impact is None
            assert not db.scalars(select(m.AgentModelRevisionProposal)).all()
            assert db.get_one(m.FinancialModel, mid).current_revision_id == revision
            with pytest.raises(services.DomainError, match="changed"):
                review.publish_draft(db, portfolio, draft.id, snapshot, "a" * 64)
            receipt = review.publish_draft(db, portfolio, draft.id, snapshot, preview.digest)
        with Session(postgres_engine) as db, db.begin():
            assert (
                review.publish_draft(db, portfolio, draft.id, snapshot, preview.digest) == receipt
            )
            assert not review.pending(db, portfolio)
            assert len(db.scalars(select(m.AgentModelRevisionProposal)).all()) == int(
                decision == "CHANGE"
            )
            assert db.get_one(m.FinancialModel, mid).current_revision_id == revision
        agent.assert_called_once()
    return settings, portfolio, receipt, mid, revision, result.passage


@pytest.mark.integration
@pytest.mark.parametrize("decision", ["CHANGE", "INSUFFICIENT_EVIDENCE", "RETAIN"])
def test_new_filing_review_and_replay(postgres_engine: Engine, decision: str) -> None:
    settings, portfolio, receipt, mid, revision, passage = published_booking(
        postgres_engine, decision
    )
    if decision == "INSUFFICIENT_EVIDENCE":
        check_workspace(postgres_engine, settings, portfolio, receipt, mid, revision, passage)


@pytest.mark.integration
def test_retention_readback_is_scoped_to_the_current_review(postgres_engine: Engine) -> None:
    from portfolio_api.booking_replay import room_nights_review
    from portfolio_api.earnings_inbox import _include_retentions, earnings_inbox

    settings, portfolio, assessment, model, base, _ = published_booking(
        postgres_engine, "INSUFFICIENT_EVIDENCE"
    )
    note = ws.ReviewNote(
        reasoning="Quarterly volumes alone do not establish annual revenue growth.",
        counterargument="The volume gain could persist.",
        falsifier="Comparable annual revenue shows a sustained change.",
        next_check="Full-year revenue reconciliation",
    )
    cmd = ws.ReviewCommand(revision_id=base, version=0, action="retain", note=note)
    with Session(postgres_engine) as db, db.begin():
        saved = ws.workspace(db, settings, portfolio, assessment, cmd)
        assert not saved.draft and len(saved.history) == 1
    with Session(postgres_engine) as db:
        inbox = earnings_inbox(db, portfolio)
        row = next(r for r in inbox.rows if r.assessment_id == assessment)
        assert row.outcome == "INSUFFICIENT_EVIDENCE"
        assert row.reopen_trigger != note.next_check
        assert row.retention and row.retention.next_check == note.next_check
        assert row.retention.reasoning == note.reasoning
        assert row.retention.recorded_at == saved.history[0].created_at
        assert row.retention.revision_id == base and row.retention.version == 1
        assert db.get_one(m.FinancialModel, model).current_revision_id == base
        assert not db.scalars(select(m.AgentModelRevisionProposal)).all()
        assert row.company_id
        for scope in (
            dict(portfolio_id=uuid4()),
            dict(booking_replay=room_nights_review(row.company_id, uuid4(), None, [uuid4()])),
        ):
            historical = row.model_copy(
                update={"retention": None, "historical_booking_review": True}
            )
            _include_retentions(db, inbox.model_copy(update={**scope, "rows": [historical]}))
            assert historical.retention is None
        changed = row.model_copy(update={"retention": None, "current_revision_id": uuid4()})
        _include_retentions(db, inbox.model_copy(update={"rows": [changed]}))
        assert changed.retention is None
    with Session(postgres_engine) as db, db.begin():
        edit = ws.ReviewCommand(
            revision_id=base, version=1, action="edit", changes={"BASE.revenue_growth.1": "0.18"}
        )
        ws.workspace(db, settings, portfolio, assessment, edit)
    with Session(postgres_engine) as db:
        assert all(r.retention is None for r in earnings_inbox(db, portfolio).rows)
        assert ws.workspace(db, settings, portfolio, assessment).history[0].note == note


@pytest.mark.integration
@pytest.mark.parametrize("case", ["accept", "reject", "revision", "draft", "retain", "evidence"])
def test_booking_workspace_decision(postgres_engine: Engine, case: str) -> None:
    settings, portfolio, assessment, model, base, _ = published_booking(postgres_engine, "CHANGE")
    settings = settings.model_copy(
        update={
            "model_proposal_reviewer_id": "investor",
            "model_proposal_reviewer_token": SecretStr("test"),
        }
    )
    path = f"/v1/portfolios/{portfolio}/earnings-inbox/workspaces/{assessment}"
    key = "BASE.revenue_growth.1"
    note = dict(
        reasoning="Normalize seasonal growth",
        counterargument="Lasting demand",
        falsifier="Growth persists after the holiday shift",
        next_check="Q4 release",
    )
    with Session(postgres_engine) as db:
        competing = db.scalars(select(m.AgentModelRevisionProposal.id)).one()
    with (
        patch("portfolio_api.main.create_database_engine", return_value=postgres_engine),
        TestClient(create_app(settings), headers={"X-Model-Proposal-Token": "test"}) as client,
    ):

        def save(version: int, action: str, **values: object) -> ws.ReviewWorkspace:
            response = client.post(
                path, json=dict(revision_id=str(base), version=version, action=action, **values)
            )
            assert response.status_code == 200, response.text
            return ws.ReviewWorkspace.model_validate(response.json())

        save(0, "edit", changes={key: "0.18"})
        proposal = save(1, "propose", note=note).history[-1].proposal_id
        endpoint = f"/v1/model-revision-proposals/{proposal}"
        allocation = endpoint + "/allocation"
        assert client.get(allocation).status_code == 409
        body = dict(preview_fingerprint="a" * 64, decision_note="Seasonality reviewed.")
        assert client.post(endpoint + "/accept", json=body).status_code == 409
        preview = client.post(endpoint + "/preview").json()
        assert preview["status"] == "READY", preview.get("reason")
        assert client.post(endpoint + "/accept", json=body).status_code == 409
        body["preview_fingerprint"] = preview["preview_fingerprint"]
        accepted = None
        if case in {"accept", "reject"}:
            if case == "reject":
                del body["preview_fingerprint"]
            # Separate HTTP transactions arrive together, as from two browser tabs.
            barrier = Barrier(2)

            def decide() -> s.ModelRevisionProposalDecisionRead:
                barrier.wait(timeout=10)
                response = client.post(endpoint + "/" + case, json=body)
                assert response.status_code == 200, response.text
                return s.ModelRevisionProposalDecisionRead.model_validate(response.json())

            with ThreadPoolExecutor(max_workers=2) as pool:
                first, second = [
                    task.result() for task in [pool.submit(decide), pool.submit(decide)]
                ]
            assert first == second
            assert first.status == ("ACCEPTED" if case == "accept" else "REJECTED")
            accepted = first.accepted_revision_id
            assert (accepted is not None) == (case == "accept")
            assert (
                client.post(
                    endpoint + "/" + case, json={**body, "decision_note": "Different decision"}
                ).status_code
                == 409
            )
            other = "reject" if case == "accept" else "accept"
            opposite = {"decision_note": "Changed mind"}
            if other == "accept":
                opposite["preview_fingerprint"] = preview["preview_fingerprint"]
            assert client.post(endpoint + "/" + other, json=opposite).status_code == 409
            receipt = client.get(endpoint).json()
            assert receipt["reviewed_preview"] == preview
            assert receipt["decision_note"] == body["decision_note"]
            assert receipt["reviewer_id"] == "investor"
            if case == "accept":
                assert client.get(
                    allocation, headers={"X-Model-Proposal-Token": "bad"}
                ).status_code in (401, 403)
                for _ in range(2):
                    response = client.get(allocation)
                    assert response.status_code == 200, response.text
                    check = response.json()
                    assert check["portfolio_id"] == str(portfolio)
                    assert check["proposal_id"] == str(proposal)
                    assert check["accepted_revision_id"] == str(accepted)
                    assert check["pace"] is None
                    assert check["target_weight"] is None
                    assert check["current_weight"] is None and check["gap"] is None
                    assert "target weight" in check["reason"]
                with Session(postgres_engine) as db:
                    assert db.scalar(select(func.count()).select_from(m.ExecutionReviewRun)) == 0
                    assert db.scalar(select(func.count()).select_from(m.TargetRevision)) == 0
                    assert db.scalars(select(m.HoldingPosition.quantity)).one() == 1
            else:
                assert client.get(allocation).status_code == 409
                assert save(2, "propose", note=note).history[-1].proposal_id != proposal
        else:
            if case == "revision":
                other_path = f"/v1/model-revision-proposals/{competing}"
                other_preview = client.post(other_path + "/preview").json()
                decision = client.post(
                    other_path + "/accept",
                    json={**body, "preview_fingerprint": other_preview["preview_fingerprint"]},
                )
                assert decision.status_code == 200, decision.text
                accepted = UUID(decision.json()["accepted_revision_id"])
            elif case == "draft":
                save(2, "edit", changes={key: "0.16"})
            elif case == "retain":
                save(2, "reset")
                save(3, "retain", note=note)
            else:
                from portfolio_api.earnings_inbox import earnings_inbox

                with Session(postgres_engine) as db:
                    inbox = earnings_inbox(
                        db, portfolio, include_model_decisions=False, assessment_only=True
                    )
                inbox.rows.clear()
                with patch(
                    "portfolio_api.model_revision_proposals.earnings_inbox", return_value=inbox
                ):
                    assert (
                        client.post(endpoint + "/accept", json=body).json()["status"] == "CONFLICT"
                    )
            conflict = client.post(endpoint + "/accept", json=body).json()
            assert conflict["status"] == "CONFLICT"
            assert conflict["proposal"]["accepted_revision_id"] is None
            if case != "evidence":
                updated = client.post(endpoint + "/preview").json()
                assert updated["status"] == "CONFLICT" and updated["preview_fingerprint"] is None
        current = ws.ReviewWorkspace.model_validate(client.get(path).json())
        assert current.revision_id == (accepted or base)
        assert current.history[1].proposal_id == proposal
        if accepted:
            assert not current.draft
            assert current.blocked and current.context.period_evidence is None
            assert current.accepted[key] == Decimal("0.18" if case == "accept" else "0.21")
        with Session(postgres_engine) as db:
            assert db.scalar(
                select(func.count())
                .select_from(m.FinancialModelRevision)
                .where(m.FinancialModelRevision.model_id == model)
            ) == (2 if accepted else 1)
            assert db.get_one(m.FinancialModel, model).current_revision_id == (accepted or base)
            if accepted:
                assert (
                    db.scalars(
                        select(m.FinancialModelRevisionEvidence.research_revision_id).where(
                            m.FinancialModelRevisionEvidence.revision_id == accepted
                        )
                    ).one()
                    == assessment
                )


def check_workspace(
    engine: Engine,
    settings: Settings,
    portfolio: UUID,
    receipt: UUID,
    mid: UUID,
    revision: UUID,
    passage: str,
) -> None:
    key = "BASE.revenue_growth.1"
    other = "BULL.ebit_margin.2"
    note = ws.ReviewNote(
        reasoning="Test a timing effect",
        counterargument="Durable demand",
        falsifier="Calendar-adjusted nights accelerate",
        next_check="Q4 release",
    )

    def run(cmd: ws.ReviewCommand | None = None) -> ws.ReviewWorkspace:
        with Session(engine) as db, db.begin():
            return ws.workspace(db, settings, portfolio, receipt, cmd)

    def command(version: int, action: ws.Action, **kwargs: object) -> ws.ReviewCommand:
        return ws.ReviewCommand.model_validate(
            dict(version=version, revision_id=revision, action=action, **kwargs)
        )

    initial = run()
    assert not initial.history and not initial.draft
    with pytest.raises(services.DomainError, match="changed"):
        run(command(0, "reset").model_copy(update={"revision_id": uuid4()}))
    with pytest.raises(services.DomainError, match="bounds"):
        run(command(0, "edit", changes={key: "-1.11"}))
    with pytest.raises(services.DomainError, match="Unknown"):
        run(command(0, "edit", changes={"BASE.probability.1": "0.33"}))
    question = command(0, "ask", message="Is it holiday timing?", focus=[key])
    reply = dict(**note.model_dump(), quote=passage, changes={key: "0.18"})
    with (
        patch.object(release_agent, "complete", return_value=json.dumps(reply)),
        pytest.raises(services.DomainError, match="selection"),
    ):
        run(question)
    with patch.object(release_agent, "complete", return_value=json.dumps(dict(reply, changes={}))):
        assert run(question).history[0].quote == passage
    with pytest.raises(services.DomainError, match="changed"):
        run(question)
    with patch.object(release_agent, "complete", return_value=json.dumps(reply)) as chat:
        result = run(command(1, "suggest", message="Model normalized growth", focus=[key]))
        assert chat.call_args.args[2]["conversation"][0]["message"] == question.message
        assert result.impact.before.weighted != result.impact.after.weighted
    run(command(2, "edit", changes={other: "0.2234"}))
    assert run(command(3, "undo_agent")).draft == {other: Decimal("0.2234")}
    assert run(command(4, "restore", restore_version=2)).draft == result.draft
    assert run(command(5, "propose", note=note)).history[-1].proposal_id
    with pytest.raises(services.DomainError, match="already"):
        run(command(6, "propose", note=note))
    run(command(6, "reset"))
    saved = run(command(7, "retain", note=note))
    assert not saved.draft and saved.history[5].draft == result.draft

    auth = settings.model_copy(
        update={
            "model_proposal_reviewer_id": "reviewer",
            "model_proposal_reviewer_token": SecretStr("test"),
        }
    )
    path = f"/v1/portfolios/{portfolio}/earnings-inbox/workspaces/{receipt}"
    with (
        patch("portfolio_api.main.create_database_engine", return_value=engine),
        TestClient(create_app(auth)) as client,
    ):
        assert client.get(path).status_code == 401
        headers = {"X-Model-Proposal-Token": "test"}
        response = client.get(path, headers=headers)
        assert response.status_code == 200, response.text
        assert response.json()["history"] == saved.model_dump(mode="json")["history"]
        assert (
            client.post(path, json=question.model_dump(mode="json"), headers=headers).status_code
            == 409
        )
        assert (
            client.post(
                path,
                json=command(8, "edit", changes={key: "0.215"}).model_dump(mode="json"),
                headers=headers,
            ).status_code
            == 200
        )
    with Session(engine) as db:
        assert db.get_one(m.FinancialModel, mid).current_revision_id == revision
        proposal = db.scalars(select(m.AgentModelRevisionProposal)).one()
        assert proposal.id == saved.history[5].proposal_id
        assert proposal.supporting_evidence[0]["reference_id"] == str(receipt)


@pytest.mark.parametrize("bad_quote, future_period", [(True, False), (False, True), (False, False)])
def test_agent_validates_quoted_evidence_and_period(bad_quote: bool, future_period: bool) -> None:
    from io import BytesIO

    passage = "Cash spending on equipment was unchanged from last year."
    content = dict(
        driver="capex_to_revenue",
        conclusion="RETAIN",
        period="Q3",
        period_end="2026-12-31" if future_period else "2026-09-30",
        comparable_period="Prior year",
        passage="A fabricated excerpt." if bad_quote else passage,
        rationale="Cash spending supports the existing assumption.",
        uncertainty="Annual timing may differ.",
    )
    envelope = {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(content)}}]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        opener.return_value.open.return_value = BytesIO(json.dumps(envelope).encode())
        settings = Settings(earnings_agent_model="fixture", earnings_agent_api_key="fixture")
        args = (
            settings,
            "NASDAQ:MSFT",
            passage,
            {"capex_to_revenue": "0.21"},
            "Prior review",
            date(2026, 10, 28),
        )
        if bad_quote or future_period:
            with pytest.raises(ValueError, match="verified"):
                release_agent.assess(*args)
        else:
            assert release_agent.assess(*args).conclusion == "RETAIN"
    content.update(
        conclusion="CHANGE",
        replacement="0.49",
        passage="Capex including finance leases was 49 percent.",
    )
    with pytest.raises(ValueError, match="cash-basis"):
        Analysis.model_validate(content)


def test_amendment_keeps_original_and_matches_only_the_same_period_and_basis() -> None:
    listing, revision = uuid4(), uuid4()

    def entry(number: int, amended: bool, end: str = "2026-09-30") -> m.EarningsReleaseDraft:
        return m.EarningsReleaseDraft(
            id=uuid4(),
            listing_id=listing,
            base_revision_id=revision,
            accession=f"0001075531-26-{number:06d}",
            assessment=dict(
                listing="NASDAQ:BKNG",
                revision_number=2,
                source_reference="https://www.sec.gov/Archives/test",
                earnings_review=dict(period_end=end, conclusion="RETAIN"),
                evidence=[
                    dict(
                        source_name="Earnings",
                        source_url="https://www.sec.gov/Archives/test",
                        published_at="2026-11-03",
                        note="8-K/A" if amended else "8-K",
                    )
                ],
            ),
        )

    original = entry(1, False)
    amended = entry(2, True)
    prior = entry(3, False, "2026-06-30")
    other = entry(4, True)
    other.base_revision_id = uuid4()
    rows = {r.id: r for r in review.describe([original, amended, prior, other])}
    assert rows[original.id].superseded_by == amended.accession
    assert rows[amended.id].amendment and rows[amended.id].superseded_by is None
    assert rows[prior.id].superseded_by is None
    amended.publication_id = uuid4()
    assert review.describe([original, amended])[0].superseded_by == amended.accession


@pytest.mark.parametrize(
    ("passage", "conclusion"),
    [
        ("Room nights increased 12% in the third quarter.", "INSUFFICIENT_EVIDENCE"),
        ("Full-year revenue growth is expected to reach 12%.", "CHANGE"),
    ],
)
def test_booking_volume_cannot_be_applied_as_annual_revenue(passage: str, conclusion: str) -> None:
    from io import BytesIO

    content = dict(
        driver="revenue_growth",
        conclusion="CHANGE",
        period="Q3",
        period_end="2026-09-30",
        comparable_period="Next fiscal year",
        passage=passage,
        rationale="Synthetic revenue assessment.",
        uncertainty="Check cancellations.",
        replacement="0.12",
    )
    envelope = {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(content)}}]}
    with patch("portfolio_api.agent_router.build_opener") as opener:
        opener.return_value.open.return_value = BytesIO(json.dumps(envelope).encode())
        result = release_agent.assess(
            Settings(earnings_agent_model="fixture", earnings_agent_api_key="fixture"),
            "NASDAQ:BKNG",
            passage,
            {"revenue_growth": "0.08"},
            "Prior research",
            date(2026, 11, 3),
        )
    assert result.conclusion == conclusion
    assert (result.replacement is None) == (conclusion == "INSUFFICIENT_EVIDENCE")
