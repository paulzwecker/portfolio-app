import type {
  DcfProjection,
  DcfScenario,
  FinancialModel,
} from "@/lib/domain-contracts";
import { shiftDecimal } from "@/lib/model-decimal";

type YearAssumption =
  FinancialModel["current_revision"]["scenarios"][number]["years"][number];
type AssumptionField =
  | "revenue_growth"
  | "ebit_margin"
  | "tax_rate"
  | "da_to_revenue"
  | "capex_to_revenue"
  | "nwc_to_revenue"
  | "discount_rate";
type ModelMetric = {
  label: string;
  basis: string;
  source: "projection" | "assumption";
  key:
    | keyof Pick<
        DcfProjection,
        | "revenue"
        | "ebit"
        | "capex"
        | "depreciation_amortization"
        | "net_working_capital"
        | "unlevered_free_cash_flow"
      >
    | keyof Pick<YearAssumption, AssumptionField>;
  assumption?: AssumptionField;
};

const metrics: Record<string, ModelMetric> = {
  revenue: {
    label: "Net sales",
    basis: "DCF revenue",
    source: "projection",
    key: "revenue",
    assumption: "revenue_growth",
  },
  revenue_growth: {
    label: "Net sales growth",
    basis: "Year-over-year revenue growth",
    source: "assumption",
    key: "revenue_growth",
    assumption: "revenue_growth",
  },
  operating_income: {
    label: "Operating income",
    basis: "DCF EBIT",
    source: "projection",
    key: "ebit",
    assumption: "ebit_margin",
  },
  ebit_margin: {
    label: "Operating margin",
    basis: "EBIT as a share of revenue",
    source: "assumption",
    key: "ebit_margin",
    assumption: "ebit_margin",
  },
  effective_tax_rate: {
    label: "Effective tax rate",
    basis: "DCF tax on operating income",
    source: "assumption",
    key: "tax_rate",
    assumption: "tax_rate",
  },
  capital_expenditures: {
    label: "Capital expenditure",
    basis: "DCF capital expenditure",
    source: "projection",
    key: "capex",
    assumption: "capex_to_revenue",
  },
  depreciation_amortization: {
    label: "Depreciation and amortization",
    basis: "DCF depreciation and amortization",
    source: "projection",
    key: "depreciation_amortization",
    assumption: "da_to_revenue",
  },
  net_working_capital: {
    label: "Operating working capital",
    basis: "DCF operating working capital",
    source: "projection",
    key: "net_working_capital",
    assumption: "nwc_to_revenue",
  },
  free_cash_flow: {
    label: "Unlevered free cash flow",
    basis: "DCF unlevered cash flow from operations",
    source: "projection",
    key: "unlevered_free_cash_flow",
  },
};

export const asmlScenarioLabels: Record<DcfScenario, string> = {
  BEAR: "Bear",
  BASE: "Base",
  BULL: "Bull",
};

export function asmlModelMetricSupported(metric: string) {
  return Object.hasOwn(metrics, metric);
}

export function acceptedAsmlModel(
  models: FinancialModel[],
  scope: {
    companyId: string;
    listingId?: string | null;
    modelId?: string | null;
    revisionId?: string | null;
  },
) {
  const eligible = models.filter(
    (model) =>
      model.company_id === scope.companyId &&
      model.valuation_listing.venue === "AMS" &&
      model.valuation_listing.ticker === "ASML" &&
      model.valuation_listing.currency === "EUR" &&
      model.model_currency === "EUR" &&
      model.current_revision.model_id === model.id &&
      model.current_revision.id === model.current_revision_id &&
      (scope.listingId == null ||
        scope.listingId === model.valuation_listing.id) &&
      (scope.modelId == null || scope.modelId === model.id) &&
      (scope.revisionId == null ||
        scope.revisionId === model.current_revision_id),
  );
  return eligible.length === 1 ? eligible[0] : undefined;
}

export function asmlModelProgression(
  model: FinancialModel,
  metric: string,
  scenario: DcfScenario,
) {
  if (!asmlModelMetricSupported(metric)) return undefined;
  const definition = metrics[metric];
  const revision = model.current_revision;
  const scenarioRow = revision.scenarios.find(
    (candidate) =>
      candidate.scenario === scenario && candidate.revision_id === revision.id,
  );
  if (!scenarioRow) return undefined;
  const isRatio = definition.source === "assumption";
  const rows = isRatio ? scenarioRow.years : revision.projections;
  const points = rows
    .flatMap((row) => {
      if (row.scenario_id !== scenarioRow.id || !(definition.key in row))
        return [];
      const value = row[definition.key as keyof typeof row];
      if (
        typeof value !== "string" ||
        !value ||
        !Number.isFinite(Number(value))
      )
        return [];
      return [
        {
          year: row.forecast_year,
          value: isRatio ? shiftDecimal(value, 2) : value,
        },
      ];
    })
    .sort((a, b) => a.year - b.year);
  if (!points.length) return undefined;
  return {
    label: definition.label,
    basis: definition.basis,
    assumption: definition.assumption,
    unit: isRatio ? "%" : `${model.model_currency} bn`,
    points,
  };
}
