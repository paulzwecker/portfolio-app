"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { Button } from "@/components/ui/button";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { useChartWidth } from "@/hooks/use-chart-width";
import { useResearch } from "@/hooks/use-research";
import {
  isCompanyFinancialStatements,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { dateOnly, formatNumber, quantity } from "@/lib/display";
import { shiftDecimal } from "@/lib/model-decimal";
import {
  MetricHistoryChart,
  type MetricHistoryCadence,
} from "../metric-history-chart";
import { modelEvidenceReviewHref } from "../model-evidence-review-link";
import {
  asmlMetricData,
  asmlMetricKey,
  type AsmlObservation,
} from "./asml-metric-data";
import { asmlModelMetricSupported } from "./asml-model-progression";
import { AsmlModelYearPanel } from "./asml-model-year-panel";
import { evidenceCadence } from "./metric-outlook";
import { useAsmlCalendarOverlay } from "./use-asml-calendar-overlay";

const results = [
  ["revenue", "Net sales"],
  ["revenue_growth", "Net sales growth"],
  ["gross_profit", "Gross profit"],
  ["gross_margin", "Gross margin"],
  ["operating_income", "Operating income"],
  ["ebit_margin", "Operating margin"],
  ["net_income", "Net income"],
  ["diluted_eps", "Diluted EPS"],
  ["adjusted_eps", "Adjusted EPS"],
  ["adjusted_diluted_eps", "Adjusted diluted EPS"],
  ["research_development_expense", "R&D expense"],
  ["selling_general_admin_expense", "SG&A expense"],
  ["effective_tax_rate", "Effective tax rate"],
  ["diluted_weighted_average_shares", "Weighted average diluted shares"],
] as const;
const balanceSheet = [
  ["cash_and_cash_equivalents", "Cash and cash equivalents"],
  ["short_term_borrowings", "Short-term borrowings"],
  ["current_debt", "Current portion of long-term debt"],
  ["noncurrent_debt", "Long-term debt"],
] as const;
const cashFlow = [
  ["operating_cash_flow", "Operating cash flow"],
  ["free_cash_flow", "Free cash flow"],
  ["asml.capital_purchases", "Property and intangible purchases"],
  ["capital_expenditures", "Capital expenditure"],
] as const;
const drivers = [
  ["asml.net_system_sales", "Net system sales"],
  ["asml.installed_base_sales", "Installed base sales"],
  ["asml.net_bookings", "Net bookings"],
  ["asml.new_systems", "New lithography systems"],
  ["asml.used_systems", "Used lithography systems"],
  ["asml.euv_system_sales", "EUV system sales"],
  ["asml.duv_system_sales", "DUV system sales"],
  ["asml.metrology_inspection_system_sales", "Metrology and inspection sales"],
  ["asml.logic_system_sales", "Logic system sales"],
  ["asml.memory_system_sales", "Memory system sales"],
] as const;
const mix = [
  ["asml.euv_share", "EUV share"],
  ["asml.arfi_share", "ArF immersion share"],
  ["asml.arf_dry_share", "ArF dry share"],
  ["asml.krf_share", "KrF share"],
  ["asml.i_line_share", "I-line share"],
  ["asml.metrology_inspection_share", "Metrology and inspection share"],
  ["asml.logic_share", "Logic share"],
  ["asml.memory_share", "Memory share"],
  ["asml.ship_to_south_korea_share", "Ship-to · South Korea"],
  ["asml.ship_to_taiwan_share", "Ship-to · Taiwan"],
  ["asml.ship_to_china_share", "Ship-to · Mainland China"],
  ["asml.ship_to_us_share", "Ship-to · United States"],
  ["asml.ship_to_japan_share", "Ship-to · Japan"],
  ["asml.ship_to_rest_of_asia_share", "Ship-to · Rest of Asia"],
] as const;
const groups = [
  { label: "Results", metrics: results, cadence: "quarterly" },
  { label: "Cash flow", metrics: cashFlow, cadence: "quarterly" },
  { label: "Balance sheet", metrics: balanceSheet, cadence: "annual" },
  { label: "Operating KPIs", metrics: drivers, cadence: "quarterly" },
  { label: "Sales mix", metrics: mix, cadence: "quarterly" },
] as const;
const labels = {
  actual: "Reported",
  guidance: "Management outlook",
  consensus: "Analyst consensus",
  estimate: "Analyst estimate",
  research: "Research forecast",
  model: "Accepted model · assumed calendar",
} as const;

function findGroup(metric: string) {
  return groups.find((group) => group.metrics.some(([key]) => key === metric));
}

function Observation({
  row,
  reviewHref,
}: {
  row: AsmlObservation;
  reviewHref?: string;
}) {
  return (
    <tr>
      <td className="min-w-0 py-2.5 pr-3 align-top text-sm">
        <p className="font-medium">{labels[row.kind]}</p>
        <p className="break-words text-xs text-muted-foreground">
          {row.publisher}
          {row.asOf && ` · As of ${dateOnly(row.asOf)}`}
        </p>
        <p className="mt-1 break-words text-xs text-muted-foreground">
          {row.basis}
          {(row.exclusionReason || row.flagged) && (
            <span className="mt-1 block font-medium text-warning">
              {row.exclusionReason || "Excluded from the chart"}
            </span>
          )}
          {row.url && (
            <a
              className="ml-2 font-medium text-primary underline underline-offset-2"
              href={row.url}
              target="_blank"
              rel="noreferrer"
              title={row.locator ?? undefined}
            >
              Source<span className="sr-only"> from {row.publisher}</span>
            </a>
          )}
          {row.locator && <span className="mt-0.5 block">{row.locator}</span>}
        </p>
        {reviewHref && (
          <a
            className="mt-2 inline-flex min-h-8 items-center font-medium text-primary underline underline-offset-2"
            href={reviewHref}
          >
            {row.modelHref
              ? "Test this assumption"
              : "Review evidence against model"}
          </a>
        )}
      </td>
      <td className="w-24 py-2.5 text-right align-top text-sm font-semibold tabular-nums">
        {quantity(row.value)}
        <span className="block text-xs font-normal text-muted-foreground">
          {row.unit}
        </span>
      </td>
    </tr>
  );
}

const comparisonRows = [
  { label: "Reported", kinds: ["actual"] },
  { label: "Guidance", kinds: ["guidance"] },
  { label: "Consensus", kinds: ["consensus"] },
  { label: "Estimates", kinds: ["estimate", "research"] },
  { label: "Model · assumed calendar", kinds: ["model"] },
] as const satisfies readonly {
  label: string;
  kinds: readonly AsmlObservation["kind"][];
}[];

const periodsPerView = 8;
const seriesColumnWidth = 110;
const minimumPeriodWidth = 88;

type ComparisonPeriod = {
  key: string;
  periodEnd: string;
  periodLabel: string;
  showPeriodEnd?: boolean;
  observations: AsmlObservation[];
};

function fiscalOrdinal(label: string, cadence: MetricHistoryCadence) {
  if (cadence === "other" || evidenceCadence(label) !== cadence) return null;
  const year = Number(/\d{4}/.exec(label)?.[0]);
  if (cadence === "annual") return year;
  return year * 4 + Number(/Q([1-4])/i.exec(label)?.[1]) - 1;
}

/** Use calendar positions only for blank grid slots; dates of known periods stay intact. */
function comparisonPeriods(
  observations: AsmlObservation[],
  cadence: MetricHistoryCadence,
) {
  const periods = new Map<string, ComparisonPeriod>();
  const observedOrdinals = new Set<number>();
  for (const row of observations) {
    const key =
      cadence === "other"
        ? `${row.periodEnd}:${row.periodLabel}`
        : row.periodEnd;
    const period: ComparisonPeriod = periods.get(key) ?? {
      key,
      periodEnd: row.periodEnd,
      periodLabel: row.periodLabel,
      observations: [],
    };
    period.observations.push(row);
    periods.set(key, period);
    const ordinal = fiscalOrdinal(row.periodLabel, cadence);
    if (ordinal !== null) observedOrdinals.add(ordinal);
  }
  const positions = [...observedOrdinals].sort((a, b) => a - b);
  const first = positions[0];
  const last = positions.at(-1);
  // Long discontinuities are paged at the observed periods to keep the grid usable.
  if (last !== undefined && last - first <= 80) {
    for (let ordinal = first + 1; ordinal < last; ordinal++) {
      if (observedOrdinals.has(ordinal)) continue;
      const year = cadence === "annual" ? ordinal : Math.floor(ordinal / 4);
      const quarter = cadence === "annual" ? 4 : (ordinal % 4) + 1;
      const periodEnd = new Date(Date.UTC(year, quarter * 3, 0))
        .toISOString()
        .slice(0, 10);
      if (periods.has(periodEnd)) continue;
      periods.set(periodEnd, {
        key: periodEnd,
        periodEnd,
        periodLabel: cadence === "annual" ? `FY${year}` : `Q${quarter} ${year}`,
        observations: [],
      });
    }
  }
  const identity = (period: ComparisonPeriod) =>
    fiscalOrdinal(period.periodLabel, cadence) ?? period.periodLabel;
  const labelCounts = new Map<number | string, number>();
  for (const period of periods.values()) {
    const label = identity(period);
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
  }
  return [...periods.values()]
    .map((period) => ({
      ...period,
      showPeriodEnd: (labelCounts.get(identity(period)) ?? 0) > 1,
    }))
    .sort((a, b) => a.periodEnd.localeCompare(b.periodEnd));
}

function guidanceBounds(rows: AsmlObservation[]) {
  const endpoints = new Map<
    string,
    { low?: AsmlObservation; high?: AsmlObservation }
  >();
  for (const row of rows) {
    const match = /\b(low|high) end\b/i.exec(row.basis);
    if (row.kind !== "guidance" || !row.asOf || !row.url || !match) continue;
    const key = JSON.stringify([
      row.publisher,
      row.asOf,
      row.url,
      row.unit,
      row.basis.toLowerCase().replace(/\b(low|high) end\b/g, "range"),
    ]);
    const pair = endpoints.get(key) ?? {};
    if (match[1].toLowerCase() === "low") pair.low = row;
    else pair.high = row;
    endpoints.set(key, pair);
  }
  return [...endpoints.values()].flatMap(({ low, high }) =>
    low && high && Number(low.value) <= Number(high.value)
      ? [{ low, high }]
      : [],
  );
}

function PeriodComparisons({
  title,
  cadence,
  data,
  reviewHref,
  requestedDate,
}: {
  title: string;
  cadence: MetricHistoryCadence;
  data: ReturnType<typeof asmlMetricData>;
  reviewHref: (row: AsmlObservation) => string | undefined;
  requestedDate?: string | null;
}) {
  const [inspected, setInspected] = useState<string | null>(null);
  const [requestedStart, setRequestedStart] = useState<number | null>(null);
  const [provider, setProvider] = useState("");
  const [sourceSelection, setSourceSelection] = useState<{
    period: string;
    id?: string;
  } | null>(null);
  const { containerRef, width } = useChartWidth();

  const consensusProviders = [
    ...new Set(
      data.series
        .filter((series) => series.kind === "consensus")
        .flatMap((series) =>
          series.points.flatMap((point) =>
            point.source ? [point.source] : [],
          ),
        ),
    ),
  ].sort();
  const shownSeries = data.series.filter(
    (series) =>
      !provider ||
      series.kind !== "consensus" ||
      series.points.some((point) => point.source === provider),
  );
  const chartPoints = new Map(
    shownSeries.flatMap((line) =>
      line.points.map(
        (point) =>
          [point.id, { value: point.value, label: line.label }] as const,
      ),
    ),
  );
  const billions =
    data.unit === "EUR million" &&
    data.series.some((series) =>
      series.points.some((point) => Math.abs(Number(point.value)) >= 1000),
    );
  const displayUnit = billions ? "EUR bn" : data.unit;
  const tableValue = (row: AsmlObservation) => {
    const value = chartPoints.get(row.id)!.value;
    return formatNumber(billions ? shiftDecimal(value, -3) : value, 2);
  };

  const periods = comparisonPeriods(data.observations, cadence).map(
    (period) => ({
      ...period,
      plotted: period.observations.filter((row) => chartPoints.has(row.id)),
    }),
  );
  const latestActual = periods.findLastIndex((period) =>
    period.plotted.some((row) => row.kind === "actual"),
  );
  const maxStart = Math.max(0, periods.length - periodsPerView);
  const requestedIndex = periods.findIndex(
    (period) =>
      period.periodEnd === requestedDate && period.observations.length > 0,
  );
  const forwardColumns = Math.min(4, periods.length - 1 - latestActual);
  const recentStart =
    latestActual < 0
      ? maxStart
      : Math.max(0, latestActual - (periodsPerView - 1 - forwardColumns));
  const start = Math.min(
    requestedStart ??
      (requestedIndex < 0 ? recentStart : Math.max(0, requestedIndex - 3)),
    maxStart,
  );
  const visible = periods.slice(start, start + periodsPerView);
  const selected =
    visible.find(
      (period) => period.key === (inspected ?? periods[requestedIndex]?.key),
    ) ??
    visible.findLast((period) =>
      period.plotted.some((row) => row.kind === "actual"),
    ) ??
    visible.findLast((period) => period.plotted.length > 0) ??
    visible[0];
  const selectedIndex = visible.indexOf(selected);
  const visibleIds = new Set(
    visible.flatMap((period) => period.plotted.map((row) => row.id)),
  );
  const visibleSeries = shownSeries
    .map((line) => ({
      ...line,
      points: line.points.filter((point) => visibleIds.has(point.id)),
    }))
    .filter((line) => line.points.length);
  const rowTypes = comparisonRows.filter(({ kinds }) =>
    visibleSeries.some((line) => kinds.some((kind) => kind === line.kind)),
  );

  const sourcePeriod = periods.find(
    (period) => period.key === sourceSelection?.period,
  );
  const orderedSources = sourceSelection?.id
    ? [
        ...(sourcePeriod?.observations.filter(
          (row) => row.id === sourceSelection.id,
        ) ?? []),
        ...(sourcePeriod?.observations.filter(
          (row) => row.id !== sourceSelection.id,
        ) ?? []),
      ]
    : sourcePeriod?.observations;
  const minimumWidth = seriesColumnWidth + visible.length * minimumPeriodWidth;
  const narrow = width < 360;
  const tableLabelWidth = narrow ? 88 : seriesColumnWidth;
  const tableCount = Math.max(
    1,
    Math.floor((width - tableLabelWidth) / (narrow ? 80 : minimumPeriodWidth)),
  );
  const compact = tableCount < visible.length;
  const tableStart = compact
    ? Math.max(
        0,
        Math.min(
          visible.length - tableCount,
          selectedIndex - Math.max(0, tableCount - 2),
        ),
      )
    : 0;
  const tablePeriods = visible.slice(tableStart, tableStart + tableCount);
  const ranges = visible.flatMap((period) =>
    guidanceBounds(period.plotted).map(({ low, high }) => ({
      periodEnd: period.periodEnd,
      low: chartPoints.get(low.id)!.value,
      high: chartPoints.get(high.id)!.value,
    })),
  );
  const excluded = selected.observations.filter(
    (row) => row.flagged || row.exclusionReason,
  ).length;

  function inspectPeriod(key: string, id?: string) {
    setInspected(key);
    setSourceSelection({ period: key, id });
  }

  return (
    <section
      aria-label="Fiscal-period comparisons"
      className="min-w-0 rounded-2xl border bg-card p-3 sm:p-5"
    >
      <div ref={containerRef} className="min-w-0 space-y-3">
        {(maxStart > 0 || consensusProviders.length > 1) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {maxStart > 0 && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Earlier fiscal periods"
                  disabled={start === 0}
                  onClick={() =>
                    setRequestedStart(Math.max(0, start - periodsPerView))
                  }
                >
                  <ChevronLeft aria-hidden="true" />
                </Button>
                <span
                  className="text-xs tabular-nums text-muted-foreground"
                  aria-live="polite"
                >
                  {visible[0].periodLabel} – {visible.at(-1)?.periodLabel}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Later fiscal periods"
                  disabled={start === maxStart}
                  onClick={() =>
                    setRequestedStart(
                      Math.min(maxStart, start + periodsPerView),
                    )
                  }
                >
                  <ChevronRight aria-hidden="true" />
                </Button>
              </div>
            )}
            {consensusProviders.length > 1 && (
              <label className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                Consensus
                <select
                  aria-label="Consensus provider"
                  className="min-h-9 min-w-0 rounded-lg border bg-background px-2 text-sm text-foreground"
                  value={provider}
                  onChange={(event) => setProvider(event.target.value)}
                >
                  <option value="">All providers</option>
                  {consensusProviders.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {visibleSeries.length ? (
          <MetricHistoryChart
            title={title}
            unit={data.unit}
            cadence={cadence}
            series={visibleSeries}
            guidanceRanges={ranges}
            periodSelection={{
              periodEnd: selected.periodEnd,
              onSelect: (date) => {
                const match = visible.find(
                  (period) => period.periodEnd === date,
                );
                if (match) setInspected(match.key);
              },
              onInspect: () => inspectPeriod(selected.key),
              grid: {
                columns: visible,
                labelWidth: seriesColumnWidth,
                minWidth: minimumWidth,
                valueScale: billions ? 1000 : 1,
              },
            }}
          />
        ) : (
          <EmptyState
            title="No comparable points to plot"
            description="Review the original figures for this period."
          />
        )}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b pb-2">
          <div className="flex min-w-0 items-center gap-1">
            {compact && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Previous comparison period"
                disabled={selectedIndex <= 0}
                onClick={() => setInspected(visible[selectedIndex - 1].key)}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
            )}
            <span
              className="text-xs font-medium text-muted-foreground"
              aria-live="polite"
            >
              {selected.periodLabel}
              {selected.showPeriodEnd ? ` · ${selected.periodEnd}` : ""}
              {excluded > 0 ? ` · ${excluded} excluded` : ""}
            </span>
            {compact && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Next comparison period"
                disabled={selectedIndex >= visible.length - 1}
                onClick={() => setInspected(visible[selectedIndex + 1].key)}
              >
                <ChevronRight aria-hidden="true" />
              </Button>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => inspectPeriod(selected.key)}
            aria-haspopup="dialog"
          >
            Inspect sources
          </Button>
        </div>
        <table className="w-full table-fixed border-separate border-spacing-0 text-xs tabular-nums">
          <caption className="sr-only">
            {title} by fiscal period. Source dates are shown below the values.
            Select a value or period to inspect its sources.
          </caption>
          <colgroup>
            <col style={{ width: tableLabelWidth }} />
            {tablePeriods.map((period) => (
              <col key={period.key} />
            ))}
          </colgroup>
          <thead className="text-muted-foreground">
            <tr>
              <th
                scope="col"
                className="border-r border-b bg-card px-2 text-left font-medium"
              >
                {displayUnit || "Period"}
              </th>
              {tablePeriods.map((period) => {
                const active = selected.key === period.key;
                return (
                  <th
                    scope="col"
                    key={period.key}
                    data-fiscal-column-date={period.periodEnd}
                    className={`border-b text-center ${active ? "bg-primary/10 text-foreground" : "bg-muted/40"}`}
                  >
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-current={active ? "true" : undefined}
                      onClick={() => inspectPeriod(period.key)}
                      className="min-h-11 w-full rounded-sm px-1 py-2 font-semibold leading-tight hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {period.periodLabel}
                      {period.showPeriodEnd && (
                        <time
                          className="block text-[10px] font-normal text-muted-foreground"
                          dateTime={period.periodEnd}
                        >
                          {period.periodEnd}
                        </time>
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rowTypes.map(({ label, kinds }) => (
              <tr key={label}>
                <th
                  scope="row"
                  className="border-r border-b bg-card px-2 py-2 text-left font-medium"
                >
                  {label}
                </th>
                {tablePeriods.map((period) => {
                  const values = period.plotted.filter((row) =>
                    kinds.some((kind) => kind === row.kind),
                  );
                  const pairs = guidanceBounds(values);
                  const pairedHighs = new Set(pairs.map(({ high }) => high.id));
                  return (
                    <td
                      key={period.key}
                      className={`border-b px-1 py-1 text-center align-middle ${selected.key === period.key ? "bg-primary/10" : ""}`}
                    >
                      {values.length > 0 ? (
                        values
                          .filter((row) => !pairedHighs.has(row.id))
                          .map((row) => {
                            const high = pairs.find(
                              ({ low }) => low.id === row.id,
                            )?.high;
                            const value = high
                              ? `${tableValue(row)}–${tableValue(high)}`
                              : tableValue(row);
                            const endpoint = /\b(low|high) end\b/i.exec(
                              row.basis,
                            )?.[1];
                            const qualifier = [
                              row.publisher,
                              high ? "Range" : endpoint,
                            ]
                              .filter(Boolean)
                              .join(" · ");
                            return (
                              <button
                                key={row.id}
                                type="button"
                                aria-haspopup="dialog"
                                onClick={() =>
                                  inspectPeriod(period.key, row.id)
                                }
                                aria-label={`${period.periodLabel}${period.showPeriodEnd ? ` · ${period.periodEnd}` : ""}, ${high ? `Guidance · ${row.publisher} range` : chartPoints.get(row.id)?.label} ${value} ${displayUnit}, inspect source`}
                                className="block min-h-10 w-full rounded-sm px-1 py-1 text-sm font-medium hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-ring"
                              >
                                {value}
                                <span
                                  className="block truncate text-[10px] font-normal text-muted-foreground"
                                  title={qualifier}
                                >
                                  {qualifier}
                                </span>
                                {row.asOf && (
                                  <time
                                    dateTime={row.asOf}
                                    className="block text-[10px] font-normal text-muted-foreground"
                                  >
                                    {dateOnly(row.asOf)}
                                  </time>
                                )}
                              </button>
                            );
                          })
                      ) : (
                        <span className="text-muted-foreground">
                          —<span className="sr-only"> Unavailable</span>
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <DetailDrawer
        open={Boolean(sourcePeriod)}
        onOpenChange={(open) => {
          if (!open) setSourceSelection(null);
        }}
        title={
          sourcePeriod
            ? `${title} · ${sourcePeriod.periodLabel}${sourcePeriod.showPeriodEnd ? ` · ${sourcePeriod.periodEnd}` : ""} sources`
            : `${title} sources`
        }
        description={
          sourcePeriod?.observations.length
            ? sourcePeriod.observations.every((row) => row.kind === "model")
              ? "Assumed fiscal position for the selected model year."
              : `Period ended ${dateOnly(sourcePeriod.periodEnd)}`
            : undefined
        }
      >
        {orderedSources?.length ? (
          <table
            className="w-full table-fixed border-collapse"
            aria-label="Original figures and sources"
          >
            <colgroup>
              <col />
              <col className="w-24" />
            </colgroup>
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="pb-1 text-left font-medium">
                  Source &amp; basis
                </th>
                <th scope="col" className="pb-1 text-right font-medium">
                  Original figure
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orderedSources.map((row) => (
                <Observation
                  key={row.id}
                  row={row}
                  reviewHref={reviewHref(row)}
                />
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">
            No observations for this fiscal period.
          </p>
        )}
      </DetailDrawer>
    </section>
  );
}

function matchesRequest(metric: string | null) {
  const key = asmlMetricKey(metric ?? "revenue");
  return findGroup(key) ? key : "revenue";
}

export function AsmlMetricWorkspace({
  companyId,
  listingId,
  evidenceState,
}: {
  companyId: string;
  listingId?: string;
  evidenceState: ReturnType<typeof useResearch<ModelInputEvidence[]>>;
}) {
  const query = useSearchParams();
  const revision = query?.get("evidenceRevision");
  const metric = matchesRequest(query?.get("metric") ?? null);
  const group = findGroup(metric) ?? groups[0];
  const canShowModel = asmlModelMetricSupported(metric);
  const modelView = canShowModel && query?.get("metricView") === "model";
  const requestedCadence = query?.get("metricPeriod");
  const cadence =
    requestedCadence === "quarterly" ||
    requestedCadence === "annual" ||
    requestedCadence === "other"
      ? requestedCadence
      : group.cadence;
  const label =
    group.metrics.find(([key]) => key === metric)?.[1] ?? "Net sales";
  const periodType = cadence === "annual" ? "ANNUAL" : "QUARTERLY";
  const statementState = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-statements?period_type=${periodType}&period_limit=${periodType === "ANNUAL" ? 20 : 16}`,
    isCompanyFinancialStatements,
    0,
    !revision && cadence !== "other",
  );
  const statements =
    statementState.data?.company_id === companyId &&
    statementState.data.period_type === periodType
      ? statementState.data
      : undefined;
  const rows = (evidenceState.data ?? []).filter(
    (row) => !revision || row.revision_id === revision,
  );
  const { data, controls: modelComparison } = useAsmlCalendarOverlay({
    companyId,
    listingId,
    modelId: query?.get("model"),
    revisionId: revision,
    metric,
    cadence,
    data: asmlMetricData(metric, cadence, rows, statements),
  });
  const select = (nextMetric: string, nextCadence = cadence) => {
    if (nextMetric === metric && nextCadence === cadence) return;
    const url = new URL(window.location.href);
    url.searchParams.set("metric", nextMetric);
    url.searchParams.set("metricPeriod", nextCadence);
    url.searchParams.delete("metricDate");
    if (!asmlModelMetricSupported(nextMetric))
      url.searchParams.delete("metricView");
    window.history.pushState(null, "", url);
  };
  const switchView = (model: boolean) => {
    const url = new URL(window.location.href);
    if (model) url.searchParams.set("metricView", "model");
    else url.searchParams.delete("metricView");
    window.history.pushState(null, "", url);
  };
  const review = (row: AsmlObservation) => {
    if (row.modelHref) {
      const link = new URL(row.modelHref, "https://portfolio.internal");
      link.searchParams.set("metricDate", row.periodEnd);
      return link.pathname + link.search;
    }
    return (
      modelEvidenceReviewHref(companyId, row, {
        get: (name) => {
          if (name === "listing") return listingId ?? query?.get(name) ?? null;
          if (name === "metricDate") return row.periodEnd;
          return query?.get(name) ?? null;
        },
      }) ?? undefined
    );
  };

  return (
    <section
      aria-label="ASML financial performance"
      className="grid min-w-0 scroll-mt-20 gap-3"
    >
      <div className="min-w-0 rounded-xl border bg-card p-2.5 sm:p-3">
        <div
          className="flex flex-wrap gap-1"
          role="group"
          aria-label="Metric category"
        >
          {groups.map((item) => (
            <button
              key={item.label}
              type="button"
              aria-pressed={item.label === group.label}
              onClick={() => select(item.metrics[0][0], item.cadence)}
              className="min-h-9 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-muted aria-pressed:bg-muted aria-pressed:text-foreground sm:text-sm"
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-muted-foreground">
            Metric
            <select
              className="min-h-11 w-full rounded-lg border bg-background px-2.5 text-sm text-foreground"
              value={metric}
              onChange={(event) => select(event.target.value)}
            >
              {group.metrics.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {!modelView && (
            <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">
              Periods
              <select
                className="min-h-11 rounded-lg border bg-background px-2.5 text-sm text-foreground"
                value={cadence}
                onChange={(event) =>
                  select(metric, event.target.value as MetricHistoryCadence)
                }
              >
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
                <option value="other">Other periods</option>
              </select>
            </label>
          )}
          {canShowModel && (
            <div
              className="flex shrink-0 gap-1 rounded-lg bg-muted/50 p-1"
              role="group"
              aria-label="Metric timeline"
            >
              <Button
                type="button"
                size="sm"
                variant={modelView ? "ghost" : "secondary"}
                aria-pressed={!modelView}
                onClick={() => switchView(false)}
              >
                Fiscal periods
              </Button>
              <Button
                type="button"
                size="sm"
                variant={modelView ? "secondary" : "ghost"}
                aria-pressed={modelView}
                onClick={() => switchView(true)}
              >
                Model years
              </Button>
            </div>
          )}
        </div>
        {modelComparison && !modelView && (
          <div className="mt-2">{modelComparison}</div>
        )}
      </div>
      {!modelView && evidenceState.error && (
        <PendingOrError
          error={evidenceState.error}
          retry={evidenceState.retry}
        />
      )}
      {!modelView && statementState.error && (
        <PendingOrError
          error={statementState.error}
          retry={statementState.retry}
        />
      )}
      {modelView ? (
        <AsmlModelYearPanel
          companyId={companyId}
          listingId={listingId}
          metric={metric}
          revisionId={revision}
          modelId={query?.get("model")}
          title={label}
        />
      ) : data.observations.length > 0 ? (
        <PeriodComparisons
          key={`${metric}:${cadence}:${revision ?? ""}`}
          title={label}
          cadence={cadence}
          data={data}
          reviewHref={review}
          requestedDate={query?.get("metricDate")}
        />
      ) : (!evidenceState.data && !evidenceState.error) ||
        (!revision &&
          cadence !== "other" &&
          !statementState.data &&
          !statementState.error) ? (
        <PendingOrError retry={evidenceState.retry} />
      ) : (
        <EmptyState
          title={`No ${cadence === "other" ? "other-period" : cadence} observations for ${label}`}
          description="Choose another metric or reporting period."
        />
      )}
    </section>
  );
}
