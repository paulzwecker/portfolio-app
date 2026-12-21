import { visitorDirectory } from "@/lib/visitor-portfolio";
import {
  ResearchWorkspace,
  type ResearchView,
} from "@/components/features/research/research-workspace";

const views = new Set<ResearchView>([
  "earnings",
  "tasks",
  "attention",
  "pipeline",
  "queue",
  "reviews",
  "changes",
  "publications",
]);

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function identity(value: string | string[] | undefined, pattern = uuid) {
  return typeof value === "string" && pattern.test(value) ? value : undefined;
}

export default async function ResearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const value = Array.isArray(params.view) ? params.view[0] : params.view;
  const initialView = views.has(value as ResearchView)
    ? (value as ResearchView)
    : "queue";
  const publications =
    initialView === "publications" ? await visitorDirectory() : undefined;
  const proposal = identity(
    params.proposal,
    /^(MODEL|RESEARCH|RISK):[0-9a-f-]{36}$/i,
  );
  return (
    <ResearchWorkspace
      initialView={initialView}
      publications={typeof publications === "object" ? publications : undefined}
      assessmentId={identity(params.assessment)}
      portfolioId={identity(params.portfolio)}
      listingId={identity(params.listing)}
      draftId={identity(params.draft)}
      taskId={identity(params.task, /^[0-9a-f]{64}$/)}
      triggerId={identity(params.trigger)}
      proposalKey={proposal}
    />
  );
}
