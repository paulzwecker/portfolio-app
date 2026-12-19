import type { components } from "@portfolio/contracts";

export type Mandate = components["schemas"]["MandateRevision"];
export type StrategyHistory = components["schemas"]["MandateHistory"];
export const ruleLabels = {
  screening: "Company selection",
  quality: "Business quality",
  durability: "Durability",
  valuation: "Valuation & execution",
  pipeline: "Candidate pipeline",
  risk: "Risk & exceptions",
  sizing: "Position sizing",
} as const;
export type Rule = keyof typeof ruleLabels;
export const ruleNames = Object.keys(ruleLabels) as Rule[];

export const maxStrategyLength = 24_000;

export function strategyMarkdown(rules: Mandate["rules"]) {
  if ("markdown" in rules) return rules.markdown;
  // Old fields contain plain text, including punctuation that may look like markup.
  return ruleNames
    .map(
      (k) =>
        "## " +
        ruleLabels[k] +
        "\n\n" +
        rules[k]
          .replace(/[\\`*_[\]<>|~]/g, "\\$&")
          .replace(
            /^(\s*)([-+#=]|\d+[.)])/gm,
            (_, space, marker: string) =>
              space + marker.slice(0, -1) + "\\" + marker.slice(-1),
          )
          .replace(/\r?\n/g, "  \n"),
    )
    .join("\n\n");
}

function validProse(r: Record<string, unknown>) {
  if (!("markdown" in r))
    return (
      !("max_position_pct" in r) &&
      ruleNames.every((k) => typeof r[k] === "string" && !!r[k].trim())
    );
  const cap = r.max_position_pct;
  return (
    !ruleNames.some((k) => k in r) &&
    typeof r.markdown === "string" &&
    !!r.markdown.trim() &&
    r.markdown.length <= maxStrategyLength &&
    (cap == null ||
      (typeof cap === "string" &&
        /^\d+(\.\d+)?$/.test(cap) &&
        Number(cap) > 0 &&
        Number(cap) <= 100))
  );
}

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function isMandate(v: unknown): v is Mandate {
  if (!record(v) || !record(v.rules)) return false;
  const r = v.rules;
  return (
    typeof v.portfolio_id === "string" &&
    typeof v.version === "number" &&
    Number.isSafeInteger(v.version) &&
    v.version > 0 &&
    typeof v.recorded_at === "string" &&
    Number.isFinite(Date.parse(v.recorded_at)) &&
    typeof v.reason === "string" &&
    !!v.reason.trim() &&
    typeof r.horizon_years === "number" &&
    Number.isInteger(r.horizon_years) &&
    r.horizon_years >= 1 &&
    r.horizon_years <= 100 &&
    typeof r.annual_return_pct === "string" &&
    /^\d+(\.\d+)?$/.test(r.annual_return_pct) &&
    Number(r.annual_return_pct) <= 100 &&
    validProse(r)
  );
}

export function isStrategyHistory(v: unknown): v is StrategyHistory {
  if (
    !record(v) ||
    typeof v.portfolio_id !== "string" ||
    (v.agent_available !== undefined &&
      typeof v.agent_available !== "boolean") ||
    (v.agent_edits !== undefined &&
      (!record(v.agent_edits) ||
        !Object.values(v.agent_edits).every(
          (edits) => Array.isArray(edits) && edits.every(validEdit),
        ))) ||
    !Array.isArray(v.revisions)
  )
    return false;
  return v.revisions.every(
    (r, i, rows) =>
      isMandate(r) &&
      r.portfolio_id === v.portfolio_id &&
      r.version === rows.length - i,
  );
}

export type StrategyEdit = components["schemas"]["StrategyEdit"];
export type StrategyQuestion = components["schemas"]["StrategyQuestion"];
export type StrategyResponse = components["schemas"]["StrategyResponse"];

function validEdit(e: unknown): e is StrategyEdit {
  return (
    record(e) &&
    typeof e.before === "string" &&
    typeof e.after === "string" &&
    e.before !== e.after &&
    e.before.length <= maxStrategyLength &&
    e.after.length <= maxStrategyLength
  );
}

// Resolve every excerpt against the same source, never the output of a previous edit.
export function applyEdits(source: string, edits: StrategyEdit[]) {
  let cursor = 0;
  let output = "";
  for (const { before, after } of edits) {
    const start = source.indexOf(before);
    if (
      start < cursor ||
      (!before && (source !== "" || edits.length !== 1)) ||
      start !== source.lastIndexOf(before)
    )
      return null;
    output += source.slice(cursor, start) + after;
    cursor = start + before.length;
  }
  output += source.slice(cursor);
  return output.length > maxStrategyLength ? null : output;
}

export type ResearchQuestion = components["schemas"]["ResearchQuestion"];
export type ResearchResponse = components["schemas"]["ResearchResponse"];
export type ResearchTarget = Pick<
  ResearchQuestion,
  "document" | "section" | "context" | "limit" | "base_id" | "stream_key"
> & { companyId: string };
export function validAgent(value: unknown) {
  if (value == null) return true;
  return (
    record(value) &&
    typeof value.run_id === "string" &&
    typeof value.model === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,159}$/.test(value.model) &&
    typeof value.task === "string" &&
    typeof value.profile === "string" &&
    ["auto", "quick", "standard", "deep"].includes(value.profile) &&
    (value.reasoning === null || typeof value.reasoning === "string") &&
    typeof value.comparison === "boolean" &&
    typeof value.policy_version === "string" &&
    typeof value.prompt_version === "string" &&
    typeof value.duration_ms === "number" &&
    value.duration_ms >= 0 &&
    [
      value.input_tokens,
      value.output_tokens,
      value.cached_tokens,
      value.reasoning_tokens,
      value.estimated_usd,
    ].every(
      (v) =>
        v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0),
    )
  );
}
function validComparison(
  data: Record<string, unknown>,
  request: Record<string, unknown>,
) {
  if (!request.compare_models) return data.comparisons == null;
  const rows = data.comparisons;
  if (
    !Array.isArray(rows) ||
    rows.length !== 3 ||
    !Array.isArray(data.edits) ||
    data.edits.length ||
    data.agent != null ||
    typeof request.markdown !== "string"
  )
    return false;
  const source = request.markdown;
  return rows.every(
    (r, i) =>
      record(r) &&
      r.profile === ["quick", "standard", "deep"][i] &&
      typeof r.reply === "string" &&
      Array.isArray(r.edits) &&
      r.edits.length <= 8 &&
      r.edits.every(validEdit) &&
      applyEdits(source, r.edits) !== null &&
      (r.failed === true
        ? r.edits.length === 0 && r.agent === null
        : r.failed === false &&
          record(r.agent) &&
          validAgent(r.agent) &&
          r.agent.comparison === true &&
          r.agent.profile === r.profile),
  );
}
export function validResearchReply(
  data: unknown,
  company: string,
  request: unknown,
): data is ResearchResponse {
  return (
    record(data) &&
    record(request) &&
    validComparison(data, request) &&
    data.company_id === company &&
    data.document === request.document &&
    data.section === request.section &&
    data.base_id === (request.base_id ?? null) &&
    validReply(data, request)
  );
}
export function validStrategyReply(
  data: unknown,
  portfolio: string,
  request: unknown,
): data is StrategyResponse {
  return (
    record(data) &&
    record(request) &&
    data.portfolio_id === portfolio &&
    validReply(data, request)
  );
}
function validReply(
  data: Record<string, unknown>,
  request: Record<string, unknown>,
) {
  return (
    validAgent(data.agent) &&
    data.base_version === request.base_version &&
    data.draft_version === request.draft_version &&
    typeof request.markdown === "string" &&
    typeof data.reply === "string" &&
    !!data.reply.trim() &&
    data.reply.length <= 3000 &&
    Array.isArray(data.edits) &&
    data.edits.length <= 8 &&
    data.edits.every(validEdit) &&
    (request.mode === "suggest" || data.edits.length === 0) &&
    applyEdits(request.markdown, data.edits) !== null
  );
}
