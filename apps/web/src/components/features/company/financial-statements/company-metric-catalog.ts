import type {
  CompanyAgentContext,
  CompanyFinancialStatements,
  ModelInputEvidence,
} from "@/lib/domain-contracts";
import type { MetricHistoryCadence } from "../metric-history-chart";
import { companyMetricKey } from "./company-metric-data";
import { evidenceCadence } from "./metric-outlook";

const categories = [
  "Results",
  "Cash flow",
  "Balance sheet",
  "Operating KPIs",
  "Sales mix",
] as const;
type Category = (typeof categories)[number];

export const metricCadences = [
  ["annual", "Annual"],
  ["quarterly", "Quarterly"],
  ["half-year", "Half-year"],
  ["other", "Other periods"],
] as const satisfies readonly [MetricHistoryCadence, string][];

const statementCategories: Record<string, Category> = {
  INCOME_STATEMENT: "Results",
  CASH_FLOW: "Cash flow",
  CASH_FLOW_STATEMENT: "Cash flow",
  BALANCE_SHEET: "Balance sheet",
};

const knownMetrics: Record<string, readonly [string, Category]> = {
  revenue: ["Revenue", "Results"],
  net_revenue: ["Net revenue", "Results"],
  provider_revenue: ["Provider revenue", "Results"],
  revenue_growth: ["Revenue growth", "Results"],
  net_revenue_growth_constant_currency: [
    "Net revenue growth · constant currency",
    "Results",
  ],
  gross_profit: ["Gross profit", "Results"],
  gross_margin: ["Gross margin", "Results"],
  operating_income: ["Operating income", "Results"],
  ebit_margin: ["Operating margin", "Results"],
  operating_margin: ["Operating margin", "Results"],
  ebitda: ["EBITDA", "Results"],
  ebitda_margin: ["EBITDA margin", "Results"],
  net_income: ["Net income", "Results"],
  provider_net_income: ["Provider net income", "Results"],
  net_interest_income: ["Net interest income", "Results"],
  non_interest_revenue: ["Non-interest revenue", "Results"],
  net_non_interest_revenue: ["Net non-interest revenue", "Results"],
  income_before_tax: ["Income before tax", "Results"],
  income_tax_expense: ["Income tax expense", "Results"],
  eps: ["EPS", "Results"],
  basic_eps: ["Basic EPS", "Results"],
  diluted_eps: ["Diluted EPS", "Results"],
  adjusted_eps: ["Adjusted EPS", "Results"],
  provider_adjusted_eps: ["Provider adjusted EPS", "Results"],
  adjusted_diluted_eps: ["Adjusted diluted EPS", "Results"],
  research_development_expense: ["R&D expense", "Results"],
  selling_general_admin_expense: ["SG&A expense", "Results"],
  effective_tax_rate: ["Effective tax rate", "Results"],
  diluted_weighted_average_shares: [
    "Weighted average diluted shares",
    "Results",
  ],
  cash_and_cash_equivalents: ["Cash and cash equivalents", "Balance sheet"],
  short_term_borrowings: ["Short-term borrowings", "Balance sheet"],
  current_debt: ["Current portion of long-term debt", "Balance sheet"],
  noncurrent_debt: ["Long-term debt", "Balance sheet"],
  total_assets: ["Total assets", "Balance sheet"],
  total_equity: ["Total equity", "Balance sheet"],
  merchant_settlement_receivables: [
    "Merchant settlement receivables",
    "Balance sheet",
  ],
  merchant_settlement_payables: [
    "Merchant settlement payables",
    "Balance sheet",
  ],
  operating_cash_flow: ["Operating cash flow", "Cash flow"],
  free_cash_flow: ["Free cash flow", "Cash flow"],
  free_cash_flow_conversion: ["Free cash flow conversion", "Cash flow"],
  depreciation_and_amortization: ["Depreciation and amortization", "Cash flow"],
  capital_expenditures: ["Capital expenditure", "Cash flow"],
  capex: ["Capital expenditure", "Cash flow"],
  capex_to_net_revenue: ["CapEx / net revenue", "Cash flow"],
  capital_expenditure_ppe_cash: [
    "Cash purchases of plant and equipment",
    "Cash flow",
  ],
  capitalized_intangibles_cash: ["Capitalized intangibles", "Cash flow"],
};

const headlinePriority = new Map(
  [
    "revenue",
    "net_revenue",
    "provider_revenue",
    "operating_income",
    "net_income",
  ].map((metric, index) => [metric, index]),
);

function metricLabel(metric: string) {
  const suffix = metric.split(".").at(-1) ?? metric;
  const terms = suffix
    .replaceAll("_", " ")
    .replace(/\b(eps|euv|duv|emea|apac|pos|fte)\b/g, (term) =>
      term.toUpperCase(),
    );
  return terms.charAt(0).toUpperCase() + terms.slice(1);
}

function evidenceCategory(metric: string, basis: string): Category {
  const suffix = metric.split(".").at(-1) ?? metric;
  if (knownMetrics[metric]) return knownMetrics[metric][1];
  if (
    /share of net .*sales|revenue by commercial pillar|merchant-requested billing location/i.test(
      basis,
    )
  )
    return "Sales mix";
  if (/capital_(?:expenditure|purchases)|capex/.test(suffix))
    return "Cash flow";
  return "Operating KPIs";
}

type CatalogMetric = {
  id: string;
  label: string;
  category: Category;
  cadences: Set<MetricHistoryCadence>;
};

export function companyMetricCatalog(
  evidence: readonly ModelInputEvidence[],
  statements: readonly (CompanyFinancialStatements | undefined)[],
  context?: CompanyAgentContext,
  includeNative = true,
) {
  const metrics = new Map<string, CatalogMetric>();
  const definitions = new Map(
    context?.metric_definitions
      .filter((definition) => definition.active)
      .map((definition) => [
        companyMetricKey(definition.metric_id),
        definition,
      ]),
  );
  const add = (
    id: string,
    label: string,
    category: Category,
    cadence: MetricHistoryCadence,
  ) => {
    const found = metrics.get(id);
    if (found) {
      found.cadences.add(cadence);
      return;
    }
    const definition = definitions.get(id);
    metrics.set(id, {
      id,
      label: definition?.display_name || label,
      category:
        definition?.category === "SEGMENT" ||
        definition?.category === "MARKET_EXPOSURE"
          ? "Sales mix"
          : category,
      cadences: new Set([cadence]),
    });
  };
  for (const row of evidence) {
    const id = companyMetricKey(row.metric, row.basis);
    if (!id) continue;
    const label =
      id === "revenue" && /\bnet sales\b/i.test(row.basis)
        ? "Net sales"
        : (knownMetrics[id]?.[0] ?? metricLabel(id));
    add(
      id,
      label,
      evidenceCategory(id, row.basis),
      evidenceCadence(row.fiscal_period),
    );
  }
  for (const data of statements) {
    if (!data) continue;
    const periods = new Set(data.periods.map((period) => period.period_end));
    for (const row of data.rows) {
      if (
        !row.cells.some(
          (cell) =>
            cell.status !== "UNAVAILABLE" && periods.has(cell.period_end),
        )
      )
        continue;
      const id = companyMetricKey(row.metric);
      add(
        id,
        row.label,
        statementCategories[row.statement] ?? "Results",
        (
          {
            ANNUAL: "annual",
            HALF_YEAR: "half-year",
            QUARTERLY: "quarterly",
          } as const
        )[data.period_type],
      );
    }
  }
  if (context && includeNative) {
    const available = [
      ...context.metric_observations.filter((row) => row.is_current),
      ...context.guidance_observations.filter((row) => row.is_current),
      ...context.native_models.flatMap((model) => model.driver_projections),
    ];
    for (const row of available) {
      const id = companyMetricKey(row.metric_id);
      const definition = definitions.get(id);
      if (!definition || row.metric_definition_id !== definition.id) continue;
      add(
        id,
        definition.display_name,
        "Operating KPIs",
        operatingCadence(row.period_type),
      );
    }
  }
  const ordered = [...metrics.values()].sort(
    (a, b) =>
      (headlinePriority.get(a.id) ?? 10) - (headlinePriority.get(b.id) ?? 10) ||
      a.label.localeCompare(b.label),
  );
  return categories.flatMap((label) => {
    const group = ordered.filter((metric) => metric.category === label);
    return group.length ? [{ label, metrics: group }] : [];
  });
}

export function operatingCadence(periodType: string): MetricHistoryCadence {
  if (periodType === "FY") return "annual";
  if (periodType === "QUARTER") return "quarterly";
  if (periodType === "HALF_YEAR") return "half-year";
  return "other";
}
