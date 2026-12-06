"""Bounded issuer evidence and reviewer-approved thesis changes for Execution challenges."""

import re
from collections.abc import Iterator
from datetime import date, datetime, timedelta
from typing import Literal
from uuid import UUID

from pydantic import Field, field_validator
from sqlalchemy import Integer, func, or_, select
from sqlalchemy.orm import Session, aliased
from sqlalchemy.sql.elements import ColumnElement

from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError
from portfolio_api.investment_thesis import publish_investment_thesis_revision
from portfolio_api.shared_exposures_agent import _primary_text, _sec_origin, _url
from portfolio_api.source_documents import SEC_PROVIDER_ID

THESIS_STREAM: Literal["investment-thesis"] = "investment-thesis"
CHALLENGE_SOURCE = "execution-challenge"
SOURCE_LIMIT = 18
CLAIM_LIMIT = 12
_RECENT_DAYS = 548
_MAX_ARCHIVE_BYTES = 1_500_000
_IGNORE_TERMS = frozenset(
    [
        "about",
        "against",
        "because",
        "change",
        "company",
        "could",
        "does",
        "from",
        "latest",
        "more",
        "over",
        "recommend",
        "should",
        "since",
        "that",
        "their",
        "these",
        "this",
        "were",
        "what",
        "when",
        "where",
        "which",
        "with",
        "would",
    ]
)
_WORDS = re.compile(r"\b[\w-]{4,}\b")
_SENTENCES = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9“\"])")
type Relationship = Literal["SUPPORTS", "CONTRADICTS", "CONTEXT"]


class ChallengeClaim(s.Contract):
    key: str
    statement: str
    claim_type: m.ThesisClaimType
    status: m.ThesisClaimStatus
    uncertainty: str | None


class ChallengeSource(s.Contract):
    key: str
    label: str
    detail: str
    source_url: str
    source_name: str
    published_at: date
    recorded_at: datetime
    relationship: Relationship = "CONTEXT"
    source_document_id: UUID | None = None
    reported_fundamental_observation_id: UUID | None = None

    @property
    def retained_primary(self) -> bool:
        return self.key.startswith(("fact:", "passage:", "archive:"))


class ChallengeThesisContext(s.Contract):
    base_revision_id: UUID | None
    stream_key: Literal["investment-thesis"] = THESIS_STREAM
    can_propose: bool
    claims: list[ChallengeClaim]
    evidence: list[ChallengeSource]


class ChallengeThesisProposal(s.Contract):
    claim_key: str | None = None
    statement: str = Field(min_length=12, max_length=900)
    rationale: str = Field(min_length=12, max_length=1200)
    uncertainty: str | None = Field(default=None, max_length=600)

    @field_validator("statement", "rationale", "uncertainty")
    @classmethod
    def reject_null_byte(cls, value: str | None) -> str | None:
        if value and "\x00" in value:
            raise ValueError("A thesis proposal cannot contain a NUL character.")
        return value


def _terms(text: str) -> set[str]:
    return {match.rstrip("s") for match in _WORDS.findall(text.casefold())} - _IGNORE_TERMS


def _claim_rows(db: Session, revision_id: UUID) -> list[m.InvestmentThesisClaim]:
    claim = m.InvestmentThesisClaim
    return list(
        db.scalars(select(claim).where(claim.revision_id == revision_id).order_by(claim.claim_key))
    )


def _claim_evidence(db: Session, claim_ids: list[UUID]) -> list[m.InvestmentThesisEvidence]:
    evidence = m.InvestmentThesisEvidence
    return list(
        db.scalars(select(evidence).where(evidence.claim_id.in_(claim_ids)).order_by(evidence.id))
    )


def _published_date(doc: m.SourceDocument) -> date | None:
    return doc.filed_at or doc.published_at


def _eligible_documents(company_id: UUID, at: datetime) -> tuple[ColumnElement[bool], ...]:
    doc = m.SourceDocument
    correction = aliased(doc)
    published = func.coalesce(doc.filed_at, doc.published_at)
    return (
        doc.company_id == company_id,
        doc.data_quality == "PASS",
        doc.recorded_at <= at,
        or_(doc.retrieved_at.is_(None), doc.retrieved_at <= at),
        published <= at.date(),
        ~select(correction.id)
        .where(
            correction.company_id == company_id,
            correction.supersedes_document_id == doc.id,
            correction.recorded_at <= at,
        )
        .exists(),
    )


def _eligible_facts(company_id: UUID, at: datetime) -> tuple[ColumnElement[bool], ...]:
    fact = m.ReportedFundamentalObservation
    correction = aliased(fact)
    return (
        fact.company_id == company_id,
        fact.data_quality == "PASS",
        fact.recorded_at <= at,
        fact.observed_at <= at,
        fact.filed_at <= at,
        fact.period_end <= at,
        ~select(correction.id)
        .where(
            correction.company_id == company_id,
            correction.supersedes_observation_id == fact.id,
            correction.recorded_at <= at,
        )
        .exists(),
    )


def _document_source(
    doc: m.SourceDocument, *, key: str, url: str, passage: str, recorded_at: datetime
) -> ChallengeSource | None:
    published = _published_date(doc)
    if not published:
        return None
    return ChallengeSource(
        key=key,
        label=doc.title,
        detail=passage[:650],
        source_url=url,
        source_name=doc.source_name,
        published_at=published,
        recorded_at=recorded_at,
        source_document_id=doc.id,
    )


def _fact_source(fact: m.ReportedFundamentalObservation) -> ChallengeSource | None:
    if fact.filed_at is None or not _url(fact.source_url):
        return None
    label = fact.metric.replace("_", " ").capitalize()
    value = format(fact.value, "f")
    if "." in value:
        value = value.rstrip("0").rstrip(".")
    return ChallengeSource(
        key=f"fact:{fact.id}",
        label=label,
        detail=(
            f"{fact.period_type.title()} {label.lower()}: {value} "
            f"{fact.currency or fact.unit} for period ending {fact.period_end.date()}. "
            f"Reported on {fact.filed_at.date()} ({fact.provider_id})."
        ),
        source_url=fact.source_url,
        source_name=fact.provider_id,
        published_at=fact.filed_at.date(),
        recorded_at=fact.recorded_at,
        reported_fundamental_observation_id=fact.id,
    )


def _issuer_ciks(db: Session, company_id: UUID, at: datetime) -> set[str]:
    mapping = m.CompanyProviderIdentifier
    return {
        str(int(value))
        for value in db.scalars(
            select(mapping.identifier_value).where(
                mapping.company_id == company_id,
                mapping.provider_id == SEC_PROVIDER_ID,
                mapping.identifier_type == "SEC_CIK",
                mapping.recorded_at <= at,
                mapping.effective_at <= at,
            )
        )
        if re.fullmatch(r"\d{1,10}", value)
    }


def _primary_issuer_url(doc: m.SourceDocument, value: str, ciks: set[str]) -> str | None:
    url = _url(value)
    if not url:
        return None
    if doc.provider_id == SEC_PROVIDER_ID:
        if not (
            _sec_origin(doc.canonical_url, ciks, doc.external_identifier)
            and _sec_origin(url, ciks, doc.external_identifier)
        ):
            return None
    elif url != doc.canonical_url:
        # A link found in an issuer's document does not inherit the issuer's provenance.
        return None
    return url


def _retained_passages(
    db: Session, company_id: UUID, at: datetime, terms: set[str], ciks: set[str]
) -> Iterator[ChallengeSource]:
    doc, inspection, raw = m.SourceDocument, m.FilingInspection, m.ExternalRawPayload
    published = func.coalesce(doc.filed_at, doc.published_at)
    dated = (
        *_eligible_documents(company_id, at),
        published >= at.date() - timedelta(days=_RECENT_DAYS),
    )
    for source, source_url, statements, recorded_at in db.execute(
        select(doc, inspection.source_url, inspection.statements, inspection.recorded_at)
        .join(inspection, inspection.source_document_id == doc.id)
        .where(*dated, inspection.recorded_at <= at)
        .order_by(published.desc(), doc.id)
        .limit(4)
    ):
        for index, statement in enumerate(statements[:30]):
            excerpt = " ".join((statement.get("excerpt") or "").split())
            url = _primary_issuer_url(source, statement.get("source") or source_url, ciks)
            if not (url and excerpt):
                continue
            evidence = _document_source(
                source,
                key=f"passage:{source.id}:{index}",
                url=url,
                passage=excerpt,
                recorded_at=recorded_at,
            )
            if evidence:
                yield evidence
    if not terms or not ciks:
        return
    archives = db.execute(
        select(doc, raw.id)
        .join(
            raw,
            (raw.source_document_batch_id == doc.batch_id)
            & (raw.source_record_id == "primary:" + doc.external_identifier),
        )
        .where(
            *dated,
            doc.provider_id == SEC_PROVIDER_ID,
            raw.provider_id == SEC_PROVIDER_ID,
            raw.content_encoding == "gzip",
            raw.media_type == "text/html",
            raw.retrieved_at <= at,
            func.length(raw.payload_bytes, type_=Integer) <= _MAX_ARCHIVE_BYTES,
        )
        .order_by(published.desc(), doc.id, raw.id)
        .limit(3)
    ).all()
    for source, raw_id in archives:
        primary = db.get(raw, raw_id)
        if primary is None or not primary.source_url:
            continue
        url = _primary_issuer_url(source, primary.source_url, ciks)
        if not url:
            continue
        body = _primary_text(primary.payload_bytes, primary.payload_sha256)
        if not body:
            continue
        relevant = (
            (len(terms & _terms(sentence)), index, sentence)
            for index, sentence in enumerate(_SENTENCES.split(body))
            if 55 < len(sentence) <= 650
        )
        for score, index, sentence in sorted(relevant, key=lambda match: (-match[0], match[1]))[:4]:
            if score:
                evidence = _document_source(
                    source,
                    key=f"archive:{raw_id}:{index}",
                    url=url,
                    passage=sentence,
                    recorded_at=primary.retrieved_at,
                )
                if evidence:
                    yield evidence


def _previous_claim_sources(
    db: Session,
    company_id: UUID,
    at: datetime,
    claims: list[ChallengeClaim],
    revision_id: UUID,
    ciks: set[str],
) -> list[ChallengeSource]:
    keys = {claim.key for claim in claims}
    claim_ids = [claim.id for claim in _claim_rows(db, revision_id) if claim.claim_key in keys]
    saved = _claim_evidence(db, claim_ids)
    doc, fact = m.SourceDocument, m.ReportedFundamentalObservation
    documents = {
        row.id: row
        for row in db.scalars(
            select(doc).where(
                *_eligible_documents(company_id, at),
                doc.id.in_([item.source_document_id for item in saved if item.source_document_id]),
            )
        )
    }
    facts = {
        row.id: row
        for row in db.scalars(
            select(fact).where(
                *_eligible_facts(company_id, at),
                fact.id.in_(
                    [
                        item.reported_fundamental_observation_id
                        for item in saved
                        if item.reported_fundamental_observation_id
                    ]
                ),
            )
        )
    }
    sources = []
    for old in saved:
        existing_fact = (
            facts.get(old.reported_fundamental_observation_id)
            if old.reported_fundamental_observation_id
            else None
        )
        evidence = _fact_source(existing_fact) if existing_fact else None
        document = documents.get(old.source_document_id) if old.source_document_id else None
        if evidence is None and document and old.excerpt:
            url = _primary_issuer_url(document, old.source_url or document.canonical_url, ciks)
            if url:
                evidence = _document_source(
                    document,
                    key=f"thesis-evidence:{old.id}",
                    url=url,
                    passage=old.excerpt,
                    recorded_at=document.recorded_at,
                )
        if evidence:
            sources.append(
                ChallengeSource.model_validate(
                    {**evidence.model_dump(), "relationship": old.relationship}
                )
            )
    return sources


def challenge_thesis_context(
    db: Session, company_id: UUID, at: datetime, *, question: str = ""
) -> ChallengeThesisContext:
    """Capture the accepted company thesis and bounded retained primary evidence atomically."""
    revision = m.InvestmentThesisRevision
    base = db.scalar(
        select(revision)
        .where(
            revision.company_id == company_id,
            revision.stream_key == THESIS_STREAM,
            revision.recorded_at <= at,
            revision.observed_at <= at,
        )
        .order_by(revision.revision_number.desc())
        .limit(1)
    )
    active = base is not None and base.security_id is None and base.status == "PUBLISHED"
    terms = _terms(question)
    all_claims = _claim_rows(db, base.id) if base and active else []
    claims = [
        ChallengeClaim(
            key=claim.claim_key,
            statement=claim.statement,
            claim_type=m.ThesisClaimType(claim.claim_type),
            status=m.ThesisClaimStatus(claim.status),
            uncertainty=claim.uncertainty,
        )
        for claim in sorted(
            all_claims,
            key=lambda claim: (
                claim.status not in {"ACTIVE", "UNDER_REVIEW"},
                -len(terms & _terms(claim.statement)),
                claim.claim_key,
            ),
        )[:CLAIM_LIMIT]
    ]
    ciks = _issuer_ciks(db, company_id, at)
    evidence = (
        _previous_claim_sources(db, company_id, at, claims, base.id, ciks)
        if base and claims
        else []
    )
    evidence.extend(_retained_passages(db, company_id, at, terms, ciks))
    fact = m.ReportedFundamentalObservation
    periods = db.scalars(
        select(fact)
        .where(
            *_eligible_facts(company_id, at), fact.period_end >= at - timedelta(days=_RECENT_DAYS)
        )
        .order_by(fact.period_end.desc(), fact.mapping_priority, fact.source_priority, fact.id)
        .limit(48)
    )
    for observation in periods:
        if source := _fact_source(observation):
            evidence.append(source)
    ranked = sorted(
        evidence,
        key=lambda item: (
            -len(terms & _terms(item.label + " " + item.detail)),
            -item.published_at.toordinal(),
            item.key,
        ),
    )
    selected: dict[str, ChallengeSource] = {}
    # Keep a primary source and an explicitly recorded counterargument when available.
    for item in (
        *[source for source in ranked if source.relationship == "CONTRADICTS"][:1],
        *[source for source in ranked if source.retained_primary][:1],
        *ranked,
    ):
        if len(selected) >= SOURCE_LIMIT:
            break
        selected.setdefault(item.key, item)
    return ChallengeThesisContext(
        base_revision_id=base.id if base else None,
        can_propose=any(source.retained_primary for source in selected.values())
        and (
            base is None
            or (
                active
                and (
                    not all_claims
                    or any(claim.status in {"ACTIVE", "UNDER_REVIEW"} for claim in claims)
                )
            )
        ),
        claims=claims,
        evidence=list(selected.values()),
    )


def validate_challenge_thesis_proposal(
    context: ChallengeThesisContext,
    proposal: ChallengeThesisProposal,
    evidence: list[ChallengeSource],
) -> None:
    claims = {claim.key: claim for claim in context.claims}
    if not context.can_propose:
        raise DomainError("The captured thesis has no eligible claim to revise.", 422)
    target = claims.get(proposal.claim_key) if proposal.claim_key else None
    if (claims or proposal.claim_key is not None) and (
        target is None or target.status not in {"ACTIVE", "UNDER_REVIEW"}
    ):
        raise DomainError("Choose one current claim from the captured thesis.", 422)
    if (
        target is not None
        and target.statement == proposal.statement
        and target.uncertainty == proposal.uncertainty
    ):
        raise DomainError("The proposal does not change the selected thesis claim.", 422)
    known = {item.key: item.model_dump(exclude={"relationship"}) for item in context.evidence}
    if len({source.key for source in evidence}) != len(evidence) or any(
        source.model_dump(exclude={"relationship"}) != known.get(source.key) for source in evidence
    ):
        raise DomainError("Citations must match retained sources in the captured review.", 422)
    if not any(item.relationship == "SUPPORTS" and item.retained_primary for item in evidence):
        raise DomainError(
            "A thesis change requires retained primary evidence supporting the new statement.",
            422,
        )


def _preserved_evidence(
    old: m.InvestmentThesisEvidence, *, changed_claim: bool
) -> s.InvestmentThesisEvidenceInput:
    return s.InvestmentThesisEvidenceInput(
        relationship=m.ThesisEvidenceRelationship.CONTEXT
        if changed_claim
        else m.ThesisEvidenceRelationship(old.relationship),
        source_document_id=old.source_document_id,
        reported_fundamental_observation_id=old.reported_fundamental_observation_id,
        source_name=old.source_name,
        external_identifier=old.external_identifier,
        source_url=old.source_url,
        published_at=old.published_at,
        excerpt=old.excerpt,
        note=old.note,
    )


def accept_challenge_thesis(
    db: Session,
    *,
    company_id: UUID,
    challenge_id: UUID,
    context: ChallengeThesisContext,
    proposal: ChallengeThesisProposal,
    evidence: list[ChallengeSource],
    reviewer: str,
    at: datetime,
) -> UUID:
    """Publish the approved claim against its original base through the canonical writer."""
    validate_challenge_thesis_proposal(context, proposal, evidence)
    base = (
        db.get(m.InvestmentThesisRevision, context.base_revision_id)
        if context.base_revision_id
        else None
    )
    if context.base_revision_id and (
        base is None
        or base.company_id != company_id
        or base.stream_key != THESIS_STREAM
        or base.security_id is not None
        or base.status != "PUBLISHED"
    ):
        raise DomainError("The thesis base is no longer available for this company.", 409)
    doc, fact = m.SourceDocument, m.ReportedFundamentalObservation
    eligible_documents = set(
        db.scalars(
            select(doc.id).where(
                *_eligible_documents(company_id, at),
                doc.id.in_(
                    [source.source_document_id for source in evidence if source.source_document_id]
                ),
            )
        )
    )
    eligible_facts = set(
        db.scalars(
            select(fact.id).where(
                *_eligible_facts(company_id, at),
                fact.id.in_(
                    [
                        source.reported_fundamental_observation_id
                        for source in evidence
                        if source.reported_fundamental_observation_id
                    ]
                ),
            )
        )
    )
    if any(
        source.source_document_id not in eligible_documents
        and source.reported_fundamental_observation_id not in eligible_facts
        for source in evidence
    ):
        raise DomainError(
            "A cited source changed since this challenge. Run a fresh challenge before accepting.",
            409,
        )
    supporting = next(
        source
        for source in evidence
        if source.relationship == "SUPPORTS" and source.retained_primary
    )
    receipt = f"{CHALLENGE_SOURCE}:{challenge_id}"
    new_evidence = [
        s.InvestmentThesisEvidenceInput.model_validate(
            {
                "relationship": source.relationship,
                "source_document_id": source.source_document_id,
                "reported_fundamental_observation_id": source.reported_fundamental_observation_id,
                "source_name": source.source_name,
                "external_identifier": source.key,
                "source_url": source.source_url,
                "published_at": source.published_at,
                "excerpt": source.detail,
            }
        )
        for source in evidence
    ]
    new_evidence.append(
        s.InvestmentThesisEvidenceInput(
            relationship=m.ThesisEvidenceRelationship.CONTEXT,
            source_name="Execution challenge review",
            external_identifier=receipt,
        )
    )
    old_claims = _claim_rows(db, base.id) if base else []
    old_evidence = _claim_evidence(db, [claim.id for claim in old_claims]) if old_claims else []
    claims: list[s.InvestmentThesisClaimInput] = []
    for old in old_claims:
        changed = old.claim_key == proposal.claim_key
        citations = [
            _preserved_evidence(item, changed_claim=changed)
            for item in old_evidence
            if item.claim_id == old.id
        ]
        if changed:
            cited_ptrs = {
                (item.source_document_id, item.reported_fundamental_observation_id, item.excerpt)
                for item in new_evidence
                if item.source_document_id or item.reported_fundamental_observation_id
            }
            citations = [
                item
                for item in citations
                if (item.source_document_id, item.reported_fundamental_observation_id, item.excerpt)
                not in cited_ptrs
            ]
            citations.extend(new_evidence)
        if len(citations) > 100:
            raise DomainError("This claim already has the maximum number of evidence links.", 422)
        claims.append(
            s.InvestmentThesisClaimInput(
                claim_key=old.claim_key,
                claim_type=m.ThesisClaimType(old.claim_type),
                status=m.ThesisClaimStatus(old.status),
                statement=proposal.statement if changed else old.statement,
                confidence=m.ResearchConfidence(old.confidence),
                uncertainty=proposal.uncertainty if changed else old.uncertainty,
                evidence=citations,
            )
        )
    if not old_claims and proposal.claim_key is None:
        claims.append(
            s.InvestmentThesisClaimInput(
                claim_key="execution-review-finding",
                claim_type=m.ThesisClaimType.IMPORTANT_DEVELOPMENT,
                statement=proposal.statement,
                uncertainty=proposal.uncertainty,
                evidence=new_evidence,
            )
        )
    elif not any(claim.claim_key == proposal.claim_key for claim in claims):
        raise DomainError("The exact source claim could not be resolved.", 409)
    value = s.InvestmentThesisRevisionPublishContract(
        contract_type="InvestmentThesisContractV1",
        contract_version="1.1.0",
        company_id=company_id,
        stream_key=THESIS_STREAM,
        external_revision_id=receipt,
        supersedes_revision_id=context.base_revision_id,
        author_id=reviewer,
        source_id=CHALLENGE_SOURCE,
        source_reference=supporting.source_url,
        observed_at=at,
        thesis_statement=base.thesis_statement if base else proposal.statement,
        confidence=m.ResearchConfidence(base.confidence)
        if base
        else m.ResearchConfidence.UNASSESSED,
        rationale=proposal.rationale,
        uncertainty=base.uncertainty if base else proposal.uncertainty,
        claims=claims,
    )
    published, _ = publish_investment_thesis_revision(db, value)
    return published.id
