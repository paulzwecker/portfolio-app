"""Server-owned task policies. Never send credentials, prompts or evidence to telemetry."""

import json
import logging
import re
from dataclasses import dataclass
from enum import StrEnum
from time import monotonic
from typing import Literal
from urllib.request import Request, build_opener
from uuid import UUID, uuid4

from pydantic import BaseModel, Field

from portfolio_api.domain.schemas import Contract
from portfolio_api.settings import Effort, Settings
from portfolio_api.source_documents import _NoSecRedirects

POLICY_VERSION = "2026-12-19.1"
Profile = Literal["auto", "quick", "standard", "deep"]
Tier = Literal["light", "medium", "hard"]


class Task(StrEnum):
    TRANSLATE = "translate"
    PROOFREAD = "proofread"
    FORMAT = "format"
    REPHRASE = "rephrase"
    SUMMARY = "summary"
    CHART = "chart"
    SECTION = "section"
    DISCUSS = "discuss"
    CHALLENGE = "challenge"
    BREAKERS = "breakers"
    PAPER = "paper"
    RECONCILE = "reconcile"
    EXTRACT = "extract"
    REPORT = "report"
    GUIDANCE = "guidance"
    BUSINESS = "business"
    MOAT = "moat"
    GROWTH = "growth"
    RETURNS = "returns"
    SCENARIOS = "scenarios"
    MODEL_REVIEW = "model_review"
    NEW_MODEL = "new_model"
    SCREEN_NEWS = "screen_news"
    CLASSIFY = "classify"
    KPI = "kpi"
    EARNINGS_SUMMARY = "earnings_summary"
    EARNINGS = "earnings"
    CHECK_BREAKER = "check_breaker"
    PROPOSE = "propose"
    PAPER_IMPACT = "paper_impact"
    FOLLOW_UP = "follow_up"
    COUNTERARGUMENT = "counterargument"
    SCREEN = "screen"
    FIT = "fit"
    STRATEGY = "strategy"
    COMPARE = "compare"
    RISK = "risk"
    ALLOCATION = "allocation"
    EXECUTION = "execution"
    EXECUTION_CHALLENGE = "execution_challenge"
    PLANT_PHOTO = "plant_photo"
    VSM_DRAFT = "vsm_draft"
    TWIN_CHAT = "twin_chat"


@dataclass(frozen=True)
class Policy:
    model: Tier
    reason: Tier
    timeout: int = 70
    tokens: int = 8000


# Future capabilities have a budget but no callable endpoints. Evidence, validation
# and approval stay with each domain. No provider retry or implicit downgrade.
MATRIX = {
    Task.TRANSLATE: Policy("light", "light", 140, 18000),
    Task.PROOFREAD: Policy("light", "light", 140, 18000),
    Task.FORMAT: Policy("light", "light", 140, 18000),
    Task.REPHRASE: Policy("light", "medium", 140, 18000),
    Task.SUMMARY: Policy("medium", "light"),
    Task.CHART: Policy("medium", "light"),
    Task.SECTION: Policy("medium", "medium", 140, 18000),
    Task.DISCUSS: Policy("medium", "medium"),
    Task.CHALLENGE: Policy("hard", "hard", 140, 18000),
    Task.BREAKERS: Policy("hard", "hard", 140, 18000),
    Task.PAPER: Policy("hard", "hard", 140, 24000),
    Task.RECONCILE: Policy("hard", "hard", 140, 24000),
    Task.EXTRACT: Policy("light", "medium", 90, 12000),
    Task.REPORT: Policy("medium", "light"),
    Task.GUIDANCE: Policy("medium", "medium"),
    Task.BUSINESS: Policy("hard", "medium"),
    Task.MOAT: Policy("hard", "hard", 140, 16000),
    Task.GROWTH: Policy("hard", "hard", 140, 16000),
    Task.RETURNS: Policy("hard", "hard", 140, 16000),
    Task.SCENARIOS: Policy("hard", "hard", 140, 18000),
    Task.MODEL_REVIEW: Policy("hard", "hard", 140, 18000),
    Task.NEW_MODEL: Policy("hard", "hard", 140, 24000),
    Task.SCREEN_NEWS: Policy("light", "light"),
    Task.CLASSIFY: Policy("light", "medium"),
    Task.KPI: Policy("medium", "medium"),
    Task.EARNINGS_SUMMARY: Policy("medium", "light"),
    Task.EARNINGS: Policy("hard", "hard", 140, 16000),
    Task.CHECK_BREAKER: Policy("hard", "hard", 140, 16000),
    Task.PROPOSE: Policy("hard", "hard", 140, 16000),
    Task.PAPER_IMPACT: Policy("hard", "medium", 140, 18000),
    Task.FOLLOW_UP: Policy("medium", "medium"),
    Task.COUNTERARGUMENT: Policy("hard", "hard", 140, 16000),
    Task.SCREEN: Policy("light", "medium"),
    Task.FIT: Policy("medium", "hard", 140, 16000),
    Task.STRATEGY: Policy("hard", "hard", 140, 18000),
    Task.COMPARE: Policy("hard", "medium"),
    Task.RISK: Policy("hard", "hard", 140, 16000),
    Task.ALLOCATION: Policy("hard", "hard", 140, 16000),
    Task.EXECUTION: Policy("medium", "medium", 55, 6000),
    Task.EXECUTION_CHALLENGE: Policy("hard", "hard", 140, 16000),
    Task.PLANT_PHOTO: Policy("medium", "medium", 45, 2500),
    Task.VSM_DRAFT: Policy("medium", "medium", 140, 12000),
    Task.TWIN_CHAT: Policy("medium", "medium", 140, 12000),
}

MANUAL: dict[str, Tier] = {"quick": "light", "standard": "medium", "deep": "hard"}


def classify(
    question: str,
    *,
    suggest: bool,
    paper: bool = False,
    strategy: bool = False,
    review: bool = False,
) -> Task:
    """Classify the investor's instruction only, never the supplied paper or evidence."""
    q = question.casefold()
    if review and suggest:
        return Task.PROPOSE
    if re.search(
        r"reconcil|abgleich|abgleichen|latest accepted|aktuell.{0,20}modell|model.{0,20}paper", q
    ):
        return Task.RECONCILE
    if re.search(
        r"challenge|counterargument|disagree|counterevidence|hinterfrag|kritisch|gegenargument|widersprech|invalidat|falsif|disprove|widerleg",
        q,
    ):
        return Task.COUNTERARGUMENT if review else Task.CHALLENGE
    if re.search(r"thes[ie]s?[- ]?breaker|thesenbruch", q):
        return Task.BREAKERS if suggest else Task.CHECK_BREAKER
    if re.search(
        r"reassess|revalue|valuation|bewertung|assumptions?|annahmen|\bDCF\b|price target", q, re.I
    ):
        return Task.MODEL_REVIEW
    if re.search(r"capital allocation|kapitalallokation|position sizing|gewichtung", q):
        return Task.ALLOCATION
    if re.search(r"portfolio risk|portfoliorisiko", q):
        return Task.RISK
    if review:
        return Task.FOLLOW_UP
    if re.search(
        r"rewrite.{0,32}(paper|document|thesis)|neu (schreiben|verfassen)|"
        r"schreib.{0,36}(paper|these|dokument).{0,14}neu",
        q,
    ):
        return Task.PAPER if paper else Task.STRATEGY if strategy else Task.SECTION
    if (
        paper
        and suggest
        and re.search(
            r"full paper|entire paper|gesamte[srn]? paper|create.{0,32}paper|write.{0,32}paper", q
        )
        and not re.search(r"translat|übersetz|proofread|format", q)
    ):
        return Task.PAPER
    if re.search(r"\b(translate|translation|übersetz\w*)\b", q):
        return Task.TRANSLATE
    if re.search(r"proofread|grammar|typos?|rechtschreibung|grammatik", q):
        return Task.PROOFREAD
    if re.search(r"\b(format|formatier\w*|markdown formatting)\b", q):
        return Task.FORMAT
    if re.search(r"rephrase|shorten|kürze|umformulier", q):
        return Task.REPHRASE
    if re.search(r"summari[zs]|summary|zusammenfass|fass.{0,60}zusammen", q):
        return Task.SUMMARY
    if re.search(r"compar.{0,20}compan|unternehmen vergleichen", q):
        return Task.COMPARE
    if re.search(r"business model|geschäftsmodell", q):
        return Task.BUSINESS
    if re.search(r"guidance|consensus|konsens", q):
        return Task.GUIDANCE
    if re.search(r"strategy fit|passt.{0,50}strategie", q):
        return Task.FIT
    if re.search(r"reinvest|wachstum|growth driver", q):
        return Task.GROWTH
    if re.search(r"roic|incremental return", q):
        return Task.RETURNS
    if re.search(r"moat|competitive advantage|wettbewerbsvorteil", q):
        return Task.MOAT
    if re.search(r"scenario|szenari", q):
        return Task.SCENARIOS
    if re.search(r"\b(chart|graph|diagramm|visuali[sz]\w*)\b", q):
        return Task.CHART
    if strategy and suggest:
        return Task.STRATEGY
    if (
        paper
        and suggest
        and not re.search(r"chapter|paragraph|section|kapitel|absatz|abschnitt", q)
    ):
        return Task.PAPER
    return Task.SECTION if suggest else Task.DISCUSS


class AgentReceipt(Contract):
    run_id: UUID
    task: Task
    profile: Profile
    model: str = Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,159}$")
    reasoning: Effort | None
    duration_ms: int = Field(ge=0)
    input_tokens: int | None
    cached_tokens: int | None
    output_tokens: int | None
    reasoning_tokens: int | None
    estimated_usd: float | None
    policy_version: str
    prompt_version: str
    comparison: bool


@dataclass
class Call:
    task: Task
    profile: Profile = "auto"
    comparison: bool = False
    receipt: AgentReceipt | None = None

    def resolve(self, settings: Settings) -> tuple[str, Effort | None]:
        policy = MATRIX[self.task]
        manual = MANUAL.get(self.profile)
        if settings.model_light:
            model = getattr(settings, "model_" + (manual or policy.model))
            effort = (
                settings.reason_medium
                if self.comparison
                else getattr(settings, "reason_" + (manual or policy.reason))
            )
            if not model or not effort:
                raise ValueError("Incomplete agent profile")
            return model, effort
        if manual:
            raise ValueError("Manual agent selection requires configured profiles")
        legacy = (
            settings.execution_review_model if self.execution else settings.earnings_agent_model
        )
        if not legacy:
            raise ValueError("Model not configured")
        return legacy, None

    def timeout(self, effort: Effort | None) -> int:
        """Reserve time for the selected tier and actual effort, independent of task size."""
        policy = MATRIX[self.task]
        if effort is None or self.task in (Task.PLANT_PHOTO, Task.VSM_DRAFT, Task.TWIN_CHAT):
            return policy.timeout
        tier = MANUAL.get(self.profile, policy.model)
        if self.comparison or tier == "hard" or effort in ("high", "xhigh", "max"):
            return 240
        if tier == "medium" or effort == "medium":
            return max(180, policy.timeout)
        return policy.timeout

    @property
    def execution(self) -> bool:
        return self.task in (Task.EXECUTION, Task.EXECUTION_CHALLENGE)


def execution_basis(settings: Settings) -> str | None:
    if not settings.model_light:
        return settings.execution_review_model
    model, effort = Call(Task.EXECUTION).resolve(settings)
    return f"{model}:{effort}:{POLICY_VERSION}"


# Standard short-context USD per million tokens, 2026-12-19. Reasoning tokens
# already belong to completion_tokens. Unknown rates must stay unavailable.
RATES = {
    "gpt-6-luna": (0.10, 0.01, 0.50),
    "gpt-6.2-sol": (2, 0.10, 10),
    "gpt-6.3-astra": (8, 0.40, 40),
}


def estimate(
    model: str, tokens: int | None, cached: int | None, output: int | None
) -> float | None:
    rate = RATES.get(re.sub(r"-\d{4}-\d{2}-\d{2}$", "", model))
    if not rate or tokens is None or output is None or tokens > 272000 or (cached or 0) > tokens:
        return None
    a, b, c = rate
    return round(((tokens - (cached or 0)) * a + (cached or 0) * b + output * c) / 1_000_000, 8)


def _count(value: object) -> int | None:
    return value if type(value) is int and value >= 0 else None


@dataclass(frozen=True, repr=False)
class PhotoContext:
    """Domain-validated images and server-owned schema, never included in the usage receipt."""

    metadata: dict[str, object]
    current: str
    previous: str | None
    schema: type[BaseModel]


@dataclass(frozen=True, repr=False)
class TwinContext:
    """A single Factory Twin turn with an optional image. No tools or persistence."""

    metadata: dict[str, object]
    image: str | None
    schema: type[BaseModel]


def complete(settings: Settings, system: str, context: object, call: Call) -> str:
    """One bounded JSON request. Never retry a paid call or switch profiles on failure."""
    model, effort = call.resolve(settings)
    key = settings.execution_review_api_key if call.execution else settings.earnings_agent_api_key
    if not key:
        raise ValueError("Agent credential not configured")
    policy = MATRIX[call.task]
    timeout = call.timeout(effort)
    user_content: str | list[dict[str, object]]
    response_format: dict[str, object] = {"type": "json_object"}
    if isinstance(context, PhotoContext):
        if call.task != Task.PLANT_PHOTO or call.profile != "auto" or call.comparison:
            raise ValueError("Invalid photo review policy")
        user_content = [{"type": "text", "text": json.dumps(context.metadata)}]
        for label, image in (("Vorher", context.previous), ("Aktuell", context.current)):
            if image:
                user_content.append({"type": "text", "text": label})
                user_content.append(
                    {"type": "image_url", "image_url": {"url": image, "detail": "high"}}
                )
    elif isinstance(context, TwinContext):
        if (
            call.task not in (Task.VSM_DRAFT, Task.TWIN_CHAT)
            or call.profile != "auto"
            or call.comparison
        ):
            raise ValueError("Invalid Factory Twin review policy")
        user_content = [{"type": "text", "text": json.dumps(context.metadata, ensure_ascii=False)}]
        if context.image:
            user_content.append(
                {"type": "image_url", "image_url": {"url": context.image, "detail": "high"}}
            )
    else:
        if call.task == Task.PLANT_PHOTO:
            raise ValueError("Photo review requires a photo")
        if call.task in (Task.VSM_DRAFT, Task.TWIN_CHAT):
            raise ValueError("Factory Twin review requires validated input")
        user_content = json.dumps(context, default=str)
    if isinstance(context, (PhotoContext, TwinContext)):
        response_format = {
            "type": "json_schema",
            "json_schema": {
                "name": call.task.value if isinstance(context, TwinContext) else "plant_assessment",
                "strict": True,
                "schema": context.schema.model_json_schema(),
            },
        }
    data = {
        "model": model,
        "store": False,
        "max_completion_tokens": policy.tokens,
        **({"reasoning_effort": effort} if effort else {}),
        "response_format": response_format,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user_content},
        ],
    }
    request = Request(
        "https://api.openai.com/v1/chat/completions",
        data=json.dumps(data).encode(),
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + key.get_secret_value(),
        },
    )
    start = monotonic()
    run_id = uuid4()
    error = None
    call.receipt = None
    try:
        with build_opener(_NoSecRedirects()).open(request, timeout=timeout) as response:
            payload = json.loads(response.read(250_000))
        if not isinstance(payload, dict):
            raise ValueError("Malformed provider response")
        usage = payload.get("usage") or {}
        tokens = _count(usage.get("prompt_tokens"))
        cached = _count((usage.get("prompt_tokens_details") or {}).get("cached_tokens"))
        output = _count(usage.get("completion_tokens"))
        reported = payload.get("model")
        if not reported and (effort or call.execution):
            raise ValueError("Missing provider model")
        call.receipt = AgentReceipt(
            run_id=run_id,
            task=call.task,
            profile=call.profile,
            model=reported or model,
            reasoning=effort,
            duration_ms=int(1000 * (monotonic() - start)),
            input_tokens=tokens,
            cached_tokens=cached,
            output_tokens=output,
            reasoning_tokens=_count(
                (usage.get("completion_tokens_details") or {}).get("reasoning_tokens")
            ),
            estimated_usd=estimate(reported or model, tokens, cached, output),
            policy_version=POLICY_VERSION,
            prompt_version="1",
            comparison=call.comparison,
        )
        choice = payload["choices"][0]
        message = choice["message"]
        if (
            choice["finish_reason"] != "stop"
            or message.get("refusal")
            or not isinstance(message.get("content"), str)
        ):
            raise ValueError("Incomplete agent response")
        content = str(message["content"])
        if not isinstance(json.loads(content), dict):
            raise ValueError("Expected a JSON object")
        return content
    except Exception as exc:
        error = type(exc).__name__
        if isinstance(exc, AttributeError):
            raise ValueError("Malformed provider response") from exc
        raise
    finally:
        event = (
            call.receipt.model_dump(mode="json")
            if call.receipt
            else {
                "run_id": str(run_id),
                "task": call.task,
                "profile": call.profile,
                "model": model,
                "reasoning": effort,
                "policy_version": POLICY_VERSION,
                "prompt_version": "1",
                "comparison": call.comparison,
                "duration_ms": int(1000 * (monotonic() - start)),
            }
        )
        logging.getLogger("uvicorn.error").info(
            "agent_usage %s", json.dumps({**event, "error": error, "retries": 0})
        )
