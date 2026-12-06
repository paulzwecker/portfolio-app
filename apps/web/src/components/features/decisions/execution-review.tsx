"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, RefreshCw } from "lucide-react";
import { PendingOrError } from "@/components/app/empty-state";
import { PageSection } from "@/components/app/page-section";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import {
  dateTime,
  formatPercent,
  marketDate,
  statusLabel,
} from "@/lib/display";
import {
  isExecutionReview,
  type ExecutionReview,
  type ExecutionReviewRow,
} from "@/lib/execution-review";

const executionHref = "/portfolio#decision-execution";
const paceLabels: Record<string, string> = {
  SMALL_LADDER: "Small staged additions",
  LADDER: "Add in stages",
  SLOW_LIMIT: "Add slowly at a limit",
  WAIT_LIMIT: "Wait for a limit",
  NORMAL_BUILD: "Build at normal pace",
};

function paceLabel(pace: string) {
  return paceLabels[pace] ?? statusLabel(pace);
}

function weight(value: string | null) {
  return formatPercent(value, 2, "Unavailable");
}

function gapLabel(gap: string | null) {
  if (gap === null) return "Gap unavailable";
  const points = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 2,
    signDisplay: "exceptZero",
  }).format(Number(gap) * 100);
  return `${points} pp`;
}

function reviewPath(portfolioId: string) {
  return `portfolios/${portfolioId}/agents/execution-review`;
}

function rowStatus(row: ExecutionReviewRow) {
  if (row.recommendation) return paceLabel(row.recommendation.pace);
  if (row.target_weight === null) return "Needs target";
  return row.baseline_pace ? "Awaiting agent review" : "Needs review";
}

function stateMessage(review: ExecutionReview) {
  switch (review.state) {
    case "NOT_RUN":
      return review.enabled
        ? "Run the first review to evaluate your held equities."
        : "The execution reviewer is awaiting setup.";
    case "QUEUED":
      return "Review queued. The worker will check the current inputs.";
    case "RUNNING":
      return "Checking the close and reviewing eligible holdings.";
    case "OUTDATED":
      return "Inputs changed. The previous review is shown for reference.";
    case "HISTORICAL":
      return "You’re viewing a saved review.";
    case "FAILED":
      return "The current review could not be completed. You can try again.";
    case "CURRENT":
      return review.result?.blocker ?? null;
  }
}

function PriorityStatus({ row }: { row: ExecutionReviewRow }) {
  if (!row.urgency) return null;
  return (
    <StatusIndicator
      tone={
        row.urgency === "HIGH"
          ? "warning"
          : row.urgency === "STANDARD"
            ? "info"
            : "neutral"
      }
      label={
        row.urgency === "HIGH"
          ? "High urgency"
          : row.urgency === "STANDARD"
            ? "Standard"
            : "Watch"
      }
      className="shrink-0"
    />
  );
}

export function ExecutionPriorities({ portfolioId }: { portfolioId: string }) {
  const { data, error, retry } = useResearch(
    reviewPath(portfolioId),
    isExecutionReview,
    60_000,
  );
  const result = data?.state === "CURRENT" ? data.result : null;
  const rows =
    result?.priority_company_ids?.flatMap((id) =>
      result.rows.filter((row) => row.company_id === id),
    ) ?? [];

  return (
    <section
      className="min-w-0 overflow-hidden rounded-xl border bg-card"
      aria-labelledby="execution-priorities"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
        <div>
          <h2 id="execution-priorities" className="font-semibold">
            Execution priorities
          </h2>
          {result && (
            <p className="mt-1 text-xs text-muted-foreground">
              Close {marketDate(result.market_session)}
            </p>
          )}
        </div>
        <Link
          href={executionHref}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-primary hover:underline focus-visible:outline-ring"
        >
          View execution <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </header>
      {rows.length ? (
        <ol className="divide-y border-t">
          {rows.map((row) => (
            <li key={row.company_id}>
              <Link
                href={`/portfolio?executionCompany=${row.company_id}#decision-execution`}
                className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-accent/50 focus-visible:outline-ring sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] sm:px-5"
              >
                <span className="min-w-0 break-words text-sm font-medium">
                  {row.ticker}
                  <span className="ml-2 hidden font-normal text-muted-foreground sm:inline">
                    {row.company_name}
                  </span>
                </span>
                <span className="col-start-1 row-start-2 text-xs text-muted-foreground sm:col-start-2 sm:row-start-1 sm:text-sm">
                  {rowStatus(row)}
                </span>
                <span className="col-start-2 row-span-2 row-start-1 flex flex-col items-end gap-1 sm:col-start-3 sm:row-span-1 sm:flex-row sm:items-center sm:gap-4">
                  <PriorityStatus row={row} />
                  <span className="min-w-16 text-right text-xs tabular-nums text-muted-foreground">
                    {gapLabel(row.gap)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <div className="border-t px-4 py-3 text-sm text-muted-foreground sm:px-5">
          {!data ? (
            error ? (
              <PendingOrError
                error="Execution priorities are unavailable."
                retry={retry}
              />
            ) : (
              "Loading execution priorities…"
            )
          ) : (
            (stateMessage(data) ??
            "No actionable equity recommendations for this close.")
          )}
        </div>
      )}
    </section>
  );
}

type Filter = "all" | "actionable" | "watch" | "review";
function matches(row: ExecutionReviewRow, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "review") return !row.recommendation;
  if (filter === "watch") return row.urgency === "WATCH";
  return row.urgency === "HIGH" || row.urgency === "STANDARD";
}

function WeightComparison({
  row,
  scale,
}: {
  row: ExecutionReviewRow;
  scale: number;
}) {
  return (
    <span className="space-y-1.5 tabular-nums">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
        <span>
          <span className="text-muted-foreground">Current </span>
          {weight(row.current_weight)}
        </span>
        <span>
          <span className="text-muted-foreground">Target </span>
          {row.target_weight === null ? "—" : weight(row.target_weight)}
        </span>
        <span className="text-muted-foreground">{gapLabel(row.gap)}</span>
      </span>
      <span className="block space-y-0.5" aria-hidden="true">
        {[row.current_weight, row.target_weight].map((value, index) => (
          <span
            key={index}
            className="block h-1 w-full max-w-48 rounded-full bg-muted"
          >
            {value !== null && (
              <span
                className={
                  index === 0
                    ? "block h-1 rounded-full bg-primary"
                    : "block h-1 rounded-full bg-info/75"
                }
                style={{
                  width: `${Math.max(0, Math.min(100, (Number(value) / scale) * 100))}%`,
                }}
              />
            )}
          </span>
        ))}
      </span>
    </span>
  );
}

function RecommendationDetails({ row }: { row: ExecutionReviewRow }) {
  const inputs = row.inputs;
  const review = row.recommendation;
  const cited = review
    ? (row.evidence ?? []).filter((evidence) =>
        review.evidence_keys.includes(evidence.key),
      )
    : [];
  return (
    <div className="min-w-0 space-y-4 border-t bg-background/35 p-3.5 text-sm sm:p-4">
      {review && (
        <div className="space-y-2">
          <p className="break-words">{review.rationale}</p>
          <p className="break-words">
            <span className="font-medium">Review again when </span>
            {review.next_check}
          </p>
        </div>
      )}
      <p className="break-words text-muted-foreground">
        {row.baseline_pace && (
          <span className="font-medium text-foreground">
            Calculator · {paceLabel(row.baseline_pace)}.{" "}
          </span>
        )}
        {row.baseline_reason}
      </p>
      {inputs && (
        <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          {(
            [
              ["Expected IRR", weight(inputs.expected_irr)],
              ["Model hurdle", weight(inputs.hurdle)],
              ["Modeled upside", weight(inputs.weighted_upside)],
              [
                "Estimate trend",
                inputs.estimate_momentum_direction
                  ? statusLabel(inputs.estimate_momentum_direction)
                  : "Unavailable",
              ],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {cited.length > 0 && (
        <ul className="grid gap-2 border-t pt-3 text-xs sm:grid-cols-2">
          {cited.map((evidence) => (
            <li key={evidence.key} className="min-w-0 break-words">
              <span className="font-medium">{evidence.label}</span>
              {evidence.recorded_at && (
                <span className="ml-2 text-muted-foreground">
                  {marketDate(evidence.recorded_at)}
                </span>
              )}
              <p className="mt-0.5 text-muted-foreground">{evidence.detail}</p>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={`/company/${row.company_id}`}
        className="inline-flex min-h-8 items-center gap-1.5 rounded text-xs font-medium text-primary hover:underline focus-visible:outline-ring"
      >
        Open company <ArrowRight className="size-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

export function ExecutionReviewSection({
  portfolioId,
}: {
  portfolioId: string;
}) {
  const path = reviewPath(portfolioId);
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const { data, error, retry } = useResearch(
    selectedRun ? `${path}?run_id=${selectedRun}` : path,
    isExecutionReview,
    selectedRun ? 0 : 12_000,
  );
  const [filter, setFilter] = useState<Filter>("all");
  const [sending, setSending] = useState(false);
  const [writeError, setWriteError] = useState("");
  const [focusedCompany] = useState(() =>
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("executionCompany"),
  );
  const busy = sending || data?.state === "QUEUED" || data?.state === "RUNNING";
  const result = data?.result;
  const rows = result?.rows ?? [];
  const scale = Math.max(
    0.01,
    ...rows.flatMap((row) => [
      Number(row.current_weight),
      Number(row.target_weight),
    ]),
  );
  const priority = result?.priority_company_ids ?? [];
  const listed = [
    ...priority.flatMap((id) => rows.filter((row) => row.company_id === id)),
    ...rows.filter((row) => !priority.includes(row.company_id)),
  ].filter((row) => matches(row, filter));

  async function runReview() {
    if (busy) return;
    setSending(true);
    setWriteError("");
    try {
      const response = await fetch(`/api/research/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok || !isExecutionReview(await response.json())) {
        throw new Error("Review request could not be verified");
      }
      setSelectedRun(null);
      retry();
    } catch {
      setWriteError(
        "The review could not be requested. Check reviewer access and try again.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <PageSection
      id="decision-execution"
      title="Execution Pace"
      description="Timing recommendations for held equities, based on the verified close and your accepted targets."
      actions={
        <>
          {selectedRun && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSelectedRun(null)}
            >
              Latest review
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={runReview}
            disabled={!data?.enabled || busy}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            {busy ? "Review in progress" : "Review now"}
          </Button>
        </>
      }
    >
      <div className="min-w-0 space-y-3">
        {writeError && (
          <p role="alert" className="text-sm text-negative">
            {writeError}
          </p>
        )}
        {!data ? (
          <PendingOrError error={error} retry={retry} />
        ) : (
          <>
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3.5 py-3 text-sm"
              role="status"
            >
              <div>
                <p className="font-medium">
                  {result
                    ? `${data.state === "CURRENT" ? "Close" : "Reviewed close"} ${marketDate(result.market_session)}`
                    : `Expected close ${marketDate(data.expected_session)}`}
                </p>
                {stateMessage(data) && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {stateMessage(data)}
                  </p>
                )}
              </div>
              {data.current?.completed_at && (
                <span className="text-xs text-muted-foreground">
                  Reviewed {dateTime(data.current.completed_at)}
                </span>
              )}
            </div>
            {rows.length > 0 && (
              <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
                <div
                  className="flex flex-wrap gap-1 border-b p-2"
                  aria-label="Filter execution recommendations"
                >
                  {(
                    [
                      ["all", "All"],
                      ["actionable", "Actionable"],
                      ["watch", "Watch"],
                      ["review", "Needs review"],
                    ] as const
                  ).map(([value, label]) => (
                    <Button
                      type="button"
                      size="sm"
                      variant={filter === value ? "secondary" : "ghost"}
                      key={value}
                      aria-pressed={filter === value}
                      onClick={() => setFilter(value)}
                    >
                      {label}{" "}
                      <span className="tabular-nums text-muted-foreground">
                        {rows.filter((row) => matches(row, value)).length}
                      </span>
                    </Button>
                  ))}
                </div>
                <div
                  aria-hidden="true"
                  className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)_8.75rem] gap-3 border-b px-4 py-2.5 text-xs font-medium text-muted-foreground lg:grid"
                >
                  <span>Company</span>
                  <span>Current and target weights</span>
                  <span>Recommendation</span>
                  <span>Urgency</span>
                </div>
                <div className="divide-y">
                  {listed.map((row) => (
                    <details
                      key={row.company_id}
                      className="group min-w-0"
                      open={focusedCompany === row.company_id || undefined}
                    >
                      <summary className="grid min-h-16 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3.5 py-3 hover:bg-accent/35 focus-visible:outline-ring [&::-webkit-details-marker]:hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)_8.75rem] lg:px-4">
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-medium">
                            {row.company_name}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {row.ticker}
                          </span>
                        </span>
                        <span className="col-start-1 row-start-2 lg:col-start-2 lg:row-start-1">
                          <WeightComparison row={row} scale={scale} />
                        </span>
                        <span className="col-start-2 row-start-1 text-right text-xs font-medium lg:col-start-3 lg:text-left lg:text-sm">
                          {rowStatus(row)}
                        </span>
                        <span className="col-start-2 row-start-2 flex min-w-0 items-center justify-end gap-2 lg:col-start-4 lg:row-start-1 lg:justify-between">
                          <PriorityStatus row={row} />
                          <ChevronDown
                            className="ml-auto size-4 shrink-0 text-muted-foreground group-open:rotate-180"
                            aria-hidden="true"
                          />
                        </span>
                      </summary>
                      <RecommendationDetails row={row} />
                    </details>
                  ))}
                  {listed.length === 0 && (
                    <p className="p-4 text-sm text-muted-foreground">
                      No companies in this view.
                    </p>
                  )}
                </div>
              </div>
            )}
            {data.history.length > 0 && (
              <details className="rounded-lg border bg-card p-3.5 text-sm">
                <summary className="cursor-pointer rounded font-medium focus-visible:outline-ring">
                  Review history
                </summary>
                <ul className="mt-2 divide-y text-xs">
                  {data.history.map((run) => (
                    <li
                      key={run.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <span>
                        {dateTime(run.requested_at)} ·{" "}
                        {run.trigger === "MANUAL"
                          ? "Requested"
                          : "Input update"}
                      </span>
                      <span className="flex items-center gap-2">
                        <StatusIndicator status={run.status} />
                        {run.status === "COMPLETE" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-pressed={selectedRun === run.id}
                            onClick={() => setSelectedRun(run.id)}
                          >
                            Open result
                          </Button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </div>
    </PageSection>
  );
}
