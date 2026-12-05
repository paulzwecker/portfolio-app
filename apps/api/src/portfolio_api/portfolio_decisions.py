"""Read-only decision queue for the operating companies in an accepted portfolio."""

from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session, aliased

from portfolio_api.company_observations import (
    CompanyMetricDefinition,
    CompanyMetricObservation,
    FinancialModelDriverProjection,
)
from portfolio_api.current_model_calculation import (
    NativeCurrentCalculation,
    current_native_model_results,
)
from portfolio_api.domain import queries
from portfolio_api.domain import schemas as s
from portfolio_api.domain.models import (
    DcfScenario,
    FinancialModel,
    SourceDocument,
    SourceScenarioAssumptions,
)
from portfolio_api.earnings_inbox import earnings_inbox
from portfolio_api.source_scenario import SourceScenarioInput


class DecisionReason(s.Contract):
    priority: int
    title: str
    evidence: str
    date: date | None


class DecisionScenarioMetrics(s.Contract):
    scenario: DcfScenario
    probability: Decimal
    year_one_revenue_growth: Decimal | None
    terminal_growth: Decimal | None


class DecisionModelMetrics(s.Contract):
    fair_value_upside: Decimal | None
    enterprise_irr: Decimal | None
    equity_irr: Decimal | None
    scenarios: list[DecisionScenarioMetrics]


class DecisionModel(s.Contract):
    id: UUID
    revision_id: UUID
    name: str
    listing: str
    listing_id: UUID | None = None
    model_type: str | None = None
    currency: str
    price: Decimal | None
    price_date: datetime | None
    price_status: str
    fair_value: Decimal
    return_label: str
    modeled_return: Decimal | None
    hurdle_met: bool | None
    review_date: date | None
    metrics: DecisionModelMetrics | None = None


class HoldingDecision(s.Contract):
    company_id: UUID
    name: str
    actual_weight: Decimal | None
    target_weight: Decimal | None
    gap: Decimal | None
    reasons: list[DecisionReason]
    models: list[DecisionModel]
    positions: list[s.HoldingContext]


def decision_model_metrics(result: NativeCurrentCalculation) -> DecisionModelMetrics:
    inputs, output = result.revision_inputs, result.outputs
    probabilities = (output.bear_probability, output.base_probability, output.bull_probability)
    growth: dict[DcfScenario, tuple[Decimal | None, Decimal | None]] = {}
    if isinstance(inputs, (s.DcfCalculationInput, s.OwnerCashFlowInput, s.ResidualIncomeInput)):
        for scenario in inputs.scenarios:
            year_one = (
                next(year.revenue_growth for year in scenario.years if year.forecast_year == 1)
                if isinstance(scenario, (s.DcfScenarioInput, s.OwnerCashFlowScenarioInput))
                else None
            )
            growth[scenario.scenario] = (year_one, scenario.terminal_growth)
    elif isinstance(inputs, SourceScenarioInput):
        # A sum-of-parts or a reviewed output has no single company-wide assumption here.
        coordinates = {
            "P-AMD": (("E16", "B205"), ("J16", "C205"), ("O16", "D205")),
            "P-MELI": (("B332", "B205"), ("B362", "C205"), ("B392", "D205")),
            "W-TSM": (("B32", "C91"), ("B33", "D91"), ("B34", "E91")),
        }.get(inputs.profile, ())
        growth = {
            case: (inputs.cells.get(year_one_cell), inputs.cells.get(terminal_cell))
            for case, (year_one_cell, terminal_cell) in zip(DcfScenario, coordinates, strict=False)
        }
    return DecisionModelMetrics(
        fair_value_upside=output.weighted_upside,
        enterprise_irr=(
            output.expected_cash_flow_irr
            if output.return_methodology.perspective == "ENTERPRISE"
            else None
        ),
        equity_irr=(
            output.expected_cash_flow_irr
            if output.return_methodology.perspective == "EQUITY"
            else None
        ),
        scenarios=[
            DecisionScenarioMetrics(
                scenario=case,
                probability=probability,
                year_one_revenue_growth=growth.get(case, (None, None))[0],
                terminal_growth=growth.get(case, (None, None))[1],
            )
            for case, probability in zip(DcfScenario, probabilities, strict=True)
        ],
    )


def kpi_reasons(session: Session, held: dict[UUID, set[UUID]]) -> dict[UUID, list[DecisionReason]]:
    """Flag a verified exact observation outside the accepted Bear/Bull range."""
    driver, actual = FinancialModelDriverProjection, CompanyMetricObservation
    replacement = aliased(actual)
    matches = session.execute(
        select(driver, actual, FinancialModel, CompanyMetricDefinition.display_name)
        .join(FinancialModel, FinancialModel.current_revision_id == driver.revision_id)
        .join(
            actual,
            (actual.company_id == FinancialModel.company_id)
            & (actual.metric_definition_id == driver.metric_definition_id)
            & (actual.period_type == driver.period_type)
            & (actual.period_start == driver.period_start)
            & (actual.period_end == driver.period_end)
            & (actual.unit == driver.unit)
            & actual.currency.is_not_distinct_from(driver.currency)
            & (actual.basis == driver.basis),
        )
        .join(CompanyMetricDefinition, CompanyMetricDefinition.id == driver.metric_definition_id)
        .where(
            FinancialModel.company_id.in_(held),
            driver.scenario.in_(("BEAR", "BULL")),
            driver.value_qualifier == "EQ",
            actual.value_qualifier == "EQ",
            actual.quality_status.in_(("VERIFIED", "RESTATED")),
            actual.reported_at > driver.recorded_at,
            ~select(replacement.id)
            .where(replacement.supersedes_observation_id == actual.id)
            .exists(),
        )
        .order_by(actual.period_end.desc(), actual.id, driver.model_id)
    )
    ranges: dict[tuple[UUID, UUID], dict[str, Decimal]] = {}
    reasons: dict[UUID, list[DecisionReason]] = {}
    for d, a, m, label in matches:
        if d.scope_json != a.scope_json or m.valuation_listing_id not in held[m.company_id]:
            continue
        bounds = ranges.setdefault((a.id, m.id), {})
        bounds[d.scenario] = d.value * d.scale
        if len(bounds) == 2 and not min(bounds.values()) <= a.value * a.scale <= max(
            bounds.values()
        ):
            reasons.setdefault(m.company_id, []).append(
                DecisionReason(
                    priority=1,
                    title=f"{label} outside {m.model_name} scenario range",
                    evidence=a.source_reference,
                    date=a.period_end,
                )
            )
    return reasons


def portfolio_decisions(session: Session, portfolio_id: UUID) -> list[HoldingDecision]:
    now = datetime.now(UTC)
    overview = queries.overview(session, portfolio_id, as_of=now)
    held = {
        row.company.id: {
            p.listing_id for p in row.positions if p.quantity is not None and p.quantity > 0
        }
        for row in overview.companies
    }
    held = {key: listings for key, listings in held.items() if listings}
    reasons = kpi_reasons(session, held)
    assessed: set[tuple[UUID, str]] = set()
    for event in earnings_inbox(session, portfolio_id).rows:
        if (
            not event.company_id
            or event.listing_id not in held.get(event.company_id, set())
            or not event.url
        ):
            continue
        if event.outcome != "Awaiting assessment":
            assessed.add((event.company_id, event.url))
        if event.outcome in ("PENDING", "READY", "CONFLICT", "INVALID"):
            title, rank = "Earnings model proposal · " + event.outcome.lower(), 0
        elif event.outcome == "Awaiting assessment":
            title, rank = "Awaiting assessment · " + event.title, 2
        else:
            continue
        reasons.setdefault(event.company_id, []).append(
            DecisionReason(priority=rank, title=title, evidence=event.url, date=event.published_at)
        )
    interim = session.scalars(
        select(SourceDocument).where(
            SourceDocument.company_id.in_(held),
            SourceDocument.document_type.in_(("6-K", "8-K")),
            SourceDocument.data_quality == "PASS",
            SourceDocument.is_amendment.is_(False),
        )
    )
    interim_by_company: dict[UUID, list[SourceDocument]] = {}
    for doc in interim:
        interim_by_company.setdefault(doc.company_id, []).append(doc)
    rows = []
    for company in overview.companies:
        cid = company.company.id
        if cid not in held:
            continue
        models = []
        revision_dates: list[date] = []
        for result in current_native_model_results(session, cid, as_of=now.date(), known_at=now):
            calc = result.read
            quote, output = calc.market_price, calc.outputs
            if quote.listing_id not in held[cid]:
                continue
            revision_dates.append(calc.effective_at.date())
            method = output.return_methodology
            rate = output.expected_cash_flow_irr
            reviewed = None
            label = f"{method.perspective.title()} IRR"
            eligible = (
                rate is not None
                and output.price_status == "FRESH"
                and method.code in ("OWNER_CASH_FLOW_EQUITY_IRR", "RESIDUAL_INCOME_EQUITY_IRR")
            )
            if method.code == "REVIEWED_EQUITY_RETURN":
                label = "Reviewed equity return"
                record = session.get(SourceScenarioAssumptions, calc.revision_id)
                if record and record.inputs.get("profile") == "P-MORN":
                    cells = record.inputs.get("cells")
                    if isinstance(cells, dict) and "AA212" in cells:
                        rate = Decimal(str(cells["AA212"]))
                        reviewed = date(2026, 9, 2)
            models.append(
                DecisionModel(
                    id=calc.model_id,
                    revision_id=calc.revision_id,
                    name=calc.model_name,
                    listing=f"{quote.venue}:{quote.ticker}",
                    listing_id=quote.listing_id,
                    model_type=calc.model_type,
                    currency=output.model_currency,
                    price=output.current_price,
                    price_date=output.price_effective_at,
                    price_status=output.price_status,
                    fair_value=output.weighted_fv,
                    return_label=label,
                    modeled_return=rate,
                    hurdle_met=rate >= Decimal(".15") if eligible and rate is not None else None,
                    review_date=reviewed,
                    metrics=decision_model_metrics(result),
                )
            )
        for doc in interim_by_company.get(cid, []):
            filed = doc.published_at or doc.filed_at
            if (
                filed
                and revision_dates
                and max(revision_dates) < filed <= now.date()
                and (cid, doc.canonical_url) not in assessed
            ):
                reasons.setdefault(cid, []).append(
                    DecisionReason(
                        priority=2,
                        title=f"New {doc.document_type} · {doc.title}",
                        evidence=doc.canonical_url,
                        date=filed,
                    )
                )
        signals = sorted(
            reasons.get(cid, []),
            key=lambda r: (r.priority, -(r.date or date.min).toordinal(), r.title, r.evidence),
        )
        rows.append(
            HoldingDecision(
                company_id=cid,
                name=company.company.name,
                actual_weight=company.current_weight,
                target_weight=company.target_weight,
                gap=company.allocation_gap,
                reasons=list({(r.title, r.evidence): r for r in signals}.values()),
                models=models,
                positions=[p for p in company.positions if p.listing_id in held[cid]],
            )
        )
    return sorted(
        rows,
        key=lambda r: (
            r.reasons[0].priority if r.reasons else 3,
            -(r.reasons[0].date or date.min).toordinal() if r.reasons else 0,
            r.name.casefold(),
        ),
    )
