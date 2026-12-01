"""Point-in-time research work connecting sourced conditions to accepted model inputs."""

import re
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.company_observations import (
    CompanyGuidanceObservation,
    CompanyMetricDefinition,
    CompanyMetricObservation,
)
from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import (
    EarningsExpectationCapture,
    FinancialModel,
    FinancialModelRevision,
    InvestmentThesisClaim,
    InvestmentThesisEvidence,
    InvestmentThesisRevision,
    ModelInputEvidence,
    ResearchQueueTaskType,
    SourceDocument,
)
from portfolio_api.model_narrative import (
    BINDING_PREFIX,
    STREAM_PREFIX,
    NarrativeCondition,
    parse_binding,
    read_narrative,
)


@dataclass(frozen=True)
class NarrativeWork:
    company_id: UUID
    task_type: ResearchQueueTaskType
    stream: str
    condition: tuple[str, ...]
    title: str
    reason: str
    sources: list[s.ResearchQueueSource]


def _evidence_source(row: ModelInputEvidence) -> s.ResearchQueueSource:
    return s.ResearchQueueSource(
        source_type="MODEL_INPUT_EVIDENCE",
        source_record_id=str(row.id),
        title=(
            f"{row.publisher} · {row.kind} · {row.metric} · {row.fiscal_period}: "
            f"{row.value} {row.unit} ({row.basis}) · {row.locator}"
        ),
        source_url=row.source_url,
        published_at=row.as_of,
        recorded_at=row.retrieved_at,
    )


def _metric_key(metric: str) -> str:
    return re.sub(r"[\s_-]+", "_", metric.strip().casefold())


def _period_type(label: str) -> str | None:
    text = label.strip().upper()
    if re.fullmatch(r"(?:FY\s*\d{4}|\d{4}\s*FY)", text):
        return "FY"
    if re.fullmatch(r"(?:Q[1-4]\s*(?:FY\s*)?\d{4}|(?:FY\s*)?\d{4}\s*Q[1-4])", text):
        return "QUARTER"
    return None


def _year_one_anchors(session: Session, revisions: set[UUID], cutoff: datetime) -> dict[UUID, date]:
    # Only an unambiguous, sourced year-one fiscal anchor can date a native Y1 field.
    candidates: dict[UUID, set[date]] = {}
    capture = EarningsExpectationCapture
    for revision_id, anchor in session.execute(
        select(capture.revision_id, capture.snapshot["year_one_anchor"]).where(
            capture.revision_id.in_(revisions), capture.captured_at <= cutoff
        )
    ):
        if not isinstance(revision_id, UUID) or not isinstance(anchor, dict):
            continue
        if anchor.get("source_url") and anchor.get("locator"):
            try:
                period_end = date.fromisoformat(str(anchor.get("period_end")))
            except ValueError:
                continue
            candidates.setdefault(revision_id, set()).add(period_end)
    return {key: next(iter(dates)) for key, dates in candidates.items() if len(dates) == 1}


def _matches_input(
    item: NarrativeCondition, row: ModelInputEvidence, anchors: dict[UUID, date]
) -> bool:
    if item.metric_id is not None:
        metric, end, period = item.metric_id, item.period_end, item.period_type
    elif item.forecast_year == 1:
        metric, end, period = item.field, anchors.get(row.revision_id), "FY"
    else:
        return False
    return (
        _metric_key(row.metric) == _metric_key(metric)
        and end == row.period_end
        and period is not None
        and _period_type(row.fiscal_period) == period
    )


def _driver_sources(
    session: Session,
    company_id: UUID,
    conditions: Sequence[NarrativeCondition],
    reviewed_after: datetime,
    cutoff: datetime,
) -> dict[tuple[str, str, date], list[s.ResearchQueueSource]]:
    identities = {
        (item.metric_id, item.period_type, item.period_end)
        for item in conditions
        if item.metric_id is not None
        and item.period_type is not None
        and item.period_end is not None
    }
    sources: dict[tuple[str, str, date], list[s.ResearchQueueSource]] = {}
    if not identities:
        return sources
    keys = {key for key, _, _ in identities}
    ends = {end for _, _, end in identities}
    definition = CompanyMetricDefinition
    tables: tuple[type[CompanyMetricObservation] | type[CompanyGuidanceObservation], ...] = (
        CompanyMetricObservation,
        CompanyGuidanceObservation,
    )
    for table in tables:
        for row, key in session.execute(
            select(table, definition.metric_key)
            .join(definition, definition.id == table.metric_definition_id)
            .where(
                table.company_id == company_id,
                definition.metric_key.in_(keys),
                table.period_end.in_(ends),
                table.recorded_at > reviewed_after,
                table.recorded_at <= cutoff,
            )
        ):
            if not isinstance(row, (CompanyMetricObservation, CompanyGuidanceObservation)):
                continue
            if not isinstance(key, str):
                continue
            identity = (key, row.period_type, row.period_end)
            if identity not in identities:
                continue
            if isinstance(row, CompanyMetricObservation):
                source_type, published = "COMPANY_METRIC_OBSERVATION", row.reported_at
                detail = f"Reported actual · {row.quality_status}"
            else:
                source_type, published = "COMPANY_GUIDANCE_OBSERVATION", row.issued_at
                detail = f"Management guidance · {row.status}"
            if published is not None and published > cutoff:
                continue
            reference = row.source_reference
            sources.setdefault(identity, []).append(
                s.ResearchQueueSource(
                    source_type=source_type,
                    source_record_id=str(row.id),
                    title=f"{detail} · {key} · {row.period_end} · {row.basis} · {row.unit}",
                    source_url=reference if reference.startswith("https://") else None,
                    published_at=published.date() if published else None,
                    recorded_at=row.recorded_at,
                )
            )
    return sources


def _recent_documents(
    documents: Sequence[SourceDocument], reviewed: InvestmentThesisRevision, cutoff: datetime
) -> list[s.ResearchQueueSource]:
    result: list[s.ResearchQueueSource] = []
    for document in documents:
        published = document.filed_at or document.published_at
        if (
            document.company_id == reviewed.company_id
            and reviewed.recorded_at < document.recorded_at <= cutoff
            and published is not None
            and published <= cutoff.date()
        ):
            result.append(
                s.ResearchQueueSource(
                    source_type="SOURCE_DOCUMENT",
                    source_record_id=str(document.id),
                    title=document.title,
                    source_url=document.canonical_url,
                    published_at=published,
                    recorded_at=document.recorded_at,
                )
            )
    return result


def _withdrawals(
    session: Session,
    model: FinancialModel,
    rows: Sequence[InvestmentThesisRevision],
    model_sources: list[s.ResearchQueueSource],
) -> Iterator[NarrativeWork]:
    by_stream: dict[str, list[InvestmentThesisRevision]] = {}
    for thesis in rows:
        if thesis.company_id == model.company_id and thesis.stream_key.startswith(
            f"{STREAM_PREFIX}{model.id}:"
        ):
            by_stream.setdefault(thesis.stream_key, []).append(thesis)
    for stream, history in by_stream.items():
        history.sort(key=lambda row: row.revision_number, reverse=True)
        latest = history[0]
        if latest.status != "WITHDRAWN":
            continue
        previous = next((row for row in history[1:] if row.status == "PUBLISHED"), None)
        if previous is None:
            continue
        evidence = session.scalar(
            select(InvestmentThesisEvidence.external_identifier)
            .join(
                InvestmentThesisClaim, InvestmentThesisClaim.id == InvestmentThesisEvidence.claim_id
            )
            .where(
                InvestmentThesisClaim.revision_id == previous.id,
                InvestmentThesisEvidence.relationship == "CONTEXT",
                InvestmentThesisEvidence.external_identifier.startswith(BINDING_PREFIX),
            )
        )
        binding = parse_binding(evidence)
        revision = session.get(FinancialModelRevision, binding.revision_id) if binding else None
        if (
            binding is None
            or revision is None
            or revision.model_id != model.id
            or max(revision.recorded_at, revision.effective_at) > previous.observed_at
        ):
            continue
        horizon = f"Y{binding.forecast_year}" if binding.forecast_year else "scenario"
        coordinate = f"{binding.scenario} {horizon} {binding.field}"
        sources = [
            *model_sources,
            s.ResearchQueueSource(
                source_type="INVESTMENT_THESIS_REVISION",
                source_record_id=str(latest.id),
                title="Withdrawn condition",
                source_url=latest.source_reference,
                effective_at=latest.observed_at,
                recorded_at=latest.recorded_at,
            ),
            s.ResearchQueueSource(
                source_type="INVESTMENT_THESIS_REVISION",
                source_record_id=str(previous.id),
                title=previous.thesis_statement or "Prior accepted condition",
                source_url=previous.source_reference,
            ),
            s.ResearchQueueSource(
                source_type="FINANCIAL_MODEL_REVISION",
                source_record_id=str(binding.revision_id),
                title=f"Previously linked assumption · {coordinate}",
            ),
        ]
        yield NarrativeWork(
            model.company_id,
            ResearchQueueTaskType.MODEL_REUNDERWRITE,
            stream,
            (str(latest.id),),
            "Review the model after its condition was withdrawn",
            f"{latest.rationale} Reassess the previously linked {coordinate}.",
            sources,
        )


def narrative_work(
    session: Session,
    cutoff: datetime,
    models: Sequence[FinancialModel],
    thesis_rows: Sequence[InvestmentThesisRevision],
    documents: Sequence[SourceDocument],
) -> Iterator[NarrativeWork]:
    eligible = {
        row.id: row
        for row in thesis_rows
        if row.observed_at <= cutoff and row.recorded_at <= cutoff
    }
    if not eligible:
        return
    streams = {row.stream_key.rsplit(":", 1)[0] for row in eligible.values()}
    for model in models:
        if f"{STREAM_PREFIX}{model.id}" not in streams:
            continue
        narrative = read_narrative(session, model.id, cutoff=cutoff)
        if not narrative.revision_id:
            continue
        identity = s.ResearchQueueSource(
            source_type="MODEL_NARRATIVE", source_record_id=str(model.id), title=model.model_name
        )
        listing = s.ResearchQueueSource(
            source_type="VALUATION_LISTING",
            source_record_id=str(model.valuation_listing_id),
            title=f"Valuation listing · {model.model_currency}",
        )
        current_model = s.ResearchQueueSource(
            source_type="FINANCIAL_MODEL_REVISION",
            source_record_id=str(narrative.revision_id),
            title="Accepted model revision at review cutoff",
        )
        yield from _withdrawals(
            session, model, list(eligible.values()), [identity, listing, current_model]
        )
        if not narrative.conditions:
            continue
        revisions = {item.model_revision_id for item in narrative.conditions}
        revisions.add(narrative.revision_id)
        evidence = session.scalars(
            select(ModelInputEvidence).where(
                ModelInputEvidence.revision_id.in_(revisions),
                ModelInputEvidence.retrieved_at <= cutoff,
                ModelInputEvidence.as_of <= cutoff.date(),
                ModelInputEvidence.retrieved_at > min(row.recorded_at for row in eligible.values()),
            )
        ).all()
        reviewed_at = min(eligible[c.thesis_revision_id].recorded_at for c in narrative.conditions)
        driver_sources = _driver_sources(
            session, model.company_id, narrative.conditions, reviewed_at, cutoff
        )
        anchors = _year_one_anchors(session, revisions, cutoff) if evidence else {}
        assigned: set[UUID] = set()
        for item in narrative.conditions:
            thesis = eligible[item.thesis_revision_id]
            horizon = f"Y{item.forecast_year}" if item.forecast_year else "scenario"
            assumption = f"{item.scenario} {horizon} {item.label} ({item.unit})"
            claim = thesis.thesis_statement or item.claim_key
            thesis_source = s.ResearchQueueSource(
                source_type="INVESTMENT_THESIS_REVISION",
                source_record_id=str(thesis.id),
                title=f"Accepted condition · {item.claim_key}",
                source_url=thesis.source_reference,
                effective_at=thesis.observed_at,
                recorded_at=thesis.recorded_at,
            )
            bound = s.ResearchQueueSource(
                source_type="FINANCIAL_MODEL_REVISION",
                source_record_id=str(item.model_revision_id),
                title=f"Reviewed assumption · {assumption} · {item.bound_value}",
            )
            sources = [identity, listing, thesis_source, bound]
            yield NarrativeWork(
                model.company_id,
                ResearchQueueTaskType.MODEL_REUNDERWRITE,
                item.stream_key,
                (str(thesis.id),),
                f"Check {assumption} against the accepted condition",
                f"{claim} Review the evidence before retaining or proposing a different input.",
                sources,
            )
            fresh = _recent_documents(documents, thesis, cutoff)
            if item.metric_id and item.period_type and item.period_end:
                fresh.extend(
                    source
                    for source in driver_sources.get(
                        (item.metric_id, item.period_type, item.period_end), []
                    )
                    if source.recorded_at is not None and source.recorded_at > thesis.recorded_at
                )
            for row in evidence:
                if row.revision_id not in {item.model_revision_id, narrative.revision_id}:
                    continue
                if _matches_input(item, row, anchors):
                    assigned.add(row.id)
                    if row.retrieved_at > thesis.recorded_at:
                        fresh.append(_evidence_source(row))
            fresh.sort(
                key=lambda src: (src.recorded_at or cutoff, src.source_record_id), reverse=True
            )
            changed = item.numeric_status != "UNCHANGED"
            if not changed and not fresh:
                continue
            reasons: list[str] = []
            if item.numeric_status == "CHANGED":
                reasons.append(
                    f"{assumption} moved from {item.bound_value} to {item.current_value}."
                )
            elif changed:
                reasons.append(f"The current comparable value for {assumption} is unavailable.")
            if fresh:
                reasons.append(f"{len(fresh)} new source record(s) need a relevance check.")
            current = s.ResearchQueueSource(
                source_type="FINANCIAL_MODEL_REVISION",
                source_record_id=str(narrative.revision_id),
                title=f"Current assumption · {assumption} · {item.current_value}",
            )
            review_sources = list(sources)
            if narrative.revision_id != item.model_revision_id:
                review_sources.append(current)
            review_sources.extend(fresh[:5])
            yield NarrativeWork(
                model.company_id,
                ResearchQueueTaskType.THESIS_REVIEW,
                item.stream_key,
                (
                    str(thesis.id),
                    str(narrative.revision_id) if changed else "",
                    item.numeric_status,
                    *(entry.source_record_id for entry in fresh),
                ),
                f"Reassess the condition behind {assumption}",
                " ".join(reasons) + f" Does the evidence still support this condition? {claim}",
                review_sources,
            )
        # Unknown or incompatible measures are one discovery item for the current model.
        # They are never presented as evidence that any individual condition changed.
        unbound = sorted(
            (
                row
                for row in evidence
                if row.revision_id == narrative.revision_id
                and row.id not in assigned
                and row.retrieved_at > reviewed_at
            ),
            key=lambda row: (row.retrieved_at, str(row.id)),
            reverse=True,
        )
        if unbound:
            yield NarrativeWork(
                model.company_id,
                ResearchQueueTaskType.THESIS_REVIEW,
                f"model-input-triage:{model.id}",
                (str(narrative.revision_id), *(str(row.id) for row in unbound)),
                "Check new evidence without a matching model condition",
                f"{len(unbound)} observation(s) lack an exact linked metric and fiscal period. "
                "Check the period, basis and scope before proposing a new link.",
                [identity, listing, current_model, *(_evidence_source(row) for row in unbound[:5])],
            )
