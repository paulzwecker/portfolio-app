"""Read the consolidated IFRS numeric occurrences from an ESEF report package."""

import re
from collections.abc import Iterator, Set
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from io import BytesIO
from typing import cast
from xml.etree import ElementTree as ET
from zipfile import BadZipFile, ZipFile, ZipInfo

IX = "{http://www.xbrl.org/2013/inlineXBRL}"
XBRL = "{http://www.xbrl.org/2003/instance}"
NIL = "{http://www.w3.org/2001/XMLSchema-instance}nil"
CONTEXT = f"{XBRL}context"
UNIT = f"{XBRL}unit"
FACT = f"{IX}nonFraction"
LEI_SCHEME = "http://standards.iso.org/iso/17442"
IFRS_URI = re.compile(r"https?://xbrl\.ifrs\.org/taxonomy/\d{4}-\d{2}-\d{2}/ifrs-full")
ISO_4217 = "http://www.xbrl.org/2003/iso4217"
TRANSFORM_URI = re.compile(r"http://www\.xbrl\.org/inlineXBRL/transformation/\d{4}-\d{2}-\d{2}")
MAX_XML_BYTES = 160 * 1024 * 1024
MAX_CONTAINER_BYTES = 96 * 1024 * 1024


@dataclass(frozen=True)
class InlineFact:
    concept: str
    context_id: str
    fact_id: str | None
    unit: str
    is_instant: bool
    displayed: str
    format: str
    scale: str
    sign: str
    decimals: str | None

    def numeric_value(self) -> Decimal:
        transform = self.format.split(":")[-1]
        if transform == "fixed-zero":
            number = Decimal(0)
        elif transform in {"", "num-dot-decimal", "numdotdecimal", "num-comma-decimal"}:
            value = re.sub(r"\s+", "", self.displayed)
            if transform == "num-comma-decimal":
                value = value.replace(".", "").replace(",", ".")
            else:
                value = value.replace(",", "")
            if not re.fullmatch(r"[0-9]{1,22}(?:\.[0-9]{1,12})?", value):
                raise ValueError(f"Unrecognised ESEF numeric text for {self.concept}")
            number = Decimal(value)
        else:
            raise ValueError(f"Unsupported ESEF numeric transformation for {self.concept}")
        if not re.fullmatch(r"-?\d{1,2}", self.scale) or not -12 <= int(self.scale) <= 12:
            raise ValueError("Invalid ESEF numeric scale")
        if self.sign not in {"", "-"}:
            raise ValueError("Invalid ESEF numeric sign")
        number = number.scaleb(int(self.scale))
        return -number if self.sign == "-" else number


def _member(archive: ZipFile, suffixes: tuple[str, ...], *, report: bool) -> ZipInfo | None:
    candidates = [
        item
        for item in archive.infolist()
        if not item.is_dir()
        and not item.filename.startswith("__MACOSX/")
        and item.filename.lower().endswith(suffixes)
        and (not report or "/reports/" in f"/{item.filename}")
    ]
    if len(candidates) > 1:
        raise ValueError("Expected one English ESEF report or nested package")
    return candidates[0] if candidates else None


def _qualified(value: str, namespaces: dict[str, str]) -> tuple[str | None, str]:
    prefix, _, local = value.rpartition(":")
    return namespaces.get(prefix), local


def _elements(stream: BytesIO) -> Iterator[tuple[ET.Element, dict[str, str]]]:
    """Retain a complete current fact/context/unit while discarding report layout nodes."""
    stack: list[ET.Element] = []
    definitions: dict[str, str] = {}
    keep_depth = 0
    for event, node in ET.iterparse(stream, events=("start", "end", "start-ns")):
        if event == "start-ns":
            prefix, uri = cast(tuple[str, str], node)
            if prefix and definitions.setdefault(prefix, uri) != uri:
                raise ValueError("ESEF document changed a referenced namespace prefix")
        elif event == "start":
            element = node
            stack.append(element)
            if not keep_depth and element.tag in {CONTEXT, UNIT, FACT}:
                keep_depth = len(stack)
        else:
            element = node
            if keep_depth == len(stack):
                yield element, definitions
                keep_depth = 0
            if not keep_depth and len(stack) > 1:
                stack[-2].remove(element)
            stack.pop()


def _context(node: ET.Element, lei: str, start: date, end: date) -> tuple[str, bool] | None:
    entity = node.find(f"{XBRL}entity")
    identifier = entity.find(f"{XBRL}identifier") if entity is not None else None
    if (
        identifier is None
        or identifier.get("scheme") != LEI_SCHEME
        or identifier.text != lei
        or node.find(f".//{XBRL}segment") is not None
        or node.find(f"{XBRL}scenario") is not None
    ):
        return None
    period = node.find(f"{XBRL}period")
    if period is None:
        return None
    if period.findtext(f"{XBRL}instant") == end.isoformat():
        return node.attrib["id"], True
    if (
        period.findtext(f"{XBRL}startDate") == start.isoformat()
        and period.findtext(f"{XBRL}endDate") == end.isoformat()
    ):
        return node.attrib["id"], False
    return None


def _inline_facts(
    doc: bytes, lei: str, start: date, end: date, concepts: Set[str]
) -> tuple[InlineFact, ...]:
    if any(token in doc for token in (b"<!DOCTYPE", b"<!ENTITY")):
        raise ValueError("ESEF XML contains unsupported declarations")
    contexts: dict[str, bool] = {}
    units: dict[str, str] = {}
    occurrences: list[tuple[str, str, str, dict[str, str], str]] = []
    for element, namespaces in _elements(BytesIO(doc)):
        if element.tag == CONTEXT:
            match = _context(element, lei, start, end)
            if match:
                key, instant = match
                if key in contexts:
                    raise ValueError("Repeated eligible ESEF context ID")
                contexts[key] = instant
        elif element.tag == UNIT:
            measures = element.findall(f"{XBRL}measure")
            if len(measures) != 1 or len(element) != 1:
                continue
            uri, measure = _qualified(measures[0].text or "", namespaces)
            if uri == ISO_4217 and re.fullmatch(r"[A-Z]{3}", measure):
                units[element.attrib["id"]] = measure
            elif uri == XBRL[1:-1] and measure == "shares":
                units[element.attrib["id"]] = "shares"
        else:
            name = element.get("name", "")
            uri, concept = _qualified(name, namespaces)
            if concept not in concepts or uri is None or not IFRS_URI.fullmatch(uri):
                continue
            if element.get(NIL) in {"true", "1"}:
                continue
            transform = element.get("format", "")
            transform_uri, _ = _qualified(transform, namespaces)
            if transform and (transform_uri is None or not TRANSFORM_URI.fullmatch(transform_uri)):
                continue
            occurrences.append(
                (
                    concept,
                    element.get("contextRef", ""),
                    element.get("unitRef", ""),
                    dict(element.attrib),
                    "".join(element.itertext()).strip(),
                )
            )
    return tuple(
        InlineFact(
            concept,
            context,
            attributes.get("id"),
            units[unit],
            contexts[context],
            display,
            attributes.get("format", ""),
            attributes.get("scale", "0"),
            attributes.get("sign", ""),
            attributes.get("decimals"),
        )
        for concept, context, unit, attributes, display in occurrences
        if context in contexts and unit in units
    )


def extract_esef(
    payload: bytes, lei: str, start: date, end: date, concepts: Set[str]
) -> tuple[str, tuple[InlineFact, ...]]:
    if len(payload) > MAX_CONTAINER_BYTES:
        raise ValueError("ESEF package exceeds the download size limit")
    try:
        with ZipFile(BytesIO(payload)) as outer:
            member = _member(outer, (".html", ".xhtml", ".htm"), report=True)
            if member is not None:
                if member.file_size > MAX_XML_BYTES:
                    raise ValueError("ESEF report exceeds the XML size limit")
                doc = outer.read(member)
            else:
                nested = _member(outer, (".xbri", ".zip"), report=False)
                if nested is None or nested.file_size > MAX_CONTAINER_BYTES:
                    raise ValueError("ESEF archives do not contain a bounded report package")
                with ZipFile(BytesIO(outer.read(nested))) as archive:
                    member = _member(archive, (".html", ".xhtml", ".htm"), report=True)
                    if member is None or member.file_size > MAX_XML_BYTES:
                        raise ValueError("ESEF archive lacks a bounded report")
                    doc = archive.read(member)
        facts = _inline_facts(doc, lei, start, end, concepts)
    except (BadZipFile, ET.ParseError, KeyError) as error:
        raise ValueError("Invalid ESEF archive or Inline XBRL document") from error
    if not facts:
        raise ValueError(
            "ESEF report lacks eligible consolidated facts for the verified LEI and year"
        )
    return member.filename, facts
