"""One snapshot, execution and change history for app-initiated investor research."""

import hashlib
import json
from datetime import datetime
from typing import Literal, cast
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.orm import InstrumentedAttribute, Session

from portfolio_api.domain.models import FinancialModel, InvestorAgentRun, Portfolio
from portfolio_api.domain.schemas import Contract
from portfolio_api.domain.services import DomainError
from portfolio_api.market_expectations import analyze_market_expectations
from portfolio_api.shared_exposures_agent import analyze_shared_exposures

type AgentKind = Literal["MARKET_EXPECTATIONS", "SHARED_EXPOSURES"]
type AgentTrigger = Literal["MANUAL", "INPUT_CHANGE"]
type Disposition = Literal["CREATED", "UNCHANGED"]


class InvestorAgentStart(Contract):
    """The authenticated caller selects the subject in the path; inputs come from the app."""


class InvestorAgentRunSummary(Contract):
    id: UUID
    trigger: AgentTrigger
    completed_at: datetime
    input_fingerprint: str


class InvestorAgentRunRead[Result: BaseModel](InvestorAgentRunSummary):
    result: Result


class InvestorAgentHistory[Result: BaseModel](Contract):
    agent: AgentKind
    subject_id: UUID
    latest: InvestorAgentRunRead[Result] | None
    previous: InvestorAgentRunRead[Result] | None
    history: list[InvestorAgentRunSummary]
    disposition: Disposition | None = None


def _subject_column(kind: AgentKind) -> InstrumentedAttribute[UUID | None]:
    return (
        InvestorAgentRun.model_id
        if kind == "MARKET_EXPECTATIONS"
        else InvestorAgentRun.portfolio_id
    )


def _require_subject(session: Session, kind: AgentKind, subject_id: UUID) -> None:
    subject = FinancialModel if kind == "MARKET_EXPECTATIONS" else Portfolio
    if session.scalar(select(subject.id).where(subject.id == subject_id)) is None:
        raise DomainError("Selected agent subject does not exist.", 404)


def watched_agent_scopes(session: Session) -> list[tuple[AgentKind, UUID]]:
    """Only explicit investor runs enroll a model or portfolio for future updates."""
    run = InvestorAgentRun
    rows = session.execute(
        select(run.agent, run.model_id, run.portfolio_id)
        .where(run.sequence == 1, run.trigger == "MANUAL")
        .order_by(run.agent, run.model_id, run.portfolio_id)
    )
    return [
        (cast(AgentKind, agent), cast(UUID, model_id or portfolio_id))
        for agent, model_id, portfolio_id in rows
    ]


def run_investor_agent(
    session: Session, kind: AgentKind, subject_id: UUID, *, trigger: AgentTrigger
) -> Disposition:
    """Compare consecutive results under a per-subject lock; caller owns the transaction."""
    lock_key = int.from_bytes(
        hashlib.sha256(f"investor-agent:{kind}:{subject_id}".encode()).digest()[:8],
        byteorder="big",
        signed=True,
    )
    if not session.scalar(text("SELECT pg_try_advisory_xact_lock(:key)"), {"key": lock_key}):
        raise DomainError(
            "An analysis is already running for this subject. Refresh the result.", 409
        )
    _require_subject(session, kind, subject_id)
    previous = session.execute(
        select(InvestorAgentRun.sequence, InvestorAgentRun.input_fingerprint)
        .where(_subject_column(kind) == subject_id)
        .order_by(InvestorAgentRun.sequence.desc())
        .limit(1)
    ).one_or_none()
    if previous is None and trigger != "MANUAL":
        raise DomainError("Run this analyst once before requesting automatic updates.", 409)
    # Both entry points evaluate the same bounded persisted inputs; neither contacts a provider.
    analysis = (
        analyze_market_expectations(session, subject_id)
        if kind == "MARKET_EXPECTATIONS"
        else analyze_shared_exposures(session, subject_id)
    )
    result = analysis.model_dump(mode="json")
    payload = json.dumps(result, sort_keys=True, separators=(",", ":"), allow_nan=False)
    fingerprint = hashlib.sha256(payload.encode()).hexdigest()
    if previous and previous.input_fingerprint == fingerprint:
        return "UNCHANGED"
    session.add(
        InvestorAgentRun(
            agent=kind,
            model_id=subject_id if kind == "MARKET_EXPECTATIONS" else None,
            portfolio_id=subject_id if kind == "SHARED_EXPOSURES" else None,
            sequence=previous.sequence + 1 if previous else 1,
            trigger=trigger,
            input_fingerprint=fingerprint,
            result=result,
        )
    )
    session.flush()
    return "CREATED"


def investor_agent_history[Result: BaseModel](
    session: Session,
    kind: AgentKind,
    subject_id: UUID,
    result_type: type[Result],
    *,
    disposition: Disposition | None = None,
) -> InvestorAgentHistory[Result]:
    _require_subject(session, kind, subject_id)
    run = InvestorAgentRun
    rows = session.scalars(
        select(run)
        .where(_subject_column(kind) == subject_id)
        .order_by(run.sequence.desc())
        .limit(2)
    ).all()
    full: list[InvestorAgentRunRead[Result]] = [
        InvestorAgentRunRead(
            **InvestorAgentRunSummary.model_validate(row).model_dump(),
            result=result_type.model_validate(row.result),
        )
        for row in rows
    ]
    summaries = session.execute(
        select(run.id, run.trigger, run.completed_at, run.input_fingerprint)
        .where(_subject_column(kind) == subject_id)
        .order_by(run.sequence.desc())
        .limit(10)
    )
    return InvestorAgentHistory(
        agent=kind,
        subject_id=subject_id,
        latest=full[0] if full else None,
        previous=full[1] if len(full) > 1 else None,
        history=[InvestorAgentRunSummary.model_validate(row) for row in summaries],
        disposition=disposition,
    )
