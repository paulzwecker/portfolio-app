import type { components } from "@portfolio/contracts";

export type EarningsInbox = components["schemas"]["Inbox"];
type Row = EarningsInbox["rows"][number];
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const optional = (v: unknown) => v === null || typeof v === "string";
const numeric = (v: unknown) =>
  v === null ||
  (typeof v === "string" && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v));
const count = (v: unknown) =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
function row(v: unknown): v is Row {
  return (
    record(v) &&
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
    v.accepted != null &&
    numeric(v.accepted) &&
    v.replacement != null &&
    numeric(v.replacement) &&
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
