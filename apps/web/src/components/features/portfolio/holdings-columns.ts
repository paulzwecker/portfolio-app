import {
  formatPercent,
  marketDate,
  quantity,
  statusLabel,
} from "@/lib/display";
import type { HoldingDecision } from "@/lib/portfolio-decisions";
import { formatGap, type AllocationReviewRow } from "./allocation-review";
import {
  currency,
  holdingName,
  nullableNumber,
  type PortfolioHoldingRow,
} from "./portfolio-data";

type Model = HoldingDecision["models"][number];

export type HoldingEntry = {
  row: PortfolioHoldingRow;
  gap?: AllocationReviewRow;
  model?: Model;
  models: Model[];
};

export type HoldingColumn = {
  id: string;
  label: string;
  kind: "number" | "date" | "category" | "text";
  read: (entry: HoldingEntry) => string | null;
  display?: (value: string, entry: HoldingEntry) => string;
  title?: string;
  unit?: string;
  signed?: boolean;
  multiple?: boolean;
  group?: "model";
};

export function holdingsColumns(baseCurrency: string): HoldingColumn[] {
  const scenarioColumns: HoldingColumn[] = (
    ["Bear", "Base", "Bull"] as const
  ).flatMap((name): HoldingColumn[] => {
    const fields = [
      ["probability", "probability"],
      ["year_one_revenue_growth", "Year 1 revenue growth"],
      ["terminal_growth", "terminal growth"],
    ] as const;
    return fields.map(([field, label]) => ({
      id: name + field,
      label: name + " " + label,
      kind: "number",
      unit: "%",
      group: "model",
      read: ({ model }) =>
        model?.metrics?.scenarios.find(
          ({ scenario }) => scenario === name.toUpperCase(),
        )?.[field] ?? null,
    }));
  });
  return [
    {
      id: "holding",
      label: "Holding",
      kind: "text",
      read: ({ row }) => holdingName(row),
    },
    {
      id: "value",
      label: `Value · ${baseCurrency}`,
      kind: "number",
      unit: baseCurrency,
      read: ({ row }) => row.baseMarketValue,
      display: (value) => currency(value, baseCurrency),
    },
    {
      id: "price",
      label: "Last price",
      kind: "number",
      read: ({ row }) => row.latestPrice,
      display: (value, { row }) => currency(value, row.priceCurrency),
      title:
        "Native listing price. Filter by listing currency to compare amounts in the same currency.",
    },
    {
      id: "weight",
      label: "Weight",
      kind: "number",
      unit: "%",
      read: ({ row }) => row.portfolioWeight,
    },
    {
      id: "reviewed-return",
      label: "Reviewed return",
      kind: "number",
      unit: "%",
      signed: true,
      read: ({ row }) => row.reviewedReturn?.cumulative_return ?? null,
    },
    {
      id: "target",
      label: "Target weight",
      kind: "number",
      unit: "%",
      read: ({ gap }) => gap?.target ?? null,
      title: "Accepted company target weight, shared across its listings.",
    },
    {
      id: "gap",
      label: "Gap to target weight",
      kind: "number",
      unit: "pp",
      read: ({ gap }) => gap?.gap ?? null,
      display: formatGap,
      title: "Target minus actual company weight, in percentage points.",
    },
    {
      id: "quantity",
      label: "Shares",
      kind: "number",
      read: ({ row }) => row.quantity,
      display: (value) => quantity(value),
    },
    {
      id: "currency",
      label: "Listing currency",
      kind: "category",
      read: ({ row }) => row.listingCurrency,
    },
    {
      id: "exchange",
      label: "Exchange",
      kind: "category",
      read: ({ row }) => row.venue,
    },
    {
      id: "price-date",
      label: "Price date",
      kind: "date",
      read: ({ row }) => row.priceDate?.slice(0, 10) ?? null,
    },
    {
      id: "review-date",
      label: "Reviewed through",
      kind: "date",
      read: ({ row }) => row.reviewedReturn?.through ?? null,
    },
    {
      id: "quote-status",
      label: "Price status",
      kind: "category",
      read: ({ row }) => statusLabel(row.priceFreshness),
    },
    {
      id: "fair-value",
      label: "Modeled fair value",
      kind: "number",
      group: "model",
      read: ({ model }) => model?.fair_value ?? null,
      display: (value, { model }) => currency(value, model?.currency ?? null),
    },
    {
      id: "fair-value-upside",
      label: "Upside to fair value",
      kind: "number",
      group: "model",
      unit: "%",
      signed: true,
      read: ({ model }) => model?.metrics?.fair_value_upside ?? null,
      title:
        "Probability-weighted fair value divided by the eligible exact-listing price, minus one.",
    },
    {
      id: "enterprise-irr",
      label: "Enterprise IRR",
      kind: "number",
      group: "model",
      unit: "%",
      signed: true,
      read: ({ model }) => model?.metrics?.enterprise_irr ?? null,
    },
    {
      id: "equity-irr",
      label: "Equity IRR",
      kind: "number",
      group: "model",
      unit: "%",
      signed: true,
      read: ({ model }) => model?.metrics?.equity_irr ?? null,
    },
    ...scenarioColumns,
    {
      id: "model",
      label: "Accepted model",
      kind: "category",
      group: "model",
      multiple: true,
      read: ({ models }) => models.map(({ name }) => name).join(" · ") || null,
    },
    {
      id: "model-type",
      label: "Model type",
      kind: "category",
      group: "model",
      multiple: true,
      read: ({ models }) =>
        [
          ...new Set(
            models.flatMap(({ model_type }) =>
              model_type ? [modelTypeLabel(model_type)] : [],
            ),
          ),
        ].join(" · ") || null,
    },
  ];
}

function modelTypeLabel(type: string) {
  const labels: Record<string, string> = {
    UFCF_DCF_10Y_FADE: "UFCF DCF",
    OWNER_CASH_FLOW_10Y: "Owner cash flow",
    RESIDUAL_INCOME_10Y_FADE: "Residual income",
    SOURCE_SCENARIO_V1: "Source scenario",
  };
  return labels[type] ?? statusLabel(type);
}

export function holdingCell(column: HoldingColumn, entry: HoldingEntry) {
  const value = column.read(entry);
  if (value === null) return "—";
  if (column.display) return column.display(value, entry);
  if (column.kind === "date") return marketDate(value);
  if (column.unit === "%")
    return (
      (column.signed && Number(value) > 0 ? "+" : "") + formatPercent(value, 2)
    );
  return value;
}

export function filterNumber(value: string | null, unit?: string) {
  const number = nullableNumber(value);
  return number === null || (unit !== "%" && unit !== "pp")
    ? number
    : Number((number * 100).toPrecision(15));
}
