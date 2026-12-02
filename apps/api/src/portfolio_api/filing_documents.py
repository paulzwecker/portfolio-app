"""Public filing indexes and reviewed earnings documents for the current SEC identity."""

import re
from datetime import date
from uuid import UUID

from sqlalchemy import func, literal, select, tuple_
from sqlalchemy.orm import Session

from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain import services
from portfolio_api.operating_kpi_pilot import PLAN
from portfolio_api.sec_identity import reviewed_cik

_ACCESSION = r"[0-9]{10}-[0-9]{2}-[0-9]{6}"


def filing_documents(
    db: Session, company_id: UUID, cursor: str | None = None, limit: int = 12
) -> s.CompanyFilingPage:
    services.company(db, company_id)
    before = None
    if cursor:
        try:
            day, accession = cursor.split("|")
            if not re.fullmatch(_ACCESSION, accession):
                raise ValueError
            before = (date.fromisoformat(day), accession)
        except ValueError:
            raise services.DomainError("Invalid filing cursor", 422) from None

    at = m.now()
    mappings = list(
        db.scalars(
            select(m.CompanyProviderIdentifier).where(
                m.CompanyProviderIdentifier.company_id == company_id,
                m.CompanyProviderIdentifier.provider_id == "sec_edgar",
                m.CompanyProviderIdentifier.identifier_type == "SEC_CIK",
                m.CompanyProviderIdentifier.effective_at <= at,
                m.CompanyProviderIdentifier.recorded_at <= at,
            )
        )
    )
    cik = reviewed_cik(mappings[0]) if len(mappings) == 1 else None
    if not cik:
        return s.CompanyFilingPage(filings=[], latest_results=[], next_cursor=None)

    doc = m.SourceDocument
    prefix = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/"
    index = (
        literal(prefix)
        + func.replace(doc.external_identifier, "-", "")
        + "/"
        + doc.external_identifier
        + "-index.htm"
    )
    ordered = (
        select(doc)
        .where(
            doc.company_id == company_id,
            doc.provider_id == "sec_edgar",
            doc.filed_at <= at.date(),
            doc.recorded_at <= at,
            doc.external_identifier.regexp_match(f"^{_ACCESSION}$"),
            doc.canonical_url.in_((index, index + "l")),
        )
        .order_by(doc.filed_at.desc(), doc.external_identifier.desc())
    )
    page = ordered
    if before:
        page = page.where(tuple_(doc.filed_at, doc.external_identifier) < before)
    rows = list(db.scalars(page.limit(limit + 1)))
    next_cursor = None
    if len(rows) > limit:
        rows.pop()
        next_cursor = f"{rows[-1].filed_at}|{rows[-1].external_identifier}"

    results = []
    if not cursor:
        registered = db.scalars(
            select(m.QuarterlyKpiRegistration.registration)
            .where(m.QuarterlyKpiRegistration.company_id == company_id)
            .order_by(
                m.QuarterlyKpiRegistration.authored_at.desc(), m.QuarterlyKpiRegistration.source_url
            )
            .limit(30)
        )
        sources = [entry for issuer in PLAN.values() for entry in issuer["sources"]]
        sources.extend(registered)
        # Later releases from the existing discovery workflow may precede KPI registration.
        for url in db.scalars(
            select(doc.canonical_url)
            .where(
                doc.company_id == company_id,
                doc.provider_id == "issuer_earnings_release",
                doc.document_type == "EARNINGS_RELEASE",
                doc.data_quality == "PASS",
            )
            .order_by(doc.published_at.desc().nullslast(), doc.id)
            .limit(30)
        ):
            sources.append({"source_type": "SEC_EARNINGS_RELEASE", "url": url})
        release_urls: dict[str, set[str]] = {}
        for source in sources:
            if source.get("source_type") != "SEC_EARNINGS_RELEASE":
                continue
            match = re.fullmatch(
                re.escape(prefix) + r"([0-9]{10})([0-9]{2})([0-9]{6})/[A-Za-z0-9_-]+[.]html?",
                str(source.get("url", "")),
            )
            if match:
                release_urls.setdefault("-".join(match.groups()), set()).add(source["url"])
        if release_urls:
            releases = ordered.where(
                doc.external_identifier.in_(release_urls),
                doc.data_quality == "PASS",
                doc.is_amendment.is_(False),
                doc.source_form.in_(("6-K", "8-K")),
            ).limit(3)
            for record in db.scalars(releases):
                urls = release_urls[record.external_identifier]
                # An ambiguous exhibit still has an authenticated parent filing index.
                results.append(_filing(record, next(iter(urls)) if len(urls) == 1 else None))
    return s.CompanyFilingPage(
        filings=[_filing(row) for row in rows], latest_results=results, next_cursor=next_cursor
    )


def _filing(row: m.SourceDocument, url: str | None = None) -> s.FilingDocumentLink:
    return s.FilingDocumentLink(
        accession=row.external_identifier,
        form=row.source_form or row.document_type,
        filed=row.filed_at,
        period_end=row.period_end,
        source_url=url or row.canonical_url,
        review_required=row.data_quality != "PASS",
    )
