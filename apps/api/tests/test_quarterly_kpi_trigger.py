import hashlib
import json
from datetime import UTC, date, datetime
from decimal import Decimal
from io import BytesIO
from unittest.mock import Mock
from uuid import uuid4

import pytest
from pydantic import SecretStr
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session

from portfolio_api import company_observation_proposals as proposals
from portfolio_api import earnings_release_source as edgar
from portfolio_api import quarterly_kpi_trigger as worker
from portfolio_api.company_agent_context import company_agent_context
from portfolio_api.domain import models as m
from portfolio_api.operating_kpi_pilot import PLAN
from portfolio_api.quarterly_kpi_registration import Registration
from portfolio_api.reported_fundamentals import record_cik_mapping
from portfolio_api.settings import Settings


def sec_index(url: str, published: str) -> bytes:
    accession = url.split("/")[-2]
    return json.dumps(
        {
            "cik": "0000002488",
            "filings": {
                "recent": {
                    "form": ["10-Q"],
                    "items": [""],
                    "filingDate": [published],
                    "reportDate": ["2026-09-26"],
                    "accessionNumber": [f"{accession[:10]}-{accession[10:12]}-{accession[12:]}"],
                    "primaryDocument": [url.split("/")[-1]],
                    "primaryDocDescription": ["10-Q"],
                }
            },
        }
    ).encode()


@pytest.mark.integration
def test_trigger_through_review_and_replay(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    cid, portfolio = uuid4(), uuid4()
    profile = PLAN["AMD"]
    source = profile["sources"][-1]
    monkeypatch.setitem(PLAN, "AMD", {**profile, "sources": profile["sources"][:2]})
    raw = (
        b"<p>Quarter ended September 26, 2026</p>"
        b"<table><tr><td>Data Center</td><td>8546</td></tr></table>"
    )
    reg = Registration.model_validate(
        {
            **source,
            "ticker": "AMD",
            "period_heading": "Quarter ended September 26, 2026",
            "sha256": hashlib.sha256(raw).hexdigest(),
            "locators": {"amd.dc_revenue": [0, 0, 1]},
            "expected_values": {"amd.dc_revenue": "8546"},
            "omissions": {"amd.dc_operating_income": "Absent in this excerpt"},
        }
    )
    with Session(postgres_engine) as db, db.begin():
        db.add(m.Portfolio(id=portfolio, name="Test", base_currency="USD"))
        db.add(m.Company(id=cid, name="AMD", reporting_currency="USD"))
        db.flush()
        sec = m.Security(company_id=cid, name="AMD", security_type="COMMON_STOCK")
        db.add(sec)
        db.flush()
        listing = m.Listing(ticker="AMD", venue="NASDAQ", security_id=sec.id)
        snap = m.HoldingSnapshot(
            portfolio_id=portfolio,
            effective_at=datetime.now(UTC),
            completeness="COMPLETE",
            actor="IMPORT",
            reason="Test snapshot",
        )
        db.add_all([snap, listing])
        db.flush()
        db.info["new_snapshot_ids"] = {snap.id}
        db.add(m.HoldingPosition(snapshot_id=snap.id, listing_id=listing.id, quantity=Decimal(1)))
        record_cik_mapping(db, cid, "0000002488", "AMD", source["url"])
    index = sec_index(source["url"], source["published"])
    completion = {
        "choices": [{"finish_reason": "stop", "message": {"content": reg.model_dump_json()}}]
    }
    analyst = Mock(side_effect=lambda *args, **kwargs: BytesIO(json.dumps(completion).encode()))
    monkeypatch.setattr(edgar, "fetch", Mock(return_value=index))
    monkeypatch.setattr(worker, "_fetch_issuer_html", Mock(return_value=raw))
    monkeypatch.setattr(
        "portfolio_api.agent_router.build_opener", Mock(return_value=Mock(open=analyst))
    )

    def read_context(*args: object) -> dict[str, object]:
        with Session(postgres_engine) as db:
            return company_agent_context(db, cid, data_universe_only=True).model_dump(mode="json")

    def submit_candidate(
        api: str, batch: dict[str, object], **kwargs: object
    ) -> proposals.ObservationProposalSubmissionRead:
        with Session(postgres_engine) as db, db.begin():
            return proposals.submit(
                db, proposals.BATCH_ADAPTER.validate_python(batch), producer_id="test-worker"
            )

    monkeypatch.setattr(worker, "_fetch_scoped_context", read_context)
    monkeypatch.setattr(worker, "submit_one", submit_candidate)
    settings = Settings(
        sec_user_agent="Portfolio test@example.com",
        earnings_agent_model="test",
        earnings_agent_api_key=SecretStr("synthetic"),
    )
    for kind in ("MetricDefinitionBatchV1", "KPIObservationBatchV1"):
        for _ in range(2):
            assert worker.run(postgres_engine, portfolio, "https://example.invalid", settings) == 0
        if kind == "KPIObservationBatchV1":
            other_url = reg.url.replace("000191/", "000192/")
            event = worker.Disclosure(
                "AMD", other_url, reg.published, reg.source_type, reg.period_end
            )
            assert (
                worker.deliver(
                    postgres_engine,
                    portfolio,
                    cid,
                    event,
                    sec_index(other_url, source["published"]),
                    "https://example.invalid",
                    settings,
                )
                == "AWAITING_RELATED_REVIEW"
            )
        with Session(postgres_engine) as db, db.begin():
            candidates = list(
                db.scalars(
                    select(proposals.CompanyObservationProposal).where(
                        proposals.CompanyObservationProposal.contract_type == kind
                    )
                )
            )
            assert len(candidates) == 1 and candidates[0].status == "PENDING"
            assert not company_agent_context(db, cid, data_universe_only=True).metric_observations
            preview = proposals.preview(db, candidates[0].id)
            assert preview.status == "READY"
            proposals.accept(
                db,
                candidates[0].id,
                proposals.ObservationProposalDecisionRequest(
                    preview_fingerprint=preview.preview_fingerprint,
                    decision_note="Isolated human review",
                ),
                reviewer_id="test-reviewer",
            )
    combined = json.loads(index)
    extra = json.loads(sec_index(other_url, source["published"]))["filings"]["recent"]
    for key, values in extra.items():
        combined["filings"]["recent"][key].extend(values)
    monkeypatch.setattr(edgar, "fetch", Mock(return_value=json.dumps(combined).encode()))
    assert worker.run(postgres_engine, portfolio, "https://example.invalid", settings) == 0
    assert analyst.call_count == 2
    with Session(postgres_engine) as db:
        assert db.scalar(select(func.count()).select_from(m.QuarterlyKpiRegistration)) == 2
        assert len(company_agent_context(db, cid, data_universe_only=True).metric_observations) == 1


def test_skip_baseline_and_require_exact_issuer() -> None:
    s = PLAN["AMD"]["sources"][-1]
    index = sec_index(s["url"], s["published"])
    assert list(worker.sec_disclosures("AMD", "0000002488", index, date(2026, 9, 26))) == []
    with pytest.raises(ValueError, match="issuer mismatch"):
        list(worker.sec_disclosures("AMD", "0000000001", index, date(2026, 6, 27)))


def test_issuer_release_discovery(monkeypatch: pytest.MonkeyPatch) -> None:
    uber = PLAN["UBER"]["sources"][-1]["url"]
    data = (
        f"<rss><channel><item><title>Uber Announces Results for Third Quarter 2026</title>"
        f"<link>{uber}</link><pubDate>Wed, 04 Nov 2026 06:55:00 -0500</pubDate>"
        "</item></channel></rss>"
    )
    monkeypatch.setattr(edgar, "fetch", Mock(return_value=data.encode()))
    [event] = worker.issuer_disclosures("UBER", date(2026, 6, 30))
    assert event.url == uber and event.period_end == date(2026, 9, 30)
    assert not list(worker.issuer_disclosures("UBER", date(2026, 9, 30)))
    adyen = PLAN["ADYEN"]["sources"][-1]["url"]
    monkeypatch.setattr(
        edgar,
        "fetch",
        Mock(
            side_effect=[
                f'<a href="{adyen}">Q3</a>'.encode(),
                "Amsterdam · October 28th, 2026. Adyen publishes Q3 2026 Business Update".encode(),
            ]
        ),
    )
    [event] = worker.issuer_disclosures("ADYEN", date(2026, 6, 30))
    assert event.url == adyen and event.published == date(2026, 10, 28)
