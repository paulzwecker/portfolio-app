import { isMandate, validAgent } from "./strategy";
import { observation, sourceUrl } from "./earnings-expectations";
import type { components } from "@portfolio/contracts";

import {
  isInvestmentThesisRevision,
  isFinancialModelEvidenceRead,
} from "./domain-contracts";

export type EarningsInbox = components["schemas"]["Inbox"];
type Row = EarningsInbox["rows"][number];
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const optional = (v: unknown) => v === null || typeof v === "string";
const numeric = (v: unknown) =>
  v === null ||
  (typeof v === "string" && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v));
const count = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
function row(v: unknown): v is Row {
  return (
    record(v) &&
    (v.retention == null ||
      (record(v.retention) &&
        typeof v.assessment_id === "string" &&
        typeof v.current_revision_id === "string" &&
        v.retention.revision_id === v.current_revision_id &&
        count(v.retention.version) &&
        v.retention.version > 0 &&
        typeof v.retention.recorded_at === "string" &&
        Number.isFinite(Date.parse(v.retention.recorded_at)) &&
        typeof v.retention.reasoning === "string" &&
        typeof v.retention.next_check === "string")) &&
    ["listing_id", "listing", "company", "title", "outcome"].every(
      (k) => typeof v[k] === "string",
    ) &&
    (v.url === null ||
      (typeof v.url === "string" && /^https:\/\//i.test(v.url))) &&
    [
      "period",
      "published_at",
      "rationale",
      "passage",
      "comparison",
      "proposal_id",
      "decision_note",
      "reviewed_at",
      "price_status",
    ].every((k) => optional(v[k])) &&
    ["irr_before", "irr_after", "impact_bps"].every((k) => numeric(v[k])) &&
    ["model_id", "reopen_trigger", "reopen_on", "return_label"].every(
      (k) => v[k] === undefined || optional(v[k]),
    ) &&
    (v.comparison_price_date === undefined ||
      optional(v.comparison_price_date)) &&
    ["current_revision_id", "reviewed_revision_id", "assessment_id"].every(
      (k) => v[k] === undefined || optional(v[k]),
    ) &&
    (v.historical_booking_review === undefined ||
      typeof v.historical_booking_review === "boolean") &&
    (v.release_check_available === undefined ||
      typeof v.release_check_available === "boolean") &&
    (v.assumption_review_available === undefined ||
      typeof v.assumption_review_available === "boolean") &&
    optional(v.company_id) &&
    typeof v.crosses_hurdle === "boolean" &&
    (v.revision_number === null || count(v.revision_number))
  );
}
function replay(v: unknown) {
  return (
    v == null ||
    (record(v) &&
      typeof v.company_id === "string" &&
      typeof v.report_id === "string" &&
      ["REVIEW", "IN_RANGE", "MISSING", "CORRECTION"].includes(
        String(v.state),
      ) &&
      (v.state === "MISSING" || v.state === "CORRECTION"
        ? v.actual_tenths === null && v.gap_tenths === null
        : v.actual_tenths !== null && v.gap_tenths !== null) &&
      count(v.low_tenths) &&
      count(v.high_tenths) &&
      [v.actual_tenths, v.gap_tenths].every(
        (n) => n === null || Number.isSafeInteger(n),
      ) &&
      Array.isArray(v.correction_ids) &&
      v.correction_ids.every((id) => typeof id === "string"))
  );
}
export function isEarningsInbox(v: unknown): v is EarningsInbox {
  return (
    record(v) &&
    typeof v.portfolio_id === "string" &&
    optional(v.snapshot_id) &&
    optional(v.effective_at) &&
    count(v.listing_count) &&
    count(v.modeled_count) &&
    replay(v.booking_replay) &&
    Array.isArray(v.rows) &&
    v.rows.every(row)
  );
}

type BatchResult = components["schemas"]["BatchResult"];
export function isEarningsBatch(v: unknown): v is BatchResult {
  return (
    record(v) &&
    typeof v.digest === "string" &&
    /^[a-f0-9]{64}$/.test(v.digest) &&
    Array.isArray(v.revision_ids) &&
    v.revision_ids.every((id: unknown) => typeof id === "string") &&
    Array.isArray(v.items) &&
    v.items.length > 0 &&
    v.items.every(
      (item: unknown) =>
        record(item) &&
        typeof item.revision === "number" &&
        typeof item.source === "string" &&
        item.source.startsWith("https://") &&
        [
          "listing",
          "conclusion",
          "driver",
          "accepted_value",
          "comparable_period",
          "rationale",
          "passage",
        ].every((k) => typeof item[k] === "string"),
    )
  );
}

export function isReleaseDrafts(
  v: unknown,
): v is components["schemas"]["Draft"][] {
  return (
    Array.isArray(v) &&
    v.every(
      (r) =>
        record(r) &&
        typeof r.id === "string" &&
        typeof r.listing === "string" &&
        typeof r.accession === "string" &&
        typeof r.revision === "number" &&
        (r.amendment === undefined || typeof r.amendment === "boolean") &&
        (r.superseded_by === undefined || optional(r.superseded_by)) &&
        (r.conclusion === undefined ||
          ["CHANGE", "RETAIN", "INSUFFICIENT_EVIDENCE"].includes(
            String(r.conclusion),
          )) &&
        record(r.assessment) &&
        typeof r.source_url === "string" &&
        r.source_url.startsWith("https://www.sec.gov/Archives/") &&
        numeric(r.replacement),
    )
  );
}

export type ReleaseImpact = components["schemas"]["ReleaseImpact"];
export type DraftPreview = components["schemas"]["DraftPreview"];
export function isReleaseImpact(v: unknown): v is ReleaseImpact {
  return (
    record(v) &&
    v.accepted != null &&
    numeric(v.accepted) &&
    v.replacement != null &&
    numeric(v.replacement) &&
    isModelImpact(v)
  );
}
function isModelImpact(v: unknown): v is components["schemas"]["ModelImpact"] {
  const values = (x: unknown) =>
    record(x) &&
    ["bear", "base", "bull", "weighted"].every(
      (k) => x[k] != null && numeric(x[k]),
    ) &&
    numeric(x.irr);
  return (
    record(v) &&
    typeof v.currency === "string" &&
    /^[A-Z]{3}$/.test(v.currency) &&
    ["revision_id", "return_label", "price_status"].every(
      (k) => typeof v[k] === "string",
    ) &&
    optional(v.price_date) &&
    optional(v.price_id) &&
    values(v.before) &&
    values(v.after)
  );
}
export function isDraftPreview(v: unknown): v is DraftPreview {
  return (
    record(v) &&
    typeof v.draft_id === "string" &&
    typeof v.uncertainty === "string" &&
    (v.impact === null || isReleaseImpact(v.impact)) &&
    isEarningsBatch(v) &&
    "impact" in v &&
    v.items.length === 1 &&
    (v.items[0].conclusion === "CHANGE") === (v.impact !== null)
  );
}

export type Workspace = components["schemas"]["ReviewWorkspace"];
function isYearLink(v: unknown, suggestion = false) {
  if (v == null) return true;
  return (
    record(v) &&
    typeof v.period_end === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(v.period_end) &&
    Number.isFinite(Date.parse(v.period_end)) &&
    sourceUrl(v.source_url) &&
    typeof v.locator === "string" &&
    (suggestion ||
      (typeof v.recorded_at === "string" &&
        Number.isFinite(Date.parse(v.recorded_at)))) &&
    (v.fiscal_year == null ? !suggestion : count(v.fiscal_year)) &&
    (v.comparable_revenue === undefined ||
      typeof v.comparable_revenue === "boolean")
  );
}
function isYearContext(context: Record<string, unknown>) {
  const y = context.year_one;
  const revenue = context.year_one_revenue;
  return (
    (y == null ||
      (record(y) &&
        (y.conflict === undefined || typeof y.conflict === "boolean") &&
        !(y.conflict && y.confirmed) &&
        !(y.matched && (y.conflict || y.confirmed)) &&
        isYearLink(y.matched, true) &&
        isYearLink(y.confirmed) &&
        isYearLink(y.suggestion, true))) &&
    (revenue == null ||
      (record(revenue) &&
        record(y) &&
        !!y.confirmed &&
        typeof revenue.currency === "string" &&
        /^[A-Z]{3}$/.test(revenue.currency) &&
        revenue.expected != null &&
        numeric(revenue.expected) &&
        [revenue.actual, revenue.actual_minus_expected].every(
          (v) => v == null || numeric(v),
        ) &&
        [revenue.source, revenue.reason, revenue.published_at].every(
          (v) => v == null || typeof v === "string",
        )))
  );
}
function isPeriodEvidence(value: unknown, revision: string) {
  if (value == null) return true;
  return (
    record(value) &&
    typeof value.period_end === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.period_end) &&
    count(value.omitted_metrics) &&
    Array.isArray(value.observations) &&
    value.observations.every(
      (item) =>
        observation(item) &&
        item.revision_id === revision &&
        item.period_end === value.period_end,
    )
  );
}
export function isReviewWorkspace(v: unknown): v is Workspace {
  const cells = (a: unknown) =>
    record(a) &&
    Object.entries(a).every(
      ([k, n]) =>
        /^(BEAR|BASE|BULL)\.[a-z_]+\.[1-5]$/.test(k) && n != null && numeric(n),
    );
  return (
    record(v) &&
    typeof v.portfolio_id === "string" &&
    typeof v.assessment_id === "string" &&
    typeof v.revision_id === "string" &&
    count(v.revision_number) &&
    typeof v.agent_available === "boolean" &&
    typeof v.blocked === "boolean" &&
    (v.mandate == null ||
      (isMandate(v.mandate) && v.mandate.portfolio_id === v.portfolio_id)) &&
    typeof v.can_undo === "boolean" &&
    typeof v.can_redo === "boolean" &&
    record(v.context) &&
    isYearContext(v.context) &&
    isPeriodEvidence(v.context.period_evidence, v.revision_id) &&
    typeof v.context.driver === "string" &&
    (v.context.brief == null ||
      (isInvestmentThesisRevision(v.context.brief) &&
        v.context.brief.status === "PUBLISHED" &&
        v.context.brief.stream_key.endsWith(":" + v.revision_id))) &&
    (v.context.evidence === undefined ||
      (Array.isArray(v.context.evidence) &&
        v.context.evidence.every(isFinancialModelEvidenceRead))) &&
    (v.context.case_inputs === undefined ||
      (record(v.context.case_inputs) &&
        Object.values(v.context.case_inputs).every(
          (c) =>
            record(c) &&
            [c.probability, c.terminal_growth, c.year10_ufcf_growth].every(
              (n) => n != null && numeric(n),
            ),
        ))) &&
    typeof v.context.rationale === "string" &&
    record(v.context.scenarios) &&
    Object.values(v.context.scenarios).every((t) => typeof t === "string") &&
    Array.isArray(v.context.conditions) &&
    v.context.conditions.every((t: unknown) => typeof t === "string") &&
    Array.isArray(v.context.annual) &&
    v.context.annual.every(
      (a) =>
        record(a) &&
        typeof a.period_end === "string" &&
        record(a.ratios) &&
        Object.values(a.ratios).every((t) => t !== null && numeric(t)),
    ) &&
    cells(v.accepted) &&
    cells(v.draft) &&
    isModelImpact(v.impact) &&
    v.impact.revision_id === v.revision_id &&
    Array.isArray(v.history) &&
    v.history.every(
      (t, i) =>
        record(t) &&
        validAgent(t.agent) &&
        isYearLink(t.year_one) &&
        (t.mandate_version == null ||
          (count(t.mandate_version) && t.mandate_version > 0)) &&
        (t.strategy_reason == null || typeof t.strategy_reason === "string") &&
        t.version === i + 1 &&
        typeof t.revision_id === "string" &&
        count(t.revision_number) &&
        typeof t.action === "string" &&
        (t.view == null ||
          (record(t.view) &&
            ["BASE", "BEAR", "BULL"].includes(String(t.view.scenario)) &&
            typeof t.view.driver === "string")) &&
        typeof t.message === "string" &&
        typeof t.created_at === "string" &&
        Array.isArray(t.focus) &&
        t.focus.every((k) => typeof k === "string") &&
        cells(t.changes) &&
        cells(t.previous) &&
        cells(t.draft) &&
        optional(t.quote) &&
        optional(t.proposal_id) &&
        isModelImpact(t.impact) &&
        (t.note === null ||
          (record(t.note) &&
            ["reasoning", "counterargument", "falsifier", "next_check"].every(
              (k) => record(t.note) && typeof t.note[k] === "string",
            ))),
    )
  );
}
export { row as isEarningsRow };
