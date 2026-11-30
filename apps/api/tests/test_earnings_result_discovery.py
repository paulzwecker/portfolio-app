import json
from datetime import UTC, date, datetime
from unittest.mock import Mock
from uuid import uuid4

import pytest
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session
from synthetic_financial_fixtures import dcf_fixture

from portfolio_api import earnings_release_source as source
from portfolio_api import earnings_result_discovery as discovery
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain import services
from portfolio_api.earnings_inbox import earnings_inbox
from portfolio_api.settings import Settings


def test_issuer_index_skips_calendar_and_untrusted_links_and_recovers_half_year(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    index = "https://investors.adyen.com/financials"
    url = "https://www.adyen.com/press-and-media/adyen-publishes-h2-2025-financial-results-3pgu2"
    pages = {
        index: (
            f'<a href="{url}">H2</a><a href="{url}">Replay</a>'
            f'<a href="{url}?redirect=elsewhere">skip</a>'
            '<a href="https://investors.adyen.com/events/earnings-call-h2-2025">calendar</a>'
        ),
        url: "Amsterdam · February 12th, 2026 <h1>Adyen publishes H2 2025 financial results</h1>",
    }
    transport = Mock(side_effect=lambda uri, _: pages[uri].encode())
    monkeypatch.setattr(source, "fetch", transport)
    [filing] = source.adyen_announcements("synthetic", date(2025, 9, 30))
    assert (filing.accession, filing.filed, filing.period_end) == (
        "ADYEN-2025-H2",
        date(2026, 2, 12),
        date(2025, 12, 31),
    )
    assert source.release_text(filing, "synthetic")[0] == url
    assert transport.call_count == 2
    assert source.adyen_announcements("synthetic", date(2025, 9, 30), quarterly_only=True) == []
    pages[url] = "Amsterdam · February 12th, 2026 <h1>Upcoming full year webcast</h1>"
    with pytest.raises(ValueError, match="verify"):
        source.adyen_announcements("synthetic", date(2025, 9, 30))


def test_dlocal_excludes_meeting_and_selects_release_among_other_earnings_exhibits(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    issuer = source.RESULT_ISSUERS["NASDAQ:DLO"]
    submissions = dict(
        cik=issuer.cik,
        exchanges=["Nasdaq"],
        tickers=["DLO"],
        filings=dict(
            recent=dict(
                form=["6-K"] * 2,
                items=["", ""],
                filingDate=["2026-11-12"] * 2,
                reportDate=["2026-09-30"] * 2,
                accessionNumber=[issuer.baseline, "0001846832-26-000038"],
                primaryDocument=["dlo_6kx3qx2026.htm", "dlo_shareholdermeeting.htm"],
            )
        ),
    )
    monkeypatch.setattr(source, "fetch", Mock(return_value=json.dumps(submissions).encode()))
    [filing] = source.announcements("NASDAQ:DLO", "contact", baseline_reviewed=False)
    assert filing.period_end == date(2026, 9, 30)
    index = (
        "<table>"
        + "".join(
            f'<tr><td>{i}</td><td>EX-99.{i}</td><td><a href="{name}">{name}</a></td>'
            f"<td>EX-99.{i}</td></tr>"
            for i, name in enumerate(["earnings-results.htm", "earnings-presentation.htm"], 1)
        )
        + "</table>"
    )
    monkeypatch.setattr(source, "fetch", Mock(return_value=index.encode()))
    assert source.release_url(filing, "contact") == filing.folder + "earnings-results.htm"


def test_amsterdam_listing_uses_exact_asml_sec_crosswalk(monkeypatch: pytest.MonkeyPatch) -> None:
    issuer = source.RESULT_ISSUERS["AMS:ASML"]
    submissions = dict(
        cik=issuer.cik,
        exchanges=["Nasdaq"],
        tickers=["ASML"],
        filings=dict(
            recent=dict(
                form=["6-K"],
                items=[""],
                filingDate=["2026-10-14"],
                reportDate=["2026-09-27"],
                accessionNumber=[issuer.baseline],
                primaryDocument=["form6-kquarterlyfilings.htm"],
            )
        ),
    )
    monkeypatch.setattr(source, "fetch", lambda *_: json.dumps(submissions).encode())
    [filing] = source.announcements("AMS:ASML", "contact", baseline_reviewed=False)
    assert filing.period_end == date(2026, 9, 27)
    body = (
        "VELDHOVEN, the Netherlands, October 14, 2026 – "
        "Today, ASML Holding NV (ASML) has published its 2026 third-quarter results."
    )
    assert discovery.publication_date("AMS:ASML", filing, body) == date(2026, 10, 14)
    submissions["tickers"] = ["OTHER"]
    with pytest.raises(ValueError, match="identity"):
        source.announcements("AMS:ASML", "contact", baseline_reviewed=False)
    assert "AMS:ASML" not in source.ISSUERS and "NASDAQ:DLO" not in source.ISSUERS


@pytest.mark.integration
def test_held_scope_release_replay_and_reviewed_identity(
    postgres_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    with Session(postgres_engine) as db, db.begin():
        portfolio = m.Portfolio(name="Demo", base_currency="EUR")
        db.add(portfolio)
        db.flush()
        pid = portfolio.id
        positions = []
        for venue, symbol, qty in [("AMS", "ADYEN", 1), ("AMS", "ASML", 1), ("NASDAQ", "DLO", 0)]:
            co = m.Company(name=symbol)
            db.add(co)
            db.flush()
            sec = m.Security(company_id=co.id, name=symbol, security_type="COMMON_STOCK")
            db.add(sec)
            db.flush()
            ls = m.Listing(venue=venue, ticker=symbol, security_id=sec.id, currency="USD")
            db.add(ls)
            db.flush()
            positions.append(dict(listing_id=ls.id, quantity=qty))
            services.create_financial_model(
                db,
                co.id,
                s.FinancialModelCreate.model_validate(
                    dict(
                        model_type="UFCF_DCF_10Y_FADE",
                        model_name="Fixture DCF",
                        valuation_listing_id=ls.id,
                        model_currency="USD",
                        source_model_key=str(uuid4()),
                        initial_revision=dcf_fixture()["input"],
                    )
                ),
            )
        services._record_holdings(
            db,
            pid,
            s.SnapshotCreate.model_validate(
                dict(
                    completeness="COMPLETE",
                    effective_at=datetime.now(UTC),
                    actor="IMPORT",
                    reason="Fixture",
                    positions=positions,
                )
            ),
        )
    url = "https://www.adyen.com/press-and-media/adyen-publishes-q3-2026-business-update-test"
    calls = []

    def fetch(uri: str, agent: str) -> bytes:
        assert "@" not in agent
        calls.append(uri)
        if uri == "https://investors.adyen.com/financials":
            return f'<a href="{url}"></a>'.encode()
        assert uri == url
        return (
            "Amsterdam · October 28th, 2026 <h1>Adyen publishes Q3 2026 Business Update</h1> "
            "Adyen releases its quarterly financial results."
        ).encode()

    monkeypatch.setattr(source, "fetch", fetch)
    settings = Settings(database_url=None, sec_user_agent="test contact@example.org")
    with Session(postgres_engine) as db, db.begin():
        subjects = {row.listing: row for row in discovery.held_subjects(db, pid)}
        assert set(subjects) == {"AMS:ASML", "AMS:ADYEN"}
        assert discovery.discover_results(db, subjects["AMS:ADYEN"], settings) == (1, 0)
        with pytest.raises(ValueError, match="mapping"):
            discovery.discover_results(db, subjects["AMS:ASML"], settings)
    with Session(postgres_engine) as db, db.begin():
        assert discovery.discover_results(db, subjects["AMS:ADYEN"], settings) == (0, 1)
    with Session(postgres_engine) as db:
        [doc] = list(
            db.scalars(
                select(m.SourceDocument).where(m.SourceDocument.provider_id == discovery.PROVIDER)
            )
        )
        assert (doc.canonical_url, doc.external_identifier, doc.period_end) == (
            url,
            "ADYEN-2026-Q3",
            date(2026, 9, 30),
        )
        rows = [row for row in earnings_inbox(db, pid).rows if row.url == url]
        assert len(rows) == 1 and rows[0].outcome == "Awaiting assessment"
        assert rows[0].release_check_available is False
        assert db.scalar(select(m.EarningsReleaseDraft.id)) is None
