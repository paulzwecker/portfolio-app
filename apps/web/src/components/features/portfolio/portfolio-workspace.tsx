"use client";
import { InvestmentStrategy, StrategySummary } from "./investment-strategy";
import { EarningsCalendar } from "../research/earnings-calendar";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { VisitorLink, ReadOnlyBadge } from "./visitor/owner-links";
import { Plus } from "lucide-react";
import Link from "next/link";
import { PendingOrError } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { DemoNotice } from "@/components/app/demo-notice";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
import { DecisionsWorkspace } from "@/components/features/decisions/decisions-workspace";
import { PortfolioPerformanceSection } from "./portfolio-performance-section";
import { PortfolioHoldingsSection } from "@/components/features/portfolio/portfolio-holdings-section";
import { PortfolioOverviewSection } from "@/components/features/portfolio/portfolio-overview-section";
import { PortfolioExposures } from "@/components/features/portfolio-exposures";
import {
  portfolioHoldingRows,
  portfolioCoverageTone,
} from "@/components/features/portfolio/portfolio-data";
import { useResearch } from "@/hooks/use-research";
import { isOverview, type Portfolio } from "@/lib/domain-contracts";
import { followedExecutionChallengeId } from "@/lib/execution-challenge";
import { PortfolioReviewSection } from "./portfolio-review-section";
import { ActivityHistoryPanel } from "./activity-capture-history";
import { PortfolioRiskSection } from "./portfolio-risk-section";
import { usePortfolioScroll } from "./use-portfolio-scroll";

import { PortfolioTabs } from "./portfolio-tabs";
import type { components } from "@portfolio/contracts";
import type { Overview } from "@/lib/domain-contracts";
import { usePublication } from "@/components/app/publication";
import { PublishedWeights } from "../decisions/allocation-comparison";
import { holdingRows } from "./visitor/data";
import {
  sections,
  visitorHref,
  type PortfolioSection,
} from "./portfolio-sections";

function subscribeHash(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function portfolioSection(hash: string) {
  if (hash === "#holdings-confirmation" || hash === "#portfolio-models")
    return "holdings";
  if (hash === "#shared-exposures") return "risk";
  if (
    [
      "#decision-allocation",
      "#decision-opportunity",
      "#decision-execution",
      "#portfolio-rank-heading",
    ].includes(hash)
  )
    return "allocation";
  if (hash === "#transaction-history") return "transactions";
  return (
    sections.find(({ key }) => hash === `#portfolio-${key}`)?.key ?? "overview"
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
  const followedChallengeId = followedExecutionChallengeId(hash);
  const section = followedChallengeId
    ? "decision-context"
    : portfolioSection(hash);

  const state = useResearch(
    `portfolios/${id}/overview`,
    isOverview,
    0,
    section !== "transactions" && section !== "strategy",
  );

  const view = state.data;
  const scrollFrame = useRef<HTMLDivElement>(null);
  usePortfolioScroll(
    scrollFrame,
    id,
    section,
    hash,
    !followedChallengeId &&
      Boolean(view || section === "transactions" || section === "strategy"),
  );

  useEffect(() => {
    if (!view) return;
    if (followedChallengeId) {
      document
        .getElementById("portfolio-decision-context")
        ?.scrollIntoView({ block: "start" });
    }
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
    if (
      [
        "#portfolio-performance",
        "#portfolio-allocation",
        "#shared-exposures",
      ].includes(hash)
    ) {
      document
        .getElementById(hash.slice(1))
        ?.scrollIntoView({ block: "start" });
    }
  }, [followedChallengeId, hash, view]);

  if (!view && section !== "transactions" && section !== "strategy")
    return <PendingOrError error={state.error} retry={state.retry} />;
  return (
    <div ref={scrollFrame}>
      <PortfolioScreen
        account={{
          portfolio,
          section,
          view,
          hash,
          followedChallengeId,
          reload: state.retry,
        }}
      />
    </div>
  );
}

type Data = components["schemas"];
export type PublishedTab = {
  summary: Data["VisitorSummary"];
} & (
  | { section: "overview"; performance: Data["VisitorPerformance"] | null }
  | { section: "holdings" | "allocation" | "strategy" }
  | { section: "calendar"; calendar: Data["VisitorCalendar"]; today: string }
  | { section: "risk"; risk: Data["VisitorRisk"] }
  | { section: "decision-context"; review: Data["VisitorReview"] }
  | { section: "transactions"; transactions: Data["VisitorTransactions"] }
);
type AccountTab = {
  portfolio: Portfolio;
  section: PortfolioSection;
  view?: Overview;
  hash: string;
  followedChallengeId?: string;
  reload: () => void;
};

// A publication cannot supply an owner ID or an owner operation.
export function PortfolioScreen({
  account,
  shared,
}:
  | { account: AccountTab; shared?: never }
  | { shared: PublishedTab; account?: never }) {
  const publication = usePublication();
  const [confirmationMessage, setConfirmationMessage] = useState("");
  const section = (account ?? shared).section;
  const id = account?.portfolio.id ?? "publication";
  const view = account?.view;
  const demo = account?.portfolio.is_demo;
  const rows = view
    ? portfolioHoldingRows(view)
    : shared
      ? holdingRows(
          shared.summary,
          publication?.directory,
          publication?.comparison,
        )
      : [];
  const snapshot = view
    ? { overview: view }
    : shared
      ? { summary: shared.summary }
      : null;
  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Portfolio"
        demo={demo}
        badge={
          shared ? (
            <ReadOnlyBadge />
          ) : (
            <>
              {view && view.valuation_status !== "VALUED" && (
                <StatusIndicator
                  status={view.valuation_status}
                  tone={portfolioCoverageTone(view.valuation_status)}
                />
              )}
              <VisitorLink href={visitorHref(section)} />
            </>
          )
        }
        actions={
          account && (
            <>
              <AddTransaction id={id} />
              {view && (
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
              )}
            </>
          )
        }
      />
      {demo && <DemoNotice />}
      <PortfolioTabs section={section} visitor={!!shared} />
      {section === "overview" && snapshot && (
        <>
          <PortfolioOverviewSection {...snapshot} rows={rows} />
          {view ? (
            <PortfolioPerformanceSection overview={view} />
          ) : shared?.section === "overview" && shared.performance ? (
            <PortfolioPerformanceSection shared={shared.performance.periods} />
          ) : (
            <p role="status">
              Performance unavailable. Please try again later.
            </p>
          )}
          <PortfolioExposures {...snapshot} />
        </>
      )}
      {(view || section === "holdings") && (
        <div hidden={section !== "holdings"}>
          <PortfolioHoldingsSection
            rows={rows}
            active={section === "holdings"}
            {...(view
              ? {
                  overview: view,
                  onConfirmed: () => {
                    setConfirmationMessage(
                      "Holdings confirmed. Refreshing your portfolio.",
                    );
                    account?.reload();
                  },
                }
              : { summary: shared?.summary })}
          />
          {confirmationMessage && (
            <p role="status" className="-mt-6 text-sm text-positive">
              {confirmationMessage}
            </p>
          )}
        </div>
      )}
      {section === "allocation" &&
        (shared ? (
          <PublishedWeights summary={shared.summary} />
        ) : (
          view && <DecisionsWorkspace overview={view} hash={account.hash} />
        ))}
      {section === "strategy" &&
        (shared ? (
          <StrategySummary summary={shared.summary} />
        ) : (
          <InvestmentStrategy key={id} portfolio={id} />
        ))}
      {section === "calendar" && (
        <EarningsCalendar
          {...(shared?.section === "calendar"
            ? { shared: shared.calendar, todayMonth: shared.today }
            : { portfolio: id })}
        />
      )}
      {section === "risk" &&
        (view ? (
          <PortfolioRiskSection overview={view} rows={rows} />
        ) : (
          shared?.section === "risk" && (
            <PortfolioRiskSection rows={rows} shared={shared} />
          )
        ))}
      {section === "decision-context" && (
        <PortfolioReviewSection
          portfolioId={id}
          rows={rows}
          shared={
            shared?.section === "decision-context" ? shared.review : undefined
          }
          followedChallengeId={account?.followedChallengeId}
        />
      )}
      {section === "transactions" && (
        <ActivityHistoryPanel
          portfolioId={id}
          shared={
            shared?.section === "transactions" ? shared.transactions : undefined
          }
        />
      )}
    </div>
  );
}
