"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader as PageTitle } from "@/components/app/page-header";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { isDetail, isListingMarketDataList } from "@/lib/domain-contracts";
import { saveSelectedCompany } from "@/lib/selected-company";
import { CompanyDisclosure } from "./company-disclosure";
import { CompanyIdentityHeader } from "@/components/features/company/company-identity-header";
import { CompanyInvestmentThesis } from "@/components/features/company/company-investment-thesis";
import { CompanyResearchEvidenceWorkspace } from "@/components/features/company/company-research-evidence-workspace";
import {
  CompanyViewTabs,
  companyViewFromLocation,
  type CompanyView,
} from "@/components/features/company/company-view-tabs";
import { CompanyOverview } from "@/components/features/company/company-overview";
import { CompanyOperatingDriversWorkspace } from "@/components/features/company/company-operating-drivers";
import { CompanyValuationWorkspace } from "@/components/features/company/company-valuation-workspace";
import { InvestmentQuality as CompanyInvestmentQuality } from "@/components/features/company/company-investment-quality";
import { FinancialStatementsWorkspace } from "@/components/features/company/financial-statements/financial-statements-workspace";
import { CompanyHistoricalAnalysisWorkspace } from "@/components/features/company/company-historical-analysis-workspace";
import { selectedCompanyListing } from "./company-navigation";
import { CompanyRefreshAction } from "@/components/features/operations/company-refresh-action";
export function CompanyExplorerWorkspace({ companyId }: { companyId: string }) {
  const id = companyId;
  const beforeLeave = useRef<(() => boolean) | null>(null);
  const search = useSearchParams().toString();
  const [view, setView] = useState<CompanyView>("overview");
  const state = useResearch(`companies/${encodeURIComponent(id)}`, isDetail);
  const marketState = useResearch(
    `companies/${encodeURIComponent(id)}/market-data?history_limit=252`,
    isListingMarketDataList,
  );
  const detail = state.data;
  const query = new URLSearchParams(search);
  const listingId = detail
    ? selectedCompanyListing(detail, query.get("listing"))
    : "";
  const fromPortfolio = query.get("from") === "portfolio";
  const selectListing = (next: string) => {
    if (next === listingId || beforeLeave.current?.() === false) return;
    const url = new URL(window.location.href);
    url.searchParams.set("listing", next);
    url.searchParams.delete("model");
    url.searchParams.delete("proposal");
    url.searchParams.delete("evidenceRevision");
    window.history.replaceState(null, "", url);
  };

  useEffect(() => {
    const syncFromLocation = () =>
      setView(
        companyViewFromLocation(window.location.search, window.location.hash),
      );
    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    window.addEventListener("hashchange", syncFromLocation);
    return () => {
      window.removeEventListener("popstate", syncFromLocation);
      window.removeEventListener("hashchange", syncFromLocation);
    };
  }, [id, search]);

  useEffect(() => {
    const targetId = window.location.hash.slice(1);
    if (!targetId) return;
    const frame = window.requestAnimationFrame(() =>
      document.getElementById(targetId)?.scrollIntoView({ block: "start" }),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [view]);

  const selectView = (next: CompanyView) => {
    if (next === view || beforeLeave.current?.() === false) return;
    setView(next);
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    url.hash = "";
    window.history.replaceState(null, "", url);
  };

  useEffect(() => {
    if (!detail) return;
    saveSelectedCompany({
      id: detail.company.id,
      name: detail.company.name,
      listings: detail.listings.map((listing) => ({
        ticker: listing.ticker,
        venue: listing.venue,
        currency: listing.currency ?? null,
      })),
    });
  }, [detail]);
  if (!detail)
    return (
      <>
        <PageTitle
          title="Company"
          description="Identity, investment lifecycle and portfolio context."
        />
        <PendingOrError {...state} />
      </>
    );

  return (
    <>
      <CompanyIdentityHeader
        detail={detail}
        marketState={marketState}
        listingId={listingId}
        onListingChange={selectListing}
        fromPortfolio={fromPortfolio}
        backToModels={fromPortfolio && query.get("back") === "models"}
        actions={
          <CompanyRefreshAction
            key={detail.company.id}
            companyId={detail.company.id}
            secOnly
          />
        }
      />
      <CompanyViewTabs value={view} onChange={selectView} />
      <div
        id="company-view-panel"
        role="tabpanel"
        aria-labelledby={`company-tab-${view}`}
        tabIndex={0}
        className="min-w-0 space-y-8 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {view === "overview" && (
          <CompanyOverview
            market={marketState.data?.find(
              (item) => item.listing.id === listingId,
            )}
            detail={detail}
            lifecycleChanged={state.retry}
            listingId={listingId}
            fromPortfolio={fromPortfolio}
            backToModels={query.get("back") === "models"}
            modelId={query.get("model")}
          />
        )}
        {view === "financials" && (
          <FinancialStatementsWorkspace
            companyId={detail.company.id}
            showAsmlDisclosures={detail.listings.some(
              (listing) => listing.venue === "AMS" && listing.ticker === "ASML",
            )}
          />
        )}
        {view === "operating" && (
          <CompanyOperatingDriversWorkspace
            companyId={detail.company.id}
            observationId={query.get("observation") ?? undefined}
          />
        )}
        {view === "valuation" && (
          <CompanyValuationWorkspace
            beforeLeave={beforeLeave}
            companyId={detail.company.id}
            listings={detail.listings}
          />
        )}
        {view === "thesis" && (
          <>
            <CompanyInvestmentThesis
              companyId={detail.company.id}
              companyName={detail.company.name}
            />
            <CompanyDisclosure
              title="Business quality scores"
              description="Durability, quality, execution and risk"
              aliases="investment-quality"
            >
              <CompanyInvestmentQuality companyId={detail.company.id} />
            </CompanyDisclosure>
          </>
        )}
        {view === "research" && (
          <CompanyResearchEvidenceWorkspace
            companyId={detail.company.id}
            companyName={detail.company.name}
          />
        )}
        {view === "history" && (
          <CompanyHistoricalAnalysisWorkspace
            companyId={detail.company.id}
            marketState={marketState}
            listingId={listingId}
            onListingChange={selectListing}
          />
        )}
      </div>
    </>
  );
}
