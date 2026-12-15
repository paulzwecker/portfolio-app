import type { components } from "@portfolio/contracts";
import {
  executionPaces,
  isExecutionPaceInputSnapshot,
} from "@/lib/domain-contracts";
import { statusLabel } from "@/lib/display";

type Schemas = components["schemas"];
export type ExecutionReview = Schemas["ExecutionReviewRead"];
export type ExecutionReviewRow = Schemas["ExecutionReviewRow"];

export const executionHash = "#decision-execution";
export const executionRunParam = "executionRun";
export const executionCompanyParam = "executionCompany";
export function gapLabel(gap: string | null) {
  if (gap === null) return "Gap unavailable";
  const points = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 2,
    signDisplay: "exceptZero",
  }).format(Number(gap) * 100);
  return `${points} pp`;
}

export function executionHref(
  portfolioId: string,
  runId?: string,
  companyId?: string,
) {
  const query = new URLSearchParams({ portfolio: portfolioId });
  if (runId) query.set(executionRunParam, runId);
  if (companyId) query.set(executionCompanyParam, companyId);
  return `/portfolio/overview?${query}${executionHash}`;
}

const paceLabels: Record<string, string> = {
  SMALL_LADDER: "Small staged additions",
  LADDER: "Add in stages",
  SLOW_LIMIT: "Add slowly at a limit",
  WAIT_LIMIT: "Wait for a limit",
  NORMAL_BUILD: "Build at normal pace",
};

export function executionReviewPaceLabel(pace: string) {
  return paceLabels[pace] ?? statusLabel(pace);
}

const uuid = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const identity = new RegExp("^" + uuid + "$", "i");
export const executionReviewPath = new RegExp(
  "^portfolios/" + uuid + "/agents/execution-review$",
  "i",
);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function id(value: unknown): value is string {
  return typeof value === "string" && identity.test(value);
}

function dateOnly(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function time(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function decimal(value: unknown): boolean {
  return (
    value === null ||
    (typeof value === "string" &&
      /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value) &&
      Number.isFinite(Number(value)))
  );
}

function isRun(value: unknown) {
  return (
    record(value) &&
    id(value.id) &&
    ["MANUAL", "INPUT_CHANGE"].includes(value.trigger as string) &&
    ["QUEUED", "RUNNING", "COMPLETE", "FAILED", "SUPERSEDED"].includes(
      value.status as string,
    ) &&
    time(value.requested_at) &&
    (value.completed_at === null || time(value.completed_at)) &&
    (value.failure_code === null || typeof value.failure_code === "string")
  );
}

function isRow(value: unknown): value is ExecutionReviewRow {
  if (
    !record(value) ||
    !id(value.company_id) ||
    !id(value.listing_id) ||
    typeof value.company_name !== "string" ||
    typeof value.ticker !== "string" ||
    typeof value.baseline_reason !== "string" ||
    (value.baseline_pace !== null &&
      !executionPaces.includes(value.baseline_pace as never)) ||
    !decimal(value.current_weight) ||
    !decimal(value.target_weight) ||
    !decimal(value.gap) ||
    !Array.isArray(value.allowed_paces) ||
    !value.allowed_paces.every((pace) => executionPaces.includes(pace)) ||
    (value.inputs !== null && !isExecutionPaceInputSnapshot(value.inputs)) ||
    !Array.isArray(value.evidence) ||
    !value.evidence.every(
      (item) =>
        record(item) &&
        typeof item.key === "string" &&
        typeof item.label === "string" &&
        typeof item.detail === "string" &&
        (item.record_id === null || id(item.record_id)) &&
        (item.recorded_at === null || time(item.recorded_at)),
    )
  )
    return false;
  const choice = value.recommendation;
  return choice === null
    ? value.urgency === null
    : record(choice) &&
        choice.company_id === value.company_id &&
        value.allowed_paces.includes(choice.pace) &&
        typeof choice.rationale === "string" &&
        typeof choice.next_check === "string" &&
        Array.isArray(choice.evidence_keys) &&
        choice.evidence_keys.every((key) =>
          (value.evidence as { key: string }[]).some(
            (item) => item.key === key,
          ),
        ) &&
        ["HIGH", "STANDARD", "WATCH"].includes(value.urgency as string);
}

export function isExecutionReview(value: unknown): value is ExecutionReview {
  if (
    !record(value) ||
    !id(value.portfolio_id) ||
    typeof value.enabled !== "boolean" ||
    !dateOnly(value.expected_session) ||
    ![
      "NOT_RUN",
      "QUEUED",
      "RUNNING",
      "CURRENT",
      "OUTDATED",
      "FAILED",
      "HISTORICAL",
    ].includes(value.state as string) ||
    (value.current !== null && !isRun(value.current)) ||
    !Array.isArray(value.history) ||
    !value.history.every(isRun)
  )
    return false;
  const result = value.result;
  if (result === null)
    return value.state !== "CURRENT" && value.current === null;
  if (
    !record(result) ||
    value.current === null ||
    !dateOnly(result.market_session) ||
    (result.blocker !== null && typeof result.blocker !== "string") ||
    !Array.isArray(result.rows) ||
    !result.rows.every(isRow) ||
    !Array.isArray(result.priority_company_ids) ||
    result.priority_company_ids.length > 5
  )
    return false;
  const actionable = new Set(
    result.rows
      .filter(
        (row) =>
          row.recommendation &&
          (row.urgency === "HIGH" || row.urgency === "STANDARD"),
      )
      .map((row) => row.company_id),
  );
  return (
    (value.state !== "CURRENT" ||
      result.market_session === value.expected_session) &&
    new Set(result.priority_company_ids).size ===
      result.priority_company_ids.length &&
    result.priority_company_ids.every((id) => actionable.has(id))
  );
}

export function isScopedExecutionReview(path: string, value: unknown): boolean {
  return (
    isExecutionReview(value) &&
    value.portfolio_id === path.split("/")[1].toLowerCase()
  );
}

export const proposalAllocationPath = new RegExp(
  "^model-revision-proposals/" + uuid + "/allocation$",
  "i",
);

export function isProposalAllocation(
  value: unknown,
): value is Schemas["ProposalAllocationRead"] {
  return (
    record(value) &&
    id(value.proposal_id) &&
    id(value.accepted_revision_id) &&
    id(value.company_id) &&
    id(value.portfolio_id) &&
    id(value.valuation_listing_id) &&
    time(value.checked_at) &&
    dateOnly(value.market_session) &&
    typeof value.reason === "string" &&
    value.reason.trim().length > 0 &&
    decimal(value.current_weight) &&
    decimal(value.target_weight) &&
    decimal(value.gap) &&
    (value.pace === null ||
      (executionPaces.includes(value.pace as never) &&
        value.current_weight !== null &&
        value.target_weight !== null &&
        value.gap !== null))
  );
}
