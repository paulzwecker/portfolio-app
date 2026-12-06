from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session
from test_investment_thesis import contract

from portfolio_api.domain import models as m
from portfolio_api.domain.services import DomainError
from portfolio_api.execution_challenge_thesis import (
    ChallengeThesisProposal,
    accept_challenge_thesis,
    challenge_thesis_context,
    validate_challenge_thesis_proposal,
)
from portfolio_api.execution_review import _execution_thesis_revisions
from portfolio_api.investment_thesis import publish_investment_thesis_revision, thesis_revision_read


def _inspection(
    db: Session,
    company_id: UUID,
    at: datetime,
    *,
    supersedes: UUID | None = None,
) -> m.SourceDocument:
    document = m.SourceDocument(
        company_id=company_id,
        provider_id="issuer-ir",
        source_name="Issuer investor relations",
        external_identifier=str(uuid4()),
        document_type="EARNINGS_RELEASE",
        title="Issuer Q3 results",
        canonical_url="https://issuer.example.test/earnings-q3",
        published_at=at.date(),
        recorded_at=at,
        supersedes_document_id=supersedes,
    )
    db.add(document)
    db.flush()
    db.add(
        m.FilingInspection(
            source_document_id=document.id,
            source_url=document.canonical_url,
            sha256="1" * 64,
            primary_html_gzip=b"synthetic",
            facts=[],
            statements=[
                {"excerpt": "The renewal rate fell on a like-for-like cohort basis."},
                {
                    "excerpt": "Unqualified claims copied from a third-party link.",
                    "source": "https://unknown.example.test/evidence",
                },
            ],
            recorded_at=at,
        )
    )
    db.flush()
    return document


@pytest.mark.integration
def test_approval_preserves_unrelated_claim_and_rechecks_cited_source(
    postgres_engine: Engine,
) -> None:
    at = datetime.now(UTC) - timedelta(minutes=1)
    with Session(postgres_engine) as db, db.begin():
        issuer = m.Company(name="Verified evidence fixture")
        other = m.Company(name="Out of scope fixture")
        db.add_all([issuer, other])
        db.flush()
        valid = _inspection(db, issuer.id, at - timedelta(days=1))
        _inspection(db, other.id, at - timedelta(days=1))
        first = contract(issuer.id, observed_at=at - timedelta(days=5))
        unrelated = first.claims[0].model_copy(
            update={"claim_key": "unrelated-claim", "statement": "Another claim remains unchanged."}
        )
        base, _ = publish_investment_thesis_revision(
            db, first.model_copy(update={"claims": [*first.claims, unrelated]})
        )
        # Set the capture cutoff after the canonical publisher recorded this version.
        capture = datetime.now(UTC)
        context = challenge_thesis_context(db, issuer.id, capture, question="Is renewal weakening?")
        assert context.base_revision_id == base.id
        assert len(context.evidence) == 1
        assert context.evidence[0].source_document_id == valid.id
        assert [claim.key for claim in context.claims] == ["renewal-economics", "unrelated-claim"]
        proposal = ChallengeThesisProposal(
            claim_key="renewal-economics",
            statement="Renewals weakened on a like-for-like cohort basis.",
            rationale="Compare the issuer's reported cohorts and period basis.",
            uncertainty="Subsequent cohorts may behave differently.",
        )
        cited = context.evidence[0].model_copy(update={"relationship": "SUPPORTS"})
        with pytest.raises(DomainError, match="must match retained sources"):
            validate_challenge_thesis_proposal(
                context, proposal, [cited.model_copy(update={"detail": "Agent-invented quote"})]
            )
        _inspection(db, issuer.id, capture + timedelta(days=1), supersedes=valid.id)
        with pytest.raises(DomainError, match="cited source changed"):
            accept_challenge_thesis(
                db,
                company_id=issuer.id,
                challenge_id=uuid4(),
                context=context,
                proposal=proposal,
                evidence=[cited],
                reviewer="investor",
                at=capture + timedelta(days=1),
            )
        assert _execution_thesis_revisions(db, {issuer.id}, datetime.now(UTC)) == ()
        revision_id = accept_challenge_thesis(
            db,
            company_id=issuer.id,
            challenge_id=uuid4(),
            context=context,
            proposal=proposal,
            evidence=[cited],
            reviewer="investor",
            at=datetime.now(UTC),
        )
        current = thesis_revision_read(db, db.get_one(m.InvestmentThesisRevision, revision_id))
        assert current.supersedes_revision_id == base.id
        assert current.author_id == "investor"
        # A canonical thesis by itself cannot claim to be an accepted challenge receipt.
        assert _execution_thesis_revisions(db, {issuer.id}, datetime.now(UTC)) == ()
        assert _execution_thesis_revisions(db, {other.id}, datetime.now(UTC)) == ()
        by_key = {claim.claim_key: claim for claim in current.claims}
        assert by_key["unrelated-claim"].statement == unrelated.statement
        assert by_key["renewal-economics"].statement == proposal.statement
        assert any(
            evidence.source_document_id == valid.id and evidence.relationship == "SUPPORTS"
            for evidence in by_key["renewal-economics"].evidence
        )
        original = db.scalar(
            select(m.InvestmentThesisClaim).where(
                m.InvestmentThesisClaim.revision_id == base.id,
                m.InvestmentThesisClaim.claim_key == "renewal-economics",
            )
        )
        assert original is not None and original.statement == first.claims[0].statement
