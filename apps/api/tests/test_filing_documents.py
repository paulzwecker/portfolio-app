"""Public filing catalogue remains useful before optional detailed inspections exist."""

from datetime import UTC, date, datetime

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from portfolio_api.domain import models as m
from portfolio_api.domain.services import DomainError
from portfolio_api.filing_documents import filing_documents


@pytest.mark.integration
def test_retained_filings_and_reviewed_results_paginate_without_inspections(
    postgres_engine: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(m, "now", lambda: datetime(2026, 12, 2, tzinfo=UTC))
    known = datetime(2026, 10, 15, tzinfo=UTC)
    with Session(postgres_engine) as db:
        company = m.Company(name="Test issuer")
        db.add(company)
        db.flush()
        cik = "0000937966"
        mapping = m.CompanyProviderIdentifier(
            company_id=company.id,
            provider_id="sec_edgar",
            identifier_type="SEC_CIK",
            identifier_value=cik,
            evidence_source=f"https://data.sec.gov/submissions/CIK{cik}.json",
            recorded_at=known,
            provider_company_name="Test issuer",
            effective_at=datetime(2000, 1, 1, tzinfo=UTC),
        )
        db.add(mapping)
        for suffix in ["065813", "065814", "065815", "065816"]:
            accession = f"0001628280-26-{suffix}"
            origin = "1" if suffix == "065816" else "937966"
            doc = m.SourceDocument(
                company_id=company.id,
                provider_id="sec_edgar",
                source_name="SEC",
                external_identifier=accession,
                document_type="6-K",
                source_form="6-K",
                recorded_at=known,
                title="Interim filings",
                filed_at=date(2026, 10, 14),
                period_end=date(2026, 9, 27),
                published_at=date(2026, 10, 14),
                canonical_url=f"https://www.sec.gov/Archives/edgar/data/{origin}/"
                f"{accession.replace('-', '')}/{accession}-index.html",
                data_quality="DATA_CHECK" if suffix == "065815" else "PASS",
                actor="SYSTEM",
            )
            db.add(doc)
        db.flush()
        page = filing_documents(db, company.id, limit=2)
        assert [x.accession[-6:] for x in page.filings] == ["065815", "065814"]
        assert page.filings[0].review_required
        assert page.next_cursor
        assert len(page.latest_results) == 1
        release = page.latest_results[0]
        assert release.source_url.endswith("/pressreleasefinancialresul.htm")
        assert release.period_end == date(2026, 9, 27)
        older = filing_documents(db, company.id, page.next_cursor, limit=2)
        assert older.next_cursor is None and not older.latest_results
        assert [x.accession[-6:] for x in older.filings] == ["065813"]
        with pytest.raises(DomainError, match="Invalid filing cursor"):
            filing_documents(db, company.id, "invalid")
        other = m.Company(name="Unmapped issuer")
        db.add(other)
        db.flush()
        assert not filing_documents(db, other.id).filings
