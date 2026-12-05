"use client";

import { useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { AttentionCenter } from "@/components/attention-center";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useResearch } from "@/hooks/use-research";
import {
  isExecutionPaceRun,
  isRankingRun,
  isUniverseEstimateMomentumSummary,
  isUniverseExecutionPaceSummary,
  isUniverseModelOutputSummary,
  isUniverseRankingSummary,
  isUniverseScoreSummary,
  type Overview,
} from "@/lib/domain-contracts";
import {
  DataQualityCard,
  ExecutionSummaryCard,
  OpportunityRow,
  ReviewAction,
  RunBadge,
  WatchlistOpportunityRow,
  momentumFor,
  rankingFor,
  sortedByWeight,
} from "./decision-components";

export function InvestmentDecisionTools({
  overview,
  initiallyOpen,
}: {
  overview: Overview;
  initiallyOpen: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-xl border bg-card p-4"
    >
      <summary className="cursor-pointer text-sm font-semibold">
        Investment decisions and ranking tools
      </summary>
      {open && <InvestmentDecisionContext view={overview} />}
    </details>
  );
}

function InvestmentDecisionContext({ view }: { view: Overview }) {
  const id = view.portfolio.id;
  const rankingView = useResearch(
    "universe/ranking-summary",
    isUniverseRankingSummary,
  );
  const paceView = useResearch(
    "universe/execution-pace-summary",
    isUniverseExecutionPaceSummary,
  );
  const scoreView = useResearch(
    "universe/score-summary",
    isUniverseScoreSummary,
  );
  const momentumView = useResearch(
    "universe/estimate-momentum-summary",
    isUniverseEstimateMomentumSummary,
  );
  const modelView = useResearch(
    "universe/model-output-summary",
    isUniverseModelOutputSummary,
  );
  const [rankReason, setRankReason] = useState(
    "Periodic incremental-capital review.",
  );
  const [rankPending, setRankPending] = useState(false);
  const [rankError, setRankError] = useState("");
  const [paceReason, setPaceReason] = useState(
    "Periodic portfolio execution review.",
  );
  const [pacePending, setPacePending] = useState(false);
  const [paceError, setPaceError] = useState("");
  async function recordPortfolioRank() {
    setRankPending(true);
    setRankError("");
    try {
      const response = await fetch("/api/research/ranking-runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ranking_type: "PORTFOLIO",
          actor: "LOCAL_USER",
          reason: rankReason.trim(),
          source: "web-portfolio",
        }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !isRankingRun(result))
        throw new Error(
          "Portfolio Rank could not be recorded. Check the API and available inputs, then retry.",
        );
      rankingView.retry();
    } catch (error) {
      setRankError(
        error instanceof Error
          ? error.message
          : "Portfolio Rank could not be recorded.",
      );
    } finally {
      setRankPending(false);
    }
  }

  async function recordExecutionPace() {
    setPacePending(true);
    setPaceError("");
    try {
      const response = await fetch("/api/research/execution-pace-runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actor: "LOCAL_USER",
          reason: paceReason.trim(),
          source: "web-portfolio",
        }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !isExecutionPaceRun(result))
        throw new Error(
          "Execution Pace could not be recorded. Check current portfolio and input coverage, then retry.",
        );
      paceView.retry();
    } catch (error) {
      setPaceError(
        error instanceof Error
          ? error.message
          : "Execution Pace could not be recorded.",
      );
    } finally {
      setPacePending(false);
    }
  }

  const weightedRows = sortedByWeight(view.companies);
  const portfolioOpportunities = weightedRows
    .map((row) => ({
      row,
      ranking: rankingFor(rankingView.data, row.company.id, "PORTFOLIO"),
    }))
    .sort(
      (left, right) =>
        (left.ranking?.entry?.position ?? Number.MAX_SAFE_INTEGER) -
        (right.ranking?.entry?.position ?? Number.MAX_SAFE_INTEGER),
    );
  const watchlistOpportunities = (rankingView.data ?? [])
    .filter((item) => item.company.lifecycle === "WATCHLIST")
    .map((item) => ({
      item,
      ranking: item.rankings.find(
        (rank) => rank.definition.ranking_type === "WATCHLIST",
      ),
    }))
    .sort(
      (left, right) =>
        (left.ranking?.entry?.position ?? Number.MAX_SAFE_INTEGER) -
        (right.ranking?.entry?.position ?? Number.MAX_SAFE_INTEGER),
    );
  const rankedHoldings = useListPage(portfolioOpportunities, id, 6);
  const rankedWatchlist = useListPage(watchlistOpportunities, id, 6);
  const dashboardDataErrors = [
    rankingView.error ? "Rankings" : null,
    paceView.error ? "Execution Pace" : null,
    scoreView.error ? "Scores" : null,
    momentumView.error ? "Estimate Momentum" : null,
    modelView.error ? "Model outputs" : null,
  ].filter((item): item is string => item !== null);
  const decisionRunsBlockedReason =
    view.holdings_freshness !== "FRESH"
      ? view.holdings_authority?.source === "ACCEPTED_LEDGER"
        ? "Review settled activity and publish a reconciled ledger snapshot first."
        : "Confirm positions and cash to refresh the holdings baseline first."
      : view.valuation_status !== "VALUED"
        ? "Complete current price and FX valuation inputs first."
        : undefined;

  return (
    <section
      id="portfolio-decision-tools"
      aria-label="Decision and research context"
      className="mt-4 space-y-6"
    >
      <div className="flex flex-wrap gap-3">
        <Button asChild variant="outline">
          <Link href={`/portfolio/${id}/decisions`}>
            Review holding decisions
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={`/portfolio/ledger?portfolio=${id}`}>
            Transaction ledger
          </Link>
        </Button>
      </div>
      <div className="space-y-7">
        {dashboardDataErrors.length > 0 && (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-lg border border-warning/35 bg-warning/10 p-4 text-sm text-warning sm:flex-row sm:items-center sm:justify-between"
          >
            <p>
              Some reviews could not load ({dashboardDataErrors.join(", ")}
              ).
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                rankingView.retry();
                paceView.retry();
                scoreView.retry();
                momentumView.retry();
                modelView.retry();
              }}
            >
              <RefreshCw aria-hidden="true" /> Retry context
            </Button>
          </div>
        )}

        <section
          aria-labelledby="portfolio-rank-heading"
          className="scroll-mt-6 space-y-3"
        >
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="portfolio-rank-heading" className="text-lg font-semibold">
                Portfolio Rank
              </h2>
              <p className="text-sm text-muted-foreground">
                Priority for additional investment in existing holdings.
              </p>
            </div>
            <RunBadge
              current={
                portfolioOpportunities.find((item) => item.ranking?.run)
                  ?.ranking
              }
            />
          </div>
          <Card className="shadow-none">
            <CardContent className="divide-y p-0">
              {portfolioOpportunities.length === 0 ? (
                <p className="p-5 text-sm text-muted-foreground">
                  No holdings or targets are available for review.
                </p>
              ) : (
                rankedHoldings.items.map(({ row, ranking }) => (
                  <OpportunityRow
                    key={row.company.id}
                    company={row.company}
                    ranking={ranking}
                    outputs={
                      modelView.data?.find(
                        (item) => item.company.id === row.company.id,
                      )?.outputs
                    }
                    scores={scoreView.data}
                    momentum={momentumFor(momentumView.data, row.company.id)}
                    currentWeight={row.current_weight}
                    targetWeight={row.target_weight}
                    allocationGap={row.allocation_gap}
                    currentValue={row.current_market_value}
                    valueCurrency={row.current_market_currency}
                    positions={row.positions}
                    snapshotCompleteness={view.snapshot?.completeness ?? null}
                    pace={
                      paceView.data?.find(
                        (item) => item.company.id === row.company.id,
                      )?.decision ?? null
                    }
                  />
                ))
              )}
            </CardContent>
          </Card>
          <ListPagination label="ranked holdings" list={rankedHoldings} />
        </section>

        <section aria-labelledby="watchlist-heading" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="watchlist-heading" className="text-lg font-semibold">
                Watchlist Rank
              </h2>
              <p className="text-sm text-muted-foreground">
                Research-stage opportunities are kept separate from Portfolio
                Rank and holdings.
              </p>
            </div>
            <RunBadge
              current={
                watchlistOpportunities.find((item) => item.ranking?.run)
                  ?.ranking
              }
            />
          </div>
          <Card className="shadow-none">
            <CardContent className="divide-y p-0">
              {!rankingView.data ? (
                <p className="p-5 text-sm text-muted-foreground">
                  Watchlist Rank is loading or unavailable.
                </p>
              ) : watchlistOpportunities.length === 0 ? (
                <p className="p-5 text-sm text-muted-foreground">
                  No explicit Watchlist companies are currently in the research
                  universe.
                </p>
              ) : (
                rankedWatchlist.items.map(({ item, ranking }) => (
                  <WatchlistOpportunityRow
                    key={item.company.id}
                    item={item}
                    ranking={ranking}
                    outputs={
                      modelView.data?.find(
                        (model) => model.company.id === item.company.id,
                      )?.outputs
                    }
                    scores={scoreView.data}
                    momentum={momentumFor(momentumView.data, item.company.id)}
                  />
                ))
              )}
            </CardContent>
          </Card>
          <ListPagination label="ranked watchlist" list={rankedWatchlist} />
        </section>

        <div className="grid gap-4 xl:grid-cols-2">
          <ExecutionSummaryCard rows={paceView.data} />
          <AttentionCenter compact />
        </div>
        <DataQualityCard
          overview={view}
          modelRows={modelView.data}
          scoreRows={scoreView.data}
          momentumRows={momentumView.data}
          paceRows={paceView.data}
          rankingRows={rankingView.data}
        />
        <details className="rounded-xl border p-4">
          <summary className="cursor-pointer text-sm font-semibold">
            Record a new analytical review
          </summary>
          <p className="mt-2 max-w-3xl text-xs leading-5 text-muted-foreground">
            These actions append immutable Portfolio Rank or Execution Pace
            runs. They do not change holdings, lifecycle, model assumptions or
            strategic targets.
          </p>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <ReviewAction
              title="Portfolio Rank"
              description="Record incremental-capital priorities from currently available canonical inputs."
              label="Run reason"
              reason={rankReason}
              onReason={setRankReason}
              pending={rankPending}
              error={rankError}
              onSubmit={recordPortfolioRank}
              buttonLabel="Record Portfolio Rank"
              disabled={decisionRunsBlockedReason !== undefined}
              disabledReason={decisionRunsBlockedReason}
            />
            <ReviewAction
              title="Execution Pace"
              description="Snapshot how quickly to move toward accepted targets. Missing or stale critical inputs remain REVIEW."
              label="Review rationale"
              reason={paceReason}
              onReason={setPaceReason}
              pending={pacePending}
              error={paceError}
              onSubmit={recordExecutionPace}
              buttonLabel="Record Execution Pace"
              disabled={decisionRunsBlockedReason !== undefined}
              disabledReason={decisionRunsBlockedReason}
            />
          </div>
        </details>
      </div>
    </section>
  );
}
