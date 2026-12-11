import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type {
  CompanyMetricActual,
  CompanyMetricDefinition,
  ModelInputEvidence,
} from "@/lib/domain-contracts";
import { CompanyBusinessMix } from "./company-business-mix";
import { companyMixSource } from "./company-business-mix-catalog";
import { evidenceMixPeriods } from "./company-business-mix-data";
import { canonicalBusinessMix } from "./company-business-mix-observations";

const observations = vi.hoisted(() => ({
  data: [] as ModelInputEvidence[],
  definitions: [] as CompanyMetricDefinition[],
  actuals: [] as CompanyMetricActual[],
}));

vi.mock("@/hooks/use-research", () => ({
  useResearch: (path: string) => ({
    data: path.startsWith("company-metric-definitions")
      ? observations.definitions
      : path.includes("/metric-observations?")
        ? observations.actuals
        : observations.data,
    retry: () => {},
  }),
}));

const logic: ModelInputEvidence = {
  id: "logic",
  revision_id: "revision",
  metric: "asml.logic_share",
  kind: "REPORTED_ACTUAL",
  value: "62",
  unit: "%",
  fiscal_period: "Q3 2026",
  period_end: "2026-09-27",
  as_of: "2026-10-14",
  basis: "Issuer-reported share of net system sales",
  publisher: "ASML",
  source_url: "https://example.org/asml/third-quarter",
  locator: "Investor presentation, Net system sales breakdown, Logic",
};

function scope(ticker: string, dimension: string) {
  const definition = companyMixSource([
    { venue: "AMS", ticker },
  ])?.dimensions.find((entry) => entry.id === dimension);
  if (!definition || definition.measure === "published")
    throw new Error("Missing evidence dimension");
  return definition;
}

const endMarket = scope("ASML", "endMarket");
const adyenGeography = scope("ADYEN", "revenue");
const adyenPillars = scope("ADYEN", "commercialPillars");
const billingBasis =
  "Adyen non-IFRS net revenue, merchant-requested billing location; denominator is total consolidated net revenue";
const pillarBasis =
  "Adyen non-IFRS net revenue by commercial pillar; denominator is total consolidated net revenue";
const adyenAmount: ModelInputEvidence = {
  id: "revenue",
  revision_id: "revision",
  metric: "adyen.geography_total_net_revenue",
  kind: "REPORTED_ACTUAL",
  value: "1302922",
  unit: "EUR thousand",
  fiscal_period: "H1 2026",
  period_end: "2026-06-30",
  as_of: "2026-08-13",
  basis: billingBasis,
  publisher: "Adyen",
  source_url: "https://investors.adyen.com/financials/h1-2026-c2a1a",
  locator: "Shareholder letter, Note 1.2",
};
const emea = {
  ...adyenAmount,
  id: "emea",
  metric: "adyen.emea_net_revenue",
  value: "722528",
};
const digital = {
  ...adyenAmount,
  id: "digital",
  metric: "adyen.digital_net_revenue",
  value: "719677",
  basis: pillarBasis,
};

function renderMix(ticker: string) {
  return renderToStaticMarkup(
    <CompanyBusinessMix
      companyId={ticker}
      listings={[{ venue: "AMS", ticker }]}
      financialsHref={`/company/${ticker}?view=financials`}
    />,
  );
}

it("takes the latest source vintage without backfilling its missing categories", () => {
  const prior = {
    ...logic,
    metric: "asml.memory_share",
    value: "38",
    as_of: "2026-10-13",
    source_url: "https://example.org/asml/prior",
  };
  const [period] = evidenceMixPeriods([prior, logic], endMarket);
  expect(period.slices).toEqual([
    { id: "asml.logic_share", label: "Logic", share: 62 },
  ]);
  expect(period.source).toBe(logic.source_url);
});

it("keeps conflicting shares in a data-check state and ignores the wrong denominator", () => {
  const data = [
    logic,
    { ...logic, value: "61" },
    {
      ...logic,
      metric: "asml.memory_share",
      basis: "Share of total revenue",
      value: "38",
    },
  ];
  expect(evidenceMixPeriods(data, endMarket)).toMatchObject([
    { slices: [], issues: 1 },
  ]);
});

it("distinguishes a reported zero from a blank duplicate", () => {
  const zero = { ...logic, value: "0" };
  expect(evidenceMixPeriods([zero], endMarket)).toMatchObject([
    { slices: [{ share: 0 }], issues: 0 },
  ]);
  expect(
    evidenceMixPeriods([zero, { ...zero, value: " " }], endMarket),
  ).toMatchObject([{ slices: [], issues: 1 }]);
});

it("uses the matching disclosed denominator for separate revenue views", () => {
  const all = [adyenAmount, emea, digital];
  const [geography] = evidenceMixPeriods(all, adyenGeography);
  const [pillars] = evidenceMixPeriods(all, adyenPillars);
  expect(geography.total).toBe(1302.922);
  expect(geography.slices).toEqual([
    {
      id: emea.metric,
      label: "Europe, Middle East and Africa",
      amount: 722.528,
      share: (722528 / 1302922) * 100,
    },
  ]);
  expect(pillars.slices).toEqual([
    {
      id: digital.metric,
      label: "Digital",
      amount: 719.677,
      share: (719677 / 1302922) * 100,
    },
  ]);
});

it("reconciles quarterly pillar amounts with the same disclosure's total", () => {
  const total = {
    ...adyenAmount,
    metric: "net_revenue",
    basis: "Group reported currency",
    unit: "EUR million",
    value: "700",
    fiscal_period: "Q3 2026",
    period_end: "2026-09-30",
    as_of: "2026-10-28",
    source_url: "https://example.org/issuer/quarterly-update",
  };
  const pillar = {
    ...total,
    metric: digital.metric,
    basis: "Issuer-defined net revenue by business pillar",
    fiscal_period: "Q3 FY2026",
    value: "350",
  };
  expect(evidenceMixPeriods([pillar, total], adyenPillars)).toMatchObject([
    { period: "Q3 FY2026", total: 700, slices: [{ amount: 350, share: 50 }] },
  ]);
  expect(
    evidenceMixPeriods(
      [{ ...pillar, fiscal_period: "Q2 FY2026" }, total],
      adyenPillars,
    ),
  ).toMatchObject([{ slices: [], issues: 1 }]);
});

it.each([
  {},
  { source_url: "https://other.example/filing" },
  { as_of: "2026-08-14" },
  { revision_id: "different-revision" },
  { basis: "IFRS revenue" },
  { unit: "USD thousand" },
])("rejects a missing or incompatible denominator %j", (change) => {
  const totals = Object.keys(change).length
    ? [{ ...adyenAmount, ...change }]
    : [];
  expect(evidenceMixPeriods([...totals, emea], adyenGeography)).toMatchObject([
    { slices: [], issues: 1 },
  ]);
});

it("uses the same renderer for ASML and Adyen while keeping disclosures company-scoped", () => {
  observations.data = [adyenAmount, emea, digital, logic];
  const asml = renderMix("ASML");
  const adyen = renderMix("ADYEN");
  for (const text of [
    "FY2023",
    "FY2024",
    "FY2025",
    "9,519.7",
    "32,667.3",
    "Rest of Asia",
    "customer facility",
    "Investor Day scenario",
    "Geographical information",
  ]) {
    expect(asml).toContain(text);
    expect(adyen).not.toContain(text);
  }
  expect(adyen).toContain("H1 2026");
  expect(adyen).toContain("Commercial pillars");
  expect(adyen).toContain("Total net revenue");
  expect(adyen).toContain("722.5");
  expect(adyen).toContain("metricPeriod=half-year");
  expect(renderMix("OTHER")).toContain("No comparable reported breakdown");
});

it("renders accepted structured company data without an issuer catalog entry", () => {
  const definition: CompanyMetricDefinition = {
    id: "metric",
    company_id: "OTHER",
    metric_id: "issuer.reported_revenue",
    display_name: "Reported revenue",
    category: "MARKET_EXPOSURE",
    value_kind: "CURRENCY",
    canonical_unit: "currency",
    canonical_scale: "1000000",
    currency_policy: "REQUIRED",
    aggregation_semantics: "PERIOD_FLOW",
    default_period_type: "FY",
    default_basis: "Issuer reported currency",
    scope_dimensions: ["geography"],
    actuals_allowed: true,
    guidance_allowed: false,
    consensus_allowed: false,
    model_driver_allowed: false,
    active: true,
    description: "Reported revenue by geography",
    source_reference: null,
    created_at: "2026-03-05T00:00:00Z",
    deprecated_at: null,
  };
  const total: CompanyMetricActual = {
    id: "total",
    company_id: "OTHER",
    external_observation_id: "external-total",
    metric_definition_id: definition.id,
    metric_id: definition.metric_id,
    period_type: "FY",
    period_start: "2025-01-01",
    period_end: "2025-12-31",
    fiscal_year: 2025,
    fiscal_quarter: null,
    value: "500",
    value_qualifier: "EQ",
    unit: "currency",
    scale: "1000000",
    currency: "USD",
    basis: "Issuer reported currency",
    scope_json: {},
    reported_at: "2026-03-05T00:00:00Z",
    recorded_at: "2026-03-05T00:00:00Z",
    source_type: "EARNINGS_RELEASE",
    source_reference: "https://example.org/issuer/annual-report",
    quality_status: "VERIFIED",
    quality_reason: null,
    supersedes_observation_id: null,
    is_current: true,
  };
  const segment = {
    ...total,
    id: "region",
    external_observation_id: "external-region",
    scope_json: { geography: "North America" },
    value: "250",
  };
  const definitions = [definition];
  const actuals = [total, segment];
  expect(canonicalBusinessMix(definitions, actuals, "OTHER")).toMatchObject([
    {
      amountUnit: "USD m",
      periods: [{ total: 500, slices: [{ amount: 250, share: 50 }] }],
    },
  ]);
  expect(
    canonicalBusinessMix(
      definitions,
      [{ ...total, currency: "EUR" }, segment],
      "OTHER",
    ),
  ).toEqual([]);
  expect(
    canonicalBusinessMix(
      definitions,
      [total, { ...segment, scope_json: { customer: "A" } }],
      "OTHER",
    ),
  ).toEqual([]);
  expect(canonicalBusinessMix(definitions, actuals, "ASML")).toEqual([]);

  observations.definitions = definitions;
  observations.actuals = [
    ...Array.from({ length: 140 }, (_, i) => ({
      ...segment,
      id: `other-metric-${i}`,
      metric_definition_id: "another-metric",
    })),
    ...actuals,
  ];
  const html = renderMix("OTHER");
  expect(html).toContain("Reported revenue by geography");
  expect(html).toContain("North America");
  expect(html).toContain("50%");

  const shareDefinition: CompanyMetricDefinition = {
    ...definition,
    display_name: "Sales share by end market",
    value_kind: "PERCENT",
    canonical_unit: "%",
    canonical_scale: "1",
    currency_policy: "NONE",
    aggregation_semantics: "NON_ADDITIVE",
    scope_dimensions: ["end_market", "segment"],
  };
  const market = {
    ...segment,
    value: "62",
    unit: "%",
    scale: "1",
    currency: null,
    scope_json: { end_market: "Automotive" },
  };
  const scopedMarket = {
    ...market,
    value: "80",
    scope_json: { end_market: "Aerospace", segment: "Composites" },
  };
  expect(
    canonicalBusinessMix([shareDefinition], [market, scopedMarket], "OTHER"),
  ).toMatchObject([
    {
      title: "Sales share by end market",
      periods: [{ slices: [{ label: "Automotive", share: 62 }] }],
    },
    {
      title: "Sales share by end market · Composites",
      periods: [{ slices: [{ label: "Aerospace", share: 80 }] }],
    },
  ]);
});
