"use client";

import { useState } from "react";
import Link from "next/link";
import { PendingOrError } from "@/components/app/empty-state";
import { PageSection } from "@/components/app/page-section";
import { AllocationComparison } from "./allocation-comparison";
import { AllocationTargetGaps } from "../portfolio/portfolio-allocation-section";
import { DecisionDetailDrawer } from "./decision-detail-drawer";
import {
  allocationCompanies,
  portfolioOpportunity,
  watchlistOpportunity,
} from "./decision-data";
import { ExecutionRationale } from "./execution-rationale";
import { ReturnComparison } from "./return-comparison";
import { RecordDecisionRun } from "./record-decision-run";
import { DataQualityCard } from "../portfolio/decision-components";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useResearch } from "@/hooks/use-research";
import {
  isReturnMethodologies,
  isUniverseEstimateMomentumSummary,
  isUniverseExecutionPaceSummary,
  isUniverseModelOutputSummary,
  isUniverseRankingSummary,
  isUniverseScoreSummary,
  type Overview,
  type ReturnComparabilityRule,
} from "@/lib/domain-contracts";
import { dateTime, statusLabel } from "@/lib/display";

function ReturnPolicy({ rules }: { rules: ReturnComparabilityRule[] }) {
  return (
    <details className="rounded-lg border bg-card p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        Return methodology and cross-method policy
      </summary>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        Comparable returns use compatible valuation methods, listings,
        currencies, dates and per-share prices. These rules explain how groups
        are formed.
      </p>
      {rules.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          No comparability rules were returned.
        </p>
      ) : (
        <ul className="mt-3 divide-y text-xs">
          {rules.map((rule) => (
            <li
              key={`${rule.left_methodology}-${rule.right_methodology}`}
              className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4"
            >
              <span>
                {statusLabel(rule.left_methodology)} ↔{" "}
                {statusLabel(rule.right_methodology)}
              </span>
              <span className="font-medium">{statusLabel(rule.status)}</span>
              <span className="text-muted-foreground sm:col-span-2">
                {rule.rationale}
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

const sections = [
  ["portfolio-allocation", "Weights & scores"],
  ["decision-opportunity", "Opportunities"],
  ["decision-execution", "Execution"],
] as const;

export function DecisionsWorkspace({
  overview,
  hash,
}: {
  overview: Overview;
  hash: string;
}) {
  const section =
    hash === "#portfolio-rank-heading"
      ? "decision-opportunity"
      : (sections.find(([key]) => "#" + key === hash)?.[0] ??
        "portfolio-allocation");
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(
    null,
  );
  const needsOpportunity =
    section === "decision-opportunity" || selectedCompanyId !== null;
  const needsTiming =
    section !== "portfolio-allocation" || selectedCompanyId !== null;
  const rankingView = useResearch(
    "universe/ranking-summary",
    isUniverseRankingSummary,
    0,
    needsOpportunity,
  );
  const paceView = useResearch(
    "universe/execution-pace-summary",
    isUniverseExecutionPaceSummary,
    0,
    needsTiming,
  );
  const modelView = useResearch(
    "universe/model-output-summary",
    isUniverseModelOutputSummary,
    0,
    needsOpportunity,
  );
  const scoreView = useResearch(
    "universe/score-summary",
    isUniverseScoreSummary,
  );
  const returnMethodsView = useResearch(
    "return-methodologies",
    isReturnMethodologies,
    0,
    section === "decision-opportunity",
  );
  const momentumView = useResearch(
    "universe/estimate-momentum-summary",
    isUniverseEstimateMomentumSummary,
    0,
    needsOpportunity,
  );
  const companies = allocationCompanies(overview);
  const portfolioPace = paceView.data?.filter(
    (item) => item.decision?.run.portfolio_id === overview.portfolio.id,
  );
  const portfolioOpportunities = companies.map((row) =>
    portfolioOpportunity(
      row,
      rankingView.data?.find((item) => item.company.id === row.company.id),
      modelView.data?.find((item) => item.company.id === row.company.id),
      scoreView.data?.find((item) => item.company.id === row.company.id),
      portfolioPace?.find((item) => item.company.id === row.company.id),
      rankingView.data !== undefined,
    ),
  );
  const watchlistOpportunities = (rankingView.data ?? [])
    .filter((item) => item.company.lifecycle === "WATCHLIST")
    .map((item) =>
      watchlistOpportunity(
        item,
        modelView.data?.find((model) => model.company.id === item.company.id),
        scoreView.data?.find((score) => score.company.id === item.company.id),
        portfolioPace?.find((pace) => pace.company.id === item.company.id),
        rankingView.data !== undefined,
      ),
    );
  const allOpportunities = [
    ...portfolioOpportunities,
    ...watchlistOpportunities,
  ];
  const selectedOpportunity =
    allOpportunities.find((item) => item.company.id === selectedCompanyId) ??
    null;
  const serviceIssues = [
    rankingView.error ? "rank summary" : null,
    paceView.error ? "Execution Pace" : null,
    modelView.error ? "model outputs" : null,
    scoreView.error ? "quality assessments" : null,
    returnMethodsView.error ? "return methodology policy" : null,
    momentumView.error ? "estimate momentum" : null,
  ].filter((item): item is string => item !== null);

  return (
    <PageSection
      id="portfolio-allocation"
      title="Allocation"
      contentClassName="space-y-5"
    >
      <nav
        aria-label="Allocation views"
        className="flex flex-wrap gap-1 border-b sm:gap-2"
      >
        {sections.map(([id, label]) => (
          <a
            key={id}
            href={"#" + id}
            aria-current={section === id ? "page" : undefined}
            className={`min-h-11 border-b-2 px-3 py-2.5 text-sm ${section === id ? "border-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {label}
          </a>
        ))}
      </nav>

      {serviceIssues.length > 0 && (
        <Card
          role="status"
          className="border-warning/35 bg-warning/10 shadow-none"
        >
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-warning">
              Some evidence could not be loaded ({serviceIssues.join(", ")}).
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                rankingView.retry();
                paceView.retry();
                modelView.retry();
                scoreView.retry();
                returnMethodsView.retry();
                momentumView.retry();
              }}
            >
              Retry decision context
            </Button>
          </CardContent>
        </Card>
      )}

      {section === "portfolio-allocation" && (
        <>
          <AllocationTargetGaps overview={overview} />
          <AllocationComparison
            overview={overview}
            rows={companies}
            scores={scoreView.data}
            onSelect={setSelectedCompanyId}
          />
        </>
      )}

      {section === "decision-opportunity" && (
        <section id="decision-opportunity" className="scroll-mt-6 space-y-4">
          <div>
            <h3
              id="portfolio-rank-heading"
              className="scroll-mt-20 text-lg font-semibold"
            >
              Opportunities
            </h3>
            <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">
              Compare expected returns within the same valuation method and
              price basis. Each group shows when those estimates were ranked.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-sm text-primary">
            <Link href={`/portfolio/${overview.portfolio.id}/decisions`}>
              Holding valuation and evidence
            </Link>
            <Link href="/attention">Attention center</Link>
          </div>
          {returnMethodsView.data && (
            <ReturnPolicy rules={returnMethodsView.data.rules} />
          )}
          {!rankingView.data && !rankingView.error ? (
            <PendingOrError retry={rankingView.retry} />
          ) : (
            <>
              <ReturnComparison
                title="Portfolio Rank"
                description="Where additional capital ranks among your portfolio companies."
                rows={portfolioOpportunities}
                onSelect={setSelectedCompanyId}
              />
              <ReturnComparison
                title="Watchlist Rank"
                description="How potential investments rank among companies on your watchlist."
                rows={watchlistOpportunities}
                onSelect={setSelectedCompanyId}
              />
            </>
          )}
          <RecordDecisionRun
            kind="rank"
            overview={overview}
            onRecorded={rankingView.retry}
          />
          <details className="rounded-xl border bg-card p-4">
            <summary className="cursor-pointer text-sm font-semibold">
              Data and model coverage
            </summary>
            <div className="mt-3">
              <DataQualityCard
                overview={overview}
                modelRows={modelView.data}
                scoreRows={scoreView.data}
                momentumRows={momentumView.data}
                paceRows={portfolioPace}
                rankingRows={rankingView.data}
              />
            </div>
          </details>
        </section>
      )}

      {section === "decision-execution" &&
        (!paceView.data ? (
          <PendingOrError error={paceView.error} retry={paceView.retry} />
        ) : (
          <>
            <ExecutionRationale
              rows={companies}
              paceRows={portfolioPace}
              snapshotId={overview.snapshot?.id}
              targetRevisionId={overview.target_revision?.id}
              onSelect={setSelectedCompanyId}
            />
            <RecordDecisionRun
              kind="execution"
              overview={overview}
              onRecorded={paceView.retry}
            />
          </>
        ))}

      <details className="rounded-lg border bg-card p-4">
        <summary className="cursor-pointer text-sm font-semibold">
          Allocation and decision provenance
        </summary>
        <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Holdings snapshot</dt>
            <dd className="mt-1 break-all">
              {overview.snapshot
                ? `${dateTime(overview.snapshot.effective_at)} · ${statusLabel(overview.snapshot.completeness)} · ${overview.snapshot.id}`
                : "Unavailable"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Target revision</dt>
            <dd className="mt-1 break-all">
              {overview.target_revision
                ? `${dateTime(overview.target_revision.recorded_at)} · ${overview.target_revision.id}`
                : "Unavailable"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Valuation basis</dt>
            <dd className="mt-1">
              {statusLabel(overview.valuation_mode)} ·{" "}
              {dateTime(overview.valuation_as_of)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Market / FX data through</dt>
            <dd className="mt-1">
              {dateTime(overview.market_data_through)} /{" "}
              {dateTime(overview.fx_data_through)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Allocation status</dt>
            <dd className="mt-1">{statusLabel(overview.valuation_status)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Decision history</dt>
            <dd className="mt-1">
              Latest rank and Execution Pace records are immutable; this page is
              read-only.
            </dd>
          </div>
        </dl>
      </details>

      <DecisionDetailDrawer
        opportunity={selectedOpportunity}
        loading={
          selectedCompanyId !== null &&
          [rankingView, paceView, modelView, scoreView].some(
            (view) => !view.data && !view.error,
          )
        }
        momentum={
          momentumView.data?.find((row) => row.company.id === selectedCompanyId)
            ?.estimate_momentum
        }
        open={selectedOpportunity !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedCompanyId(null);
        }}
      />
    </PageSection>
  );
}
