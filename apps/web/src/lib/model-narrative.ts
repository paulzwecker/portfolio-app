import { isRecord } from "@/lib/domain-contracts";

export type ModelAssumption = {
  scenario: string;
  forecast_year: number;
  field: string;
  label: string;
  value: string;
  unit: string;
};

export type NarrativeCondition = {
  stream_key: string;
  thesis_revision_id: string;
  claim_key: string;
  model_revision_id: string;
  scenario: string;
  forecast_year: number;
  field: string;
  label: string;
  bound_value: string | null;
  current_value: string | null;
  unit: string;
  numeric_status: "UNCHANGED" | "CHANGED" | "UNAVAILABLE";
};

export type ModelNarrative = {
  model_id: string;
  company_id: string;
  listing_id: string;
  security_id: string;
  revision_id: string | null;
  assumptions: ModelAssumption[];
  conditions: NarrativeCondition[];
};

const uuid = (v: unknown) =>
  typeof v === "string" &&
  /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v);
const number = (v: unknown) =>
  typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v);
function hasField(v: Record<string, unknown>) {
  return (
    typeof v.scenario === "string" &&
    typeof v.field === "string" &&
    typeof v.label === "string" &&
    typeof v.unit === "string" &&
    Number.isInteger(v.forecast_year) &&
    Number(v.forecast_year) >= 0
  );
}
export function isModelNarrative(v: unknown): v is ModelNarrative {
  return (
    isRecord(v) &&
    uuid(v.model_id) &&
    uuid(v.company_id) &&
    (v.revision_id === null || uuid(v.revision_id)) &&
    uuid(v.listing_id) &&
    uuid(v.security_id) &&
    Array.isArray(v.assumptions) &&
    v.assumptions.every(
      (a: unknown) =>
        isRecord(a) &&
        hasField(a) &&
        number(a.value) &&
        typeof a.unit === "string",
    ) &&
    Array.isArray(v.conditions) &&
    v.conditions.every(
      (c: unknown) =>
        isRecord(c) &&
        hasField(c) &&
        typeof c.claim_key === "string" &&
        c.stream_key === `model-narrative:${v.model_id}:${c.claim_key}` &&
        uuid(c.model_revision_id) &&
        uuid(c.thesis_revision_id) &&
        (c.current_value === null || number(c.current_value)) &&
        (c.bound_value === null || number(c.bound_value)) &&
        ["UNCHANGED", "CHANGED", "UNAVAILABLE"].includes(
          String(c.numeric_status),
        ),
    )
  );
}

export const conditionTypes = {
  COMPETITIVE_ADVANTAGE: "Competitive advantage",
  DURABILITY: "Durability",
  GROWTH_DRIVER: "Growth opportunity",
  PRINCIPAL_RISK: "Risk",
  THESIS_BREAKER: "Thesis breaker",
  CATALYST: "Catalyst",
  IMPORTANT_DEVELOPMENT: "Development",
  UNRESOLVED_QUESTION: "Open question",
} as const;

export const claimStatuses = {
  ACTIVE: "Active",
  UNDER_REVIEW: "Under review",
  RESOLVED: "Resolved",
  INVALIDATED: "Invalidated",
} as const;
export const sourceRelationships = {
  SUPPORTS: "Supports",
  CONTRADICTS: "Contradicts",
  CONTEXT: "Context",
} as const;

export const fieldKey = (
  row: Pick<ModelAssumption, "scenario" | "forecast_year" | "field">,
) => `${row.scenario}:${row.forecast_year}:${row.field}`;
export const fieldLabel = (name: string) => name.replaceAll("_", " ");
export const modelConditionAnchor = (revisionId: string) =>
  `model-condition-${revisionId}`;

export const yearLabel = (year: number) =>
  year ? `Year ${year}` : "Scenario input";
export function sourceLink(raw?: string | null) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** Keep assumption changes visible even when two ratios round to the same chart tick. */
export function assumptionAmount(value: string, unit: string) {
  const clean = (v: string) =>
    v.includes(".") ? v.replace(/0+$/, "").replace(/\.$/, "") : v;
  if (["ratio", "fraction"].includes(unit.toLowerCase())) {
    const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
    const digits = fraction.padEnd(2, "0");
    const percent =
      (whole + digits.slice(0, 2)).replace(/^0+(?=\d)/, "") +
      "." +
      digits.slice(2);
    return (value.startsWith("-") ? "-" : "") + clean(percent) + "%";
  }
  if (unit === "%" || unit.toLowerCase() === "percent")
    return clean(value) + "%";
  return clean(value) + (unit ? " " + unit : "");
}
