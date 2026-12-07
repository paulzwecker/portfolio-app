"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isCompanyFinancialStatements,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { dateOnly, formatNumber, quantity } from "@/lib/display";
import {
  MetricHistoryChart,
  type MetricHistoryCadence,
} from "../metric-history-chart";
import { asmlMetricData, type AsmlObservation } from "./asml-metric-data";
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
          {row.asOf && ` · ${dateOnly(row.asOf)}`}
        </p>
        <p className="mt-1 break-words text-xs text-muted-foreground">
          {row.basis}
          {row.flagged && (
            <span className="block font-medium">
              Shown in source history only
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

function PeriodComparisons({
  observations,
  chartPoints,
}: {
  observations: AsmlObservation[];
  chartPoints: Set<string>;
}) {
  const [all, setAll] = useState(false);
  const periods = new Map<string, AsmlObservation[]>();
  for (const row of observations) {
    const key =
      evidenceCadence(row.periodLabel) === "other"
        ? `${row.periodEnd}:${row.periodLabel}`
        : row.periodEnd;
    const period = periods.get(key) ?? [];
    period.push(row);
    periods.set(key, period);
  }
  const sorted = Array.from(periods.values()).sort((a, b) =>
    b[0].periodEnd.localeCompare(a[0].periodEnd),
  );
  return (
    <section
      aria-label="Fiscal-period comparisons"
      className="min-w-0 rounded-xl border bg-card px-4 py-3"
    >
      <h3 className="font-semibold">Compare fiscal periods</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Open a period for the original figures and earlier releases.
      </p>
      <div className="mt-2 divide-y">
        {sorted.slice(0, all ? undefined : 5).map((rows) => {
          const period = rows[0];
          const latest = rows.filter((row) => chartPoints.has(row.id));
          const order = [
            "actual",
            "guidance",
            "consensus",
            "estimate",
          ] as const;
          return (
            <details key={period.id} className="py-0.5">
              <summary className="min-h-11 cursor-pointer py-2 text-sm">
                <span className="ml-1 font-semibold">{period.periodLabel}</span>
                <span className="ml-2 text-xs text-muted-foreground">
                  {rows.length}{" "}
                  {rows.length === 1 ? "observation" : "observations"}
                </span>
                <span className="ml-5 mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
                  {order.map((kind) => {
                    const matches = latest.filter((row) => row.kind === kind);
                    return matches.length ? (
                      <span key={kind} className="text-muted-foreground">
                        {labels[kind]}{" "}
                        <span className="font-semibold text-foreground">
                          {matches.map(summaryValue).join(" / ")}
                        </span>
                      </span>
                    ) : null;
                  })}
                </span>
              </summary>
              <p className="pl-5 pt-1 text-xs text-muted-foreground">
                Period ended {dateOnly(period.periodEnd)}. Dates below are
                publication or source as-of dates.
              </p>
              <table
                className="mt-2 w-full table-fixed border-collapse"
                aria-label={`${period.periodLabel} source history`}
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
                  {[...rows]
                    .sort(
                      (a, b) =>
                        (b.asOf ?? "").localeCompare(a.asOf ?? "") ||
                        a.kind.localeCompare(b.kind),
                    )
                    .map((row) => (
                      <Observation key={row.id} row={row} />
                    ))}
                </tbody>
              </table>
            </details>
          );
        })}
      </div>
      {sorted.length > 5 && (
        <button
          type="button"
          className="mt-2 min-h-11 text-sm font-medium text-primary underline underline-offset-4"
          aria-expanded={all}
          onClick={() => setAll((value) => !value)}
        >
          {all ? "Show recent periods" : `Show all ${sorted.length} periods`}
        </button>
      )}
    </section>
  );
}

function matchesRequest(metric: string | null) {
  const key = metric?.toLowerCase().replace(/\s+/g, "_") ?? "revenue";
  const normalized = key === "net_revenue" ? "revenue" : key;
  return findGroup(normalized) ? normalized : "revenue";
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
  const sourceIds = new Set(
    data.series.flatMap((line) => line.points.map((point) => point.id)),
  );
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
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          {data.series.length > 0 && (
            <MetricHistoryChart
              key={`chart:${metric}:${cadence}`}
              title={label}
              unit={data.unit}
              cadence={cadence}
              series={data.series}
            />
          )}
          {data.series.length === 0 && (
            <EmptyState
              title="No comparable points to plot"
              description="Open a fiscal period to inspect the available source figures."
            />
          )}
          <PeriodComparisons
            key={`periods:${metric}:${cadence}`}
            observations={data.observations}
            chartPoints={sourceIds}
          />
        </div>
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
