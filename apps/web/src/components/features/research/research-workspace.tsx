"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/app/page-header";
import { ArrowUpRight } from "lucide-react";
import { AttentionCenter } from "@/components/attention-center";
import { CandidatePipelinePanel } from "@/components/features/research/candidate-pipeline-panel";
import { GoogleSheetsAgentWorkFeed as AgentWorkFeed } from "@/components/features/research/agent-work-feed";
import { PortfolioStatePublication } from "@/components/features/research/portfolio-state-publication";
import { ProposalReviewPanel } from "@/components/features/research/proposal-review-panel";
import { EarningsInboxPanel } from "./earnings-inbox-panel";
import { ResearchQueuePanel } from "@/components/features/research/research-queue-panel";
import {
  isCandidatePipelineQueue,
  isGoogleSheetsResearchCandidate,
  isGoogleSheetsRiskCandidate,
  isGoogleSheetsSyncCandidate,
  isResearchQueue,
  isResearchTriggerReadResult,
} from "@/lib/domain-contracts";
import { useResearch } from "@/hooks/use-research";

export type ResearchView =
  "earnings" | "pipeline" | "queue" | "reviews" | "changes";

const views: [ResearchView, string][] = [
  ["earnings", "Earnings inbox"],
  ["pipeline", "Candidate Pipeline"],
  ["queue", "Review Queue"],
  ["reviews", "Agent proposals"],
  ["changes", "Change feed"],
];

function isModelCandidates(value: unknown) {
  return Array.isArray(value) && value.every(isGoogleSheetsSyncCandidate);
}
function isResearchCandidates(value: unknown) {
  return Array.isArray(value) && value.every(isGoogleSheetsResearchCandidate);
}
function isRiskCandidates(value: unknown) {
  return Array.isArray(value) && value.every(isGoogleSheetsRiskCandidate);
}
function asCount(value: number | undefined, failed: boolean) {
  return value ?? (failed ? "Unavailable" : "Loading…");
}

export function ResearchWorkspace({
  initialView,
  portfolioId,
  listingId,
  draftId,
  taskId,
  triggerId,
  proposalKey,
}: {
  initialView: ResearchView;
  portfolioId?: string;
  listingId?: string;
  draftId?: string;
  taskId?: string;
  triggerId?: string;
  proposalKey?: string;
}) {
  const [workloadOpen, setWorkloadOpen] = useState(false);
  const showQueue = initialView === "queue" || workloadOpen;
  const showProposals = initialView === "reviews" || workloadOpen;
  const candidates = useResearch(
    "candidate-pipeline",
    isCandidatePipelineQueue,
    0,
    initialView === "pipeline" || workloadOpen,
  );
  const queue = useResearch("research-queue", isResearchQueue, 0, showQueue);
  const triggers = useResearch(
    `research-triggers?processing_state=OPEN&limit=${triggerId ? 500 : 100}`,
    isResearchTriggerReadResult,
    0,
    showQueue,
  );
  const modelProposals = useResearch(
    "google-sheets-sync/candidates",
    isModelCandidates,
    0,
    showProposals,
  );
  const researchProposals = useResearch(
    "google-sheets-research-sync/candidates",
    isResearchCandidates,
    0,
    showProposals,
  );
  const riskProposals = useResearch(
    "google-sheets-risk-sync/candidates",
    isRiskCandidates,
    0,
    showProposals,
  );

  const openProposalCount = [
    modelProposals.data,
    researchProposals.data,
    riskProposals.data,
  ].reduce(
    (count, rows) =>
      count +
      (rows ?? []).filter(
        (row) => !["ACCEPTED", "REJECTED"].includes(row.status),
      ).length,
    0,
  );
  const proposalDataLoaded = Boolean(
    modelProposals.data && researchProposals.data && riskProposals.data,
  );
  const retryProposals = () => {
    modelProposals.retry();
    researchProposals.retry();
    riskProposals.retry();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Research"
        title="Research & Review"
        description="Follow company earnings, investigate changes and review proposed updates to your investment thesis."
        actions={
          <Link
            href="/universe"
            className="inline-flex min-h-10 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted"
          >
            Open Universe
          </Link>
        }
      />

      <nav
        aria-label="Research views"
        className="flex max-w-full gap-1 overflow-x-auto border-b"
      >
        {views.map(([value, label]) => (
          <Link
            key={value}
            href={"/research?view=" + value}
            aria-current={initialView === value ? "page" : undefined}
            className={
              "inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring " +
              (initialView === value
                ? "border-primary font-semibold text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground")
            }
          >
            {label}
            {value === "queue" && queue.data && (
              <Badge variant="outline" className="ml-2">
                {queue.data.counts.open}
              </Badge>
            )}
            {value === "reviews" && proposalDataLoaded && (
              <Badge variant="outline" className="ml-2">
                {openProposalCount}
              </Badge>
            )}
          </Link>
        ))}
      </nav>
      <details
        className="rounded-lg border bg-card px-4 py-2.5"
        onToggle={(event) => setWorkloadOpen(event.currentTarget.open)}
      >
        <summary className="cursor-pointer text-sm font-medium">
          Research workload
        </summary>
        {workloadOpen && (
          <div className="mt-3">
            <section
              aria-label="Research workload at a glance"
              className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4"
            >
              <GlanceCard
                label="Candidate companies"
                view="pipeline"
                value={asCount(
                  candidates.data?.length,
                  Boolean(candidates.error),
                )}
              />
              <GlanceCard
                label="Open research reviews"
                view="queue"
                value={asCount(queue.data?.counts.open, Boolean(queue.error))}
              />
              <GlanceCard
                label="Agent proposals"
                view="reviews"
                value={asCount(
                  proposalDataLoaded ? openProposalCount : undefined,
                  Boolean(
                    modelProposals.error ||
                    researchProposals.error ||
                    riskProposals.error,
                  ),
                )}
              />
              <GlanceCard
                label="Open evidence triggers"
                view="queue"
                value={asCount(
                  triggers.data?.triggers.length,
                  Boolean(triggers.error),
                )}
              />
            </section>
          </div>
        )}
      </details>

      {initialView === "earnings" && (
        <EarningsInboxPanel
          key={[portfolioId, listingId, draftId].join("/")}
          portfolioId={portfolioId}
          listingId={listingId}
          draftId={draftId}
        />
      )}
      {initialView === "pipeline" && (
        <CandidatePipelinePanel
          candidates={candidates.data}
          loading={!candidates.data && !candidates.error}
          error={candidates.error}
          retry={candidates.retry}
        />
      )}
      {initialView === "queue" && (
        <>
          <ResearchQueuePanel
            key={[taskId, triggerId].join("/")}
            initialTaskId={taskId}
            initialTriggerId={triggerId}
            queue={queue.data}
            loading={!queue.data && !queue.error}
            error={queue.error}
            retry={queue.retry}
            triggers={triggers.data}
            triggerLoading={!triggers.data && !triggers.error}
            triggerError={triggers.error}
            retryTriggers={triggers.retry}
          />
          <details className="rounded-lg border bg-card p-4">
            <summary className="cursor-pointer text-sm font-medium">
              Research publication tools
            </summary>
            <div
              id="agent-work-feed"
              className="mt-4 grid gap-4 xl:grid-cols-2"
            >
              <AgentWorkFeed />
              <PortfolioStatePublication />
            </div>
          </details>
        </>
      )}
      {initialView === "reviews" && (
        <>
          {(!modelProposals.data ||
            !researchProposals.data ||
            !riskProposals.data) && (
            <div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              Some proposal lists are unavailable. You can review the lists that
              loaded.
              <Button
                variant="outline"
                className="ml-2"
                onClick={retryProposals}
              >
                Retry inboxes
              </Button>
            </div>
          )}
          <ProposalReviewPanel
            key={proposalKey ?? "inbox"}
            initialProposalKey={proposalKey}
            modelCandidates={modelProposals.data}
            researchCandidates={researchProposals.data}
            riskCandidates={riskProposals.data}
            retry={retryProposals}
          />
        </>
      )}
      {initialView === "changes" && (
        <section
          aria-labelledby="research-changes-heading"
          className="space-y-3"
        >
          <div>
            <h2 id="research-changes-heading" className="text-lg font-semibold">
              Research change feed
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              See what changed in the evidence behind your holdings and
              watchlist.
            </p>
          </div>
          <AttentionCenter />
        </section>
      )}
    </div>
  );
}

function GlanceCard({
  label,
  value,
  view,
}: {
  label: string;
  value: string | number;
  view: ResearchView;
}) {
  return (
    <Link
      href={`/research?view=${view}`}
      className="group block rounded-xl focus-visible:outline-2 focus-visible:outline-ring"
    >
      <Card className="h-full transition-colors group-hover:border-primary/50">
        <CardContent className="space-y-2 p-3 sm:p-4">
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {label}
            </span>
            <ArrowUpRight
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          </div>
          <p
            className={
              typeof value === "number"
                ? "text-3xl font-semibold tracking-tight tabular-nums"
                : "text-sm text-muted-foreground"
            }
          >
            {value}
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}
