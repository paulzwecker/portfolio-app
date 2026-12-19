"""Point-in-time evidence for investment papers. Blocks never supply values or queries."""

import json
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID, uuid5

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.company_observations import CompanyMetricDefinition, CompanyMetricObservation
from portfolio_api.domain import models as m
from portfolio_api.domain import queries as q
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError


class Point(s.Contract):
    day: date
    value: Decimal
    source: str


class Series(s.Contract):
    key: str
    label: str
    unit: str
    points: list[Point]


class PaperModel(s.Contract):
    id: UUID
    revision: UUID
    number: int
    name: str
    rationale: str
    recorded: datetime
    source: str | None


class PaperData(s.Contract):
    company_id: UUID
    listing_id: UUID
    ticker: str
    revision_id: UUID | None
    known_at: datetime
    series: list[Series]
    models: list[PaperModel]


def collect(
    db: Session, company: UUID, listing_id: UUID, revision_id: UUID | None = None
) -> PaperData:
    listing = db.scalar(
        select(m.Listing)
        .join(m.Security, m.Listing.security_id == m.Security.id)
        .where(m.Listing.id == listing_id, m.Security.company_id == company)
    )
    if not listing:
        raise DomainError("Listing does not belong to this company.", 404)
    at = datetime.now(UTC)
    if revision_id:
        doc = db.get(m.InvestmentThesisRevision, revision_id)
        if not doc or doc.company_id != company:
            raise DomainError("Paper revision not found.", 404)
        at = min(at, doc.recorded_at)
    data = PaperData(
        company_id=company,
        listing_id=listing_id,
        ticker=listing.ticker,
        revision_id=revision_id,
        known_at=at,
        series=[],
        models=[],
    )
    series: dict[str, Series] = {}

    def add(key: str, label: str, unit: str, point: Point) -> None:
        if key not in series:
            series[key] = Series(key=key, label=label, unit=unit, points=[])
        series[key].points.append(point)

    facts = q.company_reported_fundamentals(
        db, company, period_type="ANNUAL", as_of=at.date(), known_at=at
    )
    for f in facts.periods:
        obs = f.selected_observation
        if (
            not obs
            or f.selection_status != "AVAILABLE"
            or f.value is None
            or f.identity_issue
            or not f.currency
            or f.unit != "currency"
            or f.period_type != "ANNUAL"
        ):
            continue
        key = f.metric.value
        add(
            f"annual:{key}:{f.currency}",
            key.replace("_", " ").title(),
            f.currency,
            Point(day=f.period_end.date(), value=f.value, source=obs.source_url or obs.provider_id),
        )
    metric = CompanyMetricObservation
    items = db.execute(
        select(metric, CompanyMetricDefinition.display_name)
        .join(CompanyMetricDefinition, CompanyMetricDefinition.id == metric.metric_definition_id)
        .where(
            metric.company_id == company,
            metric.recorded_at <= at,
            metric.period_end <= at.date(),
            (metric.reported_at.is_(None)) | (metric.reported_at <= at),
        )
        .order_by(metric.recorded_at.desc())
        .limit(2500)
    ).all()
    replaced = {r.supersedes_observation_id for r, _ in items}
    for r, name in items:
        if (
            r.id in replaced
            or r.quality_status not in {"VERIFIED", "RESTATED"}
            or r.value_qualifier != "EQ"
        ):
            continue
        scope = json.dumps(r.scope_json, sort_keys=True, ensure_ascii=False)
        label = " · ".join([name, *map(str, r.scope_json.values()), r.basis, r.period_type])
        unit = r.currency or r.unit
        key = json.dumps([str(r.metric_definition_id), scope, r.basis, r.period_type, r.unit, unit])
        add(
            "segment:" + str(uuid5(r.metric_definition_id, key)),
            label,
            unit,
            Point(day=r.period_end, value=r.value * r.scale, source=r.source_reference),
        )
    market = q.listing_market_data(
        db, listing, history_limit=1300, market_as_of=at.date(), known_at=at
    )
    for p in market.history:
        if (
            p.price_kind == "DAILY_CLOSE"
            and p.currency == listing.currency
            and p.data_quality in {"PASS", "PASS_VERIFIED_FALLBACK"}
            and p.split_adjusted_close is not None
        ):
            add(
                "price:" + str(listing_id),
                "Split-adjusted close",
                p.currency,
                Point(day=p.market_date.date(), value=p.split_adjusted_close, source=p.provider),
            )
    model, revision, output = m.FinancialModel, m.FinancialModelRevision, m.FinancialModelOutput
    seen = set()
    for financial, rev, o in db.execute(
        select(model, revision, output)
        .join(revision, revision.model_id == model.id)
        .outerjoin(output, output.revision_id == revision.id)
        .where(
            model.company_id == company,
            model.valuation_listing_id == listing.id,
            revision.recorded_at <= at,
            revision.effective_at <= at,
        )
        .order_by(revision.revision_number.desc())
    ):
        if financial.id not in seen and (revision_id or financial.current_revision_id == rev.id):
            data.models.append(
                PaperModel(
                    id=financial.id,
                    revision=rev.id,
                    number=rev.revision_number,
                    name=financial.model_name,
                    rationale=rev.rationale,
                    recorded=rev.recorded_at,
                    source=rev.proposal_source_reference,
                )
            )
            seen.add(financial.id)
        if o and o.weighted_fv is not None and o.model_currency == listing.currency:
            add(
                "fair:" + str(financial.id),
                financial.model_name + " · Fair value",
                o.model_currency,
                Point(
                    day=rev.recorded_at.date(),
                    value=o.weighted_fv,
                    source=f"Recorded r{rev.revision_number}",
                ),
            )
    for entry in series.values():
        entry.points.sort(key=lambda t: t.day)
        if entry.key.startswith("annual:"):
            entry.points = entry.points[-15:]
        if not entry.key.startswith("fair:") and len({t.day for t in entry.points}) != len(
            entry.points
        ):
            continue
        data.series.append(entry)
    return data


def evidence(db: Session, company: UUID, stream: str) -> str:
    """Supply a bounded set of facts from the exact model's listing."""
    if not stream.startswith("model-brief:"):
        return ""
    try:
        model = db.get(m.FinancialModel, UUID(stream.split(":")[1]))
    except ValueError:
        return ""
    if not model or model.company_id != company:
        return ""
    packet = collect(db, company, model.valuation_listing_id)
    return json.dumps(
        {
            "ticker": packet.ticker,
            "accepted_model": [
                m1.model_dump(mode="json") for m1 in packet.models if m1.id == model.id
            ],
            "series": [
                {
                    "key": series.key,
                    "label": series.label,
                    "unit": series.unit,
                    "recent": [point.model_dump(mode="json") for point in series.points[-3:]],
                }
                for series in packet.series[:18]
            ],
        }
    )[:10000]
