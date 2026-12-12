"""Current listing coverage. Observation dates are not provider health checks."""

from datetime import date, datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from sqlalchemy.sql.selectable import SelectBase

from portfolio_api.company_observations import CompanyGuidanceObservation as Guidance
from portfolio_api.company_observations import CompanyMetricObservation as Metric
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s


class CoveragePoint(s.Contract):
    source: str
    as_of: date
    recorded_at: datetime


class ListingCoverage(s.Contract):
    listing_id: UUID
    company_id: UUID | None
    sec_mapped: bool
    last_booking: date | None
    daily_close: CoveragePoint | None
    financials: CoveragePoint | None
    kpis: CoveragePoint | None
    guidance: CoveragePoint | None
    consensus: CoveragePoint | None
    research: CoveragePoint | None
    models: list[CoveragePoint]


class OperationsCoverage(s.Contract):
    portfolio_id: UUID
    snapshot_id: UUID | None
    export_through: date | None
    rows: list[ListingCoverage]


def operations_coverage(db: Session, overview: s.PortfolioOverview) -> OperationsCoverage:
    snapshot = overview.snapshot
    portfolio_id = overview.portfolio.id
    owners = {p.listing_id: c.company.id for c in overview.companies for p in c.positions}
    listings = (
        [*owners, *(p.listing_id for p in overview.standalone_positions)]
        if overview.applied_transaction_count
        else [p.listing_id for p in snapshot.positions]
        if snapshot
        else []
    )
    companies = {owners[key] for key in listings if key in owners}
    export = db.scalar(
        select(m.PortfolioActivityExport)
        .where(m.PortfolioActivityExport.portfolio_id == portfolio_id)
        .order_by(m.PortfolioActivityExport.revision.desc())
        .limit(1)
    )
    activity = m.PortfolioExportActivity
    bookings = (
        dict(
            db.execute(
                select(activity.listing_id, func.max(activity.booking_date))
                .where(activity.export_id == export.id)
                .group_by(activity.listing_id)
            )
            .tuples()
            .all()
        )
        if export
        else {}
    )
    ids = m.CompanyProviderIdentifier
    mapped = set(
        db.scalars(
            select(ids.company_id).where(
                ids.company_id.in_(companies), ids.identifier_type == "SEC_CIK"
            )
        )
    )

    def latest(query: SelectBase, *, by_listing: bool = False) -> dict[UUID | None, CoveragePoint]:
        # Only the newest unsuperseded point per issuer or listing crosses the DB boundary.
        # Rank after removing replacements, including withdrawals.
        facts = query.subquery()
        key = facts.c.listing_id if by_listing else facts.c.company_id
        rank = (
            func.row_number()
            .over(
                partition_by=key,
                order_by=(facts.c.as_of.desc(), facts.c.recorded_at.desc(), facts.c.source),
            )
            .label("rank")
        )
        ranked = (
            select(facts, key.label("subject_id"), rank)
            .where(key.in_(listings if by_listing else companies))
            .subquery()
        )
        return {
            row.subject_id: CoveragePoint(
                source=row.source,
                as_of=row.as_of.date() if isinstance(row.as_of, datetime) else row.as_of,
                recorded_at=row.recorded_at,
            )
            for row in db.execute(select(ranked).where(ranked.c.rank == 1))
        }

    price = m.PriceObservation
    closes = latest(
        select(
            price.listing_id,
            price.provider.label("source"),
            price.market_date.label("as_of"),
            price.recorded_at,
        ).where(
            price.price_kind == "DAILY_CLOSE",
            price.data_quality.in_(("PASS", "PASS_VERIFIED_FALLBACK")),
            price.market_date <= func.now(),
            price.recorded_at <= func.now(),
            (price.observed_at.is_(None)) | (price.observed_at <= func.now()),
            (price.provider_close > 0) | (price.split_adjusted_close > 0),
            price.id.not_in(
                select(price.supersedes_observation_id).where(
                    price.supersedes_observation_id.is_not(None)
                )
            ),
        ),
        by_listing=True,
    )
    f = m.ReportedFundamentalObservation
    e = m.ConsensusEstimateObservation
    r = m.ResearchRevision
    financials = latest(
        select(
            f.company_id, f.provider_id.label("source"), f.period_end.label("as_of"), f.recorded_at
        ).where(
            f.data_quality == "PASS",
            f.id.not_in(
                select(f.supersedes_observation_id).where(f.supersedes_observation_id.is_not(None))
            ),
        )
    )
    kpis = latest(
        select(
            Metric.company_id,
            Metric.source_type.label("source"),
            Metric.period_end.label("as_of"),
            Metric.recorded_at,
        ).where(
            Metric.quality_status.in_(("VERIFIED", "RESTATED")),
            Metric.id.not_in(
                select(Metric.supersedes_observation_id).where(
                    Metric.supersedes_observation_id.is_not(None)
                )
            ),
        )
    )
    guidance = latest(
        select(
            Guidance.company_id,
            Guidance.source_type.label("source"),
            Guidance.issued_at.label("as_of"),
            Guidance.recorded_at,
        ).where(
            Guidance.status == "ACTIVE",
            Guidance.issued_at.is_not(None),
            Guidance.id.not_in(
                select(Guidance.supersedes_guidance_id).where(
                    Guidance.supersedes_guidance_id.is_not(None)
                )
            ),
        )
    )
    consensus = latest(
        select(
            e.company_id,
            e.provider_id.label("source"),
            e.snapshot_date.label("as_of"),
            e.recorded_at,
        ).where(
            e.data_quality == "PASS",
            e.id.not_in(
                select(e.supersedes_observation_id).where(e.supersedes_observation_id.is_not(None))
            ),
        )
    )
    research = latest(
        select(
            r.company_id, r.source_id.label("source"), r.observed_at.label("as_of"), r.recorded_at
        ).where(
            r.status == "PUBLISHED",
            r.id.not_in(
                select(r.supersedes_revision_id).where(r.supersedes_revision_id.is_not(None))
            ),
        )
    )
    model = m.FinancialModel
    revision = m.FinancialModelRevision
    models: dict[UUID, list[CoveragePoint]] = {}
    for listing, rev in db.execute(
        select(model.valuation_listing_id, revision)
        .join(revision, revision.id == model.current_revision_id)
        .where(model.valuation_listing_id.in_(listings))
        .order_by(revision.recorded_at.desc(), revision.id)
    ):
        models.setdefault(listing, []).append(
            CoveragePoint(
                source=f"{rev.model_type} · r{rev.revision_number}",
                as_of=rev.effective_at.date(),
                recorded_at=rev.recorded_at,
            )
        )
    return OperationsCoverage(
        portfolio_id=portfolio_id,
        snapshot_id=snapshot.id if snapshot else None,
        export_through=export.through if export else None,
        rows=[
            ListingCoverage(
                listing_id=key,
                company_id=owner,
                sec_mapped=owner in mapped,
                last_booking=bookings.get(key),
                daily_close=closes.get(key),
                financials=financials.get(owner),
                kpis=kpis.get(owner),
                guidance=guidance.get(owner),
                consensus=consensus.get(owner),
                research=research.get(owner),
                models=models.get(key, []),
            )
            for key in listings
            for owner in [owners.get(key)]
        ],
    )
