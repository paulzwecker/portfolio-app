from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api import earnings_comparison as compare
from portfolio_api.earnings_expectations import (
    AcceptedAssumption,
    CapturedObservation,
    ExpectationCaptureRead,
    FiscalAnchor,
)

FY = date(2025, 12, 31)
RELEASE = date(2026, 2, 10)
CAPTURED = datetime(2026, 2, 1, 11, tzinfo=UTC)
IR = "https://issuer.example/results"
GROWTH = "Consolidated reported nominal revenue growth year over year"
SHARES = "Annual diluted common share count used for owner cash flow per share"


def observation(**updates: object) -> CapturedObservation:
    return CapturedObservation.model_validate(
        {
            "id": uuid4(),
            "revision_id": uuid4(),
            "metric": "revenue_growth",
            "kind": "ANALYST_CONSENSUS",
            "fiscal_period": "FY2025",
            "period_end": FY,
            "value": "10",
            "unit": "percent",
            "basis": GROWTH,
            "as_of": date(2026, 1, 25),
            "retrieved_at": CAPTURED,
            "source_url": "https://market.example/estimates",
            "publisher": "Independent estimates",
            "locator": "Forecast table",
            **updates,
        }
    )


def capture(
    expected: list[CapturedObservation], field: str = "revenue_growth"
) -> ExpectationCaptureRead:
    return ExpectationCaptureRead(
        id=uuid4(),
        company_id=uuid4(),
        model_id=uuid4(),
        listing_id=uuid4(),
        revision_id=expected[0].revision_id,
        model_type="OWNER_CASH_FLOW_10Y",
        reporting_period_end=FY,
        expected_release_date=RELEASE,
        captured_at=CAPTURED,
        release_source_url=IR,
        year_one_anchor=FiscalAnchor(
            period_end=FY, source_url=IR, locator="Model year 1 fiscal mapping"
        ),
        assumptions=[
            AcceptedAssumption(
                field=field,
                value=Decimal("0.1"),
                unit="billion shares" if field == "diluted_shares" else "ratio",
            )
        ],
        gaps=[],
        observations=expected,
        context_actuals=[],
    )


def result(expected: CapturedObservation, **updates: object) -> CapturedObservation:
    return observation(
        **{
            **expected.model_dump(),
            "id": uuid4(),
            "kind": "REPORTED_ACTUAL",
            "value": "12",
            "as_of": RELEASE,
            "retrieved_at": datetime(2026, 2, 11, tzinfo=UTC),
            "source_url": IR,
            "publisher": "Issuer",
            **updates,
        }
    )


def compare_row(
    cap: ExpectationCaptureRead, actual: CapturedObservation, expected: CapturedObservation | None
) -> compare.ComparisonRow:
    event = compare.ReleaseRead(
        event_key="event",
        title="Synthetic FY results",
        source_url=IR,
        published_at=RELEASE,
        period_end=FY,
    )
    return compare._review_row(
        cap, event, RELEASE, actual, expected, [actual], compare._cross_checks(cap)
    )


def test_retain_reported_zero_and_fraction_with_zero_expected() -> None:
    expected = observation()
    cap = capture([expected])
    row = compare_row(cap, result(expected, value="0"), expected)
    assert row.status == "MATCHED" and row.field == "revenue_growth"
    assert row.delta == -10 and row.relative_delta == -1
    zero = expected.model_copy(update={"value": Decimal(0)})
    row = compare_row(capture([zero]), result(zero), zero)
    assert row.delta == 12 and row.relative_delta is None


@pytest.mark.parametrize(
    ("metric", "actual_basis", "expected_basis", "status"),
    [
        (
            "processed volume",
            "total processed payment value",
            "total processed payment value",
            "CONTEXT_ONLY",
        ),
        ("revenue_growth", GROWTH, "adjusted constant currency revenue growth", "INCOMPATIBLE"),
        (
            "ebit_margin",
            "Consolidated reported EBIT divided by reported revenue",
            "Adjusted EBITDA margin",
            "INCOMPATIBLE",
        ),
        ("diluted shares", "Weighted average diluted shares for EPS", SHARES, "INCOMPATIBLE"),
    ],
)
def test_driver_and_accounting_bridges(
    metric: str, actual_basis: str, expected_basis: str, status: str
) -> None:
    expected = observation(
        metric=metric,
        basis=expected_basis,
        unit="million shares" if metric == "diluted shares" else "percent",
    )
    row = compare_row(capture([expected]), result(expected, basis=actual_basis), expected)
    assert row.status == status and row.field is None
    assert (row.delta is not None) == (status == "CONTEXT_ONLY")


def test_unspecified_measurement_basis_with_two_numbers_is_unscored() -> None:
    e = observation(basis="Unspecified")
    row = compare_row(capture([e]), result(e), e)
    assert row.status == "INCOMPATIBLE" and row.delta is None


def test_dlocal_annual_share_path_and_scale_require_an_anchored_source() -> None:
    expected = observation(
        metric="Diluted shares", basis=SHARES, unit="billion shares", value="0.25"
    )
    cap = capture([expected], field="diluted_shares")
    actual = result(expected, value="280", unit="million shares")
    row = compare_row(cap, actual, expected)
    assert (
        row.field == "diluted_shares"
        and row.delta == Decimal("0.03")
        and row.relative_delta == Decimal("0.12")
    )
    assert row.comparison_digest == compare_row(cap, actual, expected).comparison_digest
    assert (
        compare_row(cap.model_copy(update={"year_one_anchor": None}), actual, expected).status
        == "CONTEXT_ONLY"
    )
    quarterly = result(expected, fiscal_period="Q4 2025")
    assert compare_row(cap, quarterly, expected).status == "INCOMPATIBLE"
    revised = compare_row(cap, actual.model_copy(update={"value": Decimal(290)}), expected)
    assert row.comparison_digest != revised.comparison_digest


def test_result_day_and_retrieved_after_capture_are_never_pre_release_forecasts() -> None:
    e = observation()
    cap = capture([e])
    actual = result(e)
    p = cap.model_copy(update={"captured_at": datetime(2026, 2, 10, 0, 0, tzinfo=UTC)})
    assert compare_row(p, actual, e).status == "LATE_CAPTURE"
    future = e.model_copy(update={"retrieved_at": datetime(2026, 2, 2, tzinfo=UTC)})
    assert compare_row(cap, actual, future).status == "LATE_CAPTURE"
    assert compare_row(cap, actual, None).status == "NO_EXPECTATION"


def test_same_vintage_quarter_plus_reported_sales_conflict_is_visible_before_results() -> None:
    # A fictional annual forecast and Q4 forecast use the provider's standardized
    # sales basis. The company's calendar year uses two non-month-end quarters.
    annual = observation(
        metric="revenue", value="32.5", unit="EUR billion", basis="Consolidated sales consensus"
    )
    q4 = observation(
        metric="revenue",
        fiscal_period="Q4 2025",
        publisher=annual.publisher.upper(),
        value="11.5",
        unit=annual.unit,
        basis=annual.basis,
    )
    cap = capture([annual, q4])
    basis = "Consolidated US GAAP total net sales; group, nominal EUR"
    prior = [
        observation(
            kind="REPORTED_ACTUAL",
            metric="revenue",
            fiscal_period=f"Q{n + 1} 2025",
            value=v,
            unit="EUR million",
            basis=basis,
            period_end=end,
            as_of=end,
            retrieved_at=CAPTURED,
            source_url=f"https://issuer.example/q{n + 1}",
        )
        for n, (v, end) in enumerate(
            [("6100", date(2025, 3, 30)), ("7200", date(2025, 6, 29)), ("8700", date(2025, 9, 28))]
        )
    ]
    cap.context_actuals = prior
    (check,) = compare._cross_checks(cap)
    assert "10.5 EUR billion" in check.reason and len(check.source_urls) == 4
    assert check.expectation_ids == [annual.id, q4.id]
    actual = result(annual, value="33", basis=basis)
    assert compare_row(cap, actual, annual).status == "CONFLICT"
    # Use the official YTD once even when constituent quarters are present.
    cap.context_actuals = [
        *prior,
        prior[-1].model_copy(
            update={"fiscal_period": "9M 2025", "value": Decimal("22000"), "source_url": IR}
        ),
    ]
    (check,) = compare._cross_checks(cap)
    assert check.source_urls == sorted({annual.source_url, IR})
    # Different publisher vintage and currencies are never stitched together.
    cap.observations = [annual, q4.model_copy(update={"as_of": date(2026, 1, 20)})]
    assert compare._cross_checks(cap) == []
    cap.observations = [annual, q4.model_copy(update={"unit": "USD billion"})]
    assert compare._cross_checks(cap) == []
    # The remaining discrepancy is inside the numeric precision of the two source estimates.
    cap.observations = [annual, q4.model_copy(update={"value": Decimal("10.51")})]
    assert compare._cross_checks(cap) == []


@pytest.mark.integration
def test_verified_release_visible_before_figures_and_mirrors_share_an_event(
    postgres_engine: Engine,
) -> None:
    from test_earnings_expectations import seed

    from portfolio_api.domain import models as m
    from portfolio_api.domain.services import DomainError

    expected = observation()
    with Session(postgres_engine) as db, db.begin():
        model = seed(db)
        assert model.current_revision_id
        expected = expected.model_copy(update={"revision_id": model.current_revision_id})
        cap = capture([expected]).model_copy(
            update={
                "company_id": model.company_id,
                "listing_id": model.valuation_listing_id,
                "model_id": model.id,
                "revision_id": model.current_revision_id,
            }
        )
        db.add(
            m.EarningsExpectationCapture(
                id=cap.id,
                model_id=cap.model_id,
                revision_id=cap.revision_id,
                reporting_period_end=cap.reporting_period_end,
                expected_release_date=cap.expected_release_date,
                captured_at=cap.captured_at,
                request_digest="c" * 64,
                snapshot=cap.model_dump(mode="json"),
            )
        )
        db.flush()
        assert compare.releases(db, model.id, cap.id) == []
        with pytest.raises(DomainError, match="another model"):
            compare.releases(db, uuid4(), cap.id)
        mirror = "https://archive.example/filing"
        for url, identifier, dtype in [
            (IR, "test-IR", "EARNINGS_RELEASE"),
            (mirror, "test-SEC", "10-K"),
        ]:
            db.add(
                m.SourceDocument(
                    company_id=model.company_id,
                    provider_id="fixture",
                    external_identifier=identifier,
                    source_name="Issuer",
                    title="Annual results",
                    document_type=dtype,
                    canonical_url=url,
                    period_end=FY,
                    published_at=RELEASE,
                    actor="IMPORT",
                    data_quality="PASS",
                )
            )
        db.flush()
        releases = compare.releases(db, model.id, cap.id)
        assert {r.source_url for r in releases} == {IR, mirror}
        assert len({r.event_key for r in releases}) == 1
        assert compare.comparisons(db, model.id, cap.id) == []
        db.add(
            m.ModelInputEvidence(
                **result(expected, source_url="https://market.example/news").model_dump()
            )
        )
        db.flush()
        assert compare.comparisons(db, model.id, cap.id) == []
        primary = result(expected, value="14")
        db.add(m.ModelInputEvidence(**primary.model_dump()))
        db.flush()
        (row,) = compare.comparisons(db, model.id, cap.id)
        assert row.status == "MATCHED" and row.event_source_url == IR
        assert compare.get_comparison(db, model.id, cap.id, primary.id, expected.id) == row
        db.add(m.ModelInputEvidence(**result(expected, source_url=mirror, value="17").model_dump()))
        db.flush()
        updated = compare.comparisons(db, model.id, cap.id)
        assert len(updated) == 2 and all(r.status == "CONFLICT" for r in updated)
        assert updated[0].field is None and updated[0].relative_delta is None
        assert (
            compare.get_comparison(db, model.id, cap.id, primary.id, expected.id).comparison_digest
            != row.comparison_digest
        )
