import { companyResearchHref } from "./company-navigation";
import type { DcfScenario } from "@/lib/domain-contracts";

type Search = { get: (name: string) => string | null } | null | undefined;
const chartKeys = [
  "metric",
  "metricPeriod",
  "metricDate",
  "evidenceRevision",
  "assumedModelYear1",
  "assumedModelRevision",
] as const;

export const dcfAssumptionLabels = {
  revenue_growth: "Revenue growth",
  ebit_margin: "Operating margin",
  tax_rate: "Tax rate",
  capex_to_revenue: "Capex / revenue",
  da_to_revenue: "D&A / revenue",
  nwc_to_revenue: "Working capital / revenue",
  discount_rate: "Discount rate",
} as const;

export type DcfAssumption = {
  modelId: string;
  listingId: string;
  revisionId: string;
  scenario: DcfScenario;
  year: number;
  field: keyof typeof dcfAssumptionLabels;
};

const uuid = (value: string | null | undefined): value is string =>
  value != null && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

function valuationHref(
  companyId: string,
  search: Search,
  options: { listingId?: string; modelId?: string } = {},
) {
  const url = new URL(
    companyResearchHref(companyId, {
      view: "valuation",
      listingId: options.listingId ?? search?.get("listing"),
      modelId: options.modelId,
      fromPortfolio: search?.get("from") === "portfolio",
      backToModels: search?.get("back") === "models",
    }),
    "https://portfolio.internal",
  );
  for (const name of chartKeys) {
    const value = search?.get(name);
    if (value) url.searchParams.set(name, value);
  }
  return url;
}

export function modelEvidenceReviewHref(
  companyId: string,
  evidence: { id: string; revisionId?: string | null; kind: string },
  search?: Search,
) {
  if (
    evidence.kind !== "actual" ||
    !uuid(evidence.id) ||
    !uuid(evidence.revisionId)
  )
    return null;
  const url = valuationHref(companyId, search);
  url.searchParams.set("desk", "reviews");
  url.searchParams.set("reviewActual", evidence.id);
  url.searchParams.set("reviewRevision", evidence.revisionId);
  return url.pathname + url.search;
}

export function evidenceReturnHref(companyId: string, search: Search) {
  const url = valuationHref(companyId, search, {
    modelId: search?.get("model") ?? undefined,
  });
  url.searchParams.set("view", "financials");
  return url.pathname + url.search;
}

export function evidenceReviewFromSearch(search: Search) {
  const actualId = search?.get("reviewActual");
  const revisionId = search?.get("reviewRevision");
  return uuid(actualId) && uuid(revisionId) ? { actualId, revisionId } : null;
}

export function modelAssumptionWhatIfHref(
  companyId: string,
  assumption: DcfAssumption,
  search?: Search,
  from?: "narrative",
) {
  const url = valuationHref(companyId, search, assumption);
  url.searchParams.set("desk", "what-if");
  if (from) url.searchParams.set("assumptionFrom", from);
  url.searchParams.set("assumptionRevision", assumption.revisionId);
  url.searchParams.set("assumptionScenario", assumption.scenario);
  url.searchParams.set("assumptionYear", String(assumption.year));
  url.searchParams.set("assumptionField", assumption.field);
  return url.pathname + url.search;
}

export function modelNarrativeReturnHref(companyId: string, search: Search) {
  const modelId = search?.get("model");
  const listingId = search?.get("listing");
  if (
    search?.get("assumptionFrom") !== "narrative" ||
    !uuid(modelId) ||
    !uuid(listingId)
  )
    return null;
  const url = valuationHref(companyId, search, { modelId, listingId });
  url.searchParams.set("desk", "narrative");
  return url.pathname + url.search;
}

export function assumptionFromSearch(search: Search): DcfAssumption | null {
  const modelId = search?.get("model");
  const listingId = search?.get("listing");
  const revisionId = search?.get("assumptionRevision");
  const scenario = search?.get("assumptionScenario");
  const year = search?.get("assumptionYear");
  const field = search?.get("assumptionField");
  if (
    !uuid(modelId) ||
    !uuid(listingId) ||
    !uuid(revisionId) ||
    (scenario !== "BEAR" && scenario !== "BASE" && scenario !== "BULL") ||
    year == null ||
    !/^(?:[1-9]|10)$/.test(year) ||
    field == null ||
    !Object.hasOwn(dcfAssumptionLabels, field)
  )
    return null;
  return {
    modelId,
    listingId,
    revisionId,
    scenario,
    year: Number(year),
    field: field as DcfAssumption["field"],
  };
}
