"use client";
import { PaperContext } from "@/components/editor/paper-figures";
import { companyHref } from "../portfolio/visitor/links";
import {
  publishedIdentity,
  type CompanyPublication,
} from "./company-publication";

import { SeriesComparison, SeriesHistory } from "./company-series";
import { PublishedValuation, PublishedPapers } from "./accepted-research";
import {
  ReadOnlyBadge,
  CompanyVisitorLink,
} from "../portfolio/visitor/owner-links";
import { ReviewWidget } from "../research/review-hub";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader as PageTitle } from "@/components/app/page-header";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { isDetail, isListingMarketDataList } from "@/lib/domain-contracts";
import { saveSelectedCompany } from "@/lib/selected-company";
import { CompanyDetailsAction } from "./company-details-action";
import {
  BusinessMixPanel,
  CompanyBusinessMix,
} from "./financial-statements/company-business-mix";
import { CompanyIdentityHeader } from "@/components/features/company/company-identity-header";
import { CompanyInvestmentThesis } from "@/components/features/company/company-investment-thesis";
import {
  EvidencePanel,
  FilingList,
  CompanyResearchEvidenceWorkspace,
} from "@/components/features/company/company-research-evidence-workspace";
import {
  CompanyViewTabs,
  companyViewFromLocation,
  isOperatingCompanyAnchor,
  type CompanyView,
} from "@/components/features/company/company-view-tabs";
import { CompanyOverview } from "@/components/features/company/company-overview";
import { CompanyValuationWorkspace } from "@/components/features/company/company-valuation-workspace";
import { InvestmentQuality as CompanyInvestmentQuality } from "@/components/features/company/company-investment-quality";
import { FinancialStatementsWorkspace } from "@/components/features/company/financial-statements/financial-statements-workspace";
import { CompanyHistoricalAnalysisWorkspace } from "@/components/features/company/company-historical-analysis-workspace";
import {
  companyResearchHref,
  selectedCompanyListing,
} from "./company-navigation";
import { CompanyRefreshAction } from "@/components/features/operations/company-refresh-action";
export function CompanyExplorerWorkspace({
  companyId,
  shared,
}: {
  companyId: string;
  shared?: CompanyPublication;
}) {
  const id = companyId;
  const beforeLeave = useRef<(() => boolean) | null>(null);
  const router = useRouter();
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
  const resolvedCompanyId = detail?.company.id ?? shared?.issuer.key;
  const view = location.view === "operating" ? "financials" : location.view;
  const query = new URLSearchParams(search);
  const observationId = query.get("observation") ?? undefined;
  const operatingReviewRequested =
    location.view === "operating" ||
    isOperatingCompanyAnchor(location.hash) ||
    Boolean(observationId);
  const listingId = detail
    ? selectedCompanyListing(detail, query.get("listing"))
    : (shared?.listing?.key ?? "");
  const fromPortfolio = !shared && query.get("from") === "portfolio";
  const navigationContext = {
    listingId,
    fromPortfolio,
    modelId: query.get("model"),
    backToModels: query.get("back") === "models",
  };
  const selectListing = (next: string) => {
    if (next === listingId || beforeLeave.current?.() === false) return;
    if (shared) {
      const listing = shared.issuer.listings.find((l) => l.key === next);
      if (listing)
        router.replace(companyHref(shared.issuer, listing, view), {
          scroll: false,
        });
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("listing", next);
    for (const key of [
      "model",
      "proposal",
      "evidenceRevision",
      "reviewActual",
      "reviewRevision",
      "assumptionFrom",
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
    if (!resolvedCompanyId || (!targetId && !operatingReviewRequested)) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      const operatingFallback = operatingReviewRequested
        ? document.getElementById("operating-metrics")
        : null;
      (target ?? operatingFallback)?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [
    location.hash,
    location.view,
    operatingReviewRequested,
    resolvedCompanyId,
  ]);

  const selectView = (next: CompanyView) => {
    if (
      (next === view && !operatingReviewRequested) ||
      beforeLeave.current?.() === false
    )
      return;
    setLocation({ view: next, hash: "" });
    if (shared) {
      window.history.pushState(
        null,
        "",
        companyHref(shared.issuer, shared.listing, next),
      );
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    if (operatingReviewRequested) url.searchParams.delete("observation");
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
  const identity = detail ?? (shared && publishedIdentity(shared));
  if (!identity)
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
  const refreshAction = detail && (
    <CompanyRefreshAction
      key={detail.company.id}
      companyId={detail.company.id}
      secOnly
    />
  );
  return (
    <PaperContext.Provider
      value={
        shared
          ? {
              company_id: shared.data.issuer,
              listing_id: shared.data.listing,
              known_at: shared.data.as_of,
              models: [],
              revision_id: null,
              ticker: shared.listing?.ticker ?? shared.issuer.name,
              series: shared.data.series,
            }
          : undefined
      }
    >
      <CompanyIdentityHeader
        shared={shared}
        detail={identity}
        marketState={marketState}
        listingId={listingId}
        onListingChange={selectListing}
        fromPortfolio={fromPortfolio}
        backToModels={fromPortfolio && query.get("back") === "models"}
        compact={compactHeader}
        visitorAction={
          shared ? (
            <ReadOnlyBadge />
          ) : (
            detail && (
              <CompanyVisitorLink
                company={detail.company.id}
                listing={listingId}
                view={view}
              />
            )
          )
        }
        actions={compactHeader ? undefined : refreshAction}
        detailsAction={
          compactHeader && detail ? (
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
      <CompanyViewTabs value={view} onChange={selectView} />
      <div
        id="company-view-panel"
        role="tabpanel"
        aria-labelledby={`company-tab-${view}`}
        tabIndex={0}
        className="min-w-0 space-y-8 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {(view === "overview" || view === "valuation") &&
          detail?.portfolio?.id &&
          detail.positions.some((p) => Number(p.quantity) > 0) && (
            <ReviewWidget
              portfolio={detail.portfolio.id}
              company={detail.company.id}
              listing={listingId}
              model={query.get("model")}
              valuation={view === "valuation"}
            />
          )}
        {view === "overview" && (
          <CompanyOverview
            shared={shared}
            market={selectedMarket}
            detail={detail ?? identity}
            listingId={listingId}
            fromPortfolio={fromPortfolio}
            backToModels={query.get("back") === "models"}
            modelId={query.get("model")}
          />
        )}
        {view === "financials" && (
          <FinancialStatementsWorkspace
            key={identity.company.id}
            companyId={identity.company.id}
            reportingCurrency={identity.company.reporting_currency}
            listingId={listingId}
            publication={
              shared
                ? {
                    metrics: <SeriesComparison series={shared.data.series} />,
                    filingsHref: companyHref(
                      shared.issuer,
                      shared.listing,
                      "research",
                    ),
                  }
                : undefined
            }
            businessMixHref={
              shared
                ? companyHref(shared.issuer, shared.listing, "mix")
                : companyResearchHref(identity.company.id, {
                    ...navigationContext,
                    view: "mix",
                  })
            }
            operatingReviewRequested={operatingReviewRequested}
            statementTableRequested={location.hash === "#reported-fundamentals"}
            observationId={observationId}
          />
        )}
        {view === "mix" &&
          (shared ? (
            <BusinessMixPanel>
              <SeriesComparison series={shared.data.series} mix />
            </BusinessMixPanel>
          ) : (
            detail && (
              <CompanyBusinessMix
                key={detail.company.id}
                companyId={detail.company.id}
                listings={detail.listings}
                financialsHref={companyResearchHref(detail.company.id, {
                  ...navigationContext,
                  view: "financials",
                })}
              />
            )
          ))}
        {view === "valuation" &&
          (shared ? (
            <PublishedValuation
              key={shared.data.listing}
              publication={shared}
            />
          ) : (
            detail && (
              <CompanyValuationWorkspace
                companyName={detail.company.name}
                beforeLeave={beforeLeave}
                companyId={detail.company.id}
                listings={detail.listings}
                portfolioId={
                  detail.positions.some(
                    (position) => Number(position.quantity) > 0,
                  )
                    ? detail.portfolio?.id
                    : undefined
                }
              />
            )
          ))}
        {view === "thesis" &&
          (shared ? (
            <PublishedPapers papers={shared.data.papers} />
          ) : (
            detail && (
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
            )
          ))}
        {view === "research" &&
          (shared ? (
            <div className="space-y-4">
              <EvidencePanel>
                <FilingList
                  all={shared.data.filings.map((item, i) => ({
                    id: item.kind + "-" + i,
                    document_type: item.kind,
                    source_form: item.kind,
                    title: item.kind.replaceAll("_", " "),
                    published_at: item.published,
                    recorded_at: item.published,
                    period_end: item.period,
                    canonical_url: item.url,
                  }))}
                />
              </EvidencePanel>
            </div>
          ) : (
            detail && (
              <CompanyResearchEvidenceWorkspace
                companyId={detail.company.id}
                companyName={detail.company.name}
              />
            )
          ))}
        {view === "history" &&
          (shared ? (
            <SeriesHistory publication={shared} />
          ) : (
            detail && (
              <CompanyHistoricalAnalysisWorkspace
                companyId={detail.company.id}
                marketState={marketState}
                listingId={listingId}
                onListingChange={selectListing}
              />
            )
          ))}
      </div>
    </PaperContext.Provider>
  );
}
