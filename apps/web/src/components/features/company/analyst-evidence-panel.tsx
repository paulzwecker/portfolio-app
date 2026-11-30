"use client";

import { useEffect, useState } from "react";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import {
  isCompanyFinancialStatements,
  isModelInputEvidenceList,
  type ModelInputEvidence,
} from "@/lib/domain-contracts";
import { dateOnly, quantity, statusLabel } from "@/lib/display";
import { MetricHistoryChart } from "./metric-history-chart";
import {
  evidenceGroups,
  evidenceLabels,
  metricKey,
  statementGroups,
  withReportedSales,
  type OutlookGroup,
} from "./financial-statements/metric-outlook";

function SourceLink({ url }: { url?: string | null }) {
  if (!url || !/^https:\/\//i.test(url)) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-primary underline underline-offset-4"
    >
      Open source
    </a>
  );
}

function OutlookSection({
  group,
  title,
}: {
  group: OutlookGroup;
  title?: string;
}) {
  const points = group.series.flatMap((line) =>
    line.points
      .filter((p) => !group.sources.some((row) => row.id === p.id))
      .map((point) => ({ point, line })),
  );
  const basis = [...new Set(group.sources.map((row) => row.basis))];
  const heading =
    title ?? group.label.replace(/^./, (letter) => letter.toUpperCase());
  const cadence =
    group.cadence === "quarterly"
      ? "Quarterly"
      : group.cadence === "annual"
        ? "Annual"
        : "Source fiscal periods";
  return (
    <section className="min-w-0 space-y-2">
      {group.series.length > 0 && (
        <MetricHistoryChart
          title={`${heading} · ${cadence}`}
          unit={group.unit}
          cadence={group.cadence}
          series={group.series}
        />
      )}
      {group.sources.length > 0 && (
        <p className="text-xs leading-5 text-muted-foreground">
          {basis.join(" · ")}
        </p>
      )}
      {group.series.length > 0 &&
        !group.series.some((series) => series.kind === "actual") && (
          <p className="text-xs text-muted-foreground">
            Comparable reported figures are unavailable for this metric and
            basis.
          </p>
        )}
      {group.ambiguous && (
        <p className="text-xs text-warning">
          The latest source reports conflicting figures for a period. Both
          remain available below.
        </p>
      )}
      <details className="rounded-lg border bg-card px-3 py-2 text-sm">
        <summary className="cursor-pointer font-medium">
          Figures and sources ({points.length + group.sources.length})
        </summary>
        <ul className="mt-2 divide-y">
          {group.sources.map((row) => (
            <li key={row.id} className="grid gap-1 py-2">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span>
                  {row.fiscal_period} · {evidenceLabels[row.kind]}
                </span>
                <strong className="tabular-nums">
                  {quantity(row.value)} {row.unit}
                </strong>
              </p>
              <p className="text-xs text-muted-foreground">
                Period ended {dateOnly(row.period_end)} · As of{" "}
                {dateOnly(row.as_of)} · {row.publisher}
              </p>
              <p className="text-xs">
                {row.basis} · {row.locator}
              </p>
              <SourceLink url={row.source_url} />
            </li>
          ))}
          {points.map(({ point, line }) => (
            <li key={line.id + point.id} className="grid gap-1 py-2">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span>
                  {point.periodLabel} · {line.label}
                </span>
                <strong className="tabular-nums">
                  {quantity(point.value)} {group.unit}
                </strong>
              </p>
              <p className="text-xs text-muted-foreground">
                {[
                  dateOnly(point.periodEnd),
                  point.asOf && `As of ${dateOnly(point.asOf)}`,
                  point.source,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {(point.detail || point.original) && (
                <p className="text-xs">
                  {[
                    point.detail,
                    point.original && `Reported ${point.original}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              <SourceLink url={point.url} />
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

export function EvidenceMetricHistory({
  rows,
  title,
}: {
  rows: ModelInputEvidence[];
  title?: string;
}) {
  if (!rows.length) return null;
  return (
    <div className="space-y-4">
      {evidenceGroups(rows).map((group) => (
        <OutlookSection key={group.id} group={group} title={title} />
      ))}
    </div>
  );
}

export function AnalystEvidencePanel({
  companyId,
  state,
  initialMetric,
}: {
  companyId: string;
  state?: ReturnType<typeof useResearch<ModelInputEvidence[]>>;
  initialMetric?: string;
}) {
  const ownEvidence = useResearch(
    `companies/${encodeURIComponent(companyId)}/model-input-evidence`,
    isModelInputEvidenceList,
    0,
    state === undefined,
  );
  const evidence = state ?? ownEvidence;
  const annual = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-statements?period_type=ANNUAL&period_limit=10`,
    isCompanyFinancialStatements,
  );
  const quarterly = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-statements?period_type=QUARTERLY&period_limit=16`,
    isCompanyFinancialStatements,
  );
  const [requested, setRequested] = useState(initialMetric ?? "");
  useEffect(() => {
    function followMetric() {
      const value = new URLSearchParams(window.location.search).get("metric");
      if (value) setRequested(metricKey(value));
    }
    followMetric();
    window.addEventListener("popstate", followMetric);
    window.addEventListener("hashchange", followMetric);
    return () => {
      window.removeEventListener("popstate", followMetric);
      window.removeEventListener("hashchange", followMetric);
    };
  }, []);
  const sourceRows = evidence.data ?? [];
  const annualData =
    annual.data?.company_id === companyId &&
    annual.data.period_type === "ANNUAL"
      ? annual.data
      : undefined;
  const quarterlyData =
    quarterly.data?.company_id === companyId &&
    quarterly.data.period_type === "QUARTERLY"
      ? quarterly.data
      : undefined;
  const grouped = evidenceGroups(sourceRows).map((group) =>
    withReportedSales(group, annualData),
  );
  const financial = [
    ...statementGroups(annualData),
    ...statementGroups(quarterlyData),
  ];
  const options = new Map<string, string>();
  for (const group of [
    ...grouped,
    ...financial.filter((g) => g.series.some((s) => s.kind !== "actual")),
    ...financial,
  ]) {
    const key = metricKey(group.metric);
    if (!options.has(key))
      options.set(
        key,
        statusLabel(group.label).replace(/^./, (l) => l.toUpperCase()),
      );
  }
  const active = options.has(metricKey(requested))
    ? metricKey(requested)
    : [...options.keys()][0];
  const groups = grouped.filter((group) => metricKey(group.metric) === active);
  const statement = financial.filter(
    (group) => metricKey(group.metric) === active,
  );
  // A joined annual sales series already carries the original SEC sources and amounts.
  const otherStatements = statement.filter(
    (group) =>
      !groups.some(
        (published) =>
          group.cadence === "annual" &&
          group.series.length === 1 &&
          group.series[0].kind === "actual" &&
          published.series.some(
            (line) =>
              line.id === "reported-consolidated-sales" &&
              line.points.length === group.series[0].points.length &&
              group.series[0].points.every((point) =>
                line.points.some(
                  (p) =>
                    p.selectedSourceId &&
                    p.selectedSourceId === point.selectedSourceId,
                ),
              ),
          ),
      ),
  );
  if (!options.size) {
    const pending = [evidence, annual, quarterly].find((s) => !s.data);
    if (pending) return <PendingOrError {...pending} />;
    return (
      <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
        No reported figures or forecasts are available for this company.
      </p>
    );
  }
  const partialError = [evidence, annual, quarterly].find((s) => s.error);
  return (
    <div className="space-y-4">
      {options.size > 1 && (
        <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
          Metric
          <select
            aria-label="Metric history"
            value={active}
            onChange={(event) => setRequested(event.target.value)}
            className="min-h-10 min-w-0 max-w-full rounded-md border bg-card px-3"
          >
            {[...options].map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {groups.map((group) => (
        <OutlookSection key={group.id} group={group} />
      ))}
      {otherStatements.length > 0 &&
        (groups.length > 0 ? (
          <details className="rounded-xl border bg-card px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium">
              Additional statement periods and reporting bases
            </summary>
            <div className="mt-3 space-y-4">
              {otherStatements.map((group) => (
                <OutlookSection group={group} key={group.id} />
              ))}
            </div>
          </details>
        ) : (
          otherStatements.map((group) => (
            <OutlookSection group={group} key={group.id} />
          ))
        ))}
      {partialError && <PendingOrError {...partialError} />}
    </div>
  );
}
