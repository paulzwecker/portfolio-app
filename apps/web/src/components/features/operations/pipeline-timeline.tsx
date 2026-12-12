"use client";
import { useState, type ReactNode } from "react";
import { Check, X, Minus, AlertTriangle, LoaderCircle } from "lucide-react";
import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { statusLabel, dateTime } from "@/lib/display";
import { isRecord } from "@/lib/domain-contracts";
import type {
  RecurringOperationsStatus,
  OperationalJobName,
  OperationalJobRequest,
  RecurringOperationJob,
} from "@/lib/domain-contracts";

type Run = NonNullable<RecurringOperationsStatus["recent_runs"]>[number];
type Pipeline = Run["pipeline"] | "GUIDANCE";
const labels: Record<Pipeline, string> = {
  MARKET_DATA: "Stock prices",
  FX: "Exchange rates",
  CORPORATE_ACTIONS: "Corporate actions",
  SEC_FUNDAMENTALS: "SEC financials",
  SEC_FILINGS: "SEC filings",
  GUIDANCE: "Guidance",
  FMP_CONSENSUS: "Consensus",
  SHEETS_DISCOVERY: "Sheet proposals",
  RESEARCH_TRIGGER_SCAN: "Research scan",
  AGENT_WORK_FEED: "Agent delivery",
  DECISION_RECOMPUTE: "Decisions",
};
const actions: Partial<Record<Pipeline, OperationalJobName>> = {
  MARKET_DATA: "MARKET_DATA",
  FX: "FX",
  SEC_FUNDAMENTALS: "SEC_FUNDAMENTALS",
  SEC_FILINGS: "SEC_FILINGS",
  SHEETS_DISCOVERY: "SHEETS_DISCOVERY",
  RESEARCH_TRIGGER_SCAN: "RESEARCH_REFRESH",
  DECISION_RECOMPUTE: "DECISION_RECOMPUTE",
};
const tones = [
  {
    icon: Minus,
    color: "text-muted-foreground",
    bg: "bg-muted/40",
    label: "Other",
  },
  {
    icon: Check,
    color: "text-positive",
    bg: "bg-positive/5",
    label: "Success",
  },
  {
    icon: LoaderCircle,
    color: "text-primary",
    bg: "bg-primary/5",
    label: "Running",
  },
  {
    icon: AlertTriangle,
    color: "text-warning",
    bg: "bg-warning/10",
    label: "Partial",
  },
  {
    icon: X,
    color: "text-negative",
    bg: "bg-negative/5",
    label: "Failed / blocked",
  },
];
export function severity(status: string) {
  if (["FAILED", "BLOCKED"].includes(status)) return 4;
  if (["PARTIAL", "STALE", "OVERDUE"].includes(status)) return 3;
  if (["RUNNING", "REFRESHING"].includes(status)) return 2;
  return ["SUCCEEDED", "COMPLETE"].includes(status) ? 1 : 0;
}
export function filingResult(job: RecurringOperationJob) {
  if (
    job.job_name !== "SEC_FILINGS" ||
    !["SUCCEEDED", "PARTIAL"].includes(job.status)
  )
    return;
  const report = job.result.report;
  if (!isRecord(report) || !Array.isArray(report.domains)) return;
  const receipt = report.domains.find(
    (d) => d?.domain === "SOURCE_DOCUMENTS" && d.provider_id === "sec_edgar",
  );
  const result = receipt?.report?.provider_result;
  if (
    !result ||
    result.status !== "IMPORTED" ||
    receipt.idempotent_reuse !== false
  )
    return;
  const { documents_imported: added, documents_reused: reused } = result;
  if (
    ![added, reused].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    added + reused === 0
  )
    return;
  return job.status === "SUCCEEDED" && receipt.status === "COMPLETE" && !added
    ? "Checked · No new filings"
    : `${added} new · ${reused} existing`;
}
export function scheduleState(job: RecurringOperationJob, at: number) {
  if (
    job.status === "SUCCEEDED" &&
    job.next_attempt_at &&
    at > Date.parse(job.next_attempt_at)
  )
    return "OVERDUE";
  return job.status;
}
const dayMs = 86400000;
export function timelineDays(at: number) {
  return Array.from({ length: 7 }, (_, i) =>
    new Date(at - (6 - i) * dayMs).toISOString().slice(0, 10),
  );
}
export function pipelineRows(data: RecurringOperationsStatus) {
  const at = Date.parse(data.observed_at ?? "");
  return (Object.keys(labels) as Pipeline[]).map((id) => {
    const job = data.jobs.find((j) => j.job_name === id);
    const market = data.market_data.runs?.find((r) => r.domain === id);
    const state = job
      ? scheduleState(job, at)
      : market?.status === "COMPLETE" &&
          data.market_data.state === "STALE" &&
          id !== "CORPORATE_ACTIONS"
        ? "STALE"
        : (market?.status ?? "NO_DATA");
    const runs = (data.recent_runs ?? []).filter((r) => r.pipeline === id);
    return {
      id,
      state,
      runs,
      when: job?.last_attempt_at ?? market?.last_attempt_at,
      result: job && filingResult(job),
      reason:
        job?.failure_message ??
        job?.failure_code ??
        market?.failure_message ??
        market?.failure_code,
      next: job?.next_attempt_at ?? market?.retry_eligible_at,
    };
  });
}

export function agentSupport(name: string) {
  return ["SHEETS_DISCOVERY", "WORKBOOK_SYNC", "AGENT_WORK_FEED"].includes(
    name,
  );
}

function schedule(
  id: Pipeline,
  job: RecurringOperationJob | undefined,
  data: RecurringOperationsStatus,
) {
  const seconds = job?.cadence_seconds;
  const cadence = seconds
    ? seconds % 3600 === 0
      ? seconds / 3600 + " h"
      : seconds / 60 + " min"
    : null;
  if (id === "GUIDANCE") return "Manual · Issuer outlook";
  if (id === "MARKET_DATA" || id === "FX") return "Render · Mon–Fri 22:40 UTC";
  if (id === "CORPORATE_ACTIONS") return "With market data";
  if (id === "SEC_FILINGS" || id === "SEC_FUNDAMENTALS")
    return "GitHub · Mon–Fri 20:45 ET";
  if (id === "FMP_CONSENSUS" && !data.fmp_consensus_ingestion_enabled)
    return "Opt-in · Off";
  if (id === "SHEETS_DISCOVERY" && !data.google_sheets_poll_seconds)
    return "Manual only";
  return cadence ? "Every " + cadence : "Unavailable";
}

export function PipelineTimeline({
  data,
  requests = [],
  support = false,
  onHoldings,
  action,
}: {
  data: RecurringOperationsStatus;
  requests?: OperationalJobRequest[];
  support?: boolean;
  onHoldings?: () => void;
  action: (name: OperationalJobName, label: string, busy: boolean) => ReactNode;
}) {
  const [selected, select] = useState<{ id: Pipeline; date?: string }>();
  const at = Date.parse(data.observed_at ?? "");
  const days = Number.isFinite(at) ? timelineDays(at) : [];
  const rows = pipelineRows(data)
    .filter((r) => agentSupport(r.id) === support)
    .map((row) => {
      const manual = requests
        .filter(
          (r) =>
            r.scope_kind === "ACTIVE_UNIVERSE" &&
            r.job_name === actions[row.id] &&
            r.started_at,
        )
        .map((r) => ({
          pipeline: row.id,
          id: r.id,
          started_at: r.started_at!,
          finished_at: r.finished_at,
          status: r.status,
          failure_code: r.error_code,
          failure_message: r.error_message,
          manual: true,
        }));
      return {
        ...row,
        job: data.jobs.find((j) => j.job_name === row.id),
        runs: [...row.runs, ...manual].sort(
          (a, b) => Date.parse(b.started_at) - Date.parse(a.started_at),
        ),
      };
    });
  const current = rows.find((r) => r.id === selected?.id);
  const selectedRuns = current?.runs.filter(
    (run) =>
      !selected?.date ||
      new Date(run.started_at).toISOString().startsWith(selected.date),
  );
  const title = support ? "Workbook and agent delivery" : "Pipeline activity";
  return (
    <section aria-label={title} className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
          {tones.slice(1).map(({ icon: Icon, label, color }) => (
            <span key={label} className="flex items-center gap-1">
              <Icon size={14} className={color} />
              {label}
            </span>
          ))}
        </div>
      </div>
      {!days.length && (
        <p role="status" className="px-4 pb-3 text-xs text-muted-foreground">
          History unavailable · latest states only
        </p>
      )}
      <ResponsiveDataTable
        caption={title}
        rows={rows}
        getRowKey={(row) => row.id}
        className="[&_table]:min-w-[48rem] [&_td]:px-2 [&_th]:px-2 [&_td]:py-2"
        columns={[
          {
            id: "job",
            header: "Pipeline",
            className: "w-[22%]",
            render: ({ id, state, result }) => {
              if (id === "GUIDANCE")
                return (
                  <div className="px-2 py-1 font-medium">
                    {labels[id]}
                    <p className="text-xs font-normal text-muted-foreground">
                      Reviewed imports
                    </p>
                  </div>
                );
              const tone = tones[severity(state)];
              return (
                <button
                  type="button"
                  className={
                    "block w-full rounded-md px-2 py-1 text-left hover:underline " +
                    tone.bg
                  }
                  onClick={() => select({ id })}
                >
                  <span className="block font-medium">{labels[id]}</span>
                  <span className={"block text-xs " + tone.color}>
                    {result ?? statusLabel(state)}
                  </span>
                </button>
              );
            },
          },
          {
            id: "schedule",
            header: "Schedule",
            className: "w-[21%]",
            render: ({ id, job }) => (
              <div className="text-xs">
                {schedule(id, job, data)}
                {job && !id.startsWith("SEC_") && (
                  <p className="text-muted-foreground">
                    {!data.enabled
                      ? "Worker off"
                      : job.next_attempt_at
                        ? "Next · " + dateTime(job.next_attempt_at)
                        : "No next run"}
                  </p>
                )}
              </div>
            ),
          },
          {
            id: "when",
            header: "Last attempt",
            className: "w-[16%] text-xs",
            render: (row) => (row.when ? dateTime(row.when) : "—"),
          },
          {
            id: "activity",
            header: "Last 7 days · UTC",
            mobileClassName: "col-span-2",
            render: ({ id, runs }) =>
              id === "GUIDANCE" ? (
                <span className="text-xs text-muted-foreground">
                  No scheduled collector
                </span>
              ) : days.length ? (
                <div className="grid grid-cols-7 items-center text-center">
                  {days.map((day) => (
                    <time
                      key={day}
                      dateTime={day}
                      title={day}
                      className="text-[11px] text-muted-foreground"
                    >
                      {day.slice(8)}
                    </time>
                  ))}
                  {days.map((date) => {
                    const events = runs.filter((r) =>
                      new Date(r.started_at).toISOString().startsWith(date),
                    );
                    if (!events.length)
                      return (
                        <span
                          key={date}
                          aria-hidden="true"
                          className="mx-auto my-4 size-1 rounded-full bg-muted-foreground/25"
                        />
                      );
                    const worst =
                      tones[Math.max(...events.map((e) => severity(e.status)))];
                    const title =
                      labels[id] +
                      " · " +
                      date +
                      " UTC · " +
                      events.map((e) => statusLabel(e.status)).join(", ");
                    return (
                      <button
                        type="button"
                        key={date}
                        title={title}
                        aria-label={title}
                        className={
                          "flex min-h-10 items-center justify-center rounded-md hover:bg-muted " +
                          worst.color
                        }
                        onClick={() => select({ id, date })}
                      >
                        <span className="rounded-full border border-current p-0.5">
                          <worst.icon
                            aria-hidden="true"
                            size={13}
                            strokeWidth={2.5}
                          />
                        </span>
                        {events.length > 1 && (
                          <span className="ml-0.5 text-[10px]">
                            {events.length}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                "—"
              ),
          },
          {
            id: "run",
            header: "Action",
            className: "w-[15%]",
            render: ({ id, state }) => {
              if (id === "GUIDANCE")
                return onHoldings ? (
                  <button
                    type="button"
                    className="text-xs text-primary underline"
                    aria-label="View guidance by holding"
                    onClick={onHoldings}
                  >
                    Holdings →
                  </button>
                ) : (
                  "—"
                );
              if (
                id === "FMP_CONSENSUS" &&
                !data.fmp_consensus_ingestion_enabled
              )
                return (
                  <span className="text-xs text-muted-foreground">
                    Disabled
                  </span>
                );
              const name = actions[id];
              return name ? (
                action(name, labels[id], state === "RUNNING")
              ) : (
                <span className="text-xs text-muted-foreground">Automatic</span>
              );
            },
          },
        ]}
      />
      <p className="text-xs text-muted-foreground">
        Planned schedules · ET is New York time. Select a daily result for
        receipts or a pipeline for diagnostics.
      </p>
      <DetailDrawer
        open={!!current}
        onOpenChange={() => select(undefined)}
        title={current ? labels[current.id] : "Run details"}
        description={
          selected?.date
            ? selected.date + " UTC"
            : "Latest state and recent runs"
        }
      >
        {current && !selected?.date && (
          <div className="mb-4 space-y-1 text-sm">
            <strong>{statusLabel(current.state)}</strong>
            <p>{current.result}</p>
            <p>Last attempt · {dateTime(current.when)}</p>
            {current.next && <p>Next attempt · {dateTime(current.next)}</p>}
            <p>
              Last success ·{" "}
              {dateTime(
                current.job?.last_successful_at ??
                  data.market_data.runs?.find((r) => r.domain === current.id)
                    ?.last_successful_at ??
                  null,
              )}
            </p>
            <p className="break-words">{current.reason}</p>
            {current.job && Object.keys(current.job.result).length > 0 && (
              <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs">
                {JSON.stringify(current.job.result, null, 2)}
              </pre>
            )}
          </div>
        )}
        {selectedRuns?.map((run) => (
          <article key={run.id} className="space-y-2 border-t py-4 text-sm">
            <strong className={tones[severity(run.status)].color}>
              {"manual" in run ? "Request · " : "Run · "}
              {statusLabel(run.status)}
            </strong>
            <p>
              {new Date(run.started_at).toISOString().slice(11, 19)} UTC ·{" "}
              {new Date(run.started_at).toISOString().slice(0, 10)}
            </p>
            {run.finished_at && <p>Finished · {dateTime(run.finished_at)}</p>}
            <p className="break-words">{run.failure_message}</p>
            <p className="break-all text-xs text-muted-foreground">
              {run.failure_code} · {run.id}
            </p>
          </article>
        ))}
      </DetailDrawer>
    </section>
  );
}
