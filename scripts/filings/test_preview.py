import hashlib

import pytest
from preview import inspect_filing, numeric_words

DOC = b"""<html xmlns:ix="http://www.xbrl.org/2013/inlineXBRL"
 xmlns:x="http://www.xbrl.org/2003/instance" xmlns:d="http://xbrl.org/2006/xbrldi">
 <ix:nonNumeric name="dei:EntityCentralIndexKey">0000000001</ix:nonNumeric>
 <ix:nonNumeric name="dei:DocumentType">10-Q</ix:nonNumeric><p>Growth targets. Demand risk.</p>
 <x:context id="c"><x:entity><x:segment><d:explicitMember dimension="Region">West</d:explicitMember>
 </x:segment></x:entity><x:period><x:startDate>2026-04-01</x:startDate>
 <x:endDate>2026-06-30</x:endDate></x:period></x:context>
 <x:unit id="usd"><x:measure>iso4217:USD</x:measure></x:unit>
 <ix:nonFraction name="example:Costs" id="cost" contextRef="c" unitRef="usd"
 sign="-" scale="6">1.5</ix:nonFraction></html>"""
FILING = {
    "accession": "0000000001-26-000001",
    "period": "2026-06-30",
    "document": "sample.htm",
    "sha256": hashlib.sha256(DOC).hexdigest(),
    "outlook_excerpt": "Growth targets.",
    "risk_excerpt": "Demand risk.",
}


def test_preserves_scale_sign_context_dimension_and_source():
    (row,) = inspect_filing("0000000001", FILING, DOC)
    assert (row["start"], row["end"]) == ("2026-04-01", "2026-06-30")
    assert (row["value"], row["unit"], row["dimensions"]) == (
        "-1500000",
        "iso4217:USD",
        "Region=West",
    )
    assert row["source"].endswith("/000000000126000001/sample.htm#cost")


def test_rejects_changed_bytes_or_missing_passage():
    with pytest.raises(ValueError, match="checksum"):
        list(inspect_filing("0000000001", FILING, DOC + b" "))
    with pytest.raises(ValueError, match="passage"):
        list(inspect_filing("0000000001", {**FILING, "risk_excerpt": "invented"}, DOC))


def test_reported_numeric_words():
    assert numeric_words("No") == 0
    assert numeric_words("five million") == 5_000_000
    assert numeric_words("unavailable") is None
