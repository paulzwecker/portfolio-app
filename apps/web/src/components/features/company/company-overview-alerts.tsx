"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useResearch } from "@/hooks/use-research";
import { dateOnly, dateTime } from "@/lib/display";
import { isAttentionFeed, type AttentionEvent } from "@/lib/domain-contracts";
import { companyResearchHref } from "./company-navigation";
import type { CompanyView } from "./company-view-tabs";

const priority = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;

const destinations: Partial<
  Record<AttentionEvent["event_type"], { view: CompanyView; anchor?: string }>
> = {
  MODEL_REVISION: { view: "valuation" },
  MODEL_OUTPUT_IMPORT: { view: "valuation", anchor: "model-output-history" },
  EXPECTED_IRR_CHANGE: { view: "history", anchor: "expected-return-history" },
  CONSENSUS_REVISION: { view: "financials", anchor: "consensus-estimates" },
  NEW_FILING: { view: "research", anchor: "source-documents" },
  PRICE_MOVE: { view: "history", anchor: "market-history" },
  RANK_CHANGE: { view: "history", anchor: "ranking-context" },
  EXECUTION_PACE_CHANGE: { view: "history", anchor: "execution-pace" },
  RISK_ASSESSMENT: { view: "research", anchor: "risk-assessments" },
};
const coverageDestinations: Partial<
  Record<string, { view: CompanyView; anchor?: string }>
> = {
  market_data_coverage: { view: "history", anchor: "market-history" },
  model_output_coverage: { view: "valuation" },
};

function alertHref(
  item: AttentionEvent,
  companyId: string,
  query: ReturnType<typeof useSearchParams>,
) {
  const companyPath = companyResearchHref(companyId);
  const target = item.href;
  if (
    target &&
    (target.startsWith(`${companyPath}?`) ||
      target.startsWith(`${companyPath}#`) ||
      (item.event_type === "RESEARCH_PROPOSAL" && target === "/model-sync"))
  )
    return target;

  const destination = (item.event_type === "DATA_QUALITY"
    ? coverageDestinations[item.source_domain]
    : destinations[item.event_type]) ?? { view: "research" };
  const fallback = companyResearchHref(companyId, {
    view: destination.view,
    listingId: query.get("listing"),
    modelId: query.get("model"),
    fromPortfolio: query.get("from") === "portfolio",
    backToModels: query.get("back") === "models",
  });
  return destination.anchor ? `${fallback}#${destination.anchor}` : fallback;
}

function alertDate(item: AttentionEvent) {
  if (!item.effective_at) return "Current status";
  return item.time_precision === "DATE"
    ? dateOnly(item.effective_at)
    : dateTime(item.effective_at);
}

export function CompanyOverviewAlerts({
  companyId,
  featuredEventId,
}: {
  companyId: string;
  featuredEventId?: string | null;
}) {
  const query = useSearchParams();
  const state = useResearch(
    `attention?company_id=${encodeURIComponent(companyId)}&lookback_days=30&limit=5`,
    isAttentionFeed,
  );
  const events = state.data?.events ?? [];
  const alerts = events
    .filter(
      (item) => item.company_id === companyId && item.id !== featuredEventId,
    )
    .sort((left, right) => priority[left.severity] - priority[right.severity])
    .slice(0, 3);
  const onlyFeatured =
    state.data?.total === 1 &&
    events.some(
      (item) => item.company_id === companyId && item.id === featuredEventId,
    );

  return (
    <section
      id="attention"
      aria-labelledby="company-alerts-title"
      className="scroll-mt-5"
    >
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <h2 id="company-alerts-title" className="font-semibold">
            Company alerts
          </h2>
          <Button asChild size="sm" variant="outline">
            <Link href="/attention">Open attention feed</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {state.error ? (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert" className="text-sm text-muted-foreground">
                Company alerts could not be loaded.
              </p>
              <Button
                size="sm"
                type="button"
                variant="ghost"
                onClick={state.retry}
              >
                Retry
              </Button>
            </div>
          ) : !state.data ? (
            <p role="status" className="text-sm text-muted-foreground">
              Checking recent company alerts…
            </p>
          ) : alerts.length ? (
            <ul className="divide-y border-t">
              {alerts.map((item) => (
                <li key={item.id}>
                  <Link
                    href={alertHref(item, companyId, query)}
                    className="group flex min-h-11 items-center gap-3 rounded-sm py-2.5 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium group-hover:text-primary">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {item.status === "REVIEW" && "Review · "}
                        {alertDate(item)}
                      </span>
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {onlyFeatured
                ? "The only company alert is shown in the Decision brief."
                : state.data.total === 0
                  ? "No company alerts in the past 30 days."
                  : "Open the attention feed for other company alerts."}
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
