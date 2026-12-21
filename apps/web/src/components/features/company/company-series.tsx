"use client";
import { PriceHistoryChart } from "./price-history-chart";
import { publishedPrice, type CompanyPublication } from "./company-publication";
import {
  MetricControls,
  PeriodComparisons,
} from "./financial-statements/company-metric-workspace";
import type { companyMetricCatalog } from "./financial-statements/company-metric-catalog";
import type {
  CompanyMetricDataResult,
  CompanyMetricObservation,
} from "./financial-statements/company-metric-data";
import type {
  MetricHistoryCadence,
  MetricHistoryKind,
} from "./metric-history-chart";
import { useState } from "react";
import { PageSection } from "@/components/app/page-section";
import { frequency } from "@/components/editor/paper";
import type { VisitorSeries } from "@/lib/visitor-portfolio";
import { calendarDate } from "../portfolio/visitor/format";
import { selectStyle } from "../portfolio/visitor/links";

export function Empty({ children }: { children: string }) {
  return (
    <p
      role="status"
      className="rounded-xl border bg-card p-5 text-sm text-muted-foreground"
    >
      {children}
    </p>
  );
}
export function SeriesHistory({
  publication,
  compact = false,
}: {
  publication: CompanyPublication;
  compact?: boolean;
}) {
  const prices = publishedPrice(publication);
  const [limit, change] = useState(252);
  const [choice, choose] = useState("");
  const { data, listing } = publication;
  if (!prices?.points.length || !listing)
    return <Empty>No price history is shared for this listing.</Empty>;
  const forecasts = data.series.filter(
    (s) =>
      s.key.startsWith("fair:") && s.unit === prices.unit && s.points.length,
  );
  const series =
    forecasts.find((s) => s.key === choice) ??
    (forecasts.length === 1 ? forecasts[0] : undefined);
  const fair = series?.points;
  const last = fair?.at(-1);
  const rows = prices.points.slice(-limit).map(({ day, value }) => ({
    id: day,
    market_date: day,
    currency: prices.unit,
    native_close: null,
    split_adjusted_close: value,
  }));
  const content = (
    <>
      <div className="flex flex-wrap justify-end gap-2 pb-3">
        {forecasts.length > 1 && (
          <select
            aria-label="Fair value model"
            className={selectStyle}
            value={choice}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">Select a model</option>
            {forecasts.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Price history"
          className={selectStyle}
          value={limit}
          onChange={(e) => change(Number(e.target.value))}
        >
          {[63, 126, 252, 756, 1300].map((n) => (
            <option key={n} value={n}>
              {n === 1300 ? "All available" : "Last " + n + " dates"}
            </option>
          ))}
        </select>
      </div>
      <PriceHistoryChart
        compactOverview={compact}
        market={{ listing }}
        observations={rows}
        fairValue={
          fair && last
            ? {
                currency: prices.unit,
                currentValue: last.value,
                referenceTime: Date.parse(last.day),
                changeTimes: fair.map((p) => Date.parse(p.day)),
                valueAt: (time) =>
                  fair.findLast((p) => Date.parse(p.day) <= time)?.value ??
                  null,
              }
            : undefined
        }
      />
    </>
  );
  return compact ? (
    content
  ) : (
    <PageSection title="Price & fair value">{content}</PageSection>
  );
}

// These records contain period ends, not issuer fiscal labels or evidence IDs.
// Keep units and differently labelled source series separate.
type Group = ReturnType<typeof companyMetricCatalog>[number];
type Option = Group["metrics"][number];
function reportingPeriod(s: VisitorSeries): MetricHistoryCadence {
  const kind = frequency(s.key);
  if (kind === "annual" || kind === "quarterly") return kind;
  if (s.label.endsWith(" · FY")) return "annual";
  if (s.label.endsWith(" · QUARTER")) return "quarterly";
  if (s.label.endsWith(" · HALF_YEAR")) return "half-year";
  return "other";
}
const sources: Record<string, MetricHistoryKind> = {
  model: "model",
  estimate: "consensus",
  guidance: "guidance",
};
function sourceKind(s: VisitorSeries): MetricHistoryKind {
  return sources[s.key.split(":")[0]] ?? "actual";
}
function metricKey(s: VisitorSeries) {
  return JSON.stringify([frequency(s.key) === "segment", s.label, s.unit]);
}

function financialSeries(
  series: VisitorSeries[],
  metric: string,
  cadence: MetricHistoryCadence,
): CompanyMetricDataResult {
  const rows = series.filter(
    (s) => metricKey(s) === metric && reportingPeriod(s) === cadence,
  );
  const observations: CompanyMetricObservation[] = [];
  const lines = rows.map((s) => {
    const kind = sourceKind(s);
    const points = s.points.map((p, i) => {
      const id = s.key + "-" + i;
      const periodLabel = calendarDate(p.day);
      observations.push({
        id,
        metric: s.label,
        kind,
        periodEnd: p.day,
        periodLabel,
        value: p.value,
        unit: s.unit,
        asOf: null,
        publisher: p.source,
        basis: s.label,
        url: null,
        locator: null,
        flagged: false,
      });
      return {
        id,
        periodEnd: p.day,
        periodLabel,
        value: p.value,
        source: p.source,
      };
    });
    return { id: s.key, label: s.points[0]?.source ?? s.label, kind, points };
  });
  return { unit: rows[0]?.unit ?? "", series: lines, observations };
}

export function SeriesComparison({
  series,
  mix = false,
}: {
  series: VisitorSeries[];
  mix?: boolean;
}) {
  const [selection, choose] = useState<{
    key: string;
    cadence?: MetricHistoryCadence;
  }>();
  const catalog = new Map<string, Option>();
  for (const s of series) {
    const period = frequency(s.key);
    if (period === "price" || !s.points.length || (mix && period !== "segment"))
      continue;
    const category: Option["category"] =
      period === "segment" ? "Operating KPIs" : "Results";
    const id = metricKey(s);
    const entry = catalog.get(id) ?? {
      id,
      label: s.label + " · " + s.unit,
      category,
      cadences: new Set<MetricHistoryCadence>(),
    };
    entry.cadences.add(reportingPeriod(s));
    catalog.set(id, entry);
  }
  const groups: Group[] = (["Results", "Operating KPIs"] as const)
    .map((label) => ({
      label,
      metrics: Array.from(catalog.values()).filter((o) => o.category === label),
    }))
    .filter((g) => g.metrics.length);
  const entry =
    (selection && catalog.get(selection.key)) || groups[0]?.metrics[0];
  if (!entry)
    return <Empty>No observations are available for this view.</Empty>;
  const group = groups.find((g) => g.label === entry.category);
  const cadence =
    selection?.cadence && entry.cadences.has(selection.cadence)
      ? selection.cadence
      : Array.from(entry.cadences)[0];
  const data = financialSeries(series, entry.id, cadence);
  return (
    <PageSection
      title={mix ? "Business mix" : "Financials"}
      contentClassName="space-y-4"
    >
      <section
        aria-label="Financial performance"
        className="grid min-w-0 scroll-mt-20 gap-3"
      >
        <MetricControls
          group={group}
          groups={groups}
          entry={entry}
          metric={entry.id}
          requestedKey={entry.id}
          cadence={cadence}
          select={(key, cadence) => choose({ key, cadence })}
        />
        <PeriodComparisons
          key={entry.id + cadence}
          title={data.observations[0].metric}
          cadence={cadence}
          data={data}
          reviewHref={() => undefined}
        />
      </section>
    </PageSection>
  );
}
