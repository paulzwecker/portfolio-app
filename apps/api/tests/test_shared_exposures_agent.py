"""Shared themes require an issuer-attributed economic channel and comparable portfolio weights."""

import gzip
import hashlib
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_expectations import seed
from test_model_narrative import publish, request
from test_native_market_valuation import native_price

from portfolio_api import shared_exposures_agent as agent
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import record_holdings


def test_primary_checks_integrity_and_exact_issuer_origin() -> None:
    raw = (
        b"<html><head><title>Hidden</title></head><body>Our data center revenue rose.</body></html>"
    )
    compressed = gzip.compress(raw)
    digest = hashlib.sha256(raw).hexdigest()
    assert agent._primary_text(compressed, digest) == "Our data center revenue rose."
    assert agent._primary_text(compressed, "0" * 64) is None
    assert agent._primary_text(b"not gzip", digest) is None
    accession = "0000000100-26-000120"
    direct = "https://www.sec.gov/Archives/edgar/data/100/000000010026000120/q3.htm"
    assert agent._sec_origin(direct, {"100"}, accession)
    assert not agent._sec_origin(direct, {"200"}, accession)
    assert not agent._sec_origin(
        direct.replace("www.sec.gov", "sec.gov.example"), {"100"}, accession
    )
    assert not agent._sec_origin(direct, {"100"}, accession.replace("120", "121"))


def test_only_attributed_business_passages_can_qualify_an_issuer() -> None:
    def linked(text: str) -> bool:
        return any(
            key == "ai-infrastructure"
            and agent._affirmative(
                agent.ExposureEvidence(
                    kind="ISSUER_DISCLOSURE",
                    title="Report",
                    excerpt=excerpt,
                    locator="Revenue",
                    url="https://issuer.example/report",
                    published_on=None,
                )
            )
            for key, excerpt in agent._matches(text)
        )

    assert linked("Our accelerator revenue declined as customers cut AI server spending.")
    assert not linked("Our revenues do not depend on AI infrastructure spending.")
    assert not linked("Our competitors reported that AI infrastructure spending drove their sales.")
    assert not linked("Industry demand for AI infrastructure grew.")
    assert not linked("We use AI to edit internal presentations. Our hotel sales rose.")
    assert not linked("Our revenues rose as data center spending grew.")  # AI unspecified


def filing(
    db: Session,
    company_id: UUID,
    passage: str,
    *,
    recorded_at: datetime,
    supersedes_document_id: UUID | None = None,
) -> None:
    doc = m.SourceDocument(
        company_id=company_id,
        provider_id="issuer",
        source_name="Issuer",
        external_identifier=str(uuid4()),
        document_type="EARNINGS_RELEASE",
        title="Quarterly sales",
        recorded_at=recorded_at,
        published_at=recorded_at.date(),
        canonical_url="https://issuer.example/quarter",
        supersedes_document_id=supersedes_document_id,
        data_quality="PASS",
    )
    db.add(doc)
    db.flush()
    db.add(
        m.FilingInspection(
            source_document_id=doc.id,
            source_url=doc.canonical_url,
            sha256="1" * 64,
            primary_html_gzip=b"fixture",
            facts=[],
            statements=[{"topic": "End markets", "excerpt": passage}],
            recorded_at=recorded_at,
        )
    )
    db.flush()


@pytest.mark.integration
def test_reads_accepted_claims_and_passages_without_double_counting_holdings(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db:
        model = seed(db)
        conditions = request(db, model)
        claim = conditions.claims[0]
        impact = "Our accelerator revenue depends on AI infrastructure spending."
        publish(
            db,
            conditions.model_copy(
                update={"claims": [claim.model_copy(update={"statement": impact})]}
            ),
        )
        portfolio = m.Portfolio(name="Analyst fixture", base_currency="USD")
        db.add(portfolio)
        db.flush()
        listing_ids = [model.valuation_listing_id]
        for ticker, passage in [
            ("X", "AI server demand increased our foundry capacity investment."),
            ("Y", "Our sales do not depend on AI infrastructure spending."),
            ("Z", "Our competitors reported AI server revenue growth."),
        ]:
            company = m.Company(name=f"Synthetic {ticker}", reporting_currency="USD")
            db.add(company)
            db.flush()
            security = m.Security(company_id=company.id, name=ticker, security_type="COMMON_STOCK")
            db.add(security)
            db.flush()
            listing = m.Listing(
                security_id=security.id, venue="TEST", ticker=ticker, currency="USD"
            )
            db.add(listing)
            db.flush()
            listing_ids.append(listing.id)
            filing(db, company.id, passage, recorded_at=datetime.now(UTC))
            if ticker == "X":
                alias = m.Listing(
                    security_id=security.id, venue="TEST2", ticker="X2", currency="USD"
                )
                db.add(alias)
                db.flush()
                listing_ids.append(alias.id)
            if ticker == "Z":
                filing(db, company.id, impact, recorded_at=datetime.now(UTC) + timedelta(days=2))
        for listing_id in listing_ids:
            when = datetime.now(UTC)
            db.add(
                native_price(
                    listing_id=listing_id,
                    market_date=when - timedelta(hours=1),
                    observed_at=when,
                    recorded_at=when,
                    currency="USD",
                    provider_currency="USD",
                    source_price_multiplier=Decimal(1),
                    provider_close=Decimal(100),
                )
            )
        db.flush()
        record_holdings(
            db,
            portfolio.id,
            s.SnapshotCreate.model_validate(
                {
                    "source": "Synthetic test",
                    "reason": "Holdings",
                    "actor": "IMPORT",
                    "effective_at": datetime.now(UTC),
                    "completeness": "COMPLETE",
                    "positions": [{"listing_id": x, "quantity": "1"} for x in listing_ids],
                    "cash_positions": [{"currency": "USD", "balance": "500"}],
                }
            ),
        )
        cutoff = datetime.now(UTC) + timedelta(seconds=1)
        result = agent.analyze_shared_exposures(db, portfolio.id, as_of=cutoff)
        assert result == agent.analyze_shared_exposures(db, portfolio.id, as_of=cutoff)
        assert result.status == "READY"
        assert result.holding_count == result.reviewed_count == 4
        assert len(result.themes) == 1
        theme = result.themes[0]
        assert (theme.key, theme.company_count, theme.portfolio_weight) == (
            "ai-infrastructure",
            2,
            Decimal("0.30"),
        )
        assert {row.basis for row in theme.holdings} == {"ISSUER_STATEMENT", "REVIEWED_CONDITION"}
        claim_ref = next(
            ev for h in theme.holdings for ev in h.evidence if ev.kind == "ACCEPTED_CONDITION"
        )
        assert (
            claim_ref.model_id == model.id
            and claim_ref.model_revision_id == model.current_revision_id
        )
        assert claim_ref.url == "https://issuer.example/report"
        assert all(
            r.status == "SEARCHED" and r.review_leads
            for r in result.coverage
            if r.name in {"Synthetic Y", "Synthetic Z"}
        )
        stale = agent.analyze_shared_exposures(db, portfolio.id, as_of=cutoff + timedelta(days=30))
        assert stale.status == "PARTIAL" and stale.themes[0].portfolio_weight is None


def test_contrary_source_remains_visible_with_many_affirmative_sources() -> None:
    rows = [
        agent.ExposureEvidence(
            kind="ISSUER_DISCLOSURE",
            title="Results",
            excerpt="Our sales depend on AI server demand.",
            published_on=None,
            url=f"https://issuer.example/{i}",
            locator="Sales",
        )
        for i in range(7)
    ]
    denial = rows[0].model_copy(
        update={
            "excerpt": "Our sales do not depend on AI infrastructure spending.",
            "url": "https://issuer.example/outlook",
        }
    )
    display = agent._display_evidence(rows + [denial])
    assert len(display) == 5 and denial in display and rows[0] in display


@pytest.mark.integration
def test_embedded_external_passage_cannot_inherit_sec_issuer_identity(
    postgres_engine: Engine,
) -> None:
    cutoff = datetime.now(UTC)
    with Session(postgres_engine) as db:
        company = m.Company(name="Synthetic independent origin", reporting_currency="USD")
        db.add(company)
        db.flush()
        db.add(
            m.CompanyProviderIdentifier(
                company_id=company.id,
                provider_id="sec_edgar",
                identifier_type="SEC_CIK",
                identifier_value="0000000100",
                provider_company_name=company.name,
                evidence_source="Synthetic mapping",
                effective_at=cutoff,
                recorded_at=cutoff,
                actor="IMPORT",
            )
        )
        accession = "0000000100-26-000120"
        base = "https://www.sec.gov/Archives/edgar/data/100/000000010026000120/"
        doc = m.SourceDocument(
            company_id=company.id,
            provider_id="sec_edgar",
            source_name="SEC",
            external_identifier=accession,
            document_type="10-Q",
            title="Quarterly report",
            canonical_url=base + accession + "-index.html",
            data_quality="PASS",
            recorded_at=cutoff,
            filed_at=cutoff.date(),
        )
        db.add(doc)
        db.flush()
        excerpt = "Our accelerator sales increased with AI infrastructure spending."
        db.add(
            m.FilingInspection(
                source_document_id=doc.id,
                source_url=base + "quarter.htm",
                sha256="1" * 64,
                primary_html_gzip=b"fixture",
                facts=[],
                recorded_at=cutoff,
                statements=[
                    {
                        "topic": "Third-party release",
                        "source": "https://industry.example/markets",
                        "excerpt": excerpt,
                    },
                    {
                        "topic": "Verified issuer exhibit",
                        "source": base + "earnings.htm",
                        "excerpt": excerpt,
                    },
                ],
            )
        )
        db.flush()
        hits, reviewed, _ = agent._disclosure_evidence(db, company.id, cutoff)
        assert reviewed == 1 and len(hits) == 1
        assert hits[0][1].url == base + "earnings.htm"
