"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Plus } from "lucide-react";
import Link from "next/link";
import { PendingOrError } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { DemoNotice } from "@/components/app/demo-notice";
import { StatusIndicator } from "@/components/app/status-indicator";
import { Button } from "@/components/ui/button";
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
import { isOverview, type Portfolio } from "@/lib/domain-contracts";
import { InvestmentDecisionTools } from "./investment-decision-tools";
import { PortfolioReviewSection } from "./portfolio-review-section";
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
      {section === "risk" && (
        <div id="portfolio-risk">
          <SharedExposures key={id} portfolioId={id} />
        </div>
      )}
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
        <>
          <PortfolioReviewSection portfolioId={id} rows={rows} />
          <InvestmentDecisionTools
            key={hash === "#portfolio-rank-heading" ? "ranking" : "review"}
            overview={view}
            initiallyOpen={hash === "#portfolio-rank-heading"}
          />
        </>
      )}
    </div>
  );
}
