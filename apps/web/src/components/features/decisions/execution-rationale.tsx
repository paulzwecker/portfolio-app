import { usePortfolioSession } from "../portfolio/portfolio-session";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { ArrowUpRight, CircleAlert, Clock3 } from "lucide-react";
import Link from "next/link";
import { PageSection } from "@/components/app/page-section";
import { StatusIndicator } from "@/components/app/status-indicator";
import {
  ExecutionPaceCompact,
  executionPaceLabel,
} from "@/components/execution-pace";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { date, formatPercent, statusLabel } from "@/lib/display";
import type {
  CompanyPortfolioContext,
  ExecutionPace,
  ExecutionPaceHistoryEntry,
  UniverseExecutionPaceSummary,
} from "@/lib/domain-contracts";

const timingGroups = {
  ACCELERATE: "add",
  BUILD: "add",
  NORMAL_BUILD: "add",
  SMALL_LADDER: "add",
  LADDER: "add",
  PATIENT_TRIM: "trim",
  NORMAL_TRIM: "trim",
  TRIM_FASTER: "trim",
  PATIENT_EXIT: "exit",
  NORMAL_EXIT: "exit",
  HOLD: "wait",
  WAIT_LIMIT: "wait",
  SLOW_LIMIT: "wait",
} satisfies Record<ExecutionPace, string>;

function timingGroup(
  entry: ExecutionPaceHistoryEntry | null,
  snapshotId: string | undefined,
  targetRevisionId: string | undefined,
) {
  if (!entry) return "missing";
  const decision = entry.decision;
  if (
    !snapshotId ||
    !targetRevisionId ||
    decision.holding_snapshot_id !== snapshotId ||
    decision.target_revision_id !== targetRevisionId
  )
    return "earlier";
  if (decision.decision_status === "AVAILABLE" && decision.pace)
    return timingGroups[decision.pace];
  return decision.decision_status === "REVIEW" ? "review" : "unavailable";
}

export function ExecutionRationale({
  portfolioId,
  rows,
  paceRows,
  snapshotId,
  targetRevisionId,
  onSelect,
}: {
  portfolioId: string;
  rows: CompanyPortfolioContext[];
  paceRows: UniverseExecutionPaceSummary[] | undefined;
  snapshotId: string | undefined;
  targetRevisionId: string | undefined;
  onSelect: (companyId: string) => void;
}) {
  const decisions = rows.map((row) => {
    const entry =
      paceRows?.find((item) => item.company.id === row.company.id)?.decision ??
      null;
    return {
      row,
      entry,
      group: timingGroup(entry, snapshotId, targetRevisionId),
    };
  });
  const session = `portfolio:allocation:${portfolioId}:execution`;
  const [filter, setFilter] = usePortfolioSession(session + ":filter", "all");
  const position = usePortfolioSession(session + ":page", {
    scope: "",
    page: 0,
  });
  const groups = decisions.filter(
    ({ group }) => filter === "all" || group === filter,
  );
  const page = useListPage(groups, filter, 4, position);

  return (
    <PageSection
      id="execution-calculator-history"
      title="Calculator history"
      description="Recorded timing decisions for your portfolio. Choose a direction to review the decisions tied to your current holdings and target revisions."
    >
      {decisions.length > 0 && (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          Timing reviews
          <select
            className="rounded-md border bg-background px-3 py-2 text-sm"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">All companies</option>
            <option value="add">Add in stages</option>
            <option value="trim">Trim</option>
            <option value="exit">Exit</option>
            <option value="wait">Hold, wait or limit</option>
            <option value="review">Review required</option>
            <option value="earlier">
              Different or unconfirmed allocation baseline
            </option>
            <option value="unavailable">Unavailable or inapplicable</option>
            <option value="missing">No recorded run</option>
          </select>
        </label>
      )}
      {groups.length === 0 ? (
        <Card className="shadow-none">
          <CardContent className="py-6 text-sm text-muted-foreground">
            No companies match this timing view.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {page.items.map(({ row, entry, group }) => {
            const decision = entry?.decision;
            const blockers = decision?.input_snapshot.context_notes ?? [];
            return (
              <Card
                key={row.company.id}
                className="min-w-0 shadow-none"
                data-decision-status={decision?.decision_status ?? "NO_RUN"}
              >
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Button
                        variant="link"
                        size="sm"
                        className="h-auto justify-start truncate p-0 font-semibold"
                        onClick={() => onSelect(row.company.id)}
                        aria-label={`Inspect ${row.company.name} execution rationale`}
                      >
                        {row.company.name}
                      </Button>
                      <p className="text-xs text-muted-foreground">
                        {row.positions.length > 0
                          ? "Held position"
                          : "No held position"}
                        {row.target_weight === null
                          ? " · target not set"
                          : ` · target ${formatPercent(row.target_weight, 2, "No target", "en")}`}
                      </p>
                    </div>
                    {decision ? (
                      <StatusIndicator
                        label={
                          decision.pace
                            ? `${statusLabel(decision.decision_status)} · ${executionPaceLabel(decision.pace)}`
                            : statusLabel(decision.decision_status)
                        }
                        status={decision.decision_status}
                      />
                    ) : (
                      <StatusIndicator
                        label="No run recorded"
                        status="UNAVAILABLE"
                      />
                    )}
                  </div>

                  {decision ? (
                    <>
                      {group === "earlier" && (
                        <p className="text-xs font-medium text-warning">
                          Recorded against different or unconfirmed holdings or
                          targets.
                        </p>
                      )}
                      <p className="text-sm leading-5">{decision.reason}</p>
                      <p className="text-xs text-muted-foreground">
                        Run as of {date(entry.run.as_of)} · recorded{" "}
                        {date(entry.run.recorded_at)}
                      </p>
                      {decision.decision_status === "REVIEW" && (
                        <div
                          role="status"
                          className="rounded-md border border-warning/35 bg-warning/10 p-3 text-xs text-warning"
                        >
                          <p className="flex items-center gap-1.5 font-medium">
                            <CircleAlert
                              aria-hidden="true"
                              className="size-3.5"
                            />
                            Review required; no timing pace is available.
                          </p>
                          {blockers.length > 0 && (
                            <ul className="mt-2 list-disc space-y-1 pl-4">
                              {blockers.map((blocker) => (
                                <li key={blocker}>{blocker}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                      <details className="rounded-md border bg-secondary/20 px-3 py-2">
                        <summary className="cursor-pointer text-xs font-medium">
                          Inspect evidence and input snapshot
                        </summary>
                        <ExecutionPaceCompact entry={entry} />
                      </details>
                    </>
                  ) : (
                    <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
                      No Execution Pace history is recorded. Missing history is
                      not a neutral timing signal.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-3 border-t pt-3 text-xs">
                    <Link
                      href={`/portfolio/company/${row.company.id}#execution-pace`}
                      className="inline-flex min-h-8 items-center gap-1 text-primary hover:underline"
                    >
                      Company evidence{" "}
                      <ArrowUpRight aria-hidden="true" className="size-3.5" />
                    </Link>
                    <span className="inline-flex min-h-8 items-center gap-1 text-muted-foreground">
                      <Clock3 aria-hidden="true" className="size-3.5" />
                      {decision
                        ? statusLabel(
                            decision.input_snapshot.holdings_freshness,
                          )
                        : "No input snapshot"}{" "}
                      holdings
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      <ListPagination list={page} label="timing reviews" />
    </PageSection>
  );
}
