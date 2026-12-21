"use client";
import { InvestmentStrategy } from "./investment-strategy";
import { EarningsCalendar } from "../research/earnings-calendar";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Eye, Plus } from "lucide-react";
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

const sections = [
  { key: "overview", label: "Overview" },
  { key: "holdings", label: "Holdings" },
  { key: "allocation", label: "Allocation" },
  { key: "strategy", label: "Strategy" },
  { key: "calendar", label: "Calendar" },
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

function PortfolioTabs({
  section,
}: {
  section: ReturnType<typeof portfolioSection>;
}) {
  const active = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const link = active.current;
    const nav = link?.parentElement;
    if (link && nav)
      nav.scrollLeft =
        link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
  }, [section]);
  return (
    <nav
      aria-label="Portfolio sections"
      className="relative flex min-w-0 gap-x-1 overflow-x-auto border-b text-sm sm:gap-x-3"
    >
      {sections.map(({ key, label }) => (
        <a
          key={key}
          ref={section === key ? active : undefined}
          href={`#portfolio-${key}`}
          aria-current={section === key ? "page" : undefined}
          className="flex min-h-11 items-center justify-center rounded-t-md border-b-2 border-transparent shrink-0 whitespace-nowrap px-2.5 text-center text-xs font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:bg-muted/40 aria-[current=page]:text-foreground sm:px-3 sm:text-sm"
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
  const followedChallengeId = followedExecutionChallengeId(hash);
  const section = followedChallengeId
    ? "decision-context"
    : portfolioSection(hash);
  const reviewing = section === "decision-context";
  const state = useResearch(
    `portfolios/${id}/overview`,
    isOverview,
    0,
    section !== "transactions" && section !== "strategy",
  );
  const [confirmationMessage, setConfirmationMessage] = useState("");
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

  if (section === "transactions" || section === "strategy")
    return (
      <div ref={scrollFrame} className="space-y-5">
        <PageHeader
          title="Portfolio"
          demo={portfolio.is_demo}
          actions={<AddTransaction id={id} />}
        />
        {portfolio.is_demo && <DemoNotice />}
        <PortfolioTabs section={section} />
        {section === "strategy" ? (
          <InvestmentStrategy key={id} portfolio={id} />
        ) : (
          <ActivityHistoryPanel key={id} portfolioId={id} />
        )}
      </div>
    );
  if (!view) return <PendingOrError error={state.error} retry={state.retry} />;
  const rows = portfolioHoldingRows(view);

  return (
    <div ref={scrollFrame} className="space-y-5">
      <PageHeader
        title="Portfolio"
        demo={view.portfolio.is_demo}
        badge={
          <>
            {view.valuation_status !== "VALUED" && (
              <StatusIndicator
                status={view.valuation_status}
                tone={portfolioCoverageTone(view.valuation_status)}
              />
            )}
            <Link
              href="/portfolio/visitor"
              prefetch={false}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-accent"
            >
              <Eye className="size-4" aria-hidden="true" /> Visitor view
            </Link>
          </>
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

      {section === "calendar" && <EarningsCalendar key={id} portfolio={id} />}
      {section === "overview" && (
        <PortfolioOverviewSection overview={view} rows={rows} />
      )}
      {section === "risk" && (
        <PortfolioRiskSection key={id} overview={view} rows={rows} />
      )}

      {section === "overview" && (
        <PortfolioPerformanceSection overview={view} />
      )}
      {section === "overview" && <PortfolioExposures overview={view} />}
      <div hidden={section !== "holdings"}>
        <PortfolioHoldingsSection
          overview={view}
          rows={rows}
          active={section === "holdings"}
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
        <DecisionsWorkspace overview={view} hash={hash} />
      )}

      {reviewing && (
        <PortfolioReviewSection
          portfolioId={id}
          rows={rows}
          followedChallengeId={followedChallengeId}
        />
      )}
    </div>
  );
}
