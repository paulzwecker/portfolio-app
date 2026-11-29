import json
from datetime import date
from pathlib import Path

from portfolio_history import CATALOG, untagged_facts


def test_catalog_has_three_distinct_reporting_periods_and_traceable_passages():
    listings = set()
    for path in CATALOG.glob("*.json"):
        issuer = json.loads(path.read_text())
        listings.add((issuer["venue"], issuer["ticker"]))
        filings = issuer["filings"]
        assert len({row["accession"] for row in filings}) == 3
        assert len({row["period"] for row in filings}) == 3
        for filing in filings:
            assert date.fromisoformat(filing["period"]) <= date.fromisoformat(
                filing["filed"]
            )
            sources = {material["url"] for material in filing.get("supplements", [])}
            for topic in ("risk", "outlook"):
                assert filing[topic] and filing[topic + "_excerpt"]
                assert filing.get(topic + "_source", filing["url"]) in sources | {
                    filing["url"]
                }
            for item in [filing, *filing.get("supplements", [])]:
                assert Path(item["file"]).name == item["file"]
                assert len(bytes.fromhex(item["sha256"])) == 32
    assert len(listings) == 21


def test_adyen_half_year_values_keep_six_month_period_and_currency_scale():
    filing = json.loads((CATALOG / "ADYEN.json").read_text())["filings"][1]
    text = "Net revenue12 was €1,302.9 million in H1 2026. Processed volume was €803.8 billion in H1 2026."
    revenue, volume = untagged_facts("ADYEN", filing, b"", {filing["url"]: text})
    assert (revenue["start"], revenue["end"], revenue["unit"]) == (
        "2026-01-01",
        "2026-06-30",
        "EUR",
    )
    assert revenue["value"] == "1302900000.0"
    assert volume["value"] == "803800000000.0"
