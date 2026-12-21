"use client";

import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { Button } from "@/components/ui/button";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { useChartWidth } from "@/hooks/use-chart-width";
import { useResearch } from "@/hooks/use-research";
import {
  isCompanyFinancialStatements,
  type CompanyAgentContext,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { dateOnly, formatNumber, quantity } from "@/lib/display";
import { shiftDecimal } from "@/lib/model-decimal";
import {
  MetricHistoryChart,
  type MetricHistoryCadence,
} from "../metric-history-chart";
import { modelEvidenceReviewHref } from "../model-evidence-review-link";
import { operatingMetricHistory } from "../operating-metric-history";
import {
  guidanceBounds,
  companyMetricData,
  companyMetricKey,
  type CompanyMetricObservation,
} from "./company-metric-data";
import { modelScenarioLabels } from "./model-progression";
import { evidenceCadence, fiscalHalf } from "./metric-outlook";
import { companyMetricCatalog, metricCadences } from "./company-metric-catalog";
import { useFiscalModelOverlay } from "./use-fiscal-model-overlay";

const labels = {
  actual: "Reported",
  guidance: "Management outlook",
  consensus: "Analyst consensus",
  estimate: "Analyst estimate",
  research: "Research forecast",
  model: "Accepted model · assumed calendar",
} as const;

function Observation({
  row,
  reviewHref,
}: {
  row: CompanyMetricObservation;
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
  { label: "Model", kinds: ["model"] },
] as const satisfies readonly {
  label: string;
  kinds: readonly CompanyMetricObservation["kind"][];
}[];

const periodsPerView = 8;
const seriesColumnWidth = 110;
const minimumPeriodWidth = 88;

type ComparisonPeriod = {
  key: string;
  periodEnd: string;
  periodLabel: string;
  showPeriodEnd?: boolean;
  observations: CompanyMetricObservation[];
};

function fiscalOrdinal(label: string, cadence: MetricHistoryCadence) {
  if (cadence === "other" || evidenceCadence(label) !== cadence) return null;
  const year = Number(/\d{4}/.exec(label)?.[0]);
  if (cadence === "annual") return year;
  if (cadence === "half-year") {
    const half = fiscalHalf(label);
    return half ? year * 2 + half - 1 : null;
  }
  return year * 4 + Number(/Q([1-4])/i.exec(label)?.[1]) - 1;
}

/** Use calendar positions only for blank grid slots; dates of known periods stay intact. */
function comparisonPeriods(
  observations: CompanyMetricObservation[],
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
  const isCalendarFiscalYear = [...periods.values()].every((period) => {
    const year = /\d{4}/.exec(period.periodLabel)?.[0];
    const quarter = /Q([1-4])/i.exec(period.periodLabel)?.[1];
    if (!year || (cadence === "quarterly" && !quarter)) return false;
    return (
      period.periodEnd ===
      new Date(Date.UTC(Number(year), quarter ? Number(quarter) * 3 : 12, 0))
        .toISOString()
        .slice(0, 10)
    );
  });
  // Long discontinuities are paged at the observed periods to keep the grid usable.
  if (
    (cadence === "annual" || cadence === "quarterly") &&
    isCalendarFiscalYear &&
    last !== undefined &&
    last - first <= 80
  ) {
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

export function PeriodComparisons({
  title,
  cadence,
  data,
  reviewHref,
  requestedDate,
  modelComparison,
}: {
  title: string;
  cadence: MetricHistoryCadence;
  data: ReturnType<typeof companyMetricData>;
  reviewHref: (row: CompanyMetricObservation) => string | undefined;
  requestedDate?: string | null;
  modelComparison?: ReactNode;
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
  const reportedStandards = new Set(
    data.observations
      .filter((row) => row.kind === "actual" && !row.exclusionReason)
      .flatMap((row) =>
        /\bUS GAAP\b/i.test(row.basis)
          ? ["US GAAP"]
          : /\bIFRS\b/i.test(row.basis) && !/non[- ]IFRS/i.test(row.basis)
            ? ["IFRS"]
            : [],
      ),
  );
  const chartPoints = new Map(
    shownSeries.flatMap((line) =>
      line.points.map(
        (point) =>
          [point.id, { value: point.value, label: line.label }] as const,
      ),
    ),
  );
  const currencyInMillions = /^([A-Z]{3}) million$/.exec(data.unit);
  const billions =
    Boolean(currencyInMillions) &&
    data.series.some((series) =>
      series.points.some((point) => Math.abs(Number(point.value)) >= 1000),
    );
  const displayUnit = billions ? `${currencyInMillions?.[1]} bn` : data.unit;
  const tableValue = (row: CompanyMetricObservation) => {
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
        {modelComparison}
        {reportedStandards.size > 1 && (
          <p className="text-xs text-muted-foreground">
            Reported values include IFRS and US GAAP series. Open a figure to
            check its basis.
          </p>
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
                              row.modelScenario
                                ? modelScenarioLabels[row.modelScenario]
                                : row.publisher,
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
                                {row.modelScenario ? (
                                  <span className="text-[var(--chart-5)]">
                                    {qualifier} {value}
                                  </span>
                                ) : (
                                  <>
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
                                  </>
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

export function CompanyMetricWorkspace({
  companyId,
  listingId,
  reportingCurrency,
  context,
  evidenceState,
}: {
  companyId: string;
  listingId?: string;
  reportingCurrency?: string | null;
  context?: CompanyAgentContext;
  evidenceState: ReturnType<typeof useResearch<ModelInputEvidence[]>>;
}) {
  const query = useSearchParams();
  const revision = query?.get("evidenceRevision");
  const requestedMetric = query?.get("metric");
  const requestedCadence = query?.get("metricPeriod");
  const companyPath = `companies/${encodeURIComponent(companyId)}`;
  const annualState = useResearch(
    `${companyPath}/financial-statements?period_type=ANNUAL&period_limit=20`,
    isCompanyFinancialStatements,
    0,
    !revision,
  );
  const quarterlyState = useResearch(
    `${companyPath}/financial-statements?period_type=QUARTERLY&period_limit=16`,
    isCompanyFinancialStatements,
    0,
    !revision,
  );
  const annual =
    !revision &&
    annualState.data?.company_id === companyId &&
    annualState.data.period_type === "ANNUAL"
      ? annualState.data
      : undefined;
  const quarterly =
    !revision &&
    quarterlyState.data?.company_id === companyId &&
    quarterlyState.data.period_type === "QUARTERLY"
      ? quarterlyState.data
      : undefined;
  const halfYearState = useResearch(
    companyPath + "/financial-statements?period_type=HALF_YEAR&period_limit=16",
    isCompanyFinancialStatements,
    0,
    !revision &&
      (requestedCadence === "half-year" ||
        annual?.reported_period_types?.includes("HALF_YEAR") === true),
  );
  const halfYear =
    !revision &&
    halfYearState.data?.company_id === companyId &&
    halfYearState.data.period_type === "HALF_YEAR"
      ? halfYearState.data
      : undefined;
  const rows = (evidenceState.data ?? []).filter(
    (row) => !revision || row.revision_id === revision,
  );
  const groups = companyMetricCatalog(
    rows,
    [annual, quarterly, halfYear],
    context,
    !revision,
  );
  const rawKey = requestedMetric ? companyMetricKey(requestedMetric) : "";
  const matchedEvidenceKeys = new Set(
    rows
      .filter((row) => companyMetricKey(row.metric) === rawKey)
      .map((row) => companyMetricKey(row.metric, row.basis)),
  );
  const requestedKey =
    matchedEvidenceKeys.size === 1 ? [...matchedEvidenceKeys][0] : rawKey;
  const group =
    groups.find((item) => item.metrics.some(({ id }) => id === requestedKey)) ??
    groups[0];
  const entry = requestedKey
    ? group?.metrics.find(({ id }) => id === requestedKey)
    : group?.metrics[0];
  const metric = entry?.id ?? requestedKey;
  const reportedPeriods = new Map<MetricHistoryCadence, Set<string>>();
  for (const row of rows) {
    if (
      row.kind !== "REPORTED_ACTUAL" ||
      companyMetricKey(row.metric, row.basis) !== metric
    )
      continue;
    const cadence = evidenceCadence(row.fiscal_period);
    const periods = reportedPeriods.get(cadence) ?? new Set<string>();
    periods.add(row.period_end);
    reportedPeriods.set(cadence, periods);
  }
  const defaultCadence =
    metricCadences.find(
      ([value]) => (reportedPeriods.get(value)?.size ?? 0) > 1,
    )?.[0] ??
    metricCadences.find(([value]) => entry?.cadences.has(value))?.[0] ??
    "annual";
  const cadence =
    metricCadences.find(([value]) => requestedCadence === value)?.[0] ??
    defaultCadence;
  const label = entry?.label ?? "Metric";
  const statementState = {
    annual: annualState,
    quarterly: quarterlyState,
    "half-year": halfYearState,
    other: null,
  }[cadence];
  const cadenceStatements = {
    annual,
    quarterly,
    "half-year": halfYear,
    other: undefined,
  }[cadence];
  const { data, controls: modelComparison } = useFiscalModelOverlay({
    companyId,
    listingId,
    modelId: query?.get("model"),
    revisionId: revision,
    metric,
    cadence,
    data: companyMetricData(metric, cadence, rows, cadenceStatements, {
      reportingCurrency,
    }),
    evidence: evidenceState.data ?? [],
  });
  const nativeDefinition =
    !revision &&
    context?.metric_definitions.find(
      (definition) =>
        definition.active && companyMetricKey(definition.metric_id) === metric,
    );
  const nativeCharts =
    context && nativeDefinition
      ? operatingMetricHistory(context, nativeDefinition).charts.filter(
          (chart) => chart.cadence === cadence,
        )
      : [];
  const select = (nextMetric: string, nextCadence?: MetricHistoryCadence) => {
    const chosen = groups
      .flatMap((item) => item.metrics)
      .find((item) => item.id === nextMetric);
    const nextPeriod =
      nextCadence ??
      (chosen?.cadences.has(cadence)
        ? cadence
        : (metricCadences.find(([value]) => chosen?.cadences.has(value))?.[0] ??
          cadence));
    if (nextMetric === metric && nextPeriod === cadence) return;
    const url = new URL(window.location.href);
    url.searchParams.set("metric", nextMetric);
    url.searchParams.set("metricPeriod", nextPeriod);
    url.searchParams.delete("metricDate");
    url.searchParams.delete("metricView");
    url.searchParams.delete("assumedModelScenario");
    window.history.pushState(null, "", url);
  };
  const showCompanyHistory = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("evidenceRevision");
    window.history.pushState(null, "", url);
  };
  const review = (row: CompanyMetricObservation) => {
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
      aria-label="Financial performance"
      className="grid min-w-0 scroll-mt-20 gap-3"
    >
      {revision && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>Observations for the selected model revision</span>
          <Button size="sm" variant="outline" onClick={showCompanyHistory}>
            Show company-wide history
          </Button>
        </div>
      )}
      <MetricControls
        groups={groups}
        group={group}
        metric={metric}
        entry={entry}
        requestedKey={requestedKey}
        cadence={cadence}
        select={select}
      />
      {evidenceState.error && (
        <PendingOrError
          error={evidenceState.error}
          retry={evidenceState.retry}
        />
      )}
      {statementState?.error && (
        <PendingOrError
          error={statementState.error}
          retry={statementState.retry}
        />
      )}
      {nativeCharts.map((chart, index) => (
        <PeriodComparisons
          key={`${metric}:${cadence}:${chart.title}:${index}`}
          title={chart.title}
          cadence={chart.cadence}
          data={{
            unit: chart.unit,
            series: chart.series,
            observations: chart.series.flatMap((series) =>
              series.points.map((point) => ({
                id: point.id,
                metric,
                kind: series.kind,
                value: point.value,
                unit: chart.unit,
                periodEnd: point.periodEnd,
                periodLabel: point.periodLabel,
                asOf: point.asOf ?? null,
                publisher: series.label,
                basis: chart.title,
                url:
                  point.source && /^https:\/\//i.test(point.source)
                    ? point.source
                    : null,
                locator: null,
                flagged: false,
              })),
            ),
          }}
          reviewHref={() => undefined}
          requestedDate={query?.get("metricDate")}
        />
      ))}
      {data.observations.length > 0 ? (
        <PeriodComparisons
          key={`${metric}:${cadence}:${revision ?? ""}`}
          title={label}
          cadence={cadence}
          data={data}
          reviewHref={review}
          requestedDate={query?.get("metricDate")}
          modelComparison={modelComparison}
        />
      ) : nativeCharts.length > 0 ? null : (!evidenceState.data &&
          !evidenceState.error) ||
        (!revision && !annualState.data && !annualState.error) ||
        (!revision && !quarterlyState.data && !quarterlyState.error) ? (
        <PendingOrError retry={evidenceState.retry} />
      ) : (
        <EmptyState
          title={
            entry
              ? `No ${cadence === "other" ? "other-period" : cadence} observations for ${label}`
              : requestedKey
                ? "Requested metric unavailable"
                : "No financial observations"
          }
          description={
            group
              ? "Choose another metric or reporting period."
              : "Financials will appear when source data is available."
          }
        />
      )}
    </section>
  );
}

type MetricGroup = ReturnType<typeof companyMetricCatalog>[number];
export function MetricControls({
  groups,
  group,
  entry,
  metric,
  requestedKey,
  cadence,
  select,
}: {
  groups: MetricGroup[];
  group?: MetricGroup;
  entry?: MetricGroup["metrics"][number];
  metric: string;
  requestedKey: string;
  cadence: MetricHistoryCadence;
  select: (metric: string, cadence?: MetricHistoryCadence) => void;
}) {
  return (
    <>
      {" "}
      {group && (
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
                onClick={() => select(item.metrics[0].id)}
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
                {!entry && (
                  <option value={requestedKey}>Requested metric</option>
                )}
                {group.metrics.map(({ id, label: option }) => (
                  <option key={id} value={id}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground">
              Periods
              <select
                className="min-h-11 rounded-lg border bg-background px-2.5 text-sm text-foreground"
                value={cadence}
                onChange={(event) =>
                  select(metric, event.target.value as MetricHistoryCadence)
                }
              >
                {metricCadences
                  .filter(
                    ([value]) =>
                      value === cadence || entry?.cadences.has(value),
                  )
                  .map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </>
  );
}
