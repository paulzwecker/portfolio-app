"use client";

import Link from "next/link";
import { ReviewHub } from "./review-hub";
import { Button } from "@/components/ui/button";
import { ResearchPublications } from "./research-publications";
import type { VisitorDirectory } from "@/lib/visitor-portfolio";
import { ReadOnlyBadge, VisitorLink } from "../portfolio/visitor/owner-links";
import { PageHeader } from "@/components/app/page-header";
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
  | "earnings"
  | "pipeline"
  | "queue"
  | "reviews"
  | "changes"
  | "tasks"
  | "publications"
  | "attention";
const views: [ResearchView, string][] = [
  ["queue", "Agent Proposals"],
  ["pipeline", "Candidate Pipeline"],
  ["changes", "Change Feed"],
  ["publications", "Publications"],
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
export function ResearchWorkspace({
  publications,
  shared,
  initialView,
  assessmentId,
  portfolioId,
  listingId,
  draftId,
  taskId,
  triggerId,
  proposalKey,
}: {
  publications?: VisitorDirectory;
  shared?: "research" | "modeling";
  initialView: ResearchView;
  assessmentId?: string;
  portfolioId?: string;
  listingId?: string;
  draftId?: string;
  taskId?: string;
  triggerId?: string;
  proposalKey?: string;
}) {
  const showQueue =
    initialView === "tasks" ||
    (initialView === "queue" && Boolean(taskId || triggerId));
  const showProposals = initialView === "reviews";
  const candidates = useResearch(
    "candidate-pipeline",
    isCandidatePipelineQueue,
    0,
    initialView === "pipeline",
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

  const retryProposals = () => {
    modelProposals.retry();
    researchProposals.retry();
    riskProposals.retry();
  };

  if (initialView === "queue" && assessmentId && !showQueue)
    return (
      <ReviewHub
        key={assessmentId}
        portfolioId={portfolioId}
        assessmentId={assessmentId}
        history={false}
      />
    );
  return (
    <div className="space-y-6">
      <PageHeader
        title="Research & Review"
        badge={
          shared ? (
            <ReadOnlyBadge />
          ) : (
            <VisitorLink href="/portfolio/visitor?section=research" />
          )
        }
        actions={
          <Link
            className="rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:bg-muted"
            href={
              shared
                ? "/portfolio/visitor?tab=calendar"
                : `/portfolio/overview${portfolioId ? "?portfolio=" + portfolioId : ""}#portfolio-calendar`
            }
          >
            Earnings calendar ↗
          </Link>
        }
      />
      <nav
        aria-label="Research views"
        className="flex max-w-full overflow-x-auto border-b"
      >
        {views
          .filter(([view]) => !shared || view === "publications")
          .map(([value, label]) => (
            <Link
              key={value}
              href={
                shared
                  ? "/portfolio/visitor?section=research"
                  : "/portfolio/research?view=" +
                    value +
                    (portfolioId ? "&portfolio=" + portfolioId : "")
              }
              aria-current={initialView === value ? "page" : undefined}
              className={
                "inline-flex min-h-11 items-center text-center border-b-2 px-2 text-xs sm:px-4 sm:text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring " +
                (initialView === value
                  ? "border-primary font-semibold text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground")
              }
            >
              {label}
            </Link>
          ))}
      </nav>
      {initialView === "publications" &&
        (publications ? (
          <ResearchPublications
            area={shared ?? "research"}
            directory={publications}
          />
        ) : (
          <p role="status">No public research is available.</p>
        ))}
      {!showQueue && (initialView === "queue" || initialView === "changes") && (
        <ReviewHub
          key={initialView}
          portfolioId={portfolioId}
          assessmentId={assessmentId}
          history={initialView === "changes"}
        />
      )}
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
      {showQueue && (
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
          <div id="agent-work-feed" className="mt-4 grid gap-4 xl:grid-cols-2">
            <AgentWorkFeed />
            <PortfolioStatePublication />
          </div>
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
      {initialView === "attention" && (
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
