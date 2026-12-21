"""Publish only accepted inputs and explicitly shared revisions for the selected listing."""

from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from portfolio_api import model_narrative
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.visitor_publication import label, prose

type Publication = frozenset[UUID]


def approved_texts(value: str | None) -> Publication:
    if not value:
        return frozenset()
    try:
        return frozenset(UUID(item.strip()) for item in value.split(","))
    except ValueError:
        return frozenset()


class VisitorPaper(s.Contract):
    kind: Literal["Company paper", "Model paper", "Model reasoning"]
    published: date
    method: str | None
    markdown: str


class VisitorInput(s.Contract):
    scenario: str
    year: int
    label: str
    unit: str
    value: s.FixedDecimal


class VisitorScenario(s.Contract):
    name: m.DcfScenario
    probability: s.FixedDecimal
    fair_value: s.FixedDecimal
    reasoning: str


class VisitorCondition(s.Contract):
    scenario: str
    year: int
    label: str
    unit: str
    original: s.FixedDecimal | None
    current: s.FixedDecimal | None
    status: Literal["UNCHANGED", "CHANGED", "UNAVAILABLE"]


class VisitorModel(s.Contract):
    method: str
    currency: str
    as_of: date
    effective: date
    status: str
    reasoning: str
    scenarios: list[VisitorScenario]
    fair_value: s.FixedDecimal | None
    irr: s.FixedDecimal | None
    return_basis: str | None
    reference_date: date | None
    reference_status: str | None
    assumptions: list[VisitorInput]
    conditions: list[VisitorCondition]


METHODS = {
    "UFCF_DCF_10Y_FADE": "Enterprise DCF",
    "OWNER_CASH_FLOW_10Y": "Owner cash flow",
    "RESIDUAL_INCOME_10Y_FADE": "Residual income",
    "SOURCE_SCENARIO_V1": "Source scenarios",
}


# Values follow the accepted output's versioned definition, including imported
# scenarios. A model family alone does not determine the claimholder perspective.
_RETURN_METHODS = {
    ("UFCF_ENTERPRISE_IRR", 1, "ENTERPRISE"): "Enterprise UFCF",
    ("UFCF_ENTERPRISE_HMODEL_IRR", 1, "ENTERPRISE"): "Enterprise UFCF · H-model",
    ("OWNER_CASH_FLOW_EQUITY_IRR", 1, "EQUITY"): "Equity · Owner cash flow",
    ("REVIEWED_EQUITY_RETURN", 1, "EQUITY"): "Equity · Reviewed return",
    ("RESIDUAL_INCOME_EQUITY_IRR", 1, "EQUITY"): "Equity · Residual income",
}


def _inputs(db: Session, model: m.FinancialModel, revision: UUID) -> list[VisitorInput]:
    base: list[VisitorInput] = []

    def add(name: str, unit: str, value: Decimal) -> None:
        base.append(VisitorInput(scenario="BASELINE", year=0, label=name, unit=unit, value=value))

    currency = model.model_currency + " billion"
    if model.model_type == "UFCF_DCF_10Y_FADE":
        dcf = db.scalar(
            select(m.DcfModelAssumptions).where(m.DcfModelAssumptions.revision_id == revision)
        )
        if dcf:
            add("Revenue", currency, dcf.base_revenue)
            add("EBIT margin", "ratio", dcf.base_ebit_margin)
            add("Tax rate", "ratio", dcf.base_tax_rate)
            add("D&A / revenue", "ratio", dcf.base_da_to_revenue)
            add("Capex / revenue", "ratio", dcf.base_capex_to_revenue)
            add("Working capital / revenue", "ratio", dcf.base_nwc_to_revenue)
            add("Net cash / debt", currency, dcf.net_cash_debt)
            add("Diluted shares", "billion shares", dcf.diluted_shares)
    elif model.model_type == "OWNER_CASH_FLOW_10Y":
        oc = db.scalar(
            select(m.OwnerCashFlowAssumptions).where(
                m.OwnerCashFlowAssumptions.revision_id == revision
            )
        )
        if oc:
            add("Revenue", currency, oc.base_revenue)
            add("Net cash", currency, oc.net_cash)
            add("Diluted shares", "billion shares", oc.diluted_shares)
    elif model.model_type == "RESIDUAL_INCOME_10Y_FADE":
        ri = db.scalar(
            select(m.ResidualIncomeAssumptions).where(
                m.ResidualIncomeAssumptions.revision_id == revision
            )
        )
        if ri:
            add("Book value per share", model.model_currency, ri.current_book_value_per_share)
            add("Payout ratio", "ratio", ri.payout_ratio)
    return base


def _case_text(
    db: Session, revision: m.FinancialModelRevision, approved: Publication, keys: dict[str, str]
) -> dict[str, str]:
    if revision.id not in approved:
        return {}
    for method, table in (
        ("UFCF_DCF_10Y_FADE", m.DcfScenarioAssumptions),
        ("OWNER_CASH_FLOW_10Y", m.OwnerCashFlowScenarioAssumptions),
        ("RESIDUAL_INCOME_10Y_FADE", m.ResidualIncomeScenarioAssumptions),
    ):
        if revision.model_type == method:
            return {
                case: prose(reason, keys)
                for case, reason in db.execute(
                    select(table.scenario, table.rationale).where(table.revision_id == revision.id)
                )
            }
    return {}


def project_model(
    db: Session,
    model: m.FinancialModel,
    rev: m.FinancialModelRevision,
    out: m.FinancialModelOutput | None,
    approved: Publication,
    keys: dict[str, str],
) -> VisitorModel:
    narrative = model_narrative.read_narrative(db, model.id)
    assumptions = _inputs(db, model, rev.id)
    assumptions.extend(
        VisitorInput(
            scenario=i.scenario,
            year=i.forecast_year,
            label=label(i.label),
            unit=label(i.unit),
            value=i.value,
        )
        for i in narrative.assumptions
    )
    conditions = [
        VisitorCondition(
            scenario=c.scenario,
            year=c.forecast_year,
            label=label(c.label),
            unit=label(c.unit, "—"),
            original=c.bound_value,
            current=c.current_value,
            status=c.numeric_status,
        )
        for c in narrative.conditions
        if c.thesis_revision_id in approved
    ]
    cases = []
    if out and out.model_currency == model.model_currency:
        reasons = _case_text(db, rev, approved, keys)
        for case, weight, value in [
            (m.DcfScenario.BEAR, out.bear_probability, out.bear_fv),
            (m.DcfScenario.BASE, out.base_probability, out.base_fv),
            (m.DcfScenario.BULL, out.bull_probability, out.bull_fv),
        ]:
            cases.append(
                VisitorScenario(
                    name=case, probability=weight, fair_value=value, reasoning=reasons.get(case, "")
                )
            )
    else:
        out = None
    basis = None
    if out:
        method = out.return_methodology
        basis = _RETURN_METHODS.get((method.code, method.version, method.perspective))
    return VisitorModel(
        method=METHODS[model.model_type],
        currency=model.model_currency,
        as_of=rev.recorded_at.date(),
        effective=rev.effective_at.date(),
        status=out.status if out else "UNAVAILABLE",
        reasoning=prose(rev.rationale, keys) if rev.id in approved else "",
        scenarios=cases,
        fair_value=out.weighted_fv if out else None,
        irr=out.expected_cash_flow_irr if out and basis and out.price_status == "FRESH" else None,
        return_basis=basis,
        reference_date=out.price_effective_at.date() if out and out.price_effective_at else None,
        reference_status=out.price_status if out else None,
        assumptions=assumptions,
        conditions=conditions,
    )


def current_models(
    db: Session, company: UUID, listing: UUID, approved: Publication, keys: dict[str, str]
) -> tuple[list[VisitorModel], dict[str, tuple[str, str]]]:
    f, r, o = m.FinancialModel, m.FinancialModelRevision, m.FinancialModelOutput
    now = datetime.now(UTC)
    rows = db.execute(
        select(f, r, o)
        .join(
            r,
            (r.id == f.current_revision_id) & (r.model_id == f.id) & (r.model_type == f.model_type),
        )
        .outerjoin(o, o.revision_id == r.id)
        .where(
            f.company_id == company,
            f.valuation_listing_id == listing,
            f.model_type.in_(METHODS.keys()),
            r.recorded_at <= now,
            r.effective_at <= now,
        )
        .order_by(f.model_type)
    ).all()
    return (
        [project_model(db, model, rev, out, approved, keys) for model, rev, out in rows],
        {str(model.id): (str(rev.id), METHODS[model.model_type]) for model, rev, _ in rows},
    )


def latest_papers(
    db: Session, approved: Publication, company: UUID | None = None
) -> list[m.InvestmentThesisRevision]:
    if not approved:
        return []
    t = m.InvestmentThesisRevision

    stmt = select(t.company_id, t.stream_key, func.max(t.revision_number).label("number"))
    if company:
        stmt = stmt.where(t.company_id == company)
    # Decide what is current BEFORE checking approval or status. A withdrawal or
    # a new unpublished version cannot resurrect an older public document.
    latest = stmt.group_by(t.company_id, t.stream_key).subquery()
    now = datetime.now(UTC)
    return list(
        db.scalars(
            select(t)
            .join(
                latest,
                (latest.c.company_id == t.company_id)
                & (latest.c.stream_key == t.stream_key)
                & (latest.c.number == t.revision_number),
            )
            .where(
                t.id.in_(approved),
                t.status == "PUBLISHED",
                t.observed_at <= now,
                t.recorded_at <= now,
            )
            .order_by(t.recorded_at.desc(), t.stream_key)
        )
    )


def papers(
    db: Session,
    company: UUID,
    security: UUID | None,
    models: dict[str, tuple[str, str]],
    approved: Publication,
    keys: dict[str, str],
) -> list[VisitorPaper]:
    result = []
    c = m.InvestmentThesisClaim
    for p in latest_papers(db, approved, company):
        if p.security_id is not None and p.security_id != security:
            continue
        method = None
        kind: Literal["Company paper", "Model reasoning", "Model paper"] = "Company paper"
        if p.stream_key.startswith(model_narrative.REVIEWED_PREFIXES):
            parts = p.stream_key.split(":")
            if len(parts) != 3 or parts[1] not in models:
                continue
            current, method = models[parts[1]]
            if parts[0] == "model-brief":
                if current != parts[2]:
                    continue
                kind = "Model paper"
            else:
                kind = "Model reasoning"
        main = prose(p.thesis_statement, keys)
        chunks = [main if main.startswith("# ") else "# Investment thesis\n\n" + main]
        if p.rationale:
            chunks.extend(["## Rationale", prose(p.rationale, keys)])
        if p.uncertainty:
            chunks.extend(["## Thesis breakers", prose(p.uncertainty, keys)])
        for claim in db.scalars(
            select(c).where(c.revision_id == p.id).order_by(c.claim_type, c.claim_key)
        ):
            chunks.extend(
                [
                    "## " + claim.claim_type.replace("_", " ").capitalize(),
                    "**" + claim.status.replace("_", " ").capitalize() + "**",
                    prose(claim.statement, keys),
                ]
            )
            if claim.uncertainty:
                chunks.extend(["### Uncertainty", prose(claim.uncertainty, keys)])
        result.append(
            VisitorPaper(
                kind=kind,
                method=method,
                published=p.recorded_at.date(),
                markdown="\n\n".join(chunks),
            )
        )
    return result
