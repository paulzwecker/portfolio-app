"""Validate reviewed primary filings and export their numeric inline-XBRL occurrences."""

import argparse
import csv
import hashlib
import json
import re
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree as ET

IX = "{http://www.xbrl.org/2013/inlineXBRL}"
INSTANCE = "{http://www.xbrl.org/2003/instance}"
DIM = "{http://xbrl.org/2006/xbrldi}"


def content(node):
    return " ".join("".join(node.itertext()).split())


def measures(node):
    return "*".join(content(m) for m in node.iter(INSTANCE + "measure"))


def numeric_words(display):
    words = display.casefold().split()
    values = {
        word: value
        for value, word in enumerate(
            "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split()
        )
    }
    values.update(no=0, none=0)
    multipliers = {"hundred": 100, "thousand": 1000, "million": 10**6, "billion": 10**9}
    if len(words) == 1 and words[0] in values:
        return Decimal(values[words[0]])
    if len(words) == 2 and words[0] in values and words[1] in multipliers:
        return Decimal(values[words[0]] * multipliers[words[1]])
    return None


def inspect_filing(cik, filing, payload, *, passages=True):
    if hashlib.sha256(payload).hexdigest() != filing["sha256"]:
        raise ValueError("Primary filing checksum differs from reviewed source")
    root = ET.fromstring(payload)
    identity = {e.get("name"): content(e) for e in root.iter(IX + "nonNumeric")}
    if identity.get("dei:EntityCentralIndexKey") != cik or identity.get(
        "dei:DocumentType"
    ) != filing.get("form", "10-Q"):
        raise ValueError("Unexpected issuer or form")
    text = " ".join(" ".join(root.itertext()).split())
    for key in ("outlook_excerpt", "risk_excerpt") if passages else ():
        if filing[key] not in text:
            raise ValueError(f"Missing cited passage: {key}")
    contexts = {e.attrib["id"]: e for e in root.iter(INSTANCE + "context")}
    units = {e.attrib["id"]: e for e in root.iter(INSTANCE + "unit")}
    url = filing_url(cik, filing)
    for e in root.iter(IX + "nonFraction"):
        context = contexts[e.attrib["contextRef"]]
        unit = units[e.attrib["unitRef"]]
        period = context.find(INSTANCE + "period")
        dimensions = [
            f"{d.get('dimension')}={content(d)}"
            for d in context.iter()
            if d.tag in {DIM + "explicitMember", DIM + "typedMember"}
        ]
        numerator = unit.find(".//" + INSTANCE + "unitNumerator")
        denominator = unit.find(".//" + INSTANCE + "unitDenominator")
        unit_name = (
            measures(unit)
            if numerator is None
            else f"{measures(numerator)}/{measures(denominator)}"
        )
        raw = content(e)
        fmt = e.get("format", "")
        number = None
        if e.get("{http://www.w3.org/2001/XMLSchema-instance}nil") != "true":
            if fmt.split(":")[-1] in ("fixed-zero", "zerodash", "numdash"):
                number = Decimal(0)
            elif fmt == "ixt-sec:numwordsen":
                number = numeric_words(raw)
            elif fmt.split(":")[-1] in (
                "",
                "num-dot-decimal",
                "numdotdecimal",
            ) and re.fullmatch(r"[+-]?[\d,.]+", raw):
                number = Decimal(raw.replace(",", ""))
        if number is not None:
            number = number.scaleb(int(e.get("scale", 0)))
            if e.get("sign") == "-":
                number = -number
        yield {
            "accession": filing["accession"],
            "filing_period": filing["period"],
            "concept": e.attrib["name"],
            "start": period.findtext(INSTANCE + "startDate", ""),
            "end": period.findtext(INSTANCE + "endDate")
            or period.findtext(INSTANCE + "instant"),
            "dimensions": " | ".join(dimensions),
            "context_id": e.attrib["contextRef"],
            "unit": unit_name,
            "value": format(number, "f") if number is not None else "",
            "displayed": raw,
            "decimals": e.get("decimals", ""),
            "source": url + ("#" + e.attrib["id"] if "id" in e.attrib else ""),
        }


def filing_url(cik, filing):
    accession = filing["accession"].replace("-", "")
    return f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{accession}/{filing['document']}"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("source_dir", type=Path)
    parser.add_argument("csv", type=Path)
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text())
    rows = [
        row
        for f in manifest["filings"]
        for row in inspect_filing(
            manifest["cik"], f, (args.source_dir / f["document"]).read_bytes()
        )
    ]
    with args.csv.open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0])
        writer.writeheader()
        writer.writerows(rows)
    print(
        f"{len(rows)} numeric occurrences across {len({r['concept'] for r in rows})} concepts"
    )


if __name__ == "__main__":
    main()
