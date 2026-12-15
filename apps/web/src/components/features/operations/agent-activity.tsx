"use client";
import Link from "next/link";
import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import { useResearch } from "@/hooks/use-research";
import { isReleaseDrafts } from "@/lib/earnings-inbox";
import { isExecutionReview } from "@/lib/execution-review";
import {
  executionChallengeListPath,
  isExecutionChallengeList,
} from "@/lib/execution-challenge";
import { dateTime, statusLabel } from "@/lib/display";

export function AgentActivity({ portfolio }: { portfolio: string }) {
  const drafts = useResearch(
    "portfolios/" + portfolio + "/earnings-inbox/drafts",
    isReleaseDrafts,
    60000,
  );
  const review = useResearch(
    "portfolios/" + portfolio + "/agents/execution-review",
    isExecutionReview,
    60000,
  );
  const questions = useResearch(
    executionChallengeListPath(portfolio),
    isExecutionChallengeList,
    60000,
  );
  const earnings = "/portfolio/research?view=earnings&portfolio=" + portfolio;
  const execution =
    "/portfolio/overview?portfolio=" + portfolio + "#decision-execution";
  const run = review.data?.current ?? review.data?.history[0];
  // External workflow plans are not worker heartbeats. Only report observed outputs.
  const window = "Mon–Fri · 18:15 ET";
  const rows = [
    {
      name: "Earnings review",
      trigger: "New issuer release",
      schedule: window,
      output: drafts.data
        ? drafts.data.filter((d) => !d.superseded_by).length + " pending drafts"
        : drafts.error
          ? "Unavailable"
          : "Loading…",
      href: earnings,
      action: "Earnings",
    },
    {
      name: "Quarterly KPIs",
      trigger: "New disclosure",
      schedule: window,
      output: "Run status unavailable",
      href: "/portfolio/research?view=reviews",
      action: "Proposals",
    },
    {
      name: "Execution review",
      trigger: "Changed inputs",
      schedule: "After first manual review",
      output: review.data
        ? review.data.enabled
          ? statusLabel(review.data.state)
          : "Disabled"
        : review.error
          ? "Unavailable"
          : "Loading…",
      time: run?.completed_at,
      href: execution,
      action: "Allocation",
    },
    {
      name: "Execution challenge",
      trigger: "Investor question",
      schedule: "On demand",
      output: questions.data
        ? questions.data.enabled
          ? questions.data.items.length + " recorded"
          : "Disabled"
        : questions.error
          ? "Unavailable"
          : "Loading…",
      href: execution,
      action: "Allocation",
    },
  ];
  return (
    <section aria-label="Language model agents" className="space-y-2">
      <h2 className="font-semibold">Language model agents</h2>
      <ResponsiveDataTable
        caption="Language model agents"
        rows={rows}
        getRowKey={(row) => row.name}
        columns={[
          { id: "name", header: "Agent", render: (r) => r.name },
          { id: "trigger", header: "Trigger", render: (r) => r.trigger },
          { id: "schedule", header: "Schedule", render: (r) => r.schedule },
          {
            id: "output",
            header: "Observed result",
            render: (r) => (
              <>
                {r.output}
                {r.time && (
                  <p className="text-xs text-muted-foreground">
                    {dateTime(r.time)}
                  </p>
                )}
              </>
            ),
          },
          {
            id: "link",
            header: "Review",
            className: "w-[16%]",
            render: (r) => (
              <Link className="text-primary underline" href={r.href}>
                {r.action} ↗
              </Link>
            ),
          },
        ]}
      />
      <p className="text-xs text-muted-foreground">
        ET · New York time. External workflow schedules show planned checks.
        Activation and completion require separate receipts.
      </p>
    </section>
  );
}
