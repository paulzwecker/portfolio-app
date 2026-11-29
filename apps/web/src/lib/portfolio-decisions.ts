import type { components } from "@portfolio/contracts";
export type HoldingDecision = components["schemas"]["HoldingDecision"];

const obj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const optional = (v: unknown) => v === null || typeof v === "string";
const number = (v: unknown) =>
  typeof v === "string" && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v);
const nullable = (v: unknown) => v === null || number(v);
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
