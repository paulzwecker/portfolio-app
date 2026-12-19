"""Reviewer editing of authored text only. Evidence and identity come from the server."""

from datetime import UTC, datetime
from uuid import UUID, uuid4

from pydantic import Field, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from portfolio_api import model_narrative
from portfolio_api.domain import models as m
from portfolio_api.domain import schemas as s
from portfolio_api.domain.services import DomainError


class ClaimText(s.Contract):
    statement: str = Field(min_length=1, max_length=8000)
    uncertainty: str | None = Field(default=None, max_length=2000)


class ThesisEdit(s.Contract):
    stream_key: str = Field(min_length=1, max_length=240)
    base_id: UUID | None
    target_model_revision_id: UUID | None = None
    thesis_statement: str = Field(min_length=1, max_length=12000)
    rationale: str = Field(min_length=1, max_length=8000)
    uncertainty: str | None = Field(default=None, max_length=4000)
    claims: dict[str, ClaimText] = Field(max_length=200)
    new_breakers: list[ClaimText] = Field(default_factory=list, max_length=20)


def latest(
    db: Session, company_id: UUID, stream_key: str, base_id: UUID | None
) -> m.InvestmentThesisRevision | None:
    table = m.InvestmentThesisRevision
    row = db.scalar(
        select(table)
        .where(table.company_id == company_id, table.stream_key == stream_key)
        .order_by(table.revision_number.desc())
        .limit(1)
    )
    if (row.id if row else None) != base_id:
        raise DomainError("The thesis changed. Reopen this company.", 409)
    return row


def publication(
    db: Session, company_id: UUID, reviewer: str, edit: ThesisEdit
) -> s.InvestmentThesisRevisionPublishContract:
    prior = latest(db, company_id, edit.stream_key, edit.base_id)
    brief = edit.stream_key.casefold().startswith(model_narrative.BRIEF_PREFIX)
    if (
        (not prior and edit.stream_key != "company-thesis")
        or (prior and prior.status != "PUBLISHED")
        or edit.stream_key.casefold().startswith(model_narrative.STREAM_PREFIX)
    ):
        raise DomainError("Choose an active thesis or start a company thesis.", 422)
    if brief and (not edit.uncertainty or edit.new_breakers):
        raise DomainError("Model briefs require a breaker and evidence for each claim.", 422)
    target = edit.stream_key
    base = edit.base_id
    if edit.target_model_revision_id:
        if not brief or not prior:
            raise DomainError("Select an existing model brief.", 422)
        model_id = UUID(edit.stream_key.split(":")[1])
        model = db.get(m.FinancialModel, model_id, with_for_update=True)
        if (
            not model
            or model.company_id != company_id
            or model.current_revision_id != edit.target_model_revision_id
        ):
            raise DomainError("Model changed. Reload the company.", 409)
        target = f"{model_narrative.BRIEF_PREFIX}{model_id}:{model.current_revision_id}"
        if target != edit.stream_key:
            newer = db.scalar(
                select(m.InvestmentThesisRevision.id)
                .where(
                    m.InvestmentThesisRevision.company_id == company_id,
                    m.InvestmentThesisRevision.stream_key.startswith(
                        f"{model_narrative.BRIEF_PREFIX}{model_id}:"
                    ),
                    m.InvestmentThesisRevision.recorded_at > prior.recorded_at,
                )
                .limit(1)
            )
            if newer:
                raise DomainError("A newer paper exists. Reload the company.", 409)
            latest(db, company_id, target, None)
            base = None
    claims = (
        list(
            db.scalars(
                select(m.InvestmentThesisClaim)
                .where(m.InvestmentThesisClaim.revision_id == prior.id)
                .order_by(m.InvestmentThesisClaim.claim_key)
            )
        )
        if prior
        else []
    )
    if set(edit.claims) != {c.claim_key for c in claims}:
        raise DomainError("The claim list changed.", 409)
    if (
        prior
        and not edit.new_breakers
        and (
            (prior.thesis_statement, prior.rationale, prior.uncertainty)
            == (edit.thesis_statement, edit.rationale, edit.uncertainty)
            and all(
                (c.statement, c.uncertainty)
                == (edit.claims[c.claim_key].statement, edit.claims[c.claim_key].uncertainty)
                for c in claims
            )
        )
    ):
        raise DomainError("No text changed.", 422)

    # Reuse the exact stored citations. Never accept evidence, receipt IDs, security
    # or confidence from the editor, and do not resolve historical triggers again.
    rows = db.scalars(
        select(m.InvestmentThesisEvidence).where(
            m.InvestmentThesisEvidence.claim_id.in_([c.id for c in claims])
        )
    )
    evidence: dict[UUID, list[s.InvestmentThesisEvidenceInput]] = {}
    for item in rows:
        if brief and (item.external_identifier or "").casefold().startswith(
            model_narrative.REVIEW_RECEIPT_PREFIX
        ):
            continue
        evidence.setdefault(item.claim_id, []).append(
            s.InvestmentThesisEvidenceInput.model_validate(item)
        )
    try:
        return s.InvestmentThesisRevisionPublishContract.model_validate(
            dict(
                contract_type="InvestmentThesisContractV1",
                contract_version="1.1.0",
                company_id=company_id,
                security_id=prior.security_id if prior else None,
                stream_key=target,
                external_revision_id=str(uuid4()),
                supersedes_revision_id=base,
                author_id=reviewer,
                source_id="portfolio-editor",
                source_reference=f"thesis-revision:{prior.id}" if prior else "portfolio-editor",
                observed_at=datetime.now(UTC),
                confidence=prior.confidence if prior else "UNASSESSED",
                thesis_statement=edit.thesis_statement,
                rationale=edit.rationale,
                uncertainty=edit.uncertainty,
                claims=[
                    dict(
                        claim_key=c.claim_key,
                        claim_type=c.claim_type,
                        confidence=c.confidence,
                        status=c.status,
                        evidence=evidence.get(c.id, []),
                        **edit.claims[c.claim_key].model_dump(),
                    )
                    for c in claims
                ]
                + [
                    dict(
                        claim_key=f"breaker-{uuid4()}",
                        claim_type="THESIS_BREAKER",
                        **b.model_dump(),
                    )
                    for b in edit.new_breakers
                ],
            )
        )
    except ValidationError:
        raise DomainError("Invalid thesis document.", 422) from None
