"""Point-in-time evidence for investment papers. Blocks never supply values or queries."""

import json
import re
from calendar import monthrange
from datetime import UTC, date, datetime
from decimal import Decimal
from itertools import zip_longest
from uuid import UUID, uuid5

from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api.company_observations import (
    CompanyMetricDefinition,
    CompanyMetricObservation,
    company_guidance_history,
    model_driver_projections,
)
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


def scaled(unit: str, amount: Decimal) -> tuple[str, Decimal]:
    match = re.fullmatch(r"([A-Z]{3}) (million|billion|thousand)", unit)
    if match:
        return match[1], amount * {
            "thousand": 1000,
            "million": 1_000_000,
            "billion": 1_000_000_000,
        }[match[2]]
    return ("%" if unit == "percent" else unit), amount


def calendar_anchor(
    periods: list[s.ReportedFundamentalPeriodRead], currency: str, cutoff: datetime
) -> date | None:
    ends = sorted(
        {
            f.period_end.date()
            for f in periods
            if f.metric == "REVENUE"
            and f.period_type == "ANNUAL"
            and f.selection_status == "AVAILABLE"
            and not f.identity_issue
            and f.currency == currency
            and f.period_end <= cutoff
            and f.selected_observation
            and f.selected_observation.filed_at
            and f.selected_observation.filed_at <= cutoff
        }
    )[-3:]
    if (
        len(ends) < 2
        or (cutoff.date() - ends[-1]).days > 500
        or any(d.month != ends[-1].month or d.day != monthrange(d.year, d.month)[1] for d in ends)
    ):
        return None
    return ends[-1]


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
        db, company, as_of=at.date(), known_at=at, effective_cutoff=at
    )
    for f in facts.periods:
        obs = f.selected_observation
        if (
            not obs
            or f.selection_status != "AVAILABLE"
            or f.value is None
            or f.identity_issue
            or not ((f.unit == "currency" and f.currency) or f.unit == "shares")
            or f.period_type not in ("ANNUAL", "QUARTERLY")
        ):
            continue
        key = f.metric.value
        add(
            f"{f.period_type.lower()}:{key}:{f.currency or f.unit}",
            key.replace("_", " ").title(),
            f.currency or f.unit,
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

    # Provider selection and revision continuity are owned by the consensus service.
    estimates = q.company_consensus_estimates(
        db, company, as_of=at.date(), known_at=at, effective_cutoff=at
    )
    for provider in estimates.providers:
        if not provider.selected:
            continue
        for period in provider.periods:
            current = period.current_observation
            if (
                not current
                or not period.period_end
                or not period.currency
                or current.data_quality != "PASS"
                or current.observed_at
                and current.observed_at > at
            ):
                continue
            unit = period.currency if period.metric == "REVENUE" else period.currency + " per share"
            if period.metric == "REVENUE" and period.unit.lower() not in (
                "currency",
                "amount",
                period.currency.lower(),
            ):
                continue
            add(
                f"estimate:{period.period_type.lower()}:{period.metric}:{provider.provider_id}:{unit}",
                f"{period.metric.title()} · {provider.provider_id} · {provider.freshness.lower()}",
                unit,
                Point(
                    day=period.period_end,
                    value=current.value,
                    source=f"{current.snapshot_date} · {current.source_ref}",
                ),
            )
    for guide in company_guidance_history(db, company, known_at=at, current_only=True):
        if guide.period_type not in ("FY", "QUARTER") or guide.status != "ACTIVE":
            continue
        cadence = "annual" if guide.period_type == "FY" else "quarterly"
        unit = guide.currency or guide.unit
        topic = " · ".join(
            [
                guide.metric_id.replace("_", " ").title(),
                *map(str, guide.scope_json.values()),
                guide.basis,
            ]
        )
        for edge, amount in [
            ("Low", guide.lower_value),
            ("Mid", guide.midpoint_value),
            ("High", guide.upper_value),
        ]:
            if amount is not None:
                token = uuid5(
                    guide.metric_definition_id,
                    json.dumps(
                        [guide.scope_json, guide.basis, edge, guide.unit, unit], sort_keys=True
                    ),
                )
                add(
                    f"guidance:{cadence}:{guide.metric_id[:60]}:{token}",
                    f"{topic} · {edge}",
                    unit,
                    Point(
                        day=guide.period_end,
                        value=amount * guide.scale,
                        source=guide.source_reference,
                    ),
                )
    for accepted in data.models:
        # Keep each publication and range endpoint independent.
        inputs = m.ModelInputEvidence
        published = db.scalars(
            select(inputs)
            .where(
                inputs.revision_id == accepted.revision,
                inputs.retrieved_at <= at,
                inputs.as_of <= at.date(),
            )
            .order_by(inputs.as_of.desc(), inputs.retrieved_at.desc())
        )
        for item in published:
            if re.fullmatch(r"FY\s*\d{4}", item.fiscal_period, re.I):
                cadence = "annual"
            elif re.search(r"\bQ[1-4]\b", item.fiscal_period, re.I):
                cadence = "quarterly"
            else:
                continue
            kind = {
                "MANAGEMENT_GUIDANCE": "guidance",
                "ANALYST_CONSENSUS": "estimate",
                "ANALYST_ESTIMATE": "estimate",
                "REPORTED_ACTUAL": "actual",
            }[item.kind]
            unit, amount = scaled(item.unit, item.value)
            metric_key = item.metric.upper()
            if kind == "actual" and f"{cadence}:{metric_key}:{unit}" in series:
                continue
            boundary = re.search(
                r"\b(lower|upper|low|high|midpoint|mid-point|floor|ceiling)\b", item.basis, re.I
            )
            detail = boundary[0].lower() if boundary else ""
            topic = item.metric.replace("_", " ").title()
            qualifier = " · ".join(filter(None, [item.publisher, detail]))
            identifier = uuid5(
                accepted.id, json.dumps([item.kind, item.publisher, unit, detail, item.metric])
            )
            key = f"{kind}:{cadence}:{metric_key[:60]}:{identifier}"
            if key in series and any(pt.day == item.period_end for pt in series[key].points):
                continue
            add(
                key,
                f"{topic} · {qualifier}",
                unit,
                Point(
                    day=item.period_end,
                    value=amount,
                    source=f"{item.as_of} · {item.basis} · {item.source_url}",
                ),
            )
        for driver in model_driver_projections(db, accepted.id, accepted.revision):
            if (
                driver.period_type not in ("FY", "QUARTER")
                or driver.recorded_at > at
                or driver.value_qualifier != "EQ"
            ):
                continue
            cadence = "annual" if driver.period_type == "FY" else "quarterly"
            unit = driver.currency or driver.unit
            identifier = uuid5(
                accepted.id,
                json.dumps(
                    [driver.metric_id, driver.scope_json, driver.basis, unit, driver.unit],
                    sort_keys=True,
                ),
            )
            topic = " · ".join(
                [
                    driver.metric_id.replace("_", " ").title(),
                    *map(str, driver.scope_json.values()),
                    driver.scenario.title(),
                    accepted.name,
                ]
            )
            add(
                f"model:{cadence}:{driver.metric_id[:60]}:{driver.scenario}:{identifier}",
                topic,
                unit,
                Point(
                    day=driver.period_end,
                    value=driver.value * driver.scale,
                    source=f"r{accepted.number} · {driver.basis} · {driver.scenario}",
                ),
            )
        # Only align relative DCF years when annual reports support a fixed fiscal calendar.
        fm = db.get(m.FinancialModel, accepted.id)
        revision_row = db.get(m.FinancialModelRevision, accepted.revision)
        if not fm or not revision_row or fm.model_type != "UFCF_DCF_10Y_FADE":
            continue
        anchor = calendar_anchor(
            facts.periods, fm.model_currency, min(accepted.recorded, revision_row.effective_at)
        )
        if anchor is None:
            continue
        scenario, projection = m.DcfScenarioAssumptions, m.DcfProjection
        for case, row in db.execute(
            select(scenario.scenario, projection)
            .join(projection, projection.scenario_id == scenario.id)
            .where(scenario.revision_id == accepted.revision)
        ):
            year = anchor.year + row.forecast_year
            day = date(year, anchor.month, monthrange(year, anchor.month)[1])
            for key_name, number in [
                ("REVENUE", row.revenue),
                ("OPERATING_INCOME", row.ebit),
                ("CAPITAL_EXPENDITURES", row.capex),
                ("UNLEVERED_FREE_CASH_FLOW", row.unlevered_free_cash_flow),
            ]:
                if number is not None:
                    label = key_name.replace("_", " ").title()
                    add(
                        f"model:annual:{key_name}:{case}:{fm.id}:{fm.model_currency}",
                        f"{label} · {case.title()} · {fm.model_name} "
                        f"· Year 1 assumed FY{anchor.year + 1}",
                        fm.model_currency,
                        Point(
                            day=day,
                            value=number * Decimal(1_000_000_000),
                            source=f"Accepted DCF r{accepted.number} · {case} "
                            f"· Year {row.forecast_year} · assumed fiscal alignment",
                        ),
                    )
    for entry in series.values():
        entry.points.sort(key=lambda t: t.day)
        if entry.key.startswith("annual:"):
            entry.points = entry.points[-15:]
        if entry.key.startswith("quarterly:"):
            entry.points = entry.points[-60:]
        if not entry.key.startswith("fair:") and len({t.day for t in entry.points}) != len(
            entry.points
        ):
            continue
        data.series.append(entry)
    return data


def valuation(db: Session, revision: UUID) -> dict[str, object]:
    """Use accepted outputs and assumptions only. Never recalculate from the paper."""
    out = db.scalar(
        select(m.FinancialModelOutput).where(m.FinancialModelOutput.revision_id == revision)
    )
    result: dict[str, object] = {}
    if out:
        result["recorded_outputs"] = {
            field: getattr(out, field)
            for field in (
                "status",
                "model_currency",
                "bear_fv",
                "base_fv",
                "bull_fv",
                "weighted_fv",
                "bear_probability",
                "base_probability",
                "bull_probability",
                "expected_cash_flow_irr",
                "price_effective_at",
                "price_status",
            )
        }
    drivers: list[dict[str, object]] = []
    dcf, year = m.DcfScenarioAssumptions, m.DcfYearAssumption
    for scenario, y in db.execute(
        select(dcf, year)
        .join(year, year.scenario_id == dcf.id)
        .where(dcf.revision_id == revision, year.forecast_year.in_([1, 5]))
        .order_by(dcf.scenario, year.forecast_year)
    ):
        drivers.append(
            dict(
                case=scenario.scenario,
                year=y.forecast_year,
                revenue_growth=y.revenue_growth,
                ebit_margin=y.ebit_margin,
                capex_to_revenue=y.capex_to_revenue,
                discount_rate=y.discount_rate,
                terminal_growth=scenario.terminal_growth,
            )
        )
    owner, cash = m.OwnerCashFlowScenarioAssumptions, m.OwnerCashFlowYearAssumption
    for case, c in db.execute(
        select(owner, cash)
        .join(cash, cash.scenario_id == owner.id)
        .where(
            owner.revision_id == revision,
            cash.revision_id == revision,
            cash.forecast_year.in_([1, 5]),
        )
        .order_by(owner.scenario, cash.forecast_year)
    ):
        drivers.append(
            dict(
                case=case.scenario,
                year=c.forecast_year,
                revenue_growth=c.revenue_growth,
                owner_cash_flow_margin=c.owner_cash_flow_margin,
                required_return=case.required_return,
                terminal_growth=case.terminal_growth,
            )
        )
    ri = m.ResidualIncomeScenarioAssumptions
    for r in db.scalars(select(ri).where(ri.revision_id == revision).order_by(ri.scenario)):
        drivers.append(
            dict(
                case=r.scenario,
                starting_roe=r.starting_roe,
                mature_roe=r.mature_roe,
                cost_of_equity=r.cost_of_equity,
                terminal_growth=r.terminal_growth,
            )
        )
    result["selected_assumptions"] = drivers
    return result


def evidence(db: Session, company: UUID, stream: str, context: str) -> str:
    """Resolve the listing on the server and keep the original and current model separate."""
    model: m.FinancialModel | None = None
    prior: m.FinancialModelRevision | None = None
    if stream.startswith("model-brief:"):
        try:
            _, mid, rid = stream.split(":")
            model = db.get(m.FinancialModel, UUID(mid))
            prior = db.get(m.FinancialModelRevision, UUID(rid))
        except ValueError:
            return ""
        if not model or model.company_id != company or not prior or prior.model_id != model.id:
            return ""
        listing = model.valuation_listing_id
    elif context.startswith("Listing: "):
        try:
            listing = UUID(context.splitlines()[0].removeprefix("Listing: "))
        except ValueError:
            return ""
    else:
        return ""
    packet = collect(db, company, listing)
    current = next((entry for entry in packet.models if model and entry.id == model.id), None)
    if not model and len(packet.models) == 1:
        current = packet.models[0]
    facts: dict[str, object] = {"ticker": packet.ticker, "known_at": packet.known_at}
    if current:
        facts["accepted_model"] = {
            **current.model_dump(mode="json"),
            "rationale": current.rationale[:2400],
            **valuation(db, current.revision),
        }
        if prior and prior.id != current.revision:
            facts["previous_paper_model"] = {
                "number": prior.revision_number,
                **valuation(db, prior.id),
            }
    rows: list[dict[str, object]] = []
    facts["series"] = rows
    # Give each source family a turn within the context budget. Large segment
    # catalogs must not crowd out estimates or the model under discussion.
    groups: dict[str, list[Series]] = {}
    for entry in packet.series:
        groups.setdefault(entry.key.split(":")[0], []).append(entry)
    budget = 15000 - len(json.dumps(facts, default=str))
    for batch in zip_longest(*groups.values()):
        for series in batch:
            if not series:
                continue
            points = series.points[:3] if series.key.startswith("model:") else series.points[-3:]
            row: dict[str, object] = {
                "key": series.key,
                "label": series.label,
                "unit": series.unit,
                "sample": [point.model_dump(mode="json") for point in points],
            }
            cost = len(json.dumps(row)) + 2
            if cost <= budget:
                budget -= cost
                rows.append(row)
        if budget < 100:
            break
    return json.dumps(facts, default=str)
