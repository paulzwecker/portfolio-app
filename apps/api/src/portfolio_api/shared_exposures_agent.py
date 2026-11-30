"""Find shared economic dependencies in the retained evidence for actual holdings."""

import gzip
import hashlib
import re
import zlib
from collections import defaultdict
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from io import BytesIO
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

from sqlalchemy import Integer, func, or_, select
from sqlalchemy.orm import Session

from portfolio_api import model_narrative
from portfolio_api.domain import models as m
from portfolio_api.domain import queries as q
from portfolio_api.domain import schemas as s
from portfolio_api.earnings_release_source import visible_text
from portfolio_api.investment_thesis import thesis_revision_read
from portfolio_api.source_documents import SEC_ARCHIVES_BASE, SEC_PROVIDER_ID

# A theme needs both a business driver and an economic channel in the same passage.
# Company names, tickers and GICS sectors never establish a link.
_THEMES = {
    "ai-infrastructure": (
        "AI infrastructure demand",
        r"\b(?:artificial intelligence|AI|accelerated computing|"
        r"data[ -]cent(?:er|re)s?|hyperscalers?)\b",
        r"\b(?:accelerators?|GPUs?|fabs?|foundr(?:y|ies)|lithography|infrastructure|servers?|"
        r"data[ -]cent(?:er|re)s?|chip\w*|semiconductors?|compute capacity)\b",
    ),
    "semiconductor-investment": (
        "Semiconductor capacity investment",
        r"\b(?:wafer\w*|semiconductors?|foundr(?:y|ies)|fabs?|lithography|EUV)\b",
        r"\b(?:capex|capital (?:expenditure|investment|spending)\w*|capacity|orders?|"
        r"equipment spending|utili[sz]ation)\b",
    ),
    "payments-volume": (
        "Merchant payment volume",
        r"\b(?:payments?|acquir(?:er|ing)|merchant\w*|cardholders?)\b",
        r"\b(?:processed volume|payment volume|cross.border volume|transactions?|merchant sales)\b",
    ),
    "travel-demand": (
        "Travel demand",
        r"\b(?:travel|hotel\w*|room nights?|accommodation\w*|airline\w*)\b",
        r"\b(?:bookings?|travel demand|room nights?|occupancy|passenger volume)\b",
    ),
}
_CHANNEL = re.compile(
    r"\b(?:demand|spend\w*|order\w*|revenue\w*|sales|volume\w*|growth|grew|grow\w*|"
    r"declin\w*|increase\w*|decreas\w*|invest\w*|capacit\w*|utili[sz]\w*|"
    r"driv\w*|drove|driven|depend\w*|expos\w*|risk\w*|supply|bookings?|"
    r"accelerat\w*|slow\w*|margin\w*|outlook)\b",
    re.I,
)
_PATTERNS = {key: (re.compile(a, re.I), re.compile(b, re.I)) for key, (_, a, b) in _THEMES.items()}
_SENTENCES = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9“\"])|[\r\n]+")
_MAX_PLAIN = 4_000_000
_MAX_COMPRESSED = 1_500_000


class ExposureEvidence(s.Contract):
    kind: Literal["ACCEPTED_CONDITION", "ISSUER_DISCLOSURE"]
    title: str
    excerpt: str
    locator: str
    url: str
    published_on: date | None
    model_id: UUID | None = None
    model_revision_id: UUID | None = None
    claim_key: str | None = None
    relationship: Literal["SUPPORTS", "CONTRADICTS", "CONTEXT"] = "CONTEXT"


class ExposureHolding(s.Contract):
    basis: Literal["REVIEWED_CONDITION", "ISSUER_STATEMENT"]
    company_id: UUID
    name: str
    tickers: list[str]
    weight: s.FixedDecimal | None
    evidence: list[ExposureEvidence]


class ExposureTheme(s.Contract):
    key: str
    label: str
    company_count: int
    portfolio_weight: s.FixedDecimal | None
    holdings: list[ExposureHolding]


class ExposureCoverage(s.Contract):
    company_id: UUID
    name: str
    status: Literal["MATCHED", "SEARCHED", "NO_EVIDENCE"]
    reason: str
    review_leads: list[ExposureEvidence]


class SharedExposuresResult(s.Contract):
    portfolio_id: UUID
    snapshot_id: UUID | None
    holdings_as_of: datetime | None
    valuation_as_of: datetime | None
    holdings_freshness: str
    status: Literal["READY", "PARTIAL", "UNAVAILABLE"]
    holding_count: int
    reviewed_count: int
    standalone_count: int
    themes: list[ExposureTheme]
    coverage: list[ExposureCoverage]
    limitations: list[str]


def _url(value: str | None) -> str | None:
    if not value:
        return None
    try:
        url = urlsplit(value)
        if url.scheme == "https" and url.hostname and not url.username and not url.password:
            return value
    except ValueError:
        pass
    return None


_DENIAL = re.compile(
    r"\b(?:no (?:material |direct |significant )?(?:exposure|reliance|dependence)|"
    r"(?:not|never) (?:materially |significantly |directly )?"
    r"(?:depend|rely|exposed|affected|influenced)|"
    r"(?:immaterial|unrelated|unaffected|independent of)|does not affect|do not affect)\b",
    re.I,
)
_UNATTRIBUTED = re.compile(
    r"\b(?:competitors?|other companies|peers?|third.part(?:y|ies)|forward.looking statements|"
    r"for illustrat\w*|for example|in the industry|industry.wide|industry (?:demand|spending))\b",
    re.I,
)
_OWN_BUSINESS = re.compile(
    r"\b(?:our|the company.s) (?:[\w-]+ ){0,3}(?:business|revenue|sales|orders?|customers?|"
    r"systems?|products?|servers?|chips?|accelerators?|capacity|volume|bookings?|margins?|"
    r"equipment|spend\w*|capex|fab\w*|invest\w*)\b|"
    r"\bwe (?:sold|invested|increased|expanded|shipped|derived|generated|recorded|"
    r"attribut\w*|depend|rely)\b",
    re.I,
)


def _affirmative(evidence: ExposureEvidence) -> bool:
    if evidence.relationship == "CONTRADICTS" or _DENIAL.search(evidence.excerpt):
        return False
    if evidence.kind == "ACCEPTED_CONDITION":
        return True
    return bool(
        _OWN_BUSINESS.search(evidence.excerpt) and not _UNATTRIBUTED.search(evidence.excerpt)
    )


def _sec_origin(url: str, ciks: set[str], accession: str) -> bool:
    if not re.fullmatch(r"\d{10}-\d{2}-\d{6}", accession):
        return False
    directory = re.escape(SEC_ARCHIVES_BASE)
    match = re.fullmatch(rf"{directory}/(\d+)/{accession.replace('-', '')}/[\w.-]+", url)
    return bool(match and str(int(match[1])) in ciks)


def _display_evidence(rows: list[ExposureEvidence]) -> list[ExposureEvidence]:
    ordered = sorted(
        rows,
        key=lambda ev: (
            not _affirmative(ev),
            ev.kind != "ACCEPTED_CONDITION",
            -(ev.published_on or date.min).toordinal(),
            ev.url,
            ev.locator,
            ev.excerpt,
        ),
    )
    selected = ordered[:5]
    contrary = next(
        (e for e in ordered if e.relationship == "CONTRADICTS" or _DENIAL.search(e.excerpt)), None
    )
    if contrary is not None and contrary not in selected:
        selected[-1] = contrary
    return selected


def _matches(passage: str) -> Iterator[tuple[str, str]]:
    """Return a short original passage, scoped around the terms that matched."""
    for sentence in _SENTENCES.split(passage):
        sentence = " ".join(sentence.split())
        for key, (driver, channel) in _PATTERNS.items():
            for anchor in driver.finditer(sentence):
                # Avoid joining distant table cells or unrelated risks in a flattened filing.
                start = max(sentence.rfind(" ", 0, max(0, anchor.start() - 115)) + 1, 0)
                end = sentence.find(" ", anchor.end() + 180)
                end = len(sentence) if end < 0 else end
                excerpt = sentence[start:end][:480]
                if channel.search(excerpt) and _CHANNEL.search(excerpt):
                    # Generic 'data center' by itself is insufficient to imply AI demand.
                    if key == "ai-infrastructure" and not re.search(
                        r"\b(?:AI|artificial intelligence|accelerated computing|GPU\w*)\b",
                        excerpt,
                        re.I,
                    ):
                        continue
                    yield key, excerpt
                    break


def _primary_text(payload: bytes, digest: str) -> str | None:
    try:
        with gzip.GzipFile(fileobj=BytesIO(payload)) as archive:
            raw = archive.read(_MAX_PLAIN + 1)
        if len(raw) > _MAX_PLAIN or hashlib.sha256(raw).hexdigest() != digest:
            return None
        return visible_text(raw)
    except (OSError, EOFError, ValueError, zlib.error):
        return None


def _disclosure_evidence(
    db: Session, company_id: UUID, cutoff: datetime
) -> tuple[list[tuple[str, ExposureEvidence]], int, int]:
    document, inspected, raw = m.SourceDocument, m.FilingInspection, m.ExternalRawPayload
    published = func.coalesce(document.filed_at, document.published_at)
    dated = (
        document.company_id == company_id,
        document.data_quality == "PASS",
        document.recorded_at <= cutoff,
        or_(document.retrieved_at.is_(None), document.retrieved_at <= cutoff),
        published.between(cutoff.date() - timedelta(days=548), cutoff.date()),
    )
    mapping = m.CompanyProviderIdentifier
    ciks = {
        str(int(value))
        for value in db.scalars(
            select(mapping.identifier_value).where(
                mapping.company_id == company_id,
                mapping.provider_id == SEC_PROVIDER_ID,
                mapping.identifier_type == "SEC_CIK",
                mapping.recorded_at <= cutoff,
                mapping.effective_at <= cutoff,
            )
        )
        if re.fullmatch(r"\d{1,10}", value)
    }
    hits: list[tuple[str, ExposureEvidence]] = []
    inspected_ids: set[UUID] = set()
    reviewed = 0
    skipped = 0
    for doc, url, statements in db.execute(
        select(document, inspected.source_url, inspected.statements)
        .join(inspected, inspected.source_document_id == document.id)
        .where(*dated, inspected.recorded_at <= cutoff)
        .order_by(published.desc(), document.id)
        .limit(3)
    ):
        if doc.provider_id == SEC_PROVIDER_ID and not _sec_origin(
            doc.canonical_url, ciks, doc.external_identifier
        ):
            skipped += 1
            continue
        usable = False
        for statement in statements:
            source = _url(statement.get("source") or url)
            passage = statement.get("excerpt")
            if not source or not isinstance(passage, str) or not passage.strip():
                continue
            # A third-party link inside an SEC filing does not inherit the issuer's identity.
            # Independently reviewed issuer releases are considered under their own document.
            if doc.provider_id == SEC_PROVIDER_ID:
                if not _sec_origin(source, ciks, doc.external_identifier):
                    continue
            elif (
                not _url(doc.canonical_url)
                or urlsplit(source).hostname != urlsplit(doc.canonical_url).hostname
            ):
                continue
            usable = True
            for key, quote in _matches(passage):
                hits.append(
                    (
                        key,
                        ExposureEvidence(
                            kind="ISSUER_DISCLOSURE",
                            title=doc.title,
                            excerpt=quote,
                            locator=statement.get("topic") or "Reviewed filing passage",
                            url=source,
                            published_on=(doc.filed_at or doc.published_at)
                            if source == url
                            else None,
                        ),
                    )
                )
        if usable:
            reviewed += 1
            inspected_ids.add(doc.id)
        elif statements:
            skipped += 1

    # Use archived primary bytes for recent SEC documents that lack a reviewed excerpt.
    # Fetch metadata first so oversized blobs never travel to the worker.
    archive_rows = db.execute(
        select(document, raw.id, func.length(raw.payload_bytes, type_=Integer))
        .join(
            raw,
            (raw.source_document_batch_id == document.batch_id)
            & (raw.source_record_id == "primary:" + document.external_identifier),
        )
        .where(
            *dated,
            document.provider_id == SEC_PROVIDER_ID,
            raw.provider_id == SEC_PROVIDER_ID,
            raw.content_encoding == "gzip",
            raw.media_type == "text/html",
            raw.retrieved_at <= cutoff,
            document.id.not_in(inspected_ids),
        )
        .order_by(published.desc(), document.id, raw.id)
        .limit(2)
    ).all()
    for doc, payload_id, length in archive_rows:
        if length > _MAX_COMPRESSED or not _sec_origin(
            doc.canonical_url, ciks, doc.external_identifier
        ):
            skipped += 1
            continue
        primary_url, digest, payload = db.execute(
            select(raw.source_url, raw.payload_sha256, raw.payload_bytes).where(
                raw.id == payload_id
            )
        ).one()
        if not primary_url or not _sec_origin(primary_url, ciks, doc.external_identifier):
            skipped += 1
            continue
        body = _primary_text(payload, digest)
        if not body:
            skipped += 1
            continue
        reviewed += 1
        # Retain an affirmative example and a potential contradiction/lead per theme.
        retained: set[tuple[str, bool]] = set()
        for key, quote in _matches(body):
            ev = ExposureEvidence(
                kind="ISSUER_DISCLOSURE",
                title=doc.title,
                excerpt=quote,
                locator=f"SEC primary filing · {doc.external_identifier}",
                url=primary_url,
                published_on=doc.filed_at or doc.published_at,
            )
            identity = (key, _affirmative(ev))
            if identity not in retained:
                hits.append((key, ev))
                retained.add(identity)
    return hits, reviewed, skipped


def _condition_evidence(
    db: Session, company_id: UUID, listing_ids: set[UUID], cutoff: datetime
) -> tuple[list[tuple[str, ExposureEvidence]], int]:
    model, thesis = m.FinancialModel, m.InvestmentThesisRevision
    streams = db.scalars(
        select(thesis.stream_key)
        .where(
            thesis.company_id == company_id,
            thesis.stream_key.startswith(model_narrative.STREAM_PREFIX),
            thesis.observed_at <= cutoff,
            thesis.recorded_at <= cutoff,
        )
        .distinct()
    ).all()
    candidate_models = {key.rsplit(":", 1)[0] for key in streams}
    if not candidate_models:
        return [], 0
    hits: list[tuple[str, ExposureEvidence]] = []
    reviewed = 0
    for identity in db.scalars(
        select(model.id)
        .where(model.company_id == company_id, model.valuation_listing_id.in_(listing_ids))
        .order_by(model.id)
    ):
        if f"{model_narrative.STREAM_PREFIX}{identity}" not in candidate_models:
            continue
        narrative = model_narrative.read_narrative(db, identity, cutoff=cutoff)
        for condition in narrative.conditions:
            row = db.get(thesis, condition.thesis_revision_id)
            if row is None:
                continue
            revision = thesis_revision_read(db, row)
            claim = next((c for c in revision.claims if c.claim_key == condition.claim_key), None)
            if not claim or claim.status.value not in {"ACTIVE", "UNDER_REVIEW"}:
                continue
            reviewed += 1
            for source in claim.evidence:
                link = _url(
                    str(
                        source.source_url
                        or source.source_document_url
                        or (
                            source.reported_fundamental.source_url
                            if source.reported_fundamental
                            else ""
                        )
                        or ""
                    )
                )
                if not link or (source.published_at and source.published_at > cutoff.date()):
                    continue
                if (source.external_identifier or "").startswith(
                    (model_narrative.BINDING_PREFIX, model_narrative.REVIEW_RECEIPT_PREFIX)
                ):
                    continue
                for key, quote in _matches(claim.statement):
                    locator = source.note or source.excerpt or source.source_name
                    hits.append(
                        (
                            key,
                            ExposureEvidence(
                                kind="ACCEPTED_CONDITION",
                                title=source.source_name,
                                excerpt=quote,
                                locator=f"{condition.scenario} · {condition.label} · {locator}",
                                url=link,
                                published_on=source.published_at,
                                model_id=identity,
                                model_revision_id=condition.model_revision_id,
                                claim_key=claim.claim_key,
                                relationship=source.relationship.value,
                            ),
                        )
                    )
    return hits, reviewed


def analyze_shared_exposures(
    session: Session, portfolio_id: UUID, *, as_of: datetime | None = None
) -> SharedExposuresResult:
    cutoff = as_of or datetime.now(UTC)
    overview = q.overview(session, portfolio_id, as_of=cutoff)
    snapshot = overview.snapshot
    standalone = sum(
        p.quantity is not None and p.quantity > 0 for p in overview.standalone_positions
    )
    result = SharedExposuresResult(
        portfolio_id=portfolio_id,
        snapshot_id=snapshot.id if snapshot else None,
        holdings_as_of=snapshot.effective_at if snapshot else None,
        valuation_as_of=max(
            (
                v
                for v in (
                    overview.market_data_through,
                    overview.fx_data_through,
                    snapshot.effective_at if snapshot else None,
                )
                if v
            ),
            default=None,
        ),
        holdings_freshness=overview.holdings_freshness,
        status="UNAVAILABLE",
        holding_count=0,
        reviewed_count=0,
        standalone_count=standalone,
        themes=[],
        coverage=[],
        limitations=[],
    )
    if not snapshot or snapshot.completeness != "COMPLETE":
        result.limitations.append("A complete current holdings snapshot is required.")
        return result
    groups: dict[str, list[ExposureHolding]] = defaultdict(list)
    skipped_archives = 0
    for item in sorted(
        overview.companies, key=lambda company: (company.company.name, str(company.company.id))
    ):
        positions = [pos for pos in item.positions if pos.quantity is not None and pos.quantity > 0]
        if not positions:
            continue
        company = item.company
        accepted, conditions = _condition_evidence(
            session, company.id, {p.listing_id for p in positions}, cutoff
        )
        disclosures, documents, skipped = _disclosure_evidence(session, company.id, cutoff)
        skipped_archives += skipped
        by_theme: dict[str, list[ExposureEvidence]] = defaultdict(list)
        for key, evidence in [*accepted, *disclosures]:
            if evidence not in by_theme[key]:
                by_theme[key].append(evidence)
        qualified = {
            key: rows for key, rows in by_theme.items() if any(_affirmative(e) for e in rows)
        }
        leads = [e for rows in by_theme.values() for e in rows if not _affirmative(e)]
        if conditions or documents:
            result.reviewed_count += 1
        result.coverage.append(
            ExposureCoverage(
                company_id=company.id,
                name=company.name,
                status="MATCHED"
                if qualified
                else "SEARCHED"
                if conditions or documents
                else "NO_EVIDENCE",
                review_leads=leads[:3],
                reason=f"{conditions} active sourced conditions · {documents} disclosures searched"
                + (f" · {skipped} unverified or unreadable sources" if skipped else ""),
            )
        )
        weights = [p.portfolio_weight for p in positions if p.portfolio_weight is not None]
        weight = (
            sum(weights, Decimal(0))
            if len(weights) == len(positions) and overview.valuation_status == "VALUED"
            else None
        )
        for key, evidence_rows in qualified.items():
            groups[key].append(
                ExposureHolding(
                    basis="REVIEWED_CONDITION"
                    if any(
                        e.kind == "ACCEPTED_CONDITION" and _affirmative(e) for e in evidence_rows
                    )
                    else "ISSUER_STATEMENT",
                    company_id=company.id,
                    name=company.name,
                    tickers=sorted({p.ticker for p in positions}),
                    weight=weight,
                    evidence=_display_evidence(evidence_rows),
                )
            )
    result.holding_count = len(result.coverage) + standalone
    for key, (label, _, _) in _THEMES.items():
        holdings = groups[key]
        if len(holdings) < 2:
            continue
        weights = [h.weight for h in holdings if h.weight is not None]
        result.themes.append(
            ExposureTheme(
                key=key,
                label=label,
                company_count=len(holdings),
                portfolio_weight=sum(weights, Decimal(0))
                if len(weights) == len(holdings)
                else None,
                holdings=holdings,
            )
        )
    result.themes.sort(key=lambda t: (-t.company_count, t.key))
    if result.holding_count == 0:
        result.limitations.append("The snapshot contains no positive holdings to review.")
        return result
    result.status = "READY"
    if standalone:
        result.limitations.append(
            f"{standalone} standalone listing(s) have no issuer look-through."
        )
    if result.reviewed_count < len(result.coverage):
        result.limitations.append(
            "Some held companies have no eligible stored passages or active conditions."
        )
    if skipped_archives:
        result.limitations.append(
            f"{skipped_archives} filing source(s) failed origin, content or size checks."
        )
    if overview.valuation_status != "VALUED":
        result.limitations.append("Portfolio weights are unavailable with incomplete prices or FX.")
    if overview.holdings_freshness == "STALE":
        result.limitations.append("The holdings snapshot is stale.")
    if result.limitations:
        result.status = "PARTIAL"
    result.limitations.append(
        "Weights show the holdings named by a review theme. Themes can overlap. "
        "Economic sensitivity and potential losses require separate estimates."
    )
    result.limitations.append(
        "Screened AI infrastructure, semiconductor capacity, merchant payments and travel "
        "using active model conditions and up to five recent disclosures per issuer."
    )
    return result
