import type { CompanyAgentContext } from "@/lib/domain-contracts";
import type { PublishedBreakdown } from "./company-business-mix-data";
import type { MixPeriod } from "./company-mix-comparison";

type Observation = CompanyAgentContext["metric_observations"][number];

const dimensions = new Map([
  ["geography", "geography"],
  ["region", "region"],
  ["country", "country"],
  ["product", "product"],
  ["technology", "technology"],
  ["segment", "segment"],
  ["end_market", "end market"],
  ["commercial_pillar", "commercial pillar"],
]);

function reportedPeriod(row: Observation): string | undefined {
  if (!Number.isInteger(row.fiscal_year)) return undefined;
  if (row.period_type === "FY") return `FY${row.fiscal_year}`;
  if (
    row.period_type === "QUARTER" &&
    [1, 2, 3, 4].includes(row.fiscal_quarter ?? 0)
  )
    return `Q${row.fiscal_quarter} FY${row.fiscal_year}`;
}

/**
 * An accepted amount can be charted as composition when its metric declares
 * one supported dimension and the disclosure supplies an unscoped total for
 * that same definition, period, basis, currency, scale and source.
 */
export function canonicalBusinessMix(
  context:
    | Pick<
        CompanyAgentContext,
        "company" | "metric_definitions" | "metric_observations"
      >
    | undefined,
  companyId: string,
): PublishedBreakdown[] {
  if (context?.company?.id !== companyId) return [];
  const views: PublishedBreakdown[] = [];
  for (const metric of context.metric_definitions) {
    const dimension = metric.scope_dimensions?.[0];
    const dimensionLabel = dimension ? dimensions.get(dimension) : undefined;
    if (
      !metric.active ||
      !metric.actuals_allowed ||
      (metric.company_id !== companyId && metric.company_id !== null) ||
      !["SEGMENT", "MARKET_EXPOSURE"].includes(metric.category) ||
      metric.value_kind !== "CURRENCY" ||
      metric.aggregation_semantics !== "PERIOD_FLOW" ||
      !dimension ||
      !dimensionLabel ||
      metric.scope_dimensions.length !== 1 ||
      !metric.default_basis
    )
      continue;

    const groups = new Map<string, Observation[]>();
    for (const row of context.metric_observations) {
      if (
        row.company_id !== companyId ||
        row.metric_definition_id !== metric.id ||
        row.metric_id !== metric.metric_id ||
        !row.is_current ||
        !["VERIFIED", "RESTATED"].includes(row.quality_status) ||
        row.value_qualifier !== "EQ" ||
        row.unit !== metric.canonical_unit ||
        row.basis !== metric.default_basis ||
        !row.currency ||
        !/^[A-Z]{3}$/.test(row.currency) ||
        !/^https:\/\//.test(row.source_reference) ||
        !row.reported_at ||
        !Number.isFinite(Date.parse(row.reported_at)) ||
        !row.scope_json ||
        !reportedPeriod(row)
      )
        continue;
      const key = JSON.stringify([
        row.period_start,
        row.period_end,
        row.period_type,
        row.fiscal_year,
        row.fiscal_quarter,
        row.currency,
        row.scale,
        row.source_reference,
        row.reported_at,
      ]);
      const rows = groups.get(key) ?? [];
      rows.push(row);
      groups.set(key, rows);
    }

    const byCurrency = new Map<string, Map<string, MixPeriod>>();
    for (const rows of groups.values()) {
      const totals = rows.filter((row) => !Object.keys(row.scope_json).length);
      if (totals.length !== 1) continue;
      const [total] = totals;
      const denominator = Number(total.value);
      const amountScale = Number(total.scale) / 1e6;
      if (
        !Number.isFinite(denominator) ||
        denominator <= 0 ||
        !Number.isFinite(amountScale) ||
        amountScale <= 0
      )
        continue;

      const slices: MixPeriod["slices"] = [];
      for (const row of rows) {
        const label = row.scope_json[dimension];
        const value = Number(row.value);
        if (
          Object.keys(row.scope_json).length !== 1 ||
          typeof label !== "string" ||
          !label.trim() ||
          /^(all|total|consolidated)$/i.test(label.trim()) ||
          !Number.isFinite(value) ||
          value < 0 ||
          value > denominator
        )
          continue;
        const category = label.trim();
        slices.push({
          id: category,
          label: category,
          share: (value / denominator) * 100,
          amount: value * amountScale,
        });
      }

      if (
        !slices.length ||
        new Set(slices.map((slice) => slice.id)).size !== slices.length
      )
        continue;
      const period: MixPeriod = {
        end: total.period_end,
        period: reportedPeriod(total)!,
        asOf: total.reported_at!,
        source: total.source_reference,
        total: denominator * amountScale,
        slices,
        issues: 0,
      };
      const currency = total.currency!;
      const history = byCurrency.get(currency) ?? new Map<string, MixPeriod>();
      const key = `${period.period}:${period.end}`;
      const current = history.get(key);
      if (!current || Date.parse(period.asOf!) > Date.parse(current.asOf!))
        history.set(key, period);
      byCurrency.set(currency, history);
    }

    for (const [currency, history] of byCurrency) {
      const periods = [...history.values()].sort((a, b) =>
        a.end.localeCompare(b.end),
      );
      const categories = new Map(
        periods.flatMap((period) =>
          period.slices.map((slice) => [slice.id, slice.label] as const),
        ),
      );
      const title = `${metric.display_name} by ${dimensionLabel}`;
      views.push({
        id: `canonical:${metric.id}:${currency}`,
        title,
        menuLabel: byCurrency.size > 1 ? `${title} · ${currency}` : title,
        basis: metric.default_basis,
        sourceTitle: "Reported source",
        measure: "published",
        amountUnit: `${currency} m`,
        periods,
        categories: [...categories],
      });
    }
  }
  return views;
}
