"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import { DetailDrawer } from "@/components/app/detail-drawer";
import { agentSupport, PipelineTimeline } from "./pipeline-timeline";
import { RefreshCw } from "lucide-react";
import { JobStatus } from "@/components/app/job-status";
import { Button } from "@/components/ui/button";
import {
  isOperationalJobRequest,
  isOperationalJobRequestList,
  type RecurringOperationsStatus,
  type OperationalJobName,
  type OperationalJobRequest,
} from "@/lib/domain-contracts";
import { dateTime, statusLabel } from "@/lib/display";

const secJobs = ["SEC_FILINGS", "SEC_FUNDAMENTALS"] as const;

export async function requestUniverseRefresh(jobName: OperationalJobName) {
  const response = await fetch("/api/research/operations/job-requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ job_name: jobName, scope_kind: "ACTIVE_UNIVERSE" }),
    signal: AbortSignal.timeout(35000),
  });
  const data: unknown = await response.json();
  if (!response.ok || !isOperationalJobRequest(data)) {
    const detail =
      typeof data === "object" && data !== null && "detail" in data
        ? String(data.detail)
        : "The refresh request could not be queued.";
    throw new Error(detail);
  }
  if (
    data.job_name !== jobName ||
    data.scope_kind !== "ACTIVE_UNIVERSE" ||
    data.company_id !== null
  )
    throw new Error("The refresh receipt did not match the requested scope.");
  return data;
}

/** Two existing durable requests; retain the first receipt if the second fails. */
export async function requestEligibleSecRefresh(
  record: (request: OperationalJobRequest) => void,
) {
  for (const name of secJobs) {
    try {
      record(await requestUniverseRefresh(name));
    } catch (failure) {
      const detail =
        failure instanceof Error ? failure.message : "Request unavailable.";
      throw new Error(
        name === "SEC_FILINGS"
          ? `SEC filings could not be confirmed; fundamentals were not requested. ${detail}`
          : `SEC fundamentals could not be confirmed. The filings receipt remains below. ${detail}`,
      );
    }
  }
}

export function hasCompletedRefresh(
  previousActive: ReadonlySet<string>,
  requests: OperationalJobRequest[],
) {
  return requests.some(
    (request) =>
      previousActive.has(request.id) &&
      !["QUEUED", "RUNNING"].includes(request.status),
  );
}

export function ManualRefreshPanel({
  dashboard,
  onHoldings,
  view = "Pipelines",
  workerEnabled = true,
  manualRunnerEnabled = false,
  workbookSyncEnabled = false,
  workbookSourceConfigured = false,
  workbookCredentialsAvailable = false,
}: {
  dashboard?: RecurringOperationsStatus;
  onHoldings?: () => void;
  view?: string;
  workerEnabled?: boolean;
  manualRunnerEnabled?: boolean;
  workbookSyncEnabled?: boolean;
  workbookSourceConfigured?: boolean;
  workbookCredentialsAvailable?: boolean;
}) {
  const [selected, setSelected] = useState<string>();
  const [requests, setRequests] = useState<OperationalJobRequest[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [queueing, setQueueing] = useState<OperationalJobName | null>(null);
  const [outcomes, setOutcomes] = useState<OperationalJobRequest[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(0);
  const [queueingSec, setQueueingSec] = useState(false);
  const previousActive = useRef(new Set<string>());
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    try {
      const response = await fetch(
        "/api/research/operations/job-requests?limit=30",
        {
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        },
      );
      const data: unknown = await response.json();
      if (sequence !== loadSequence.current) return;
      if (!response.ok || !isOperationalJobRequestList(data))
        throw new Error("Manual job history is unavailable.");
      const completed = hasCompletedRefresh(previousActive.current, data);
      if (completed) {
        setNotice(null);
        setOutcomes(
          data.filter(
            (item) =>
              previousActive.current.has(item.id) &&
              !["QUEUED", "RUNNING"].includes(item.status),
          ),
        );
      }
      previousActive.current = new Set(
        data
          .filter((item) => ["QUEUED", "RUNNING"].includes(item.status))
          .map((item) => item.id),
      );
      setRequests(data);
      setLoadError(null);
      if (completed)
        window.dispatchEvent(new Event("portfolio:data-refreshed"));
    } catch (error) {
      if (sequence !== loadSequence.current) return;
      setLoadError(
        error instanceof Error
          ? error.message
          : "Manual job history is unavailable.",
      );
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (requests.length === 0) return;
    const initial = window.setTimeout(() => setClockNow(Date.now()), 0);
    const interval = window.setInterval(() => setClockNow(Date.now()), 15_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [requests.length]);

  const active = requests.some(
    (request) => request.status === "QUEUED" || request.status === "RUNNING",
  );
  useEffect(() => {
    if (!active) return;
    let inFlight = false;
    const interval = window.setInterval(() => {
      if (inFlight) return;
      inFlight = true;
      void load().finally(() => {
        inFlight = false;
      });
    }, 3000);
    return () => window.clearInterval(interval);
  }, [active, load]);

  const cooldownByJob = useMemo(() => {
    const latest = new Map<OperationalJobName, OperationalJobRequest>();
    for (const request of requests) {
      if (
        request.scope_kind !== "ACTIVE_UNIVERSE" ||
        request.scope_detail.selection_basis === "HELD_CLOSE"
      )
        continue;
      if (!latest.has(request.job_name)) latest.set(request.job_name, request);
    }
    return latest;
  }, [requests]);

  const recordRequest = useCallback((data: OperationalJobRequest) => {
    loadSequence.current += 1;
    setRequests((previous) => [
      data,
      ...previous.filter((item) => item.id !== data.id),
    ]);
    if (["QUEUED", "RUNNING"].includes(data.status))
      previousActive.current.add(data.id);
    else window.dispatchEvent(new Event("portfolio:data-refreshed"));
    setClockNow(Date.now());
  }, []);

  const queueSec = async () => {
    setOutcomes([]);
    setQueueingSec(true);
    setQueueError(null);
    setNotice(null);
    try {
      await requestEligibleSecRefresh(recordRequest);
      setNotice(
        "SEC filings and fundamentals requests are recorded below. Existing requests are reused during their active period or cooldown.",
      );
    } catch (failure) {
      setQueueError(
        failure instanceof Error ? failure.message : "SEC refresh unavailable.",
      );
    } finally {
      setQueueingSec(false);
      void load();
    }
  };

  const queue = async (jobName: OperationalJobName) => {
    setOutcomes([]);
    setQueueing(jobName);
    setQueueError(null);
    setNotice(null);
    try {
      const data = await requestUniverseRefresh(jobName);
      recordRequest(data);
      if (!["QUEUED", "RUNNING"].includes(data.status)) {
        setOutcomes([data]);
        return;
      }
      setNotice(
        data.deduplicated
          ? "A matching request is already queued or within its cooldown; its status is shown below."
          : manualRunnerEnabled && !workerEnabled
            ? "Request queued for an explicitly invoked one-shot operator process."
            : "Refresh request queued for the background operations worker.",
      );
      await load();
    } catch (error) {
      setQueueError(
        error instanceof Error
          ? error.message
          : "The refresh request could not be queued.",
      );
    } finally {
      setQueueing(null);
    }
  };

  const retry = async (request: OperationalJobRequest) => {
    setQueueError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/research/operations/job-requests/${request.id}/retry`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        },
      );
      const data: unknown = await response.json();
      if (!response.ok || !isOperationalJobRequest(data))
        throw new Error("This request is not currently safe to retry.");
      setNotice("A retry was queued. The original attempt remains in history.");
      await load();
    } catch (error) {
      setQueueError(
        error instanceof Error ? error.message : "Retry could not be queued.",
      );
    }
  };

  const support = view === "Agents";
  const messages = (
    <>
      {outcomes
        .filter((r) => agentSupport(r.job_name) === support)
        .map((outcome) => (
          <p
            key={outcome.id}
            className={
              "rounded-md border p-3 text-sm " +
              (outcome.status === "SUCCEEDED"
                ? "text-positive"
                : "text-negative")
            }
            role={outcome.status === "SUCCEEDED" ? "status" : "alert"}
          >
            {statusLabel(outcome.job_name)} · {statusLabel(outcome.status)}{" "}
            {outcome.error_message ?? outcome.error_code}
          </p>
        ))}
      {notice && (
        <p role="status" className="rounded-md border p-3 text-sm">
          {notice}
        </p>
      )}
      {queueError && (
        <p
          role="alert"
          className="rounded-md border border-warning/40 p-3 text-sm"
        >
          {queueError}
        </p>
      )}
      {loadError && (
        <p
          role="status"
          className="rounded-md border border-warning/40 p-3 text-sm"
        >
          {loadError}
        </p>
      )}
    </>
  );

  if (view !== "Pipelines" && view !== "Agents") return null;
  const rows = requests.filter((r) => agentSupport(r.job_name) === support);
  const detail = rows.find((r) => r.id === selected);
  const enabled = workerEnabled || manualRunnerEnabled;
  function action(
    name: OperationalJobName,
    label: string,
    busy: boolean,
    combined = false,
  ) {
    const last = cooldownByJob.get(name);
    const pending =
      queueing === name ||
      busy ||
      last?.status === "RUNNING" ||
      last?.status === "QUEUED";
    const cooling = last && Date.parse(last.cooldown_until) > clockNow;
    const reason = !enabled
      ? "Manual refresh disabled"
      : name === "WORKBOOK_SYNC" &&
          (!workbookSyncEnabled ||
            !workbookSourceConfigured ||
            !workbookCredentialsAvailable)
        ? "Workbook sync unavailable"
        : pending
          ? "In progress"
          : cooling
            ? "Available after " + dateTime(last.cooldown_until)
            : null;
    const title = reason ?? "Refresh " + label + " · Active universe";
    return (
      <Button
        size="sm"
        variant="outline"
        aria-label={combined ? label : reason ? label + " · " + reason : title}
        title={title}
        disabled={!!reason || !!queueing || queueingSec}
        onClick={() => void queue(name)}
      >
        <RefreshCw aria-hidden className={pending ? "animate-spin" : ""} />
        {pending
          ? last?.status === "QUEUED"
            ? "Queued"
            : "Running"
          : cooling
            ? "Wait"
            : combined
              ? label
              : "Run"}
      </Button>
    );
  }
  return (
    <section
      aria-label={support ? "Workbook refresh" : "Manual refresh"}
      id={support ? "workbook-refresh" : "manual-refresh"}
      className="min-w-0 space-y-3"
    >
      {messages}
      {dashboard && (
        <PipelineTimeline
          onHoldings={onHoldings}
          support={support}
          data={dashboard}
          requests={rows}
          action={action}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {support ? (
          action("WORKBOOK_SYNC", "Stage portfolio workbook sync", false, true)
        ) : (
          <>
            {action("MARKET_AND_FX", "Market prices and FX", false, true)}
            <Button
              size="sm"
              variant="outline"
              title="Creates two durable requests. Each domain is limited to 30 issuers. Filings include up to five historical files per attempt."
              disabled={!enabled || !!queueing || queueingSec}
              onClick={() => void queueSec()}
            >
              {queueingSec ? "Queuing…" : "Refresh eligible SEC data"}
            </Button>
            <span title="Prices, FX, SEC filings and facts, proposal inboxes and research triggers">
              {action("REFRESH_ALL", "Refresh All", false, true)}
            </span>
          </>
        )}
        <Button size="sm" variant="ghost" onClick={() => void load()}>
          Refresh job status
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {!enabled
          ? "Manual operations are disabled in this environment."
          : !workerEnabled
            ? "Queued requests require a one-shot operator run."
            : support
              ? "Workbook sync stages a preview for separate approval."
              : "Active universe · Use Holdings for portfolio prices and FX."}
      </p>
      {rows.length > 0 && (
        <section aria-label="Recent requests">
          <h3 className="font-semibold">Recent requests</h3>
          <ResponsiveDataTable
            caption="Recent requests"
            getRowKey={(r) => r.id}
            rows={rows}
            columns={[
              {
                id: "job",
                header: "Request",
                render: (r) => (
                  <button
                    className="text-left font-medium text-primary underline"
                    onClick={() => setSelected(r.id)}
                  >
                    {statusLabel(r.job_name)}
                  </button>
                ),
              },
              {
                id: "scope",
                header: "Scope",
                render: (r) =>
                  r.company_name ??
                  (r.scope_detail.selection_basis === "HELD_CLOSE"
                    ? "Holdings"
                    : statusLabel(r.scope_kind)),
              },
              {
                id: "status",
                header: "Status",
                render: (r) => (
                  <span
                    className={
                      r.status === "SUCCEEDED"
                        ? "text-positive"
                        : r.error_code
                          ? "text-negative"
                          : ""
                    }
                  >
                    {r.status}
                  </span>
                ),
              },
              {
                id: "time",
                header: "Requested",
                render: (r) => dateTime(r.requested_at),
              },
              {
                id: "action",
                header: "Action",
                render: (r) => (
                  <div className="flex flex-wrap gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelected(r.id)}
                    >
                      Receipt
                    </Button>
                    {r.retry_available && enabled && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void retry(r)}
                      >
                        Retry
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </section>
      )}
      {detail && (
        <DetailDrawer
          open
          title="Request receipt"
          onOpenChange={() => setSelected(undefined)}
        >
          <JobStatus
            flat
            job={detail}
            manualRunnerEnabled={manualRunnerEnabled}
          />
        </DetailDrawer>
      )}
    </section>
  );
}
