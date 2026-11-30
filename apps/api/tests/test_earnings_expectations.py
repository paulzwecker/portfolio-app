from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import func, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from portfolio_api import earnings_expectations as e
from portfolio_api.domain import models as m
from portfolio_api.domain.services import DomainError


def proposed(
    company_model: m.FinancialModel, evidence_ids: list[UUID]
) -> e.ExpectationCaptureCreate:
    assert company_model.current_revision_id is not None
    today = datetime.now(UTC).date()
    return e.ExpectationCaptureCreate(
        model_id=company_model.id,
        listing_id=company_model.valuation_listing_id,
        revision_id=company_model.current_revision_id,
        reporting_period_end=today - timedelta(days=10),
        expected_release_date=today + timedelta(days=20),
        release_source_url="https://issuer.example/calendar",
        evidence_ids=evidence_ids,
        gaps=[
            e.CoverageGap(
                metric="Issuer margin guidance",
                kind="MANAGEMENT_GUIDANCE",
                fiscal_period="FY",
                period_end=today + timedelta(days=60),
                source_url="https://issuer.example/outlook",
                reason="The issuer provided a qualitative outlook only.",
            )
        ],
    )


def seed(db: Session) -> m.FinancialModel:
    company = m.Company(name="Synthetic owner cash flow issuer", reporting_currency="USD")
    db.add(company)
    db.flush()
    security = m.Security(company_id=company.id, name="Ordinary", security_type="COMMON_STOCK")
    db.add(security)
    db.flush()
    listing = m.Listing(security_id=security.id, venue="TEST", ticker="CASE", currency="USD")
    db.add(listing)
    db.flush()
    model = m.FinancialModel(
        company_id=company.id,
        valuation_listing_id=listing.id,
        model_type="OWNER_CASH_FLOW_10Y",
        model_name="Synthetic cash flow model",
        model_currency="USD",
    )
    db.add(model)
    db.flush()
    revision = m.FinancialModelRevision(
        model_id=model.id,
        model_type=model.model_type,
        revision_number=1,
        methodology_version="fixture",
        effective_at=datetime.now(UTC) - timedelta(days=11),
        actor="LOCAL_USER",
        rationale="Fixture",
    )
    db.add(revision)
    db.flush()
    model.current_revision_id = revision.id
    scenario = m.OwnerCashFlowScenarioAssumptions(
        revision_id=revision.id,
        scenario="BASE",
        probability=Decimal("0.6"),
        required_return=Decimal("0.1"),
        terminal_growth=Decimal("0.03"),
        rationale="Fixture",
    )
    db.add(scenario)
    db.flush()
    db.add(
        m.OwnerCashFlowYearAssumption(
            revision_id=revision.id,
            scenario_id=scenario.id,
            forecast_year=1,
            revenue_growth=Decimal("0.14"),
            owner_cash_flow_margin=Decimal("0.19"),
            diluted_shares=Decimal("0.215"),
        )
    )
    db.flush()
    return model


def observation(
    db: Session,
    model: m.FinancialModel,
    kind: str,
    period_end: date,
    *,
    value: str = "20",
    fiscal_period: str = "FY",
) -> m.ModelInputEvidence:
    now = datetime.now(UTC)
    r = m.ModelInputEvidence(
        revision_id=model.current_revision_id,
        metric="Net revenue",
        kind=kind,
        fiscal_period=fiscal_period,
        period_end=period_end,
        value=Decimal(value),
        unit="USD million",
        basis="GAAP consolidated nominal USD",
        as_of=now.date(),
        retrieved_at=now,
        publisher="Synthetic source",
        source_url="https://issuer.example/report",
        locator="Financial summary, table 1",
    )
    db.add(r)
    db.flush()
    return r


def test_capture_scope_rejects_invented_or_duplicate_inputs() -> None:
    today = datetime.now(UTC).date()
    value = {
        "model_id": uuid4(),
        "listing_id": uuid4(),
        "revision_id": uuid4(),
        "reporting_period_end": today,
        "expected_release_date": today + timedelta(days=4),
        "release_source_url": "https://issuer.example/calendar",
    }
    with pytest.raises(ValidationError, match="release_source_url"):
        e.ExpectationCaptureCreate.model_validate(
            {k: v for k, v in value.items() if k != "release_source_url"}
        )
    with pytest.raises(ValidationError, match="Select a sourced"):
        e.ExpectationCaptureCreate.model_validate(value)
    with pytest.raises(ValidationError, match="Duplicate evidence"):
        e.ExpectationCaptureCreate.model_validate(dict(value, evidence_ids=[value["model_id"]] * 2))
    with pytest.raises(ValidationError, match="Extra inputs"):
        e.ExpectationCaptureCreate.model_validate(
            dict(value, evidence_ids=[value["model_id"]], captured_at=today)
        )
    with pytest.raises(ValidationError, match="credentials"):
        e.ExpectationCaptureCreate.model_validate(
            dict(
                value,
                evidence_ids=[value["model_id"]],
                release_source_url="https://u:p@issuer.example",
            )
        )


@pytest.mark.integration
def test_server_freeze_replay_source_provenance_model_identity_and_early_result(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        request = proposed(model, [])
        period = request.reporting_period_end
        estimate = observation(db, model, "ANALYST_CONSENSUS", period)
        guidance = observation(db, model, "MANAGEMENT_GUIDANCE", period)
        context = observation(db, model, "REPORTED_ACTUAL", period - timedelta(days=90))
        request.evidence_ids = [guidance.id, estimate.id]
        capture = e.capture_expectations(db, model.company_id, request)
        assert {v.id for v in capture.observations} == {estimate.id, guidance.id}
        assert [v.id for v in capture.context_actuals] == [context.id]
        assert capture.gaps[0].reason == request.gaps[0].reason
        assert capture.gaps[0].checked_at is not None
        assert capture.gaps[0].checked_at <= capture.captured_at
        assert capture.year_one_anchor is None
        assert capture.observations[0].retrieved_at <= capture.captured_at
        assert [(a.field, a.value, a.unit) for a in capture.assumptions] == [
            ("revenue_growth", Decimal("0.14"), "ratio"),
            ("owner_cash_flow_margin", Decimal("0.19"), "ratio"),
            ("diluted_shares", Decimal("0.215"), "billion shares"),
        ]
        reversed_request = request.model_copy(update={"evidence_ids": request.evidence_ids[::-1]})
        assert e.capture_expectations(db, model.company_id, reversed_request) == capture
        assert e.list_captures(db, model.company_id, model.id, uuid4()) == []
        assert e.list_captures(db, model.company_id, model.id, model.valuation_listing_id) == [
            capture
        ]
        with pytest.raises(DomainError, match="No model matches"):
            e.capture_expectations(
                db, model.company_id, request.model_copy(update={"listing_id": uuid4()})
            )
        with pytest.raises(DomainError, match="accepted revision"):
            e.capture_expectations(
                db, model.company_id, request.model_copy(update={"revision_id": uuid4()})
            )
        with pytest.raises(DomainError, match="eligible expectations"):
            e.capture_expectations(
                db, model.company_id, request.model_copy(update={"evidence_ids": [context.id]})
            )
        with pytest.raises(DomainError, match="no longer"):
            e.capture_expectations(
                db,
                model.company_id,
                request.model_copy(update={"expected_release_date": datetime.now(UTC).date()}),
            )
        observation(db, model, "REPORTED_ACTUAL", period, fiscal_period="FY")
        with pytest.raises(DomainError, match="results are already known"):
            e.capture_expectations(
                db, model.company_id, request.model_copy(update={"evidence_ids": [estimate.id]})
            )
        assert e.capture_expectations(db, model.company_id, request) == capture
        assert e.load_capture(db, capture.id) == capture
        assert db.scalar(select(func.count()).select_from(m.EarningsExpectationCapture)) == 1
        db.commit()
        with pytest.raises(DBAPIError, match="immutable"):
            db.execute(text("UPDATE earnings_expectation_captures SET captured_at = now()"))


@pytest.mark.integration
def test_concurrent_capture_and_new_vintage_preserve_first_receipt(postgres_engine: Engine) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        req = proposed(model, [])
        company_id = model.company_id
        db.commit()

    def freeze() -> UUID:
        with Session(postgres_engine) as session, session.begin():
            return e.capture_expectations(session, company_id, req).id

    with ThreadPoolExecutor(max_workers=2) as pool:
        ids = list(pool.map(lambda _: freeze(), range(2)))
    assert ids[0] == ids[1]
    with Session(postgres_engine) as db:
        held = db.get(m.FinancialModel, req.model_id)
        assert held is not None
        new = observation(db, held, "ANALYST_ESTIMATE", req.reporting_period_end)
        second = e.capture_expectations(
            db, company_id, req.model_copy(update={"evidence_ids": [new.id]})
        )
        assert second.id != ids[0]
        assert [r.id for r in e.list_captures(db, company_id, req.model_id, req.listing_id)] == [
            second.id,
            ids[0],
        ]
        assert e.load_capture(db, ids[0]).observations == []


@pytest.mark.integration
def test_separate_sec_announcement_is_not_earnings_and_published_results_close_window(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        request = proposed(model, [])
        period = request.reporting_period_end
        db.add(
            m.SourceDocument(
                company_id=model.company_id,
                provider_id="fixture",
                external_identifier="board",
                source_name="Issuer",
                title="Board appointment",
                document_type="6-K",
                canonical_url="https://issuer.example/board",
                data_quality="PASS",
                period_end=period,
                filed_at=datetime.now(UTC).date(),
                actor="IMPORT",
            )
        )
        # A trailing-twelve-month data point is not the release for this fiscal period.
        observation(db, model, "REPORTED_ACTUAL", period, fiscal_period="TTM")
        capture = e.capture_expectations(db, model.company_id, request)
        db.add(
            m.SourceDocument(
                company_id=model.company_id,
                provider_id="fixture",
                external_identifier="results",
                source_name="Issuer",
                title="Financial results",
                document_type="EARNINGS_RELEASE",
                canonical_url="https://issuer.example/results",
                data_quality="PASS",
                period_end=period,
                filed_at=datetime.now(UTC).date(),
                actor="IMPORT",
            )
        )
        # A later scheduled date cannot retroactively turn a published result into a forecast.
        later = request.model_copy(
            update={"expected_release_date": request.expected_release_date + timedelta(days=1)}
        )
        with pytest.raises(DomainError, match="results are already known"):
            e.capture_expectations(db, model.company_id, later)
        assert e.load_capture(db, capture.id).gaps == capture.gaps


@pytest.mark.integration
def test_authenticated_earnings_exhibit_can_precede_regular_filing(postgres_engine: Engine) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        request = proposed(model, [])
        source_url = "https://issuer.example/earnings-exhibit"
        accession = "fixture-earnings"
        db.add(
            m.EarningsReleaseDraft(
                listing_id=request.listing_id,
                base_revision_id=request.revision_id,
                accession=accession,
                assessment={
                    "source_reference": source_url,
                    "earnings_review": {"period_end": request.reporting_period_end.isoformat()},
                    "evidence": [
                        {
                            "source_url": source_url,
                            "external_identifier": accession,
                            "published_at": datetime.now(UTC).date().isoformat(),
                        }
                    ],
                },
            )
        )
        with pytest.raises(DomainError, match="results are already known"):
            e.capture_expectations(db, model.company_id, request)


@pytest.mark.integration
def test_later_interim_actual_creates_version_without_redating_prior_search(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        request = proposed(model, [])
        est = observation(db, model, "ANALYST_CONSENSUS", request.reporting_period_end)
        request.evidence_ids = [est.id]
        first = e.capture_expectations(db, model.company_id, request)
        assert first.context_actuals == []
        interim = observation(
            db, model, "REPORTED_ACTUAL", request.reporting_period_end - timedelta(days=90)
        )
        ids = e.prior_context_ids(
            db, request.revision_id, request.reporting_period_end, {est.metric}, datetime.now(UTC)
        )
        assert ids == [interim.id]
        assert e.capture_expectations(db, model.company_id, request).id == first.id
        refresh = request.model_copy(update={"context_actual_ids": ids, "gaps": first.gaps})
        second = e.capture_expectations(db, model.company_id, refresh)
        assert second.id != first.id
        assert second.gaps[0].checked_at == first.gaps[0].checked_at
        assert second.context_actuals[0].id == interim.id
        assert e.capture_expectations(db, model.company_id, refresh) == second
        with pytest.raises(DomainError, match="outside this revision"):
            e.capture_expectations(
                db, model.company_id, refresh.model_copy(update={"context_actual_ids": [est.id]})
            )
        assert e.load_capture(db, first.id).context_actuals == []
