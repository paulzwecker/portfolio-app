"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { Button } from "@/components/ui/button";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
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
import {
  asmlMetricData,
  asmlMetricKey,
  type AsmlObservation,
} from "./asml-metric-data";
import { evidenceCadence } from "./metric-outlook";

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
const summary = [results[0], results[3], drivers[1], drivers[3]] as const;
const labels = {
  actual: "Reported",
  guidance: "Management outlook",
  consensus: "Analyst consensus",
  estimate: "Analyst estimate",
  research: "Research forecast",
} as const;

function findGroup(metric: string) {
  return groups.find((group) => group.metrics.some(([key]) => key === metric));
}

function displayValue(value: string, unit: string) {
  const number = formatNumber(value, 3);
  return unit === "%" ? `${number}%` : `${number} ${unit}`;
}

function Observation({ row }: { row: AsmlObservation }) {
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
          {row.flagged && (
            <span className="block font-medium">Excluded from the chart</span>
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

const summaryValue = (row: AsmlObservation) =>
  row.unit === "EUR billion"
    ? `${formatNumber(row.value)} EUR bn`
    : row.unit === "EUR million" && Math.abs(Number(row.value)) >= 1000
      ? `${formatNumber(String(Number(row.value) / 1000))} EUR bn`
      : displayValue(row.value, row.unit);

const comparisonRows = [
  { label: "Reported", kinds: ["actual"] },
  { label: "Guidance", kinds: ["guidance"] },
  { label: "Consensus", kinds: ["consensus"] },
  { label: "Estimates", kinds: ["estimate", "research"] },
] as const satisfies readonly {
  label: string;
  kinds: readonly AsmlObservation["kind"][];
}[];

function comparisonQualifier(row: AsmlObservation, values: AsmlObservation[]) {
  const endpoint = /\b(low|high) end\b/i.exec(row.basis)?.[1];
  const publisher =
    new Set(values.map((value) => value.publisher)).size > 1
      ? row.publisher
      : null;
  const detail = row.kind === "research" ? "Research" : endpoint;
  return [publisher, detail].filter(Boolean).join(" · ");
}

const periodsPerView = 8;
const seriesColumnWidth = 128;
const minimumPeriodWidth = 88;

function PeriodComparisons({
  title,
  cadence,
  data,
}: {
  title: string;
  cadence: MetricHistoryCadence;
  data: ReturnType<typeof asmlMetricData>;
}) {
  const [inspected, setInspected] = useState<string | null>(null);
  const [requestedStart, setRequestedStart] = useState<number | null>(null);
  const [sourceSelection, setSourceSelection] = useState<{
    period: string;
    id?: string;
  } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const chartPoints = new Map(
    data.series.flatMap((line) =>
      line.points.map(
        (point) =>
          [point.id, { value: point.value, label: line.label }] as const,
      ),
    ),
  );
  const billions =
    data.unit === "EUR million" &&
    [...chartPoints.values()].some(
      (point) => Math.abs(Number(point.value)) >= 1000,
    );
  const displayUnit = billions ? "EUR bn" : data.unit;
  const tableValue = (row: AsmlObservation) => {
    const value = chartPoints.get(row.id)!.value;
    return formatNumber(billions ? shiftDecimal(value, -3) : value, 2);
  };

  const buckets = new Map<string, AsmlObservation[]>();
  for (const row of data.observations) {
    const key =
      evidenceCadence(row.periodLabel) === "other"
        ? `${row.periodEnd}:${row.periodLabel}`
        : row.periodEnd;
    const entries = buckets.get(key) ?? [];
    entries.push(row);
    buckets.set(key, entries);
  }
  const periods = [...buckets]
    .map(([key, observations]) => ({
      key,
      periodEnd: observations[0].periodEnd,
      periodLabel: observations[0].periodLabel,
      observations,
      plotted: observations.filter((row) => chartPoints.has(row.id)),
    }))
    .sort((a, b) => a.periodEnd.localeCompare(b.periodEnd));

  const latestActual = periods.findLastIndex((period) =>
    period.plotted.some((row) => row.kind === "actual"),
  );
  const maxStart = Math.max(0, periods.length - periodsPerView);
  const start = Math.min(
    requestedStart ??
      (latestActual >= 0 ? Math.min(latestActual, maxStart) : maxStart),
    maxStart,
  );
  const visible = periods.slice(start, start + periodsPerView);
  const selected =
    visible.find((period) => period.key === inspected) ??
    visible.findLast((period) =>
      period.plotted.some((row) => row.kind === "actual"),
    ) ??
    visible.findLast((period) => period.plotted.length > 0) ??
    visible[0];
  const visibleIds = new Set(
    visible.flatMap((period) => period.plotted.map((row) => row.id)),
  );
  const visibleSeries = data.series
    .map((line) => ({
      ...line,
      points: line.points.filter((point) => visibleIds.has(point.id)),
    }))
    .filter((line) => line.points.length);
  const rowTypes = comparisonRows.filter(({ kinds }) =>
    data.observations.some(
      (row) =>
        kinds.some((kind) => kind === row.kind) && chartPoints.has(row.id),
    ),
  );
  const sourceRows = sourceSelection && buckets.get(sourceSelection.period);
  const orderedSources =
    sourceRows && sourceSelection?.id
      ? [
          ...sourceRows.filter((row) => row.id === sourceSelection.id),
          ...sourceRows.filter((row) => row.id !== sourceSelection.id),
        ]
      : sourceRows;
  const minimumWidth = seriesColumnWidth + visible.length * minimumPeriodWidth;

  useEffect(() => {
    const region = scroller.current;
    const heading = region
      ?.querySelector('[aria-current="true"]')
      ?.closest("th");
    if (!region || !heading || region.clientWidth >= region.scrollWidth) return;
    const viewport = region.getBoundingClientRect();
    const cell = heading.getBoundingClientRect();
    const next = heading.nextElementSibling?.getBoundingClientRect();
    const rightEdge =
      next && next.right - cell.left <= viewport.width - seriesColumnWidth
        ? next.right
        : cell.right;
    if (cell.left < viewport.left + seriesColumnWidth)
      region.scrollLeft += cell.left - viewport.left - seriesColumnWidth;
    else if (rightEdge > viewport.right)
      region.scrollLeft += rightEdge - viewport.right;
  }, [selected.key]);

  function inspectPeriod(key: string, id?: string) {
    setInspected(key);
    setSourceSelection({ period: key, id });
  }

  return (
    <section
      aria-label="Fiscal-period comparisons"
      className="min-w-0 space-y-3 rounded-2xl border bg-card p-3 sm:p-5"
    >
      {maxStart > 0 && (
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-xs tabular-nums text-muted-foreground"
            aria-live="polite"
          >
            {visible[0].periodLabel} – {visible.at(-1)?.periodLabel}
          </span>
          <div className="flex gap-1">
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
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Later fiscal periods"
              disabled={start === maxStart}
              onClick={() =>
                setRequestedStart(Math.min(maxStart, start + periodsPerView))
              }
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
      {visibleSeries.length ? (
        <MetricHistoryChart
          title={title}
          unit={data.unit}
          cadence={cadence}
          series={visibleSeries}
          periodSelection={{
            periodEnd: selected.periodEnd,
            onSelect: (date) => {
              const match = visible.find(
                (period) => period.periodEnd === date && period.plotted.length,
              );
              if (match) setInspected(match.key);
            },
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
          description="Select a period to inspect its sources."
        />
      )}
      <div
        ref={scroller}
        tabIndex={0}
        role="region"
        aria-label="Fiscal-period table, scrollable periods"
        className="w-full max-w-full overflow-x-auto overscroll-x-contain border-y outline-none [contain:inline-size_layout_paint] focus-visible:ring-2 focus-visible:ring-ring"
      >
        <table
          className="w-full table-fixed border-separate border-spacing-0 text-xs tabular-nums"
          style={{ minWidth: minimumWidth }}
        >
          <caption className="sr-only">
            {title} by fiscal period. Select a value or period to inspect its
            sources.
          </caption>
          <colgroup>
            <col style={{ width: seriesColumnWidth }} />
            {visible.map((period) => (
              <col key={period.key} />
            ))}
          </colgroup>
          <thead className="text-muted-foreground">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 border-r border-b bg-card px-2 text-left font-medium"
              >
                {displayUnit || "Period"}
              </th>
              {visible.map((period) => {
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
                  className="sticky left-0 z-10 border-r border-b bg-card px-2 py-2 text-left font-medium"
                >
                  {label}
                </th>
                {visible.map((period) => {
                  const values = period.plotted.filter((row) =>
                    kinds.some((kind) => kind === row.kind),
                  );
                  return (
                    <td
                      key={period.key}
                      className={`border-b px-1 py-1 text-center align-middle ${selected.key === period.key ? "bg-primary/10" : ""}`}
                    >
                      {values.length ? (
                        values.map((row) => {
                          const qualifier = comparisonQualifier(row, values);
                          return (
                            <button
                              key={row.id}
                              type="button"
                              aria-haspopup="dialog"
                              onClick={() => inspectPeriod(period.key, row.id)}
                              aria-label={`${period.periodLabel}, ${chartPoints.get(row.id)?.label} ${tableValue(row)} ${displayUnit}, inspect source`}
                              className="block min-h-8 w-full rounded-sm px-1 py-1 font-medium hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              {tableValue(row)}
                              {qualifier && (
                                <span
                                  className="block truncate text-[10px] font-normal text-muted-foreground"
                                  title={qualifier}
                                >
                                  {qualifier}
                                </span>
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
        open={Boolean(sourceRows)}
        onOpenChange={(open) => {
          if (!open) setSourceSelection(null);
        }}
        title={
          sourceRows
            ? `${title} · ${sourceRows[0].periodLabel} sources`
            : `${title} sources`
        }
        description={
          sourceRows
            ? `Period ended ${dateOnly(sourceRows[0].periodEnd)}`
            : undefined
        }
      >
        {orderedSources && (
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
                <Observation key={row.id} row={row} />
              ))}
            </tbody>
          </table>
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
  evidenceState,
}: {
  companyId: string;
  evidenceState: ReturnType<typeof useResearch<ModelInputEvidence[]>>;
}) {
  const query = useSearchParams();
  const revision = query?.get("evidenceRevision");
  const metric = matchesRequest(query?.get("metric") ?? null);
  const group = findGroup(metric) ?? groups[0];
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
  const data = asmlMetricData(metric, cadence, rows, statements);
  const select = (nextMetric: string, nextCadence = cadence) => {
    if (nextMetric === metric && nextCadence === cadence) return;
    const url = new URL(window.location.href);
    url.searchParams.set("metric", nextMetric);
    url.searchParams.set("metricPeriod", nextCadence);
    window.history.pushState(null, "", url);
  };

  return (
    <section
      aria-label="ASML financial performance"
      className="grid min-w-0 scroll-mt-20 gap-4"
    >
      <div
        className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3"
        aria-label="Latest reported ASML metrics"
      >
        {summary.map(([key, title]) => {
          const latest = asmlMetricData(key, "quarterly", rows)
            .observations.filter((row) => row.kind === "actual" && !row.flagged)
            .sort(
              (a, b) =>
                b.periodEnd.localeCompare(a.periodEnd) ||
                (b.asOf ?? "").localeCompare(a.asOf ?? ""),
            )[0];
          return (
            <button
              key={key}
              type="button"
              aria-pressed={metric === key && cadence === "quarterly"}
              onClick={() => select(key, "quarterly")}
              className="min-w-0 rounded-xl border bg-card p-3 text-left hover:bg-muted/60 aria-pressed:border-primary/60 sm:p-4"
            >
              <span className="block text-xs font-medium text-muted-foreground sm:text-sm">
                {title}
              </span>
              <span className="mt-1 block break-words text-lg font-semibold tabular-nums sm:text-xl">
                {latest ? summaryValue(latest) : "—"}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {latest?.periodLabel ?? "Reported quarter"}
              </span>
            </button>
          );
        })}
      </div>
      <div className="min-w-0 rounded-xl border bg-card p-3 sm:p-4">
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
              className="min-h-11 rounded-lg px-2.5 text-sm font-medium text-muted-foreground hover:bg-muted aria-pressed:bg-muted aria-pressed:text-foreground"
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
        </div>
      </div>
      {evidenceState.error && (
        <PendingOrError
          error={evidenceState.error}
          retry={evidenceState.retry}
        />
      )}
      {statementState.error && (
        <PendingOrError
          error={statementState.error}
          retry={statementState.retry}
        />
      )}
      {data.observations.length > 0 ? (
        <PeriodComparisons
          key={`${metric}:${cadence}:${revision ?? ""}`}
          title={label}
          cadence={cadence}
          data={data}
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
