"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader as PageTitle } from "@/components/app/page-header";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { isDetail, isListingMarketDataList } from "@/lib/domain-contracts";
import { saveSelectedCompany } from "@/lib/selected-company";
import { CompanyDetailsAction } from "./company-details-action";
import { AsmlBusinessMix } from "./financial-statements/asml-business-mix";
import { CompanyIdentityHeader } from "@/components/features/company/company-identity-header";
import { CompanyInvestmentThesis } from "@/components/features/company/company-investment-thesis";
import { CompanyResearchEvidenceWorkspace } from "@/components/features/company/company-research-evidence-workspace";
import {
  CompanyViewTabs,
  companyViewFromLocation,
  isOperatingCompanyAnchor,
  type CompanyView,
} from "@/components/features/company/company-view-tabs";
import { CompanyOverview } from "@/components/features/company/company-overview";
import { CompanyOperatingDriversWorkspace } from "@/components/features/company/company-operating-drivers";
import { CompanyValuationWorkspace } from "@/components/features/company/company-valuation-workspace";
import { InvestmentQuality as CompanyInvestmentQuality } from "@/components/features/company/company-investment-quality";
import { FinancialStatementsWorkspace } from "@/components/features/company/financial-statements/financial-statements-workspace";
import { CompanyHistoricalAnalysisWorkspace } from "@/components/features/company/company-historical-analysis-workspace";
import {
  companyResearchHref,
  selectedCompanyListing,
} from "./company-navigation";
import { CompanyRefreshAction } from "@/components/features/operations/company-refresh-action";
export function CompanyExplorerWorkspace({ companyId }: { companyId: string }) {
  const id = companyId;
  const beforeLeave = useRef<(() => boolean) | null>(null);
  const search = useSearchParams().toString();
  const [location, setLocation] = useState<{ view: CompanyView; hash: string }>(
    () => ({ view: companyViewFromLocation(search, ""), hash: "" }),
  );
  const state = useResearch(`companies/${encodeURIComponent(id)}`, isDetail);
  const marketState = useResearch(
    `companies/${encodeURIComponent(id)}/market-data?history_limit=252`,
    isListingMarketDataList,
  );
  const detail = state.data;
  const resolvedCompanyId = detail?.company.id;
  const asmlPilot =
    detail?.listings.some(
      (listing) => listing.venue === "AMS" && listing.ticker === "ASML",
    ) ?? false;
  const view =
    asmlPilot && location.view === "operating"
      ? "financials"
      : !asmlPilot && location.view === "mix"
        ? "financials"
        : location.view;
  const query = new URLSearchParams(search);
  const observationId = query.get("observation") ?? undefined;
  const operatingReviewRequested =
    location.view === "operating" ||
    isOperatingCompanyAnchor(location.hash) ||
    Boolean(observationId);
  const listingId = detail
    ? selectedCompanyListing(detail, query.get("listing"))
    : "";
  const fromPortfolio = query.get("from") === "portfolio";
  const navigationContext = {
    listingId,
    fromPortfolio,
    modelId: query.get("model"),
    backToModels: query.get("back") === "models",
  };
  const selectListing = (next: string) => {
    if (next === listingId || beforeLeave.current?.() === false) return;
    const url = new URL(window.location.href);
    url.searchParams.set("listing", next);
    for (const key of [
      "model",
      "proposal",
      "evidenceRevision",
      "reviewActual",
      "reviewRevision",
      "assumptionRevision",
      "assumptionScenario",
      "assumptionYear",
      "assumptionField",
      "assumedModelRevision",
      "assumedModelYear1",
      "assumedModelScenario",
    ])
      url.searchParams.delete(key);
    window.history.replaceState(null, "", url);
  };

  useEffect(() => {
    const syncFromLocation = () => {
      const { search, hash } = window.location;
      setLocation({ view: companyViewFromLocation(search, hash), hash });
    };
    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    window.addEventListener("hashchange", syncFromLocation);
    return () => {
      window.removeEventListener("popstate", syncFromLocation);
      window.removeEventListener("hashchange", syncFromLocation);
    };
  }, [id, search]);

  useEffect(() => {
    const targetId = location.hash.slice(1);
    if (
      !resolvedCompanyId ||
      (!targetId && !(asmlPilot && operatingReviewRequested))
    )
      return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      const operatingFallback =
        asmlPilot && operatingReviewRequested
          ? document.getElementById("operating-metrics")
          : null;
      (target ?? operatingFallback)?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [
    asmlPilot,
    location.hash,
    location.view,
    operatingReviewRequested,
    resolvedCompanyId,
  ]);

  const selectView = (next: CompanyView) => {
    if (next === location.view || beforeLeave.current?.() === false) return;
    setLocation({ view: next, hash: "" });
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    if (asmlPilot && operatingReviewRequested)
      url.searchParams.delete("observation");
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

  const selectedMarket = marketState.data?.find(
    (item) => item.listing.id === listingId,
  );
  const compactHeader = view === "overview" || view === "valuation";
  const refreshAction = (
    <CompanyRefreshAction
      key={detail.company.id}
      companyId={detail.company.id}
      secOnly
    />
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
        compact={compactHeader}
        actions={compactHeader ? undefined : refreshAction}
        detailsAction={
          compactHeader ? (
            <CompanyDetailsAction
              key={detail.company.id}
              detail={detail}
              market={selectedMarket}
              marketLoading={!marketState.data && !marketState.error}
              lifecycleChanged={state.retry}
              refreshAction={refreshAction}
            />
          ) : undefined
        }
      />
      <CompanyViewTabs
        value={view}
        onChange={selectView}
        unifiedFinancials={asmlPilot}
      />
      <div
        id="company-view-panel"
        role="tabpanel"
        aria-labelledby={`company-tab-${view}`}
        tabIndex={0}
        className="min-w-0 space-y-8 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {view === "overview" && (
          <CompanyOverview
            market={selectedMarket}
            detail={detail}
            asmlPilot={asmlPilot}
            listingId={listingId}
            fromPortfolio={fromPortfolio}
            backToModels={query.get("back") === "models"}
            modelId={query.get("model")}
          />
        )}
        {view === "financials" && (
          <FinancialStatementsWorkspace
            key={detail.company.id}
            companyId={detail.company.id}
            asmlPilot={asmlPilot}
            listingId={listingId}
            businessMixHref={
              asmlPilot
                ? companyResearchHref(detail.company.id, {
                    ...navigationContext,
                    view: "mix",
                  })
                : undefined
            }
            operatingReviewRequested={operatingReviewRequested}
            observationId={observationId}
          />
        )}
        {view === "mix" && (
          <AsmlBusinessMix
            companyId={detail.company.id}
            financialsHref={companyResearchHref(detail.company.id, {
              ...navigationContext,
              view: "financials",
            })}
          />
        )}
        {view === "operating" && (
          <CompanyOperatingDriversWorkspace
            companyId={detail.company.id}
            observationId={observationId}
          />
        )}
        {view === "valuation" && (
          <CompanyValuationWorkspace
            beforeLeave={beforeLeave}
            companyId={detail.company.id}
            listings={detail.listings}
            portfolioId={
              detail.positions.some((position) => Number(position.quantity) > 0)
                ? detail.portfolio?.id
                : undefined
            }
          />
        )}
        {view === "thesis" && (
          <>
            <CompanyInvestmentThesis
              companyId={detail.company.id}
              companyName={detail.company.name}
              listingId={listingId}
              fromPortfolio={fromPortfolio}
              backToModels={navigationContext.backToModels}
              riskHref={`${companyResearchHref(detail.company.id, {
                ...navigationContext,
                view: "research",
              })}#risk-assessments`}
            />
            <CompanyInvestmentQuality companyId={detail.company.id} />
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
