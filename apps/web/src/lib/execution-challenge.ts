import type { components } from "@portfolio/contracts";
import { executionPaces } from "@/lib/domain-contracts";

type Schemas = components["schemas"];
type Pace = (typeof executionPaces)[number];
export type ExecutionChallengeDecision = Schemas["ChallengeAction"];
export type ExecutionChallengeEvidence = Schemas["ChallengeEvidenceRead"];
export type ExecutionChallenge = Schemas["ExecutionChallengeRead"];
export type ExecutionChallengeList = Schemas["ExecutionChallengesRead"];

export const challengeQuestionMin = 10;
export const challengeQuestionMax = 1200;
export const challengeNoteMax = 500;

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const followHashPrefix = "#portfolio-decision-context/challenge/";

export function executionChallengeFollowHash(challengeId: string) {
  return followHashPrefix + challengeId;
}

export function followedExecutionChallengeId(hash: string) {
  const id = hash.slice(followHashPrefix.length);
  return hash.startsWith(followHashPrefix) && uuid.test(id) ? id : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function textOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function httpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isEvidence(value: unknown): value is ExecutionChallengeEvidence {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    typeof value.label === "string" &&
    typeof value.detail === "string" &&
    (value.source_url === null || httpsUrl(value.source_url)) &&
    (value.published_at === null || isTimestamp(value.published_at)) &&
    (value.recorded_at === null || isTimestamp(value.recorded_at)) &&
    (value.relationship === "SUPPORTS" ||
      value.relationship === "CONTRADICTS" ||
      value.relationship === "CONTEXT")
  );
}

function isResult(
  value: unknown,
): value is NonNullable<ExecutionChallenge["result"]> {
  if (
    !isRecord(value) ||
    typeof value.summary !== "string" ||
    !textOrNull(value.provider_model) ||
    !Array.isArray(value.evidence) ||
    !value.evidence.every(isEvidence)
  )
    return false;
  if (value.outcome === "VIEW_HOLDS" || value.outcome === "INCONCLUSIVE")
    return value.proposal === null;
  return (
    value.outcome === "PROPOSED_UPDATE" &&
    isRecord(value.proposal) &&
    (value.proposal.claim_key === undefined ||
      textOrNull(value.proposal.claim_key)) &&
    textOrNull(value.proposal.previous_statement) &&
    typeof value.proposal.statement === "string" &&
    typeof value.proposal.rationale === "string" &&
    (value.proposal.uncertainty === undefined ||
      textOrNull(value.proposal.uncertainty))
  );
}

export function isExecutionChallenge(
  value: unknown,
): value is ExecutionChallenge {
  if (
    !isRecord(value) ||
    !isId(value.id) ||
    !isId(value.portfolio_id) ||
    !isId(value.run_id) ||
    !isId(value.company_id) ||
    typeof value.company_name !== "string" ||
    typeof value.ticker !== "string" ||
    typeof value.market_session !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.market_session) ||
    !executionPaces.includes(value.original_pace as Pace) ||
    typeof value.original_rationale !== "string" ||
    typeof value.question !== "string" ||
    !isTimestamp(value.created_at) ||
    (value.completed_at !== null && !isTimestamp(value.completed_at)) ||
    !textOrNull(value.error_message) ||
    typeof value.attempts !== "number" ||
    !Number.isInteger(value.attempts) ||
    value.attempts < 0 ||
    typeof value.retryable !== "boolean"
  )
    return false;
  if (
    value.status === "QUEUED" ||
    value.status === "RUNNING" ||
    value.status === "FAILED"
  )
    return value.result === null && value.decision === null;
  if (value.status !== "COMPLETE" || !isResult(value.result)) return false;
  if (value.decision === null) return true;
  return (
    value.result.outcome === "PROPOSED_UPDATE" &&
    isRecord(value.decision) &&
    (value.decision.note === undefined || textOrNull(value.decision.note)) &&
    typeof value.decision.reviewer_id === "string" &&
    isTimestamp(value.decision.decided_at) &&
    (value.decision.action === "ACCEPT"
      ? isId(value.decision.thesis_revision_id)
      : value.decision.action === "REJECT" &&
        value.decision.thesis_revision_id === null)
  );
}

export function isExecutionChallengeList(
  value: unknown,
): value is ExecutionChallengeList {
  return (
    isRecord(value) &&
    typeof value.enabled === "boolean" &&
    typeof value.acceptance_enabled === "boolean" &&
    Array.isArray(value.items) &&
    value.items.every(isExecutionChallenge)
  );
}

export function executionChallengeListPath(
  portfolioId: string,
  filters?: { run_id?: string; company_id?: string; challenge_id?: string },
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(filters ?? {})) {
    if (value) search.set(key, value);
  }
  const path = `portfolios/${encodeURIComponent(portfolioId)}/execution-challenges`;
  return search.size ? `${path}?${search}` : path;
}

export function executionChallengeHref(
  challenge: Pick<
    ExecutionChallenge,
    "id" | "portfolio_id" | "company_id" | "run_id"
  >,
) {
  const search = new URLSearchParams({
    portfolio: challenge.portfolio_id,
    executionRun: challenge.run_id,
    executionCompany: challenge.company_id,
    executionChallenge: challenge.id,
  });
  return `/portfolio/overview?${search}#decision-execution`;
}

export function executionChallengeStatus(
  challenge: ExecutionChallenge,
): string {
  if (challenge.status === "QUEUED") return "Queued";
  if (challenge.status === "RUNNING") return "Investigating";
  if (challenge.status === "FAILED") return "Couldn’t complete";
  if (challenge.decision?.action === "ACCEPT") return "Thesis updated";
  if (challenge.decision?.action === "REJECT") return "Proposal declined";
  if (challenge.result?.outcome === "VIEW_HOLDS") return "View holds";
  if (challenge.result?.outcome === "INCONCLUSIVE")
    return "Evidence inconclusive";
  return "Thesis update ready";
}

export function executionChallengeIsPending(challenge: ExecutionChallenge) {
  return challenge.status === "QUEUED" || challenge.status === "RUNNING";
}

export function executionChallengeRefreshInterval(
  value: ExecutionChallengeList | undefined,
) {
  return value?.items.some(executionChallengeIsPending) ? 4_000 : 0;
}
