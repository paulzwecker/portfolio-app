"""Anonymous, fixed GET projections. No private workspace responses pass through here."""

import re
from datetime import UTC, date, datetime
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from portfolio_api import paper_data
from portfolio_api.domain import models as m
from portfolio_api.domain import queries
from portfolio_api.domain import schemas as s
from portfolio_api.domain.routes import LedgerDb
from portfolio_api.visitor import VISITOR_PATH
from portfolio_api.visitor_models import (
    METHODS,
    Publication,
    VisitorModel,
    VisitorPaper,
    approved_texts,
    current_models,
    latest_papers,
    papers,
)
from portfolio_api.visitor_publication import (
    VisitorSeries,
    filing_link,
    label,
    public_key,
    publish_series,
    series_key,
)
from portfolio_api.visitor_tabs import read_projection

research = APIRouter(prefix=VISITOR_PATH)
_RESEARCH = re.compile(
    re.escape(VISITOR_PATH)
    + r"/(?:directory|comparison|companies/[a-f0-9]{20}/(?:[a-f0-9]{20}|none))"
)


def is_research_path(path: str) -> bool:
    return _RESEARCH.fullmatch(path) is not None


class VisitorListing(s.Contract):
    key: str
    ticker: str
    venue: str
    currency: str | None
    security: str
    model_date: date | None
    paper_date: date | None


class VisitorIssuer(s.Contract):
    key: str
    name: str
    currency: str | None
    lifecycle: m.Lifecycle | None
    listings: list[VisitorListing]
    paper_date: date | None
    filing_date: date | None


class VisitorDirectory(s.Contract):
    issuers: list[VisitorIssuer]


class VisitorScore(s.Contract):
    name: m.ScoreDimension
    score: s.FixedDecimal
    maximum: s.FixedDecimal
    direction: m.ScoreDirectionality
    effective: date


class VisitorRating(s.Contract):
    issuer: str
    scores: list[VisitorScore]


class VisitorClose(s.Contract):
    listing: str
    day: date
    currency: str
    close: s.FixedDecimal
    return_3m: s.FixedDecimal | None


class VisitorComparison(s.Contract):
    ratings: list[VisitorRating]
    quotes: list[VisitorClose]


def _published_scores(items: list[s.ScoreCurrentRead]) -> list[VisitorScore]:
    return [
        VisitorScore(
            name=item.definition.dimension,
            score=item.assessment.score,
            maximum=item.definition.maximum_score,
            direction=item.definition.directionality,
            effective=item.assessment.effective_at.date(),
        )
        for item in items
        if item.assessment
        and item.assessment.status == "ASSESSED"
        and item.assessment.score is not None
    ]


def _comparison(db: Session) -> VisitorComparison:
    """Batch the company-page fields used by the shared list views."""
    now = datetime.now(UTC)
    ratings = [
        VisitorRating(issuer=public_key(row.company.id), scores=scores)
        for row in queries.universe_score_summary(db)
        if not row.company.is_demo and (scores := _published_scores(row.scores))
    ]
    # Use the same qualified daily prices, cutoffs and ordering as listing_market_data.
    # No account, positions, price paid, account returns or research prose are queried.
    price, regime, batch = m.PriceObservation, m.PriceRegimeSnapshot, m.MarketDataBatch
    listing, sec, issuer = m.Listing, m.Security, m.Company
    end, cutoff = queries._market_cutoffs(now.date(), now)
    assert end is not None
    ranked = (
        select(
            price.listing_id,
            price.market_date,
            price.currency,
            price.split_adjusted_close,
            func.row_number()
            .over(
                partition_by=price.listing_id,
                order_by=(price.market_date.desc(), *queries._price_ordering()),
            )
            .label("position"),
        )
        .where(
            price.market_date <= end,
            price.recorded_at <= cutoff,
            or_(price.observed_at.is_(None), price.observed_at <= cutoff),
            price.price_kind == "DAILY_CLOSE",
            price.split_adjusted_close.is_not(None),
            price.data_quality.in_(("PASS", "PASS_VERIFIED_FALLBACK")),
        )
        .subquery()
    )
    movement = (
        select(regime.return_3m)
        .join(batch, batch.id == regime.batch_id)
        .where(
            regime.listing_id == listing.id,
            regime.as_of <= end,
            batch.recorded_at <= cutoff,
            regime.data_quality == "PASS",
        )
        .order_by(regime.as_of.desc(), batch.recorded_at.desc())
        .limit(1)
        .scalar_subquery()
    )
    rows = db.execute(
        select(
            listing.id,
            ranked.c.market_date,
            ranked.c.currency,
            ranked.c.split_adjusted_close,
            movement.label("return_3m"),
        )
        .join(ranked, ranked.c.listing_id == listing.id)
        .join(sec, sec.id == listing.security_id)
        .join(issuer, issuer.id == sec.company_id)
        .where(
            ranked.c.position == 1,
            ranked.c.currency == listing.currency,
            issuer.is_demo.is_(False),
            sec.is_demo.is_(False),
            listing.is_demo.is_(False),
        )
        .order_by(listing.id)
    )
    return VisitorComparison(
        ratings=ratings,
        quotes=[
            VisitorClose(
                listing=public_key(row.id),
                day=row.market_date.date(),
                currency=row.currency,
                close=row.split_adjusted_close,
                return_3m=row.return_3m,
            )
            for row in rows
        ],
    )


@research.get("/comparison")
def visitor_comparison(request: Request, response: Response, db: LedgerDb) -> VisitorComparison:
    return read_projection(request, response, lambda target: _comparison(db))


class VisitorFiling(s.Contract):
    kind: m.SourceDocumentType
    published: date
    period: date | None
    url: str | None


class VisitorCompany(s.Contract):
    issuer: str
    listing: str
    as_of: date
    scores: list[VisitorScore]
    models: list[VisitorModel]
    papers: list[VisitorPaper]
    series: list[VisitorSeries]
    filings: list[VisitorFiling]


def _listing_rows(db: Session, company: UUID | None = None) -> list[tuple[m.Security, m.Listing]]:
    venue, sx = m.Listing, m.Security
    query = (
        select(sx, venue)
        .join(venue, venue.security_id == sx.id)
        .where(sx.is_demo.is_(False), venue.is_demo.is_(False), sx.company_id.is_not(None))
        .order_by(venue.ticker, venue.venue, venue.id)
    )
    if company:
        query = query.where(sx.company_id == company)
    return [(sec, listing) for sec, listing in db.execute(query)]


def _directory(db: Session, approved: Publication) -> VisitorDirectory:
    now = datetime.now(UTC)
    issuer, cur, event = m.Company, m.CurrentLifecycle, m.LifecycleEvent
    companies = db.execute(
        select(issuer, event.new_state)
        .outerjoin(cur, cur.company_id == issuer.id)
        .outerjoin(event, (event.id == cur.event_id) & (event.company_id == issuer.id))
        .where(issuer.is_demo.is_(False))
        .order_by(issuer.name, issuer.id)
    )
    entries = {
        company.id: VisitorIssuer(
            key=public_key(company.id),
            name=label(company.name),
            currency=company.reporting_currency,
            lifecycle=lifecycle,
            listings=[],
            paper_date=None,
            filing_date=None,
        )
        for company, lifecycle in companies
    }
    f, r = m.FinancialModel, m.FinancialModelRevision
    modeled: dict[tuple[UUID, UUID], date] = {}
    models: dict[str, tuple[UUID, UUID, str]] = {}
    for model, rev in db.execute(
        select(f, r)
        .join(
            r,
            (r.id == f.current_revision_id) & (r.model_id == f.id) & (r.model_type == f.model_type),
        )
        .where(r.effective_at <= now, r.recorded_at <= now, f.model_type.in_(METHODS.keys()))
        .order_by(r.recorded_at)
    ):
        modeled[model.company_id, model.valuation_listing_id] = rev.recorded_at.date()
        models[str(model.id)] = (model.company_id, model.valuation_listing_id, str(rev.id))

    dates: dict[tuple[UUID, UUID | None, UUID | None], date] = {}
    for doc in latest_papers(db, approved):
        linked: UUID | None = None
        if doc.stream_key.startswith(("model-brief:", "model-narrative:")):
            tokens = doc.stream_key.split(":")
            if len(tokens) != 3 or tokens[1] not in models:
                continue
            company_id, linked, revision = models[tokens[1]]
            if company_id != doc.company_id or tokens[0] == "model-brief" and tokens[2] != revision:
                continue
        dates.setdefault((doc.company_id, doc.security_id, linked), doc.recorded_at.date())

    for security, listing in _listing_rows(db):
        cid = security.company_id
        if not cid or cid not in entries:
            continue
        entry = entries[cid]
        published = max(
            (
                d
                for k in (
                    (cid, None, None),
                    (cid, security.id, None),
                    (cid, security.id, listing.id),
                )
                if (d := dates.get(k))
            ),
            default=None,
        )
        entry.listings.append(
            VisitorListing(
                key=public_key(listing.id),
                security=label(security.name),
                ticker=label(listing.ticker),
                venue=label(listing.venue),
                currency=listing.currency,
                model_date=modeled.get((cid, listing.id)),
                paper_date=published,
            )
        )
    for cid, entry in entries.items():
        entry.listings.sort(
            key=lambda venue: (
                venue.model_date is not None,
                venue.paper_date is not None,
                venue.model_date or date.min,
            ),
            reverse=True,
        )
        entry.paper_date = max(
            (venue.paper_date for venue in entry.listings if venue.paper_date),
            default=dates.get((cid, None, None)),
        )
    doc_table = m.SourceDocument
    published_at = func.coalesce(doc_table.published_at, doc_table.filed_at)
    for cid, last in db.execute(
        select(doc_table.company_id, func.max(published_at))
        .where(
            doc_table.data_quality == "PASS",
            published_at <= now.date(),
            doc_table.recorded_at <= now,
        )
        .group_by(doc_table.company_id)
    ):
        if cid in entries:
            entries[cid].filing_date = last
    return VisitorDirectory(issuers=list(entries.values()))


def _filings(
    db: Session, company: UUID, security: UUID | None, now: datetime
) -> list[VisitorFiling]:
    doc = m.SourceDocument
    day = func.coalesce(doc.published_at, doc.filed_at)
    records = db.execute(
        select(doc.document_type, day, doc.period_end, doc.canonical_url)
        .where(
            doc.company_id == company,
            (doc.security_id.is_(None)) | (doc.security_id == security),
            doc.data_quality == "PASS",
            doc.recorded_at <= now,
            day <= now.date(),
        )
        .order_by(day.desc(), doc.id)
        .limit(200)
    )
    return [
        VisitorFiling(kind=kind, published=published, period=period, url=filing_link(url))
        for kind, published, period, url in records
    ]


def _company(db: Session, issuer: str, listing: str, approved: Publication) -> VisitorCompany:
    now = datetime.now(UTC)
    company = next(
        (
            cid
            for cid in db.scalars(select(m.Company.id).where(m.Company.is_demo.is_(False)))
            if public_key(cid) == issuer
        ),
        None,
    )
    if not company:
        raise HTTPException(404, "Company unavailable.")
    exchanges = _listing_rows(db, company)
    selected = next((pair for pair in exchanges if public_key(pair[1].id) == listing), None)
    if selected is None and (exchanges or listing != "none"):
        raise HTTPException(404, "Listing unavailable.")
    security_id = None
    models: list[VisitorModel] = []
    model_index: dict[str, tuple[str, str]] = {}
    series: list[VisitorSeries] = []
    keys: dict[str, str] = {}
    if selected:
        security_id = selected[0].id
        instrument = selected[1]
        data = paper_data.collect(db, company, instrument.id)
        # Re-key the chart references and their data together. The original paper,
        # provider references, local URIs and model UUIDs stay on the server.
        keys = {row.key: series_key(row.key) for row in data.series}
        models, model_index = current_models(db, company, instrument.id, approved, keys)
        for row in data.series:
            if row.key.startswith(("fair:", "model:")):
                for accepted in data.models:
                    if accepted.name and str(accepted.id) in model_index:
                        row.label = row.label.replace(
                            accepted.name, model_index[str(accepted.id)][1]
                        )
        series = publish_series(data.series)
    scores = _published_scores(queries.current_scores(db, company))
    return VisitorCompany(
        issuer=issuer,
        listing=listing,
        as_of=now.date(),
        scores=scores,
        models=models,
        papers=papers(db, company, security_id, model_index, approved, keys),
        series=series,
        filings=_filings(db, company, security_id, now),
    )


@research.get("/directory")
def visitor_directory(request: Request, response: Response, db: LedgerDb) -> VisitorDirectory:
    approved = approved_texts(request.app.state.settings.portfolio_visitor_text_revisions)
    return read_projection(
        request, response, lambda target: _directory(db, approved), cacheable=False
    )


@research.get("/companies/{issuer}/{listing}")
def visitor_company(
    request: Request, response: Response, db: LedgerDb, issuer: str, listing: str
) -> VisitorCompany:
    approved = approved_texts(request.app.state.settings.portfolio_visitor_text_revisions)
    return read_projection(
        request, response, lambda target: _company(db, issuer, listing, approved), cacheable=False
    )
