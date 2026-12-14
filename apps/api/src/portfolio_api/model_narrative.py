"""Bind sourced thesis conditions to named assumptions in an exact accepted model revision."""

import hashlib
import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from portfolio_api import company_observations as observations
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError
from portfolio_api.model_narrative_inputs import Coordinates, revision_inputs

STREAM_PREFIX = "model-narrative:"
BRIEF_PREFIX = "model-brief:"
REVIEWED_PREFIXES = (STREAM_PREFIX, BRIEF_PREFIX)
BINDING_PREFIX = "model-assumption:"
REVIEW_RECEIPT_PREFIX = "model-narrative-review:"
_KEY = re.compile(r"[a-z0-9][a-z0-9._-]{0,79}")


@dataclass(frozen=True)
class Binding:
    revision_id: UUID
    scenario: str
    forecast_year: int
    field: str


def parse_binding(identifier: str | None) -> Binding | None:
    if not identifier or not identifier.startswith(BINDING_PREFIX):
        return None
    match = re.fullmatch(
        r"model-assumption:([0-9a-f-]{36}):(BEAR|BASE|BULL):(0|[1-9][0-9]?):([a-z][a-z0-9_]{0,90})",
        identifier,
    )
    if not match:
        return None
    revision, case, year, field = match.groups()
    try:
        uid = UUID(revision)
    except ValueError:
        return None
    if str(uid) != revision:
        return None
    return Binding(uid, case, int(year), field)


class NarrativeAssumption(s.Contract):
    scenario: str
    forecast_year: int
    field: str
    label: str
    value: s.FixedDecimal
    unit: str
    metric_id: str | None = None
    period_end: date | None = None
    period_type: str | None = None


class NarrativeCondition(s.Contract):
    stream_key: str
    thesis_revision_id: UUID
    claim_key: str
    model_revision_id: UUID
    scenario: str
    forecast_year: int
    field: str
    label: str
    unit: str
    metric_id: str | None = None
    period_end: date | None = None
    period_type: str | None = None
    bound_value: s.FixedDecimal | None
    current_value: s.FixedDecimal | None
    numeric_status: Literal["UNCHANGED", "CHANGED", "UNAVAILABLE"]


class ModelNarrativeRead(s.Contract):
    model_id: UUID
    company_id: UUID
    listing_id: UUID
    security_id: UUID
    revision_id: UUID | None
    assumptions: list[NarrativeAssumption]
    conditions: list[NarrativeCondition]


def _inputs(
    db: Session, model: m.FinancialModel, revision_id: UUID, cutoff: datetime | None
) -> dict[Coordinates, NarrativeAssumption]:
    values = revision_inputs(db, model.model_type, revision_id)
    result = {
        (case, year, field): NarrativeAssumption(
            scenario=case,
            forecast_year=year,
            field=field,
            label=field.replace("_", " ").capitalize(),
            value=value,
            unit="billion shares" if field == "diluted_shares" else "ratio",
        )
        for (case, year, field), value in values.items()
    }
    # Operating projections can have several scopes, accounting bases and periods per
    # year. Revisions can be compared only when all of those dimensions still match.
    duplicates: set[Coordinates] = set()
    for driver in observations.model_driver_projections(db, model.id, revision_id):
        if cutoff is not None and driver.recorded_at > cutoff:
            continue
        metadata = driver.model_dump(
            mode="json",
            include={
                "metric_definition_id",
                "period_type",
                "period_start",
                "period_end",
                "value_qualifier",
                "unit",
                "currency",
                "basis",
                "scope_json",
            },
        )
        scale = format(driver.scale, "f")
        metadata["scale"] = scale.rstrip("0").rstrip(".") if "." in scale else scale
        serialized = json.dumps(metadata, sort_keys=True, separators=(",", ":")).encode()
        field = "driver_" + hashlib.sha256(serialized).hexdigest()
        key = (driver.scenario, driver.forecast_year, field)
        if key in result:
            duplicates.add(key)
            continue
        unit = " ".join(
            part
            for part in (
                metadata["scale"] if driver.scale != 1 else "",
                driver.unit,
                driver.currency or "",
            )
            if part
        )
        scope = ", ".join(f"{k}={v}" for k, v in sorted(driver.scope_json.items()))
        label = " · ".join(
            part
            for part in (
                driver.metric_id,
                str(driver.period_end),
                driver.basis,
                scope,
                driver.value_qualifier if driver.value_qualifier != "EQ" else "",
            )
            if part
        )
        result[key] = NarrativeAssumption(
            scenario=driver.scenario,
            forecast_year=driver.forecast_year,
            field=field,
            label=label,
            value=driver.value,
            unit=unit,
            metric_id=driver.metric_id,
            period_end=driver.period_end,
            period_type=driver.period_type,
        )
    for duplicate in duplicates:
        del result[duplicate]
    return result


def _independent_source(item: s.InvestmentThesisEvidenceInput) -> bool:
    url = item.source_url
    return bool(
        item.source_document_id
        or item.reported_fundamental_observation_id
        or (url and url.scheme == "https" and url.host and not url.username and not url.password)
    ) and bool((item.excerpt or item.note or "").strip())


def validate_narrative_publication(
    db: Session,
    value: s.InvestmentThesisRevisionPublishContract,
    documents: Mapping[UUID, m.SourceDocument],
    facts: Mapping[UUID, m.ReportedFundamentalObservation],
) -> None:
    references = [
        (claim, evidence)
        for claim in value.claims
        for evidence in claim.evidence
        if (evidence.external_identifier or "").casefold().startswith(BINDING_PREFIX)
    ]
    if not value.stream_key.casefold().startswith(REVIEWED_PREFIXES):
        if references:
            raise DomainError(
                "A model assumption reference requires a model narrative stream.", 422
            )
        return
    parts = value.stream_key.split(":")
    if len(parts) != 3 or parts[0] + ":" not in REVIEWED_PREFIXES or not _KEY.fullmatch(parts[2]):
        raise DomainError("Invalid model narrative stream.", 422)
    try:
        model_id = UUID(parts[1])
    except ValueError:
        raise DomainError("Invalid model narrative identity.", 422) from None
    model = db.scalar(
        select(m.FinancialModel).where(m.FinancialModel.id == model_id).with_for_update()
    )
    if not model or model.company_id != value.company_id or str(model.id) != parts[1]:
        raise DomainError("The model does not belong to this company.", 422)
    listing = db.get(m.Listing, model.valuation_listing_id)
    if not listing or value.security_id != listing.security_id:
        raise DomainError("The narrative must use the exact model security.", 422)
    if value.status.value == "WITHDRAWN":
        if value.supersedes_revision_id is None:
            raise DomainError("Only a previously published condition can be withdrawn.", 422)
        return
    if parts[0] + ":" == BRIEF_PREFIX:
        # A model-wide argument need not pretend to explain one particular cell.
        if not model.current_revision_id or str(model.current_revision_id) != parts[2]:
            raise DomainError("The investment case must target the current revision.", 409)
        accepted = db.get(m.FinancialModelRevision, model.current_revision_id)
        if not accepted or max(accepted.recorded_at, accepted.effective_at) > value.observed_at:
            raise DomainError("The model was unavailable on the review date.", 422)
        if (
            references
            or not (value.uncertainty or "").strip()
            or not all(claim.evidence for claim in value.claims)
        ):
            raise DomainError("Supply a thesis breaker and evidence for each model claim.", 422)
        sources = [item for claim in value.claims for item in claim.evidence]
    else:
        if len(value.claims) != 1 or len(references) != 1 or value.claims[0].claim_key != parts[2]:
            raise DomainError("Each condition needs its own claim and one linked assumption.", 422)
        claim, link = references[0]
        binding = parse_binding(link.external_identifier)
        if not binding or link.relationship.value != "CONTEXT":
            raise DomainError("Invalid accepted assumption reference.", 422)
        if binding.revision_id != model.current_revision_id:
            raise DomainError(
                "The accepted model changed. Refresh the assumption before review.", 409
            )
        revision = db.get(m.FinancialModelRevision, binding.revision_id)
        if (
            not revision
            or revision.model_id != model.id
            or max(revision.recorded_at, revision.effective_at) > value.observed_at
        ):
            raise DomainError("The assumption was unavailable on the review date.", 422)
        key = (binding.scenario, binding.forecast_year, binding.field)
        if key not in _inputs(db, model, binding.revision_id, value.observed_at):
            raise DomainError(
                "This assumption is missing from the selected scenario and year.", 422
            )
        sources = [item for item in claim.evidence if item is not link]
        if not (claim.uncertainty or "").strip():
            raise DomainError(
                "Supply a review trigger and independent evidence with a locator.", 422
            )
    if not sources or not all(_independent_source(i) for i in sources):
        raise DomainError("Supply a review trigger and independent evidence with a locator.", 422)
    if any(i.published_at and i.published_at > value.observed_at.date() for i in sources):
        raise DomainError("Evidence publication follows the narrative review date.", 422)
    for document in documents.values():
        published = document.filed_at or document.published_at
        if document.recorded_at > value.observed_at or (
            published and published > value.observed_at.date()
        ):
            raise DomainError("The source document was unavailable on the review date.", 422)
    for fact in facts.values():
        if max(fact.recorded_at, fact.filed_at or fact.recorded_at) > value.observed_at:
            raise DomainError("The cited observation was unavailable on the review date.", 422)


def read_narrative(
    db: Session, model_id: UUID, *, cutoff: datetime | None = None
) -> ModelNarrativeRead:
    model = db.get(m.FinancialModel, model_id)
    if not model:
        raise DomainError("Financial model not found.", 404)
    listing = db.get(m.Listing, model.valuation_listing_id)
    if not listing:
        raise DomainError("Model listing unavailable.", 409)
    revision_id = model.current_revision_id
    thesis = m.InvestmentThesisRevision
    filtered = select(thesis.stream_key, func.max(thesis.revision_number).label("latest")).where(
        thesis.company_id == model.company_id,
        thesis.stream_key.startswith(f"{STREAM_PREFIX}{model.id}:"),
    )
    if cutoff is not None:
        if cutoff.utcoffset() is None:
            raise DomainError("A review cutoff must include a timezone.", 422)
        r = m.FinancialModelRevision
        revision_id = db.scalar(
            select(r.id)
            .where(r.model_id == model.id, r.effective_at <= cutoff, r.recorded_at <= cutoff)
            .order_by(r.revision_number.desc())
            .limit(1)
        )
        filtered = filtered.where(thesis.observed_at <= cutoff, thesis.recorded_at <= cutoff)
    latest = filtered.group_by(thesis.stream_key).subquery()
    current = _inputs(db, model, revision_id, cutoff) if revision_id else {}
    result = ModelNarrativeRead(
        model_id=model.id,
        company_id=model.company_id,
        listing_id=listing.id,
        security_id=listing.security_id,
        revision_id=revision_id,
        assumptions=list(current.values()),
        conditions=[],
    )
    claim, ev = m.InvestmentThesisClaim, m.InvestmentThesisEvidence
    rows = db.execute(
        select(thesis, claim.claim_key, ev.external_identifier)
        .join(
            latest,
            (thesis.stream_key == latest.c.stream_key)
            & (thesis.revision_number == latest.c.latest),
        )
        .join(claim, claim.revision_id == thesis.id)
        .join(ev, ev.claim_id == claim.id)
        .where(
            thesis.company_id == model.company_id,
            thesis.status == "PUBLISHED",
            ev.external_identifier.startswith(BINDING_PREFIX),
        )
        .order_by(thesis.stream_key)
    )
    cache: dict[tuple[UUID, datetime | None], dict[Coordinates, NarrativeAssumption]] = {}
    for revision, claim_key, external_id in rows:
        binding = parse_binding(external_id)
        if binding is None:
            continue
        key = (binding.scenario, binding.forecast_year, binding.field)
        accepted = db.get(m.FinancialModelRevision, binding.revision_id)
        if (
            not accepted
            or accepted.model_id != model.id
            or max(accepted.recorded_at, accepted.effective_at) > revision.observed_at
        ):
            continue
        # A driver may be added after this thesis was published. Preserve which
        # records were actually available when the reviewer bound the condition.
        original_cutoff = revision.observed_at if binding.field.startswith("driver_") else None
        cache_key = (binding.revision_id, original_cutoff)
        if binding.revision_id == revision_id and original_cutoff is None:
            original = current.get(key)
        else:
            if cache_key not in cache:
                cache[cache_key] = _inputs(db, model, binding.revision_id, original_cutoff)
            original = cache[cache_key].get(key)
        latest_input = current.get(key)
        status: Literal["UNCHANGED", "CHANGED", "UNAVAILABLE"] = "UNAVAILABLE"
        if original and latest_input:
            status = "UNCHANGED" if original.value == latest_input.value else "CHANGED"
        result.conditions.append(
            NarrativeCondition(
                stream_key=revision.stream_key,
                thesis_revision_id=revision.id,
                claim_key=claim_key,
                model_revision_id=binding.revision_id,
                scenario=binding.scenario,
                forecast_year=binding.forecast_year,
                field=binding.field,
                label=original.label if original else binding.field,
                unit=original.unit if original else "",
                bound_value=original.value if original else None,
                current_value=latest_input.value if latest_input else None,
                metric_id=original.metric_id if original else None,
                period_end=original.period_end if original else None,
                period_type=original.period_type if original else None,
                numeric_status=status,
            )
        )
    result.assumptions.sort(key=lambda i: (i.scenario, i.forecast_year, i.label, i.field))
    return result
