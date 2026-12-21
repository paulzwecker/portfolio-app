import type { components } from "@portfolio/contracts";
import { isModelInputEvidenceList } from "./domain-contracts";

type Schema = components["schemas"];
export type CheckedGap = Schema["CoverageGap"];
export type ForecastKind = CheckedGap["kind"];
export type CaptureRequest = Schema["ExpectationCaptureCreate"] &
  Required<Pick<Schema["ExpectationCaptureCreate"], "evidence_ids" | "gaps">>;
export type FrozenObservation = Schema["CapturedObservation"];
export type CapturedField = Schema["AcceptedAssumption"];
export type ExpectationCapture = Schema["ExpectationCaptureRead"];
export const comparisonLabels = {
  MATCHED: "Comparable",
  CONTEXT_ONLY: "Operating context",
  INCOMPATIBLE: "Different basis",
  NO_EXPECTATION: "No prior expectation",
  LATE_CAPTURE: "Captured after disclosure",
  CONFLICT: "Conflicting evidence",
} as const;
export type ExpectationComparison = Schema["ComparisonRow"];
export type DecisionOutcome = Schema["DecisionInput"]["outcome"];
export type DecisionRequest = Required<Schema["DecisionInput"]> & {
  replacement: string | null;
  comparison: { actual_id: string; expectation_id: string | null };
};
export type ExpectationDecision = Schema["DecisionReceipt"];
export const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0;
const id = (v: unknown): v is string =>
  text(v) && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const decimal = (v: unknown): v is string =>
  text(v) && /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(v);
const day = (v: unknown): v is string =>
  text(v) &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
const timestamp = (v: unknown): v is string =>
  text(v) &&
  /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(v) &&
  Number.isFinite(Date.parse(v));
const digest = (v: unknown): v is string => text(v) && /^[a-f0-9]{64}$/.test(v);
const optional = <T>(
  v: unknown,
  check: (x: unknown) => x is T,
): v is T | null => v === null || check(v);
const list = <T>(v: unknown, check: (x: unknown) => x is T): v is T[] =>
  Array.isArray(v) && v.every(check);
export function sourceUrl(v: unknown): v is string {
  if (!text(v) || /\s/.test(v)) return false;
  try {
    const url = new URL(v);
    return (
      url.protocol === "https:" &&
      !!url.hostname &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}
const forecastKind = (v: unknown): v is ForecastKind =>
  v === "MANAGEMENT_GUIDANCE" ||
  v === "ANALYST_ESTIMATE" ||
  v === "ANALYST_CONSENSUS";
function gap(v: unknown): v is CheckedGap {
  return (
    record(v) &&
    text(v.metric) &&
    forecastKind(v.kind) &&
    text(v.fiscal_period) &&
    day(v.period_end) &&
    text(v.reason) &&
    (v.checked_at == null || timestamp(v.checked_at)) &&
    sourceUrl(v.source_url)
  );
}
function captureIdentity(v: Record<string, unknown>) {
  return (
    id(v.model_id) &&
    id(v.revision_id) &&
    id(v.listing_id) &&
    day(v.reporting_period_end) &&
    day(v.expected_release_date) &&
    (v.year_one_anchor == null ||
      (record(v.year_one_anchor) &&
        day(v.year_one_anchor.period_end) &&
        sourceUrl(v.year_one_anchor.source_url) &&
        text(v.year_one_anchor.locator)))
  );
}
export function isCaptureRequest(v: unknown): v is CaptureRequest {
  return (
    record(v) &&
    captureIdentity(v) &&
    sourceUrl(v.release_source_url) &&
    list(v.evidence_ids, id) &&
    list(v.gaps, gap) &&
    v.evidence_ids.length <= 100 &&
    v.gaps.length <= 100 &&
    typeof v.reporting_period_end === "string" &&
    typeof v.expected_release_date === "string" &&
    v.reporting_period_end < v.expected_release_date &&
    v.gaps.every((item) => item.period_end >= String(v.reporting_period_end)) &&
    v.evidence_ids.length + v.gaps.length > 0 &&
    new Set(v.evidence_ids).size === v.evidence_ids.length
  );
}
export function observation(v: unknown): v is FrozenObservation {
  return (
    record(v) &&
    isModelInputEvidenceList([v]) &&
    id(v.id) &&
    id(v.revision_id) &&
    sourceUrl(v.source_url) &&
    day(v.period_end) &&
    day(v.as_of) &&
    timestamp(v.retrieved_at)
  );
}
function field(v: unknown): v is CapturedField {
  return (
    record(v) &&
    text(v.field) &&
    decimal(v.value) &&
    (v.unit === "ratio" || v.unit === "billion shares")
  );
}
export function isExpectationCapture(v: unknown): v is ExpectationCapture {
  return (
    record(v) &&
    captureIdentity(v) &&
    id(v.id) &&
    id(v.company_id) &&
    text(v.model_type) &&
    timestamp(v.captured_at) &&
    optional(v.release_source_url, sourceUrl) &&
    v.year_one_anchor !== undefined &&
    list(v.assumptions, field) &&
    (v.context_actuals === undefined ||
      (list(v.context_actuals, observation) &&
        v.context_actuals.every((row) => row.kind === "REPORTED_ACTUAL"))) &&
    list(v.observations, observation) &&
    v.observations.every(
      (row) => row.revision_id === v.revision_id && forecastKind(row.kind),
    ) &&
    list(v.gaps, gap)
  );
}
export const isExpectationCaptures = (v: unknown): v is ExpectationCapture[] =>
  list(v, isExpectationCapture);
export function isExpectationComparison(
  v: unknown,
): v is ExpectationComparison {
  return (
    record(v) &&
    observation(v.actual) &&
    v.actual.kind === "REPORTED_ACTUAL" &&
    optional(v.expectation, observation) &&
    (v.expectation === null || forecastKind(v.expectation.kind)) &&
    typeof v.status === "string" &&
    Object.hasOwn(comparisonLabels, v.status) &&
    text(v.reason) &&
    optional(v.field, text) &&
    optional(v.delta, decimal) &&
    optional(v.relative_delta, decimal) &&
    digest(v.decision_key) &&
    digest(v.comparison_digest) &&
    sourceUrl(v.event_source_url) &&
    day(v.published_at) &&
    text(v.event_key)
  );
}
export const isExpectationComparisons = (
  v: unknown,
): v is ExpectationComparison[] => list(v, isExpectationComparison);
const outcome = (v: unknown): v is DecisionOutcome =>
  v === "KEEP" || v === "REVISE" || v === "WAIT";
function decisionFields(v: Record<string, unknown>) {
  return (
    digest(v.comparison_digest) &&
    outcome(v.outcome) &&
    text(v.rationale) &&
    text(v.reopen_trigger) &&
    optional(v.reopen_on, day) &&
    optional(v.missing_evidence, text) &&
    optional(v.replacement, decimal) &&
    optional(v.previous_decision_id, id) &&
    (v.outcome === "WAIT"
      ? text(v.missing_evidence)
      : v.missing_evidence === null) &&
    (v.outcome === "REVISE" ? decimal(v.replacement) : v.replacement === null)
  );
}
export function isDecisionRequest(v: unknown): v is DecisionRequest {
  return (
    record(v) &&
    decisionFields(v) &&
    record(v.comparison) &&
    id(v.comparison.actual_id) &&
    optional(v.comparison.expectation_id, id)
  );
}
export function isExpectationDecision(v: unknown): v is ExpectationDecision {
  return (
    record(v) &&
    decisionFields(v) &&
    id(v.id) &&
    id(v.capture_id) &&
    digest(v.decision_key) &&
    id(v.company_id) &&
    id(v.listing_id) &&
    id(v.revision_id) &&
    id(v.model_id) &&
    id(v.actual_id) &&
    optional(v.expectation_id, id) &&
    text(v.event_key) &&
    text(v.metric) &&
    text(v.fiscal_period) &&
    day(v.period_end) &&
    optional(v.accepted_value, decimal) &&
    optional(v.unit, text) &&
    optional(v.field, text) &&
    sourceUrl(v.source_url) &&
    timestamp(v.recorded_at) &&
    optional(v.proposal_id, id) &&
    (v.outcome === "REVISE" ? id(v.proposal_id) : v.proposal_id === null)
  );
}
export const isExpectationDecisions = (
  v: unknown,
): v is ExpectationDecision[] => list(v, isExpectationDecision);
export type ExpectationRelease = Schema["ReleaseRead"];
function release(v: unknown): v is ExpectationRelease {
  return (
    record(v) &&
    text(v.event_key) &&
    sourceUrl(v.source_url) &&
    day(v.published_at) &&
    day(v.period_end) &&
    text(v.title)
  );
}
export const isExpectationReleases = (v: unknown): v is ExpectationRelease[] =>
  list(v, release);

export type ExpectationCrossCheck = Schema["CrossCheck"];
function crossCheck(v: unknown): v is ExpectationCrossCheck {
  return (
    record(v) &&
    text(v.reason) &&
    list(v.source_urls, sourceUrl) &&
    list(v.expectation_ids, id)
  );
}
export const isExpectationCrossChecks = (
  v: unknown,
): v is ExpectationCrossCheck[] => list(v, crossCheck);
