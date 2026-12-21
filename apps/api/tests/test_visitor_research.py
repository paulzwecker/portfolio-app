"""Exercise the actual visitor projections against an isolated, migrated ledger."""

import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_earnings_expectations import seed
from test_model_narrative import publish, request

from portfolio_api.domain import models as m
from portfolio_api.visitor_models import approved_texts
from portfolio_api.visitor_publication import filing_link, prose, public_key, series_key
from portfolio_api.visitor_research import _company, _comparison, _directory


def test_publication_requires_exact_revision_and_rebuilds_charts() -> None:
    revision = uuid4()
    assert approved_texts(None) == approved_texts(str(revision) + ",typo") == frozenset()
    assert approved_texts(str(revision)) == {revision}
    private = "price:" + str(uuid4())
    key = series_key(private)
    spec = json.dumps(
        {
            "kind": "chart",
            "keys": [private],
            "title": "Price",
            "type": "line",
            "limit": 52,
            "notes": "internal memo",
            "author_id": "private",
        }
    )
    block = "\n```portfolio\n" + spec + "\n```\n"
    text = prose(
        "# Annual results\n\nRevenue rose by 8%.\n\nMy position is worth 907 EUR."
        "\n\n| Stückzahl | 442 |\n| --- | --- |\n\nI **own** 725 shares.\n\n"
        "Draft " + str(revision) + "\n\n![Logo](https://example.com/x)\n\n" + block,
        {private: key},
    )
    assert key in text and "8%" in text and "Annual results" in text
    for secret in (
        "internal memo",
        "author_id",
        "907",
        "442",
        "725",
        private,
        str(revision),
        "example.com",
    ):
        assert secret not in text.replace(key, "")
    assert "unavailable" in prose(block, {})
    assert "unavailable" in prose("\n```portfolio\n[1]\n```", {})
    assert "unavailable" in prose("\n```portfolio\n{}\n```", {})


def test_only_public_document_sources_are_linked() -> None:
    url = "https://www.sec.gov/Archives/edgar/data/filing.htm"
    assert filing_link(url) == url
    for bad in (
        url + "?token=test",
        url + "#something",
        "file:///tmp/x",
        "https://www.sec.gov/account",
        "https://www.sec.gov@example.net/Archives/edgar/",
        "https://www.syensqo.com.evil.test",
        "https://www.sec.gov/Archives/edgar/evil\\test",
    ):
        assert filing_link(bad) is None


@pytest.mark.integration
def test_directory_and_publication_are_listing_scoped_on_real_queries(
    postgres_engine: Engine,
) -> None:
    with Session(postgres_engine) as db, db.begin():
        model = seed(db)
        assert model.current_revision_id
        issuer = public_key(model.company_id)
        listing = public_key(model.valuation_listing_id)
        other = m.Company(name="Unlisted", reporting_currency="EUR", is_demo=False)
        demo = m.Company(name="Do not publish", reporting_currency="USD", is_demo=True)
        db.add_all([other, demo])
        db.add(
            m.PriceObservation(
                listing_id=model.valuation_listing_id,
                market_date=datetime.now(UTC) - timedelta(days=1),
                provider_close=Decimal(20),
                split_adjusted_close=Decimal(20),
                currency="USD",
                provider="fixture-provider",
                provider_symbol="TEST:CASE",
                adjustment_basis="Fixture",
                data_quality="PASS",
                source_ref="private source",
            )
        )
        db.flush()
        first, _ = publish(db, request(db, model))
        db.flush()
        approved = frozenset({first.id, model.current_revision_id})
        directory = _directory(db, approved)
        assert "Do not publish" not in directory.model_dump_json()
        entry = next(i for i in directory.issuers if i.key == issuer)
        assert entry.listings[0].key == listing
        assert entry.paper_date and entry.listings[0].model_date
        assert _company(db, public_key(other.id), "none", approved).papers == []
        for company, venue in [
            (issuer, "none"),
            (public_key(other.id), listing),
            (public_key(demo.id), "none"),
        ]:
            with pytest.raises(HTTPException) as unavailable:
                _company(db, company, venue, approved)
            assert unavailable.value.status_code == 404
        unapproved = _company(db, issuer, listing, frozenset())
        assert not unapproved.papers and not unapproved.models[0].reasoning
        assert not unapproved.models[0].conditions
        assert unapproved.models[0].assumptions
        report = _company(db, issuer, listing, approved)
        assert report.models[0].conditions[0].current == Decimal("0.14")
        assert "Renewal rates" in report.papers[0].markdown
        assert report.models[0].reasoning == "Fixture"
        prices = next(series for series in report.series if series.key.startswith("price:"))
        comparison = _comparison(db)
        quote = next(q for q in comparison.quotes if q.listing == listing)
        assert quote.close == prices.points[-1].value
        assert quote.day == prices.points[-1].day
        assert quote.currency == prices.unit
        assert (
            next((r.scores for r in comparison.ratings if r.issuer == issuer), []) == report.scores
        )
        raw_comparison = comparison.model_dump_json()
        for private in (
            str(model.company_id),
            str(model.valuation_listing_id),
            "Do not publish",
            "portfolio_id",
            "quantity",
            "Renewal rates",
            "base_market_value",
        ):
            assert private not in raw_comparison
        payload = report.model_dump_json()
        for private in (
            str(first.id),
            str(model.id),
            str(model.current_revision_id),
            str(model.company_id),
            str(model.valuation_listing_id),
            "source_reference",
            "issuer.example",
            "private source",
            "quantity",
            "cost_basis",
            "author_id",
            "external_identifier",
        ):
            assert private not in payload
        replacement, _ = publish(db, request(db, model, base=first.id))
        db.flush()
        updated = _company(db, issuer, listing, approved)
        assert not updated.papers and not updated.models[0].conditions
        assert _company(db, issuer, listing, frozenset({replacement.id})).papers


@pytest.mark.integration
def test_current_dcf_uses_canonical_output_and_no_internal_material(
    postgres_engine: Engine,
) -> None:
    from synthetic_financial_fixtures import dcf_fixture

    from portfolio_api.domain import schemas as s
    from portfolio_api.domain.services import create_financial_model

    with Session(postgres_engine) as db, db.begin():
        seeded = seed(db)
        fixture = dcf_fixture()
        inputs = fixture["input"]
        inputs["effective_at"] = (datetime.now(UTC) - timedelta(days=1)).isoformat()
        model = create_financial_model(
            db,
            seeded.company_id,
            s.FinancialModelCreate.model_validate(
                {
                    "model_type": "UFCF_DCF_10Y_FADE",
                    "model_name": "Confidential internal title",
                    "valuation_listing_id": seeded.valuation_listing_id,
                    "model_currency": "USD",
                    "source_model_key": "SYNTHETIC_DCF",
                    "initial_revision": inputs,
                }
            ),
        )
        assert model.current_revision_id
        issuer, listing = public_key(model.company_id), public_key(model.valuation_listing_id)
        result = _company(db, issuer, listing, frozenset({model.current_revision_id}))
        assert len(result.models) == 2
        report = next(item for item in result.models if item.method == "Enterprise DCF")
        assert report.status == "PARTIAL" and report.irr is None
        assert report.return_basis == "Enterprise UFCF"
        assert report.fair_value is not None
        assert abs(report.fair_value - Decimal(fixture["expected"]["weighted_fv"])) < Decimal(
            "0.0000001"
        )
        assert [s.name for s in report.scenarios] == ["BEAR", "BASE", "BULL"]
        assert all(s.reasoning == "Synthetic scenario input." for s in report.scenarios)
        assert any(
            a.year == 1 and a.scenario == "BASE" and a.label == "Revenue growth"
            for a in report.assumptions
        )
        raw = result.model_dump_json()
        for bad in ("SYNTHETIC_DCF", "synthetic:dcf", "Confidential internal title", str(model.id)):
            assert bad not in raw
        hidden = _company(db, issuer, listing, frozenset())
        assert not any(s.reasoning for item in hidden.models for s in item.scenarios)
