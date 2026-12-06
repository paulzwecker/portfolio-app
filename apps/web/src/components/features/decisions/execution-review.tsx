"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, RefreshCw } from "lucide-react";
import { PendingOrError } from "@/components/app/empty-state";
import { PageSection } from "@/components/app/page-section";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import { dateTime, formatPercent, marketDate } from "@/lib/display";
import {
  executionReviewPaceLabel,
  isExecutionReview,
  type ExecutionReview,
  type ExecutionReviewRow,
} from "@/lib/execution-review";
import {
  PortfolioTable,
  usePortfolioTable,
  type TableColumn,
} from "@/components/features/portfolio/portfolio-table";
import { ExecutionChallengeDrawer } from "./execution-challenge-drawer";

const executionHash = "#decision-execution";
const executionRunParam = "executionRun";
const executionCompanyParam = "executionCompany";
const executionChallengeParam = "executionChallenge";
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

function executionHref(
  portfolioId: string,
  runId?: string,
  companyId?: string,
) {
  const query = new URLSearchParams({ portfolio: portfolioId });
  if (runId) query.set(executionRunParam, runId);
  if (companyId) query.set(executionCompanyParam, companyId);
  return `/portfolio?${query}${executionHash}`;
}

function selectReview(runId: string | null) {
  const url = new URL(window.location.href);
  url.searchParams.delete(executionRunParam);
  url.searchParams.delete(executionCompanyParam);
  url.searchParams.delete(executionChallengeParam);
  if (runId) url.searchParams.set(executionRunParam, runId);
  window.history.replaceState(null, "", url);
}

function rowStatus(row: ExecutionReviewRow) {
  if (row.recommendation)
    return executionReviewPaceLabel(row.recommendation.pace);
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

const urgencyDisplay = {
  HIGH: { label: "High urgency", order: "3" },
  STANDARD: { label: "Standard", order: "2" },
  WATCH: { label: "Watch", order: "1" },
  REVIEW: { label: "Needs review", order: "0" },
};

function urgencyLabel(row: ExecutionReviewRow) {
  return urgencyDisplay[row.urgency ?? "REVIEW"].label;
}

function urgencyOrder(row: ExecutionReviewRow) {
  return urgencyDisplay[row.urgency ?? "REVIEW"].order;
}

function PriorityStatus({ row }: { row: ExecutionReviewRow }) {
  return (
    <StatusIndicator
      tone={
        row.urgency === "HIGH"
          ? "warning"
          : row.urgency === "STANDARD"
            ? "info"
            : "neutral"
      }
      label={urgencyLabel(row)}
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
          href={executionHref(portfolioId)}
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
                href={executionHref(
                  portfolioId,
                  data?.current?.id,
                  row.company_id,
                )}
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

const executionColumns: TableColumn<ExecutionReviewRow>[] = [
  {
    id: "company",
    label: "Company",
    kind: "text",
    read: (row) => row.company_name,
  },
  {
    id: "recommendation",
    label: "Recommendation",
    kind: "category",
    align: "left",
    read: rowStatus,
  },
  {
    id: "urgency",
    label: "Urgency",
    kind: "category",
    align: "left",
    read: urgencyLabel,
    sortValue: urgencyOrder,
  },
  {
    id: "current",
    label: "Current weight",
    title: "Current and target weights with the gap to target",
    kind: "number",
    align: "left",
    unit: "%",
    read: (row) => row.current_weight,
    group: "allocation",
  },
  {
    id: "target",
    label: "Target weight",
    kind: "number",
    unit: "%",
    read: (row) => row.target_weight,
    group: "allocation",
  },
  {
    id: "gap",
    label: "Gap to target",
    kind: "number",
    unit: "pp",
    read: (row) => row.gap,
    group: "allocation",
  },
  {
    id: "calculator",
    label: "Calculator pace",
    kind: "category",
    align: "left",
    read: (row) =>
      row.baseline_pace ? executionReviewPaceLabel(row.baseline_pace) : null,
  },
];

const defaultColumns = ["company", "recommendation", "urgency", "current"];

function WeightComparison({
  row,
  scale,
}: {
  row: ExecutionReviewRow;
  scale: number;
}) {
  return (
    <span className="block min-w-56 max-w-72 space-y-1.5 tabular-nums">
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

function ExecutionCell({
  column,
  row,
  scale,
}: {
  column: TableColumn<ExecutionReviewRow>;
  row: ExecutionReviewRow;
  scale: number;
}) {
  switch (column.id) {
    case "recommendation":
      return <span>{rowStatus(row)}</span>;
    case "urgency":
      return <PriorityStatus row={row} />;
    case "current":
      return <WeightComparison row={row} scale={scale} />;
    case "gap":
      return gapLabel(row.gap);
    case "target":
      return row.target_weight === null
        ? "No target"
        : weight(row.target_weight);
    default:
      return column.read(row) ?? "Unavailable";
  }
}

function ExecutionTableRow({
  row,
  columns,
  scale,
  onInspect,
}: {
  row: ExecutionReviewRow;
  columns: TableColumn<ExecutionReviewRow>[];
  scale: number;
  onInspect?: (button: HTMLButtonElement) => void;
}) {
  const showsWeights = columns.some(({ id }) => id === "current");
  return (
    <tr className="hover:bg-muted/20">
      <th
        scope="row"
        className="sticky left-0 z-[1] w-32 min-w-32 border-b bg-card px-2.5 py-2 text-left @min-[42rem]/portfolio-table:w-52 @min-[42rem]/portfolio-table:px-3"
      >
        <span className="block break-words text-sm leading-tight font-semibold">
          {row.company_name}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center justify-between gap-x-1.5 text-xs font-normal text-muted-foreground">
          <span>{row.ticker}</span>
          {onInspect && (
            <Button
              id={`execution-reason-${row.company_id}`}
              type="button"
              size="sm"
              variant="link"
              aria-label={`Why ${row.company_name}?`}
              className="h-8 px-1 text-xs"
              onClick={(event) => onInspect(event.currentTarget)}
            >
              Why?
            </Button>
          )}
        </span>
      </th>
      {columns.slice(1).map((column) => (
        <td
          key={column.id}
          className={
            column.align === "left"
              ? "border-b px-2.5 py-2 text-left text-sm @min-[42rem]/portfolio-table:px-3"
              : "border-b px-2.5 py-2 text-right text-sm whitespace-nowrap tabular-nums @min-[42rem]/portfolio-table:px-3"
          }
        >
          <ExecutionCell column={column} row={row} scale={scale} />
          {showsWeights && column.id === "recommendation" && (
            <span
              aria-hidden="true"
              className="mt-1 flex max-w-36 flex-wrap gap-x-1 text-xs leading-tight text-muted-foreground tabular-nums @min-[42rem]/portfolio-table:hidden"
            >
              <span>
                {row.current_weight === null
                  ? "Current weight unavailable"
                  : `${weight(row.current_weight)} now`}
              </span>
              <span>
                {row.target_weight === null
                  ? "No target"
                  : `→ ${weight(row.target_weight)} target`}
              </span>
            </span>
          )}
        </td>
      ))}
    </tr>
  );
}

type CompleteRun = NonNullable<ExecutionReview["current"]>;
type Reasoning = {
  row: ExecutionReviewRow;
  run: CompleteRun;
  marketSession: string;
  trigger?: HTMLButtonElement;
  challengeId?: string;
};

function linkedReasoning(
  review: ExecutionReview | undefined,
  companyId: string | null,
  challengeId: string | null,
): Reasoning | null {
  if (!companyId || review?.current?.status !== "COMPLETE" || !review.result)
    return null;
  const row = review.result.rows.find((row) => row.company_id === companyId);
  if (!row) return null;
  return {
    row,
    run: review.current,
    marketSession: review.result.market_session,
    challengeId: challengeId ?? undefined,
  };
}

function ExecutionTable({
  controls,
  review,
  onInspect,
}: {
  controls: ReturnType<typeof usePortfolioTable>;
  review: ExecutionReview;
  onInspect: (next: Reasoning) => void;
}) {
  const result = review.result;
  const run = review.current;
  if (!result || !result.rows.length) return null;
  const rows = result.rows;
  const priorities = result.priority_company_ids ?? [];
  const byCompany = new Map(rows.map((row) => [row.company_id, row]));
  const ordered = [
    ...priorities.flatMap((id) => {
      const row = byCompany.get(id);
      return row ? [row] : [];
    }),
    ...rows.filter((row) => !priorities.includes(row.company_id)),
  ];
  const scale = Math.max(
    0.01,
    ...rows.flatMap((row) => [
      Number(row.current_weight),
      Number(row.target_weight),
    ]),
  );
  return (
    <PortfolioTable
      controls={controls}
      columns={executionColumns}
      rows={ordered}
      pinned="company"
      groups={[
        ["Execution", undefined],
        ["Weights", "allocation"],
      ]}
      searchLabel="Find a company or ticker"
      searchValues={(row) => [row.company_name, row.ticker]}
      tableLabel="Execution recommendations"
      paginationLabel="execution recommendations"
      empty="No equity recommendations in this review."
      noMatches="No matching execution recommendations."
      renderRow={(row, columns) => (
        <ExecutionTableRow
          key={row.company_id}
          row={row}
          columns={columns}
          scale={scale}
          onInspect={
            run?.status === "COMPLETE"
              ? (trigger) =>
                  onInspect({
                    row,
                    run,
                    trigger,
                    marketSession: result.market_session,
                  })
              : undefined
          }
        />
      )}
    />
  );
}

export function ExecutionReviewSection({
  portfolioId,
}: {
  portfolioId: string;
}) {
  const path = reviewPath(portfolioId);
  const search = useSearchParams();
  const selectedRun = search.get(executionRunParam);
  const linkedCompany = search.get(executionCompanyParam);
  const linkedChallenge = search.get(executionChallengeParam);
  const { data, error, retry } = useResearch(
    selectedRun
      ? `${path}?${new URLSearchParams({ run_id: selectedRun })}`
      : path,
    isExecutionReview,
    selectedRun ? 0 : 12_000,
  );
  const controls = usePortfolioTable(
    `portfolio:execution-columns:${portfolioId}`,
    defaultColumns,
    "urgency",
  );
  const [opened, setOpened] = useState<Reasoning | null>(null);
  const [sending, setSending] = useState(false);
  const [writeError, setWriteError] = useState("");
  const content = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<Pick<Reasoning, "row" | "trigger"> | null>(null);
  const busy = sending || data?.state === "QUEUED" || data?.state === "RUNNING";
  const result = data?.result;
  const reasoning =
    opened ?? linkedReasoning(data, linkedCompany, linkedChallenge);
  const drawerOpen = reasoning !== null;
  const message = data ? stateMessage(data) : null;

  useEffect(() => {
    if (drawerOpen || !restoreFocus.current) return;
    const { row, trigger } = restoreFocus.current;
    restoreFocus.current = null;
    (trigger?.isConnected
      ? trigger
      : (document.getElementById(`execution-reason-${row.company_id}`) ??
        content.current)
    )?.focus();
  }, [drawerOpen]);

  function closeReasoning(showLatest = false) {
    if (!reasoning) return;
    restoreFocus.current = reasoning;
    setOpened(null);
    if (showLatest || linkedCompany)
      selectReview(showLatest ? null : selectedRun);
  }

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
      selectReview(null);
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
      id={executionHash.slice(1)}
      title="Execution Pace"
      description="Timing recommendations for held equities, based on the verified close and your accepted targets."
      actions={
        <>
          {selectedRun && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => selectReview(null)}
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
      <div
        ref={content}
        tabIndex={-1}
        className="min-w-0 space-y-3 focus-visible:outline-ring"
      >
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
                {message && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {message}
                  </p>
                )}
              </div>
              {data.current?.completed_at && (
                <span className="text-xs text-muted-foreground">
                  Reviewed {dateTime(data.current.completed_at)}
                </span>
              )}
            </div>
            {linkedCompany && !reasoning && (
              <p role="status" className="text-sm text-muted-foreground">
                This company is unavailable in the selected execution review.
              </p>
            )}
            <ExecutionTable
              controls={controls}
              review={data}
              onInspect={setOpened}
            />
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
                            onClick={() => selectReview(run.id)}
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
      {reasoning && (
        <ExecutionChallengeDrawer
          key={`${reasoning.run.id}:${reasoning.row.company_id}:${reasoning.challengeId ?? ""}`}
          portfolioId={portfolioId}
          row={reasoning.row}
          run={reasoning.run}
          marketSession={reasoning.marketSession}
          challengeId={reasoning.challengeId}
          onClose={() => closeReasoning()}
          onViewLatest={() => closeReasoning(true)}
        />
      )}
    </PageSection>
  );
}
