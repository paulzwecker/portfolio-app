import type { components } from "@portfolio/contracts";
export type HoldingDecision = components["schemas"]["HoldingDecision"];

const obj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const optional = (v: unknown) => v === null || typeof v === "string";
const number = (v: unknown) =>
  typeof v === "string" && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v);
const nullable = (v: unknown) => v === null || number(v);
function modelMetrics(v: unknown) {
  return (
    v == null ||
    (obj(v) &&
      [v.fair_value_upside, v.enterprise_irr, v.equity_irr].every(nullable) &&
      Array.isArray(v.scenarios) &&
      v.scenarios.length === 3 &&
      new Set(
        v.scenarios.map(
          (scenario: unknown) => obj(scenario) && scenario.scenario,
        ),
      ).size === 3 &&
      v.scenarios.every(
        (s: unknown) =>
          obj(s) &&
          ["BEAR", "BASE", "BULL"].includes(String(s.scenario)) &&
          number(s.probability) &&
          Number(s.probability) >= 0 &&
          Number(s.probability) <= 1 &&
          nullable(s.year_one_revenue_growth) &&
          nullable(s.terminal_growth),
      ))
  );
}
export function isHoldingDecisions(data: unknown): data is HoldingDecision[] {
  return (
    Array.isArray(data) &&
    data.every(
      (r: unknown) =>
        obj(r) &&
        typeof r.company_id === "string" &&
        typeof r.name === "string" &&
        [r.actual_weight, r.target_weight, r.gap].every(nullable) &&
        Array.isArray(r.reasons) &&
        r.reasons.every(
          (v: unknown) =>
            obj(v) &&
            Number.isInteger(v.priority) &&
            typeof v.title === "string" &&
            typeof v.evidence === "string" &&
            optional(v.date),
        ) &&
        Array.isArray(r.models) &&
        r.models.every(
          (m: unknown) =>
            obj(m) &&
            [
              m.id,
              m.revision_id,
              m.name,
              m.listing,
              m.currency,
              m.price_status,
              m.return_label,
            ].every((x) => typeof x === "string") &&
            (m.listing_id === undefined || optional(m.listing_id)) &&
            (m.model_type === undefined || optional(m.model_type)) &&
            modelMetrics(m.metrics) &&
            nullable(m.price) &&
            number(m.fair_value) &&
            nullable(m.modeled_return) &&
            optional(m.price_date) &&
            optional(m.review_date) &&
            (m.hurdle_met === null || typeof m.hurdle_met === "boolean"),
        ) &&
        Array.isArray(r.positions) &&
        r.positions.every(
          (p: unknown) =>
            obj(p) &&
            typeof p.ticker === "string" &&
            nullable(p.latest_price) &&
            optional(p.price_date) &&
            optional(p.price_currency) &&
            typeof p.price_freshness === "string",
        ),
    )
  );
}
