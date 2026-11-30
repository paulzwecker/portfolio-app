"use client";

import { useSearchParams } from "next/navigation";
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

function analystGap(
  label: string | undefined,
  groups: OutlookGroup[],
  hasRecordedFigures: boolean,
) {
  if (!label)
    return "No reported figures or forecasts are on file for this company.";
  const analystPoints = groups.flatMap((group) =>
    group.series
      .filter((line) => line.kind === "consensus" || line.kind === "estimate")
      .flatMap((line) => line.points),
  );
  if (!analystPoints.length) {
    return hasRecordedFigures
      ? `Analyst figures for ${label} are on file but cannot be compared in these periods.`
      : `${label} has no analyst estimate on file for these periods.`;
  }
  if (analystPoints.every((point) => point.asOfLabel === "Cited")) {
    return `Only historical pre-results consensus is plotted for ${label}. No forward analyst estimate is shown.`;
  }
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
  const query = useSearchParams();
  const revision = query?.get("evidenceRevision") || null;
  const requested = metricKey(query?.get("metric") ?? initialMetric ?? "");
  const sourceRows = (evidence.data ?? []).filter(
    (row) => !revision || row.revision_id === revision,
  );
  const annualNeeded =
    !revision || sourceRows.some((row) => metricKey(row.metric) === "revenue");
  function selectMetric(metric: string | null, companyWide = false) {
    const url = new URL(window.location.href);
    if (metric) url.searchParams.set("metric", metric);
    else url.searchParams.delete("metric");
    if (companyWide) url.searchParams.delete("evidenceRevision");
    url.hash = "consensus-estimates";
    window.history.pushState(null, "", url);
  }
  const annual = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-statements?period_type=ANNUAL&period_limit=10`,
    isCompanyFinancialStatements,
    0,
    annualNeeded,
  );
  const quarterly = useResearch(
    `companies/${encodeURIComponent(companyId)}/financial-statements?period_type=QUARTERLY&period_limit=16`,
    isCompanyFinancialStatements,
    0,
    !revision,
  );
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
  const financial = revision
    ? []
    : [...statementGroups(annualData), ...statementGroups(quarterlyData)];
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
  // Keep estimates that failed alignment discoverable without plotting them.
  const recordedAnalystMetrics = new Set(
    sourceRows
      .filter(
        (row) =>
          row.kind === "ANALYST_CONSENSUS" || row.kind === "ANALYST_ESTIMATE",
      )
      .map((row) => metricKey(row.metric)),
  );
  for (const data of revision ? [] : [annualData, quarterlyData]) {
    if (!data) continue;
    for (const provider of data.consensus?.providers ?? []) {
      for (const period of provider.periods) {
        if (
          period.period_type !== data.period_type ||
          (!period.current_observation && !period.history.length)
        )
          continue;
        const key = metricKey(period.metric);
        recordedAnalystMetrics.add(key);
        if (!options.has(key))
          options.set(key, period.metric === "EPS" ? "EPS" : "Revenue");
      }
    }
  }
  const active = requested || [...options.keys()][0];
  const unavailableMetric = Boolean(requested && !options.has(requested));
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
  const sources = [
    {
      name: "published model evidence",
      loaded: !!evidence.data,
      failed: !!evidence.error,
      retry: evidence.retry,
    },
    ...(annualNeeded
      ? [
          {
            name: "annual statements",
            loaded: !!annualData,
            failed: !!annual.error || (!!annual.data && !annualData),
            retry: annual.retry,
          },
        ]
      : []),
    ...(!revision
      ? [
          {
            name: "quarterly statements",
            loaded: !!quarterlyData,
            failed: !!quarterly.error || (!!quarterly.data && !quarterlyData),
            retry: quarterly.retry,
          },
        ]
      : []),
  ];
  const failed = sources.filter((source) => source.failed);
  const loading = sources.some((source) => !source.loaded && !source.failed);
  const gap = analystGap(
    options.get(active),
    [...groups, ...statement],
    recordedAnalystMetrics.has(active),
  );
  let coverage;
  if (failed.length) {
    coverage = (
      <PendingOrError
        error={`Analyst coverage is incomplete. Could not verify ${failed.map((source) => source.name).join(", ")}.`}
        retry={() => failed.forEach((source) => source.retry())}
      />
    );
  } else if (loading) {
    coverage = (
      <p className="text-sm text-muted-foreground" role="status">
        Checking analyst coverage…
      </p>
    );
  } else if (unavailableMetric || (revision && !options.size)) {
    coverage = (
      <p
        role="status"
        className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground"
      >
        {revision
          ? "No current evidence matches this metric and model revision."
          : "No current figures match the requested metric for this company."}
      </p>
    );
  } else if (gap) {
    coverage = (
      <p
        className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground"
        role="status"
      >
        {gap}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {revision && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium">Selected model revision</span>
          <button
            type="button"
            className="text-primary underline underline-offset-4"
            onClick={() =>
              selectMetric(options.has(active) ? active : null, true)
            }
          >
            Show company-wide history
          </button>
        </div>
      )}
      {(options.size > 1 || (options.size > 0 && unavailableMetric)) && (
        <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
          Metric
          <select
            aria-label="Metric history"
            value={active}
            onChange={(event) => selectMetric(event.target.value)}
            className="min-h-10 min-w-0 max-w-full rounded-md border bg-card px-3"
          >
            {unavailableMetric && (
              <option value={requested} disabled>
                {requested.replaceAll("_", " ")} · Unavailable
              </option>
            )}
            {[...options].map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      {coverage}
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
    </div>
  );
}
