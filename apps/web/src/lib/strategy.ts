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
    ruleNames.every((k) => typeof r[k] === "string" && !!r[k].trim())
  );
}

export function isStrategyHistory(v: unknown): v is StrategyHistory {
  if (
    !record(v) ||
    typeof v.portfolio_id !== "string" ||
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
