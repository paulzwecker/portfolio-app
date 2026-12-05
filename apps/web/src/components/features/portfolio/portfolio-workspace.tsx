"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { AttentionCenter } from "@/components/attention-center";
import { PendingOrError } from "@/components/app/empty-state";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { PageHeader } from "@/components/app/page-header";
import { DemoNotice } from "@/components/app/demo-notice";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
} from "@/components/features/portfolio/decision-components";
import { PortfolioAllocationSection } from "@/components/features/portfolio/portfolio-allocation-section";
import { PortfolioPerformanceSection } from "./portfolio-performance-section";
import { PortfolioHoldingsSection } from "@/components/features/portfolio/portfolio-holdings-section";
import { PortfolioOverviewSection } from "@/components/features/portfolio/portfolio-overview-section";
import { PortfolioExposures } from "@/components/features/portfolio-exposures";
import {
  portfolioHoldingRows,
  portfolioCoverageTone,
} from "@/components/features/portfolio/portfolio-data";
import { useResearch } from "@/hooks/use-research";
import {
  isExecutionPaceRun,
  isOverview,
  isRankingRun,
  isUniverseEstimateMomentumSummary,
  isUniverseExecutionPaceSummary,
  isUniverseModelOutputSummary,
  isUniverseRankingSummary,
  isUniverseScoreSummary,
  type Portfolio,
} from "@/lib/domain-contracts";
import { ActivityHistoryPanel } from "./activity-capture-history";
import { SharedExposures } from "../investor-agents/shared-exposures";

const sections = [
  { key: "overview", label: "Overview" },
  { key: "holdings", label: "Holdings" },
  { key: "allocation", label: "Allocation" },
  { key: "risk", label: "Risk" },
  { key: "decision-context", label: "Review" },
  { key: "transactions", label: "Transaction history" },
] as const;

function subscribeHash(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function portfolioSection(hash: string) {
  if (hash === "#holdings-confirmation" || hash === "#portfolio-models")
    return "holdings";
  if (hash === "#portfolio-rank-heading") return "decision-context";
  if (hash === "#transaction-history") return "transactions";
  return (
    sections.find(({ key }) => hash === `#portfolio-${key}`)?.key ?? "overview"
  );
}

function PortfolioTabs({
  section,
}: {
  section: ReturnType<typeof portfolioSection>;
}) {
  const rail = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = rail.current;
    const tab = nav?.querySelector('[aria-current="page"]');
    if (!nav || !tab) return;
    const frame = nav.getBoundingClientRect();
    const active = tab.getBoundingClientRect();
    if (active.right > frame.right)
      nav.scrollLeft += active.right - frame.right;
    else if (active.left < frame.left)
      nav.scrollLeft += active.left - frame.left;
  }, [section]);
  return (
    <nav
      ref={rail}
      aria-label="Portfolio sections"
      className="flex max-w-full gap-1 overflow-x-auto whitespace-nowrap border-b text-sm sm:gap-3"
    >
      {sections.map(({ key, label }) => (
        <a
          key={key}
          href={`#portfolio-${key}`}
          aria-current={section === key ? "page" : undefined}
          className="shrink-0 border-b-2 border-transparent px-2 py-3 font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground sm:px-3"
        >
          {label}
        </a>
      ))}
    </nav>
  );
}

function AddTransaction({ id }: { id: string }) {
  return (
    <Button asChild>
      <Link href={`/portfolio/activity?portfolio=${id}`}>
        <Plus aria-hidden="true" />
        Add transaction
      </Link>
    </Button>
  );
}

export function PortfolioWorkspace({ portfolio }: { portfolio: Portfolio }) {
  const { id } = portfolio;
  const hash = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash,
    () => "",
  );
  const section = portfolioSection(hash);
  const reviewing = section === "decision-context";
  const state = useResearch(
    `portfolios/${id}/overview`,
    isOverview,
    0,
    section !== "transactions",
  );
  const rankingView = useResearch(
    "universe/ranking-summary",
    isUniverseRankingSummary,
    0,
    reviewing,
  );
  const paceView = useResearch(
    "universe/execution-pace-summary",
    isUniverseExecutionPaceSummary,
    0,
    reviewing,
  );
  const scoreView = useResearch(
    "universe/score-summary",
    isUniverseScoreSummary,
    0,
    reviewing,
  );
  const momentumView = useResearch(
    "universe/estimate-momentum-summary",
    isUniverseEstimateMomentumSummary,
    0,
    reviewing,
  );
  const modelView = useResearch(
    "universe/model-output-summary",
    isUniverseModelOutputSummary,
    0,
    reviewing,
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
  const [confirmationMessage, setConfirmationMessage] = useState("");
  const view = state.data;

  useEffect(() => {
    if (!view) return;
    if (hash === "#holdings-confirmation") {
      const confirmation = document.getElementById(
        "holdings-confirmation-details",
      );
      if (confirmation instanceof HTMLDetailsElement) confirmation.open = true;
      document
        .getElementById("holdings-confirmation")
        ?.scrollIntoView({ block: "start" });
    }
    if (hash === "#portfolio-rank-heading") {
      document
        .getElementById("portfolio-rank-heading")
        ?.scrollIntoView({ block: "start" });
    }
    if (hash === "#portfolio-performance" || hash === "#portfolio-allocation") {
      document
        .getElementById(hash.slice(1))
        ?.scrollIntoView({ block: "start" });
    }
  }, [hash, view]);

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

  const weightedRows = view && reviewing ? sortedByWeight(view.companies) : [];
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
  if (section === "transactions")
    return (
      <div className="space-y-5">
        <PageHeader
          title="Portfolio"
          demo={portfolio.is_demo}
          actions={<AddTransaction id={id} />}
        />
        {portfolio.is_demo && <DemoNotice />}
        <PortfolioTabs section={section} />
        <ActivityHistoryPanel key={id} portfolioId={id} />
      </div>
    );
  if (!view) return <PendingOrError error={state.error} retry={state.retry} />;
  const rows = portfolioHoldingRows(view);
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
    <div className="space-y-5">
      <PageHeader
        title="Portfolio"
        demo={view.portfolio.is_demo}
        badge={
          view.valuation_status !== "VALUED" && (
            <StatusIndicator
              status={view.valuation_status}
              tone={portfolioCoverageTone(view.valuation_status)}
            />
          )
        }
        actions={
          <>
            <AddTransaction id={id} />
            <a
              href={
                view.holdings_authority?.source === "ACCEPTED_LEDGER"
                  ? `/portfolio/ledger?portfolio=${id}`
                  : "#holdings-confirmation"
              }
              className="inline-flex min-h-10 items-center rounded-lg border px-4 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {view.holdings_authority?.source === "ACCEPTED_LEDGER"
                ? "Review ledger"
                : "Confirm holdings"}
            </a>
          </>
        }
      />
      {view.portfolio.is_demo && <DemoNotice />}
      <PortfolioTabs section={section} />

      {section === "overview" && (
        <PortfolioOverviewSection overview={view} rows={rows} />
      )}
      {section === "risk" && <SharedExposures key={id} portfolioId={id} />}
      {section === "overview" && (
        <PortfolioPerformanceSection overview={view} />
      )}
      {section === "overview" && <PortfolioExposures overview={view} />}
      <div hidden={section !== "holdings"}>
        <PortfolioHoldingsSection
          overview={view}
          rows={rows}
          onConfirmed={() => {
            setConfirmationMessage(
              "Holdings confirmed. Refreshing your portfolio.",
            );
            state.retry();
          }}
        />
        {confirmationMessage && (
          <p role="status" className="-mt-6 text-sm text-positive">
            {confirmationMessage}
          </p>
        )}
      </div>
      {section === "allocation" && (
        <PortfolioAllocationSection overview={view} />
      )}

      {reviewing && (
        <section
          id="portfolio-decision-context"
          aria-label="Decision and research context"
          className="space-y-6"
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
                  <h2
                    id="portfolio-rank-heading"
                    className="text-lg font-semibold"
                  >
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
                        momentum={momentumFor(
                          momentumView.data,
                          row.company.id,
                        )}
                        currentWeight={row.current_weight}
                        targetWeight={row.target_weight}
                        allocationGap={row.allocation_gap}
                        currentValue={row.current_market_value}
                        valueCurrency={row.current_market_currency}
                        positions={row.positions}
                        snapshotCompleteness={
                          view.snapshot?.completeness ?? null
                        }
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
                    Research-stage opportunities are kept separate from
                    Portfolio Rank and holdings.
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
                      No explicit Watchlist companies are currently in the
                      research universe.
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
                        momentum={momentumFor(
                          momentumView.data,
                          item.company.id,
                        )}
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
                runs. They do not change holdings, lifecycle, model assumptions
                or strategic targets.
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
      )}
    </div>
  );
}
