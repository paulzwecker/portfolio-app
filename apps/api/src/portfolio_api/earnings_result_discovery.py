"""Register published investor-relations releases for held models, without an analysis call."""

import re
from dataclasses import dataclass
from datetime import date, datetime
from uuid import UUID

from sqlalchemy import select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from portfolio_api import earnings_release_source as source
from portfolio_api.domain import models as m
from portfolio_api.sec_identity import reviewed_cik
from portfolio_api.settings import Settings

PROVIDER = "issuer_earnings_release"


@dataclass(frozen=True)
class Subject:
    company_id: UUID
    security_id: UUID
    listing: str


def held_subjects(db: Session, portfolio_id: UUID) -> list[Subject]:
    snapshot = db.scalar(
        select(m.HoldingSnapshot.id)
        .where(
            m.HoldingSnapshot.portfolio_id == portfolio_id,
            m.HoldingSnapshot.completeness == "COMPLETE",
        )
        .order_by(m.HoldingSnapshot.effective_at.desc(), m.HoldingSnapshot.id)
        .limit(1)
    )
    if snapshot is None:
        raise ValueError("Latest complete holdings snapshot unavailable")
    rows = db.execute(
        select(m.FinancialModel.company_id, m.Security.id, m.Listing.venue, m.Listing.ticker)
        .select_from(m.HoldingPosition)
        .join(m.Listing, m.Listing.id == m.HoldingPosition.listing_id)
        .join(m.Security, m.Security.id == m.Listing.security_id)
        .join(
            m.FinancialModel,
            (m.FinancialModel.valuation_listing_id == m.Listing.id)
            & (m.FinancialModel.company_id == m.Security.company_id),
        )
        .where(
            m.HoldingPosition.snapshot_id == snapshot,
            m.HoldingPosition.quantity > 0,
            m.FinancialModel.current_revision_id.is_not(None),
            tuple_(m.Listing.venue, m.Listing.ticker).in_(
                [key.split(":") for key in source.RESULT_ISSUERS]
            ),
        )
        .distinct()
    )
    return [
        Subject(company, security, f"{venue}:{ticker}") for company, security, venue, ticker in rows
    ]


def publication_date(listing: str, filing: source.Filing, body: str) -> date:
    if filing.period_end is None:
        raise ValueError("A reporting period is required for earnings discovery")
    if listing == "AMS:ADYEN":  # Already verified against the period-labelled release and dateline.
        return filing.filed
    origin, heading = (
        (
            "VELDHOVEN, the Netherlands",
            rf"ASML.{{0,40}}has published its {filing.period_end.year} "
            r".{0,50}quarter.{0,30}results",
        )
        if listing == "AMS:ASML"
        else (
            "Montevideo, Uruguay",
            r"dLocal reports.{1,100}?(?:quarter|year).{0,40}?financial results",
        )
    )
    dateline = re.search(
        re.escape(origin) + r"[,\s]+([A-Za-z]+)\s+(\d{1,2}),\s+(20\d{2})", body, re.I
    )
    if dateline is None or not re.search(heading, body, re.I):
        raise ValueError("Unable to verify issuer earnings headline and dateline")
    published = datetime.strptime(" ".join(dateline.groups()), "%B %d %Y").date()
    if not filing.period_end <= published <= filing.filed:
        raise ValueError("Release dateline conflicts with SEC reporting and filing dates")
    return published


def register_result(
    db: Session, subject: Subject, filing: source.Filing, url: str, body: str
) -> bool:
    """Store the earnings exhibit; its parent SEC index remains a distinct filing document."""
    published = publication_date(subject.listing, filing, body)
    end = filing.period_end
    assert end is not None
    ticker = subject.listing.split(":")[1]
    if filing.issuer_url is None:
        parent = db.scalar(
            select(m.SourceDocument).where(
                m.SourceDocument.company_id == subject.company_id,
                m.SourceDocument.provider_id == "sec_edgar",
                m.SourceDocument.external_identifier == filing.accession,
            )
        )
        if parent is not None and (
            parent.document_type != "6-K"
            or parent.data_quality != "PASS"
            or parent.is_amendment
            or parent.period_end != end
            or parent.filed_at != filing.filed
            or parent.canonical_url
            not in {
                f"{filing.folder}{filing.accession}-index.html",
                f"{filing.folder}{filing.accession}-index.htm",
            }
        ):
            raise ValueError("Stored filing metadata differs from the issuer submissions")
    key = (
        m.SourceDocument.company_id == subject.company_id,
        m.SourceDocument.document_type == "EARNINGS_RELEASE",
    )
    # A curated/ingested release with the same verified URL is already an event.
    matched = db.scalars(
        select(m.SourceDocument).where(*key, m.SourceDocument.canonical_url == url)
    ).all()
    if matched:
        if not any(
            row.period_end == end
            and row.published_at == published
            and row.data_quality == "PASS"
            and not row.is_amendment
            and row.security_id in {None, subject.security_id}
            for row in matched
        ):
            raise ValueError("Stored earnings release has a different identity or period")
        return False
    result = db.scalar(
        insert(m.SourceDocument)
        .values(
            company_id=subject.company_id,
            security_id=subject.security_id,
            provider_id=PROVIDER,
            external_identifier=filing.accession,
            source_name=f"{ticker} investor relations"
            if filing.issuer_url
            else f"{ticker} earnings exhibit on EDGAR",
            title=f"{ticker} financial results · period ended {end.isoformat()}",
            period_end=end,
            fiscal_period=filing.accession.rsplit("-", 1)[1] if filing.issuer_url else None,
            published_at=published,
            filed_at=None if filing.issuer_url else filing.filed,
            document_type="EARNINGS_RELEASE",
            source_form=None if filing.issuer_url else "6-K exhibit",
            canonical_url=url,
            data_quality="PASS",
            actor="SYSTEM",
        )
        .on_conflict_do_nothing(index_elements=["company_id", "provider_id", "external_identifier"])
        .returning(m.SourceDocument.id)
    )
    if result is not None:
        return True
    prior = db.scalars(
        select(m.SourceDocument).where(
            *key,
            m.SourceDocument.provider_id == PROVIDER,
            m.SourceDocument.external_identifier == filing.accession,
        )
    ).one()
    if (prior.security_id, prior.canonical_url, prior.period_end, prior.published_at) != (
        subject.security_id,
        url,
        end,
        published,
    ):
        raise ValueError("Conflicting earnings-release identity")
    return False


def discover_results(db: Session, subject: Subject, settings: Settings) -> tuple[int, int]:
    issuer = source.RESULT_ISSUERS[subject.listing]
    contact = settings.sec_user_agent or ""
    if issuer.cik is not None:
        if "@" not in contact:
            raise ValueError("Reviewed SEC contact required")
        mappings = db.scalars(
            select(m.CompanyProviderIdentifier).where(
                m.CompanyProviderIdentifier.company_id == subject.company_id,
                m.CompanyProviderIdentifier.provider_id == "sec_edgar",
                m.CompanyProviderIdentifier.identifier_type == "SEC_CIK",
            )
        ).all()
        if len(mappings) != 1 or reviewed_cik(mappings[0]) != issuer.cik:
            raise ValueError("Reviewed SEC issuer mapping required")
    agent = contact if issuer.cik is not None else "PortfolioResearch/1.0"
    filings = source.announcements(subject.listing, agent, baseline_reviewed=False)
    known = set(
        db.scalars(
            select(m.SourceDocument.external_identifier).where(
                m.SourceDocument.company_id == subject.company_id,
                m.SourceDocument.provider_id == PROVIDER,
                m.SourceDocument.document_type == "EARNINGS_RELEASE",
            )
        )
    )
    inserted = 0
    for filing in filings:
        if filing.issuer_url is None and filing.accession in known:
            continue
        url, body = source.release_text(filing, agent)
        inserted += register_result(db, subject, filing, url, body)
    return inserted, len(filings) - inserted
