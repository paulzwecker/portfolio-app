"""Compare an immutable expectation capture with a subsequently published issuer result."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Sequence
from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api import earnings_measurements
from portfolio_api.domain.models import (
    EarningsReleaseDraft,
    FinancialModelRevision,
    Listing,
    ModelInputEvidence,
    SourceDocument,
    now,
)
from portfolio_api.domain.routes import Db
from portfolio_api.domain.schemas import Contract, FixedDecimal
from portfolio_api.domain.services import DomainError
from portfolio_api.earnings_expectations import (
    CapturedObservation,
    ExpectationCaptureRead,
    load_capture,
)
from portfolio_api.earnings_measurements import fiscal_period as _period
from portfolio_api.earnings_measurements import label_key as _label
from portfolio_api.earnings_measurements import measurement_unit as _unit

router = APIRouter(prefix="/v1", tags=["Portfolio research"])
_ROUTE = "/financial-models/{model_id}/expectations/{capture_id}"
Status = Literal[
    "MATCHED", "CONTEXT_ONLY", "INCOMPATIBLE", "NO_EXPECTATION", "LATE_CAPTURE", "CONFLICT"
]


class ReleaseRead(Contract):
    event_key: str
    source_url: str
    published_at: date
    period_end: date
    title: str


class CrossCheck(Contract):
    reason: str
    source_urls: list[str]
    expectation_ids: list[UUID]


class ComparisonRow(Contract):
    actual: CapturedObservation
    expectation: CapturedObservation | None
    status: Status
    reason: str
    delta: FixedDecimal | None
    relative_delta: FixedDecimal | None
    field: str | None
    published_at: date
    event_source_url: str
    event_key: str
    comparison_digest: str
    decision_key: str


def _same_period(a: CapturedObservation, b: CapturedObservation) -> bool:
    return a.period_end == b.period_end and (
        _label(a.fiscal_period) == _label(b.fiscal_period)
        or (
            _period(a.fiscal_period) is not None
            and _period(a.fiscal_period) == _period(b.fiscal_period)
        )
    )


def _capture(db: Session, model_id: UUID, capture_id: UUID) -> ExpectationCaptureRead:
    record = load_capture(db, capture_id)
    if record.model_id != model_id:
        raise DomainError("Expectation capture belongs to another model.", 404)
    return record


def _release_records(db: Session, capture: ExpectationCaptureRead) -> list[ReleaseRead]:
    """Accept earnings releases and regular issuer reports for this issuer/reporting period."""
    events: dict[str, ReleaseRead] = {}
    # The issuer release, earnings exhibit and regular report can independently
    # substantiate the same fiscal results event. A review is keyed to that event.
    event_key = f"earnings/{capture.company_id}/{capture.reporting_period_end}"
    security = db.scalar(select(Listing.security_id).where(Listing.id == capture.listing_id))
    docs = db.scalars(
        select(SourceDocument)
        .where(
            SourceDocument.company_id == capture.company_id,
            SourceDocument.period_end == capture.reporting_period_end,
            (SourceDocument.security_id.is_(None) | (SourceDocument.security_id == security)),
            SourceDocument.document_type.in_(
                ("EARNINGS_RELEASE", "ANNUAL_REPORT", "10-Q", "10-K", "20-F")
            ),
            SourceDocument.is_amendment.is_(False),
            SourceDocument.data_quality == "PASS",
        )
        .order_by(SourceDocument.published_at, SourceDocument.id)
    )
    for doc in docs:
        published = doc.published_at or doc.filed_at
        if (
            not published
            or not capture.reporting_period_end <= published <= now().date()
            or not doc.canonical_url.startswith("https://")
        ):
            continue
        events.setdefault(
            doc.canonical_url,
            ReleaseRead(
                event_key=event_key,
                source_url=doc.canonical_url,
                published_at=published,
                period_end=capture.reporting_period_end,
                title=doc.title,
            ),
        )
    # The original held-release collector can have an immutable verified exhibit draft before
    # a SourceDocument exists. Bind its listing and model lineage as well as its reporting period.
    drafts = db.scalars(
        select(EarningsReleaseDraft)
        .join(
            FinancialModelRevision,
            FinancialModelRevision.id == EarningsReleaseDraft.base_revision_id,
        )
        .where(
            EarningsReleaseDraft.listing_id == capture.listing_id,
            FinancialModelRevision.model_id == capture.model_id,
        )
        .order_by(EarningsReleaseDraft.id)
    )
    for draft in drafts:
        review = draft.assessment.get("earnings_review")
        sources = draft.assessment.get("evidence")
        if not isinstance(review, dict) or review.get("period_end") != str(
            capture.reporting_period_end
        ):
            continue
        if not isinstance(sources, list) or not sources or not isinstance(sources[0], dict):
            continue
        evidence = sources[0]
        url = evidence.get("source_url")
        if (
            not isinstance(url, str)
            or not url.startswith("https://")
            or draft.assessment.get("source_reference") != url
            or evidence.get("external_identifier") != draft.accession
        ):
            continue
        try:
            published = date.fromisoformat(str(evidence.get("published_at")))
        except ValueError:
            continue
        if capture.reporting_period_end <= published <= now().date():
            events.setdefault(
                url,
                ReleaseRead(
                    event_key=event_key,
                    source_url=url,
                    published_at=published,
                    period_end=capture.reporting_period_end,
                    title=str(evidence.get("source_name") or "Issuer earnings release"),
                ),
            )
    return sorted(events.values(), key=lambda r: (r.published_at, r.source_url))


@router.get(_ROUTE + "/releases")
def releases(db: Db, model_id: UUID, capture_id: UUID) -> list[ReleaseRead]:
    return _release_records(db, _capture(db, model_id, capture_id))


# A verified metric name alone does not establish equivalence to a model assumption.
# Use explicit accounting/share basis. New bases require a reviewed mapping.
_FIELDS = {
    ("revenue_growth", "consolidated reported nominal revenue growth year over year"): (
        "UFCF_DCF_10Y_FADE",
        "OWNER_CASH_FLOW_10Y",
    ),
    ("ebit_margin", "consolidated reported ebit divided by reported revenue"): (
        "UFCF_DCF_10Y_FADE",
    ),
    ("capex_to_revenue", "cash additions to property and equipment divided by reported revenue"): (
        "UFCF_DCF_10Y_FADE",
    ),
    ("diluted_shares", "annual diluted common share count used for owner cash flow per share"): (
        "OWNER_CASH_FLOW_10Y",
    ),
}


def _model_field(capture: ExpectationCaptureRead, actual: CapturedObservation) -> str | None:
    if (
        capture.year_one_anchor is None
        or actual.period_end != capture.year_one_anchor.period_end
        or (_period(actual.fiscal_period) or ("", 0))[0] != "FY"
    ):
        return None
    field = _label(actual.metric).replace(" ", "_")
    if capture.model_type not in _FIELDS.get((field, _label(actual.basis)), ()):
        return None
    if field not in {a.field for a in capture.assumptions}:
        return None
    dimension, _ = _unit(actual.unit)
    if field == "diluted_shares":
        return field if dimension == "shares" else None
    return field if dimension in ("ratio", "fraction", "%", "percent") else None


def _facts(db: Session, model_id: UUID, cutoff: date) -> list[CapturedObservation]:
    rows = db.scalars(
        select(ModelInputEvidence)
        .join(FinancialModelRevision, FinancialModelRevision.id == ModelInputEvidence.revision_id)
        .where(
            FinancialModelRevision.model_id == model_id,
            ModelInputEvidence.kind == "REPORTED_ACTUAL",
            ModelInputEvidence.period_end == cutoff,
            ModelInputEvidence.retrieved_at <= now(),
        )
        .order_by(
            ModelInputEvidence.period_end.desc(),
            ModelInputEvidence.as_of.desc(),
            ModelInputEvidence.id,
        )
    )
    return [CapturedObservation.model_validate(r) for r in rows]


def _common_basis(a: CapturedObservation, b: CapturedObservation) -> bool:
    missing = {"", "unknown", "unavailable", "unspecified", "not supplied", "n/a"}
    basis = _label(a.basis)
    unit = _unit(a.unit)[0]
    return (
        basis not in missing
        and unit not in missing
        and basis == _label(b.basis)
        and unit == _unit(b.unit)[0]
    )


def _difference(a: CapturedObservation, b: CapturedObservation) -> Decimal:
    """Return actual minus expectation, in the displayed expectation unit."""
    return a.value * _unit(a.unit)[1] / _unit(b.unit)[1] - b.value


def _review_row(
    capture: ExpectationCaptureRead,
    release: ReleaseRead,
    disclosure_day: date,
    actual: CapturedObservation,
    expected: CapturedObservation | None,
    facts: Sequence[CapturedObservation],
    checks: Sequence[CrossCheck],
) -> ComparisonRow:
    status: Status
    reason: str
    delta = relative_delta = None
    field = None
    if capture.captured_at.date() >= disclosure_day:
        status, reason = (
            "LATE_CAPTURE",
            "The expectation was captured on or after the first known disclosure date.",
        )
    elif expected is None:
        status, reason = (
            "NO_EXPECTATION",
            "No expectation for this metric was in the pre-release capture.",
        )
    elif expected.as_of >= disclosure_day or expected.retrieved_at > capture.captured_at:
        status, reason = (
            "LATE_CAPTURE",
            "The source was unavailable by the frozen pre-release cutoff.",
        )
    elif actual.as_of != release.published_at or actual.retrieved_at.date() < release.published_at:
        status, reason = (
            "INCOMPATIBLE",
            "The actual's source date differs from the verified issuer disclosure.",
        )
    elif not _same_period(actual, expected):
        status, reason = "INCOMPATIBLE", "Fiscal periods or period ends differ."
    elif issue := next((c for c in checks if expected.id in c.expectation_ids), None):
        status, reason = "CONFLICT", issue.reason
    elif not _common_basis(actual, expected):
        status, reason = "INCOMPATIBLE", "Units, accounting basis or share basis differ."
    elif conflict := _conflicting_observations(capture, expected, actual, facts):
        status, reason = "CONFLICT", conflict
    else:
        delta = _difference(actual, expected)
        relative_delta = delta / abs(expected.value) if expected.value != 0 else None
        field = _model_field(capture, actual)
        if field:
            status, reason = (
                "MATCHED",
                "Comparable reported result for the anchored first-year model assumption.",
            )
        else:
            status, reason = (
                "CONTEXT_ONLY",
                "Comparable to the source expectation. A direct bridge to the first-year "
                "model assumption is unavailable.",
            )
    result = ComparisonRow(
        comparison_digest="",
        decision_key=earnings_measurements.decision_key(
            capture.model_id,
            release.event_key,
            actual.metric,
            actual.fiscal_period,
            actual.period_end,
        ),
        actual=actual,
        expectation=expected,
        status=status,
        reason=reason,
        delta=delta,
        relative_delta=relative_delta,
        field=field,
        published_at=release.published_at,
        event_source_url=release.source_url,
        event_key=release.event_key,
    )
    fingerprint = json.dumps(
        [
            str(capture.id),
            str(capture.model_id),
            str(capture.revision_id),
            result.model_dump(mode="json", exclude={"comparison_digest"}),
        ],
        sort_keys=True,
    ).encode()
    return result.model_copy(update={"comparison_digest": hashlib.sha256(fingerprint).hexdigest()})


def _conflicting_observations(
    capture: ExpectationCaptureRead,
    expected: CapturedObservation,
    actual: CapturedObservation,
    facts: Sequence[CapturedObservation],
) -> str | None:
    """Refuse ambiguous exact reports and inconsistent same-vintage annual/quarterly sales."""
    if any(
        r.id != actual.id
        and _label(r.metric) == _label(actual.metric)
        and _same_period(r, actual)
        and _common_basis(r, actual)
        and _difference(r, actual) != 0
        for r in facts
    ):
        return "Issuer disclosures for the same result show conflicting values on the same basis."
    vintage = [
        e
        for e in capture.observations
        if e.kind == expected.kind
        and _label(e.publisher) == _label(expected.publisher)
        and e.as_of == expected.as_of
        and _label(e.metric) == _label(expected.metric)
        and _common_basis(e, expected)
    ]
    if any(_same_period(e, expected) and _difference(e, expected) != 0 for e in vintage):
        return "This publisher supplied conflicting values for the same period, vintage and basis."
    return None


def _amount(row: CapturedObservation) -> Decimal:
    return row.value * _unit(row.unit)[1]


def _rounding(row: CapturedObservation) -> Decimal:
    # Conservative half-unit of the reported decimal precision. Staged trailing zeros
    # may be formatting and must not create apparent precision.
    exponent = row.value.normalize().as_tuple().exponent
    assert isinstance(exponent, int)
    return Decimal(1).scaleb(min(0, exponent)) * _unit(row.unit)[1] / 2


def _prior_sales(annual: CapturedObservation, row: CapturedObservation) -> bool:
    if (
        _label(annual.metric) != _label(row.metric)
        or _unit(annual.unit)[0] != _unit(row.unit)[0]
        or row.period_end >= annual.period_end
        or row.as_of > annual.as_of
    ):
        return False
    if _common_basis(row, annual):
        return True
    # This weaker match supports an arithmetic warning only. The feed does not
    # document contributor adjustments to consolidated issuer sales.
    return (
        _label(annual.basis) == "consolidated sales consensus"
        and _label(row.basis) == "consolidated us gaap total net sales; group, nominal eur"
        and _unit(row.unit)[0] == "eur"
    )


def _ytd_rows(
    capture: ExpectationCaptureRead, annual: CapturedObservation, year: int
) -> list[CapturedObservation]:
    periods: dict[str, list[CapturedObservation]] = {}
    for row in capture.context_actuals:
        period = _period(row.fiscal_period)
        if period and period[1] == year and _prior_sales(annual, row):
            periods.setdefault(period[0], []).append(row)
    # Prefer the reported nine-month total. Never add it to its constituent quarters.
    for keys in [("9M",), ("Q1", "Q2", "Q3")]:
        if not all(k in periods for k in keys):
            continue
        if any(len({(r.period_end, _amount(r)) for r in periods[k]}) != 1 for k in keys):
            return []
        rows = [periods[k][0] for k in keys]
        if all(a.period_end < b.period_end for a, b in zip(rows, rows[1:], strict=False)):
            return rows
    return []


def _cross_checks(capture: ExpectationCaptureRead) -> list[CrossCheck]:
    checks = []
    for annual in capture.observations:
        p = _period(annual.fiscal_period)
        if (
            p is None
            or p[0] != "FY"
            or _label(annual.metric) not in {"revenue", "net revenue", "net sales"}
            or annual.kind not in ("ANALYST_CONSENSUS", "ANALYST_ESTIMATE")
        ):
            continue
        ytd = _ytd_rows(capture, annual, p[1])
        if not ytd:
            continue
        for quarter in capture.observations:
            if not (
                quarter.kind == annual.kind
                and _label(quarter.publisher) == _label(annual.publisher)
                and quarter.as_of == annual.as_of
                and quarter.period_end == annual.period_end
                and _period(quarter.fiscal_period) == ("Q4", p[1])
                and _label(quarter.metric) == _label(annual.metric)
                and _common_basis(quarter, annual)
            ):
                continue
            implied = _amount(annual) - sum(_amount(row) for row in ytd)
            tolerance = sum(_rounding(row) for row in (annual, quarter, *ytd))
            if abs(implied - _amount(quarter)) <= tolerance:
                continue
            implied_display = format((implied / _unit(quarter.unit)[1]).normalize(), "f")
            checks.append(
                CrossCheck(
                    reason=(
                        f"{annual.publisher} gives {quarter.value:f} {quarter.unit} for Q4. "
                        f"Annual forecast less reported nine-month sales implies {implied_display} "
                        f"{quarter.unit}. Check fiscal coverage and accounting basis."
                    ),
                    source_urls=sorted({r.source_url for r in (annual, quarter, *ytd)}),
                    expectation_ids=[annual.id, quarter.id],
                )
            )
    return checks


@router.get(_ROUTE + "/cross-checks")
def cross_checks(db: Db, model_id: UUID, capture_id: UUID) -> list[CrossCheck]:
    return _cross_checks(_capture(db, model_id, capture_id))


@router.get(_ROUTE + "/comparisons")
def comparisons(db: Db, model_id: UUID, capture_id: UUID) -> list[ComparisonRow]:
    capture = _capture(db, model_id, capture_id)
    releases_found = _release_records(db, capture)
    if not releases_found:
        return []
    by_source = {r.source_url: r for r in releases_found}
    checks = _cross_checks(capture)
    first_day = min(r.published_at for r in releases_found)
    facts = [
        r for r in _facts(db, model_id, capture.reporting_period_end) if r.source_url in by_source
    ]
    rows = []
    for actual in facts:
        release = by_source.get(actual.source_url)
        if not release:
            continue
        same_metric = [
            e
            for e in capture.observations
            if _label(e.metric) == _label(actual.metric) and e.kind != "REPORTED_ACTUAL"
        ]
        candidates: Sequence[CapturedObservation | None] = same_metric or (None,)
        for expected in candidates:
            rows.append(_review_row(capture, release, first_day, actual, expected, facts, checks))
    return rows


def get_comparison(
    db: Session, model_id: UUID, capture_id: UUID, actual_id: UUID, expectation_id: UUID | None
) -> ComparisonRow:
    for row in comparisons(db, model_id, capture_id):
        if (
            row.actual.id == actual_id
            and (row.expectation.id if row.expectation else None) == expectation_id
        ):
            return row
    raise DomainError("The selected result and captured expectation are unavailable.", 404)
