import type { ModelInputEvidence } from "@/lib/domain-contracts";
import type { MetricHistoryCadence } from "../metric-history-chart";
import type { MixPeriod } from "./company-mix-comparison";
import { evidenceCadence } from "./metric-outlook";

type Cadence = Exclude<MetricHistoryCadence, "other">;
type MixCategory = readonly [metric: string, label: string];
type MixDefinition = {
  id: string;
  title: string;
  menuLabel?: string;
  basis: string;
  categories: readonly MixCategory[];
  totalLabel?: string;
};
type EvidenceScope = {
  cadences: readonly Cadence[];
  basis: string;
};
type AmountScope = EvidenceScope & {
  unit: string;
  amountScale: number;
  totalMetric: string;
  totalBasis: string;
};

export type EvidenceBreakdown = MixDefinition & {
  publishers: readonly string[];
  sourceTitle?: string;
} & (
    | { measure: "share"; scopes: readonly EvidenceScope[] }
    | {
        measure: "amount";
        amountUnit: string;
        scopes: readonly AmountScope[];
      }
  );

export type PublishedBreakdown = MixDefinition & {
  sourceTitle: string;
  measure: "published";
  amountUnit?: string;
  periods: MixPeriod[];
};

export type BusinessBreakdown = EvidenceBreakdown | PublishedBreakdown;

const fiscalKey = (period: string) =>
  period.toUpperCase().replace(/FY|\s+/g, "");

const sourceKey = (row: ModelInputEvidence) =>
  JSON.stringify([
    row.revision_id,
    row.period_end,
    evidenceCadence(row.fiscal_period),
    fiscalKey(row.fiscal_period),
    row.as_of,
    row.publisher,
    row.source_url,
  ]);

function uniqueValue(rows: ModelInputEvidence[]): number | undefined {
  if (!rows.length) return undefined;
  const parsed = Number(rows[0].value);
  if (
    !Number.isFinite(parsed) ||
    parsed < 0 ||
    rows.some((row) => !row.value.trim() || Number(row.value) !== parsed)
  )
    return undefined;
  return parsed;
}

/**
 * Use only rows printed together for the same fiscal period, source vintage and
 * revision. Amount shares require the separately disclosed total on that basis.
 */
export function evidenceMixPeriods(
  observations: ModelInputEvidence[],
  definition: EvidenceBreakdown,
): MixPeriod[] {
  const labels = new Map(definition.categories);
  const trusted = observations.filter(
    (row) =>
      row.kind === "REPORTED_ACTUAL" &&
      definition.publishers.includes(row.publisher) &&
      /^https:\/\//.test(row.source_url) &&
      !/quarantin/i.test(row.locator),
  );
  const bySource = new Map<
    string,
    { rows: ModelInputEvidence[]; scopeIndex: number }
  >();
  for (const row of trusted) {
    if (!labels.has(row.metric)) continue;
    const cadence = evidenceCadence(row.fiscal_period);
    const scopeIndex = definition.scopes.findIndex(
      (scope) =>
        cadence !== "other" &&
        scope.cadences.includes(cadence) &&
        scope.basis === row.basis &&
        row.unit === ("unit" in scope ? scope.unit : "%"),
    );
    if (scopeIndex < 0) continue;
    const key = JSON.stringify([sourceKey(row), scopeIndex]);
    const group = bySource.get(key) ?? { rows: [], scopeIndex };
    group.rows.push(row);
    bySource.set(key, group);
  }

  const byPeriod = new Map<string, MixPeriod>();
  for (const { rows, scopeIndex } of bySource.values()) {
    const first = rows[0];
    const amountScope =
      definition.measure === "amount" ? definition.scopes[scopeIndex] : null;
    let total: number | undefined;
    if (amountScope) {
      total = uniqueValue(
        trusted.filter(
          (row) =>
            row.metric === amountScope.totalMetric &&
            row.basis === amountScope.totalBasis &&
            row.unit === amountScope.unit &&
            sourceKey(row) === sourceKey(first),
        ),
      );
    }

    const slices: MixPeriod["slices"] = [];
    let issues = 0;
    for (const [id, label] of labels) {
      const group = rows.filter((entry) => entry.metric === id);
      if (!group.length) continue;
      const value = uniqueValue(group);
      if (value === undefined) {
        issues += 1;
      } else if (!amountScope) {
        if (value > 100) {
          issues += 1;
        } else {
          slices.push({ id, label, share: value });
        }
      } else if (!total || value > total) {
        issues += 1;
      } else {
        slices.push({
          id,
          label,
          share: (value / total) * 100,
          amount: value / amountScope.amountScale,
        });
      }
    }
    const period: MixPeriod = {
      end: first.period_end,
      period: first.fiscal_period,
      asOf: first.as_of,
      source: first.source_url,
      publisher: first.publisher,
      slices,
      issues,
      ...(amountScope && total
        ? { total: total / amountScope.amountScale }
        : {}),
    };
    const key = JSON.stringify([period.end, fiscalKey(period.period)]);
    const current = byPeriod.get(key);
    if (
      !current ||
      first.as_of > (current.asOf ?? "") ||
      (first.as_of === current.asOf &&
        period.source !== current.source &&
        period.slices.length > current.slices.length)
    )
      byPeriod.set(key, period);
  }
  return [...byPeriod.values()].sort((a, b) => a.end.localeCompare(b.end));
}
