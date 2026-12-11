import type {
  CompanyMetricActual,
  CompanyMetricDefinition,
} from "@/lib/domain-contracts";
import type { PublishedBreakdown } from "./company-business-mix-data";
import type { MixPeriod } from "./company-mix-comparison";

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

function reportedPeriod(row: CompanyMetricActual): string | undefined {
  if (!Number.isInteger(row.fiscal_year)) return undefined;
  if (row.period_type === "FY") return `FY${row.fiscal_year}`;
  if (
    row.period_type === "QUARTER" &&
    [1, 2, 3, 4].includes(row.fiscal_quarter ?? 0)
  )
    return `Q${row.fiscal_quarter} FY${row.fiscal_year}`;
}

/**
 * Amounts require a matching disclosed total. Published percentage breakdowns
 * retain their reported shares and any additional scope, such as a segment.
 */
export function canonicalBusinessMix(
  definitions: readonly CompanyMetricDefinition[],
  actuals: readonly CompanyMetricActual[],
  companyId: string,
): PublishedBreakdown[] {
  const byMetric = new Map<string, CompanyMetricActual[]>();
  for (const row of actuals) {
    if (row.company_id !== companyId) continue;
    const observations = byMetric.get(row.metric_definition_id) ?? [];
    observations.push(row);
    byMetric.set(row.metric_definition_id, observations);
  }

  const views: PublishedBreakdown[] = [];
  for (const metric of definitions) {
    const [dimension, within] = metric.scope_dimensions;
    const dimensionLabel = dimension ? dimensions.get(dimension) : undefined;
    const amount =
      metric.value_kind === "CURRENCY" &&
      metric.aggregation_semantics === "PERIOD_FLOW" &&
      metric.scope_dimensions.length === 1;
    const percentage =
      metric.value_kind === "PERCENT" &&
      metric.aggregation_semantics === "NON_ADDITIVE" &&
      metric.canonical_unit === "%" &&
      Number(metric.canonical_scale) === 1 &&
      metric.scope_dimensions.length <= 2;
    if (
      !metric.active ||
      !metric.actuals_allowed ||
      (metric.company_id !== companyId && metric.company_id !== null) ||
      !["SEGMENT", "MARKET_EXPOSURE"].includes(metric.category) ||
      (!amount && !percentage) ||
      !dimension ||
      !dimensionLabel ||
      !metric.default_basis
    )
      continue;

    const groups = new Map<string, CompanyMetricActual[]>();
    for (const row of byMetric.get(metric.id) ?? []) {
      if (
        row.metric_id !== metric.metric_id ||
        !row.is_current ||
        !["VERIFIED", "RESTATED"].includes(row.quality_status) ||
        row.value_qualifier !== "EQ" ||
        row.unit !== metric.canonical_unit ||
        row.basis !== metric.default_basis ||
        (amount
          ? !row.currency || !/^[A-Z]{3}$/.test(row.currency)
          : row.currency !== null) ||
        Number(row.scale) !== Number(metric.canonical_scale) ||
        !/^https:\/\//.test(row.source_reference) ||
        !row.reported_at ||
        !Number.isFinite(Date.parse(row.reported_at)) ||
        Object.keys(row.scope_json).some(
          (key) => key !== dimension && key !== within,
        ) ||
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
        within ? row.scope_json[within] : null,
      ]);
      const rows = groups.get(key) ?? [];
      rows.push(row);
      groups.set(key, rows);
    }

    const histories = new Map<
      string,
      {
        currency: string | null;
        scope: string | undefined;
        periods: Map<string, MixPeriod>;
      }
    >();
    for (const rows of groups.values()) {
      const totals = rows.filter((row) => !Object.keys(row.scope_json).length);
      if (amount && totals.length !== 1) continue;
      const source = amount ? totals[0] : rows[0];
      const denominator = amount ? Number(source.value) : 100;
      const amountScale = Number(source.scale) / 1e6;
      const scope = within ? source.scope_json[within] : undefined;
      if (
        (scope !== undefined && (typeof scope !== "string" || !scope.trim())) ||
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
          share: amount ? (value / denominator) * 100 : value,
          amount: amount ? value * amountScale : undefined,
        });
      }

      if (
        !slices.length ||
        new Set(slices.map((slice) => slice.id)).size !== slices.length
      )
        continue;
      const period: MixPeriod = {
        end: source.period_end,
        period: reportedPeriod(source)!,
        asOf: source.reported_at!,
        source: source.source_reference,
        total: amount ? denominator * amountScale : undefined,
        slices,
        issues: 0,
      };
      const series = JSON.stringify([source.currency, scope ?? null]);
      const history = histories.get(series) ?? {
        currency: source.currency,
        scope,
        periods: new Map<string, MixPeriod>(),
      };
      const key = `${period.period}:${period.end}`;
      const current = history.periods.get(key);
      if (!current || Date.parse(period.asOf!) > Date.parse(current.asOf!))
        history.periods.set(key, period);
      histories.set(series, history);
    }

    for (const [series, history] of histories) {
      const periods = [...history.periods.values()].sort((a, b) =>
        a.end.localeCompare(b.end),
      );
      const categories = new Map(
        periods.flatMap((period) =>
          period.slices.map((slice) => [slice.id, slice.label] as const),
        ),
      );
      const label = /\bby\b/i.test(metric.display_name)
        ? metric.display_name
        : `${metric.display_name} by ${dimensionLabel}`;
      const title = history.scope ? `${label} · ${history.scope}` : label;
      views.push({
        id: `canonical:${metric.id}:${series}`,
        title,
        basis: metric.default_basis,
        sourceTitle: "Reported source",
        measure: "published",
        amountUnit: history.currency ? `${history.currency} m` : undefined,
        periods,
        categories: [...categories],
      });
    }
  }
  const counts = new Map<string, number>();
  for (const view of views)
    counts.set(view.title, (counts.get(view.title) ?? 0) + 1);
  return views
    .map((view) =>
      (counts.get(view.title) ?? 0) > 1
        ? {
            ...view,
            menuLabel: [view.title, view.basis, view.amountUnit]
              .filter(Boolean)
              .join(" · "),
          }
        : view,
    )
    .sort(
      (a, b) =>
        (b.periods.at(-1)?.end ?? "").localeCompare(
          a.periods.at(-1)?.end ?? "",
        ) || a.title.localeCompare(b.title),
    );
}
