import { linkPreview } from "@/lib/app-metadata";
import {
  PortfolioScreen,
  type PublishedTab,
} from "@/components/features/portfolio/portfolio-workspace";
import { ReadOnlyBadge } from "@/components/features/portfolio/visitor/owner-links";
import { WorkspaceShell } from "@/components/app/workspace-shell";
import type { Publication } from "@/components/app/publication";
import { preferredIssuer } from "@/components/features/portfolio/visitor/links";
import { holdingRows } from "@/components/features/portfolio/visitor/data";
import { PortfolioHoldingsSection } from "@/components/features/portfolio/portfolio-holdings-section";
import { UniverseWorkspace } from "@/components/features/company/universe-workspace";
import { ResearchWorkspace } from "@/components/features/research/research-workspace";
import { CompanyExplorerWorkspace } from "@/components/features/company/company-explorer-workspace";
import { identifyHolding } from "@/components/features/portfolio/visitor/links";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import {
  sections,
  type PortfolioSection,
} from "@/components/features/portfolio/portfolio-sections";
import {
  calendarDate,
  shiftMonth,
} from "@/components/features/portfolio/visitor/format";
import {
  type VisitorSummary,
  type VisitorIssuer,
  type VisitorListing,
  visitorCompany,
  visitorComparison,
  visitorDirectory,
  visitorPortfolio,
  visitorSummary,
  visitorPerformance,
  visitorRisk,
  visitorCalendar,
  visitorReview,
  visitorTransactions,
} from "@/lib/visitor-portfolio";

export const dynamic = "force-dynamic";
export const metadata = {
  ...linkPreview(
    "portfolio",
    "Portfolio Research · Visitor view",
    "Explore the portfolio, read the investment cases and see how growth, margins and reinvestment shape each estimate of fair value.",
  ),
  robots: { index: false, follow: false },
};

type Query = Record<string, string | string[] | undefined>;
function Notice({ shared = true }: { shared?: boolean }) {
  return (
    <section role="status" className="rounded-xl border bg-card p-6">
      <h2 className="font-semibold">
        {shared
          ? "This section couldn’t be loaded"
          : "No holdings are currently shared"}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {shared
          ? "Please try again in a moment."
          : "The owner can still open the private workspace."}
      </p>
      {shared && (
        <a
          href=""
          className="mt-4 inline-block text-sm font-medium text-primary underline"
        >
          Try again
        </a>
      )}
    </section>
  );
}

function Loading() {
  return (
    <p
      role="status"
      className="rounded-xl border bg-card p-5 text-sm text-muted-foreground"
    >
      Loading portfolio data…
    </p>
  );
}

async function CompanyPanel({
  allocation,
  issuer,
  listing,
}: {
  allocation?: VisitorSummary["allocations"][number];
  issuer: VisitorIssuer;
  listing?: VisitorListing;
}) {
  const company = await visitorCompany(issuer.key, listing?.key ?? "none");
  return typeof company === "object" ? (
    <CompanyExplorerWorkspace
      companyId={issuer.key}
      shared={{ data: company, issuer, listing, allocation }}
    />
  ) : (
    <Notice />
  );
}
async function readTab(
  section: PortfolioSection,
  summary: VisitorSummary,
  query: Query,
): Promise<PublishedTab | null> {
  switch (section) {
    case "overview": {
      const performance = await visitorPerformance();
      return {
        section,
        summary,
        performance: typeof performance === "object" ? performance : null,
      };
    }
    case "calendar": {
      const today = new Date().toISOString().slice(0, 7);
      const q = query.month;
      const calendar = await visitorCalendar(
        typeof q === "string" &&
          q >= shiftMonth(today, -12) &&
          q <= shiftMonth(today, 12)
          ? q
          : today,
      );
      return typeof calendar === "object"
        ? { section, summary, today, calendar }
        : null;
    }
    case "risk": {
      const risk = await visitorRisk(
        query.window === "3Y" || query.window === "6M" ? query.window : "1Y",
      );
      return typeof risk === "object" ? { section, summary, risk } : null;
    }
    case "decision-context": {
      const review = await visitorReview();
      return typeof review === "object" ? { section, summary, review } : null;
    }
    case "transactions": {
      const transactions = await visitorTransactions();
      return typeof transactions === "object"
        ? { section, summary, transactions }
        : null;
    }
    default:
      return { section, summary };
  }
}
async function Section({
  section,
  summary,
  query,
}: {
  section: PortfolioSection;
  summary: VisitorSummary;
  query: Query;
}) {
  const data = await readTab(section, summary, query);
  return data ? <PortfolioScreen shared={data} /> : <Notice />;
}

export default async function VisitorPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const params = await searchParams;
  const needsComparison =
    params.section === "universe" ||
    params.tab === "allocation" ||
    params.tab === "holdings";
  const [summary, research, comparison] = await Promise.all([
    visitorSummary(),
    visitorDirectory(),
    needsComparison ? visitorComparison() : undefined,
  ]);
  const query = {
    tab: params.tab,
    window:
      params.window === "3Y" || params.window === "6M" ? params.window : "1Y",
    month:
      typeof params.month === "string" &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month)
        ? params.month
        : undefined,
  };
  const view = summary === "private" ? await visitorPortfolio() : summary;
  const expanded = typeof summary === "object" && summary.holdings.length > 0;
  const section = sections.find((s) => s.key === query.tab)?.key ?? "overview";
  const directory =
    expanded && typeof research === "object" ? research : undefined;
  const area: Publication["area"] =
    params.section === "universe" ||
    params.section === "research" ||
    params.section === "modeling" ||
    params.section === "company"
      ? params.section
      : "portfolio";
  const issuer =
    area === "company"
      ? directory?.issuers.find((i) => i.key === params.issuer)
      : undefined;
  const listing = issuer?.listings.find((l) => l.key === params.listing);
  const valid =
    !!issuer &&
    (!!listing || (!issuer.listings.length && params.listing === "none"));
  const holding =
    listing && expanded
      ? summary.holdings.find(
          (h) => identifyHolding(directory, h)?.listing.key === listing.key,
        )
      : undefined;
  const titles = {
    portfolio: "Portfolio",
    company: valid ? issuer.name : "Company",
    research: "Research",
    modeling: "Modeling",
    universe: "Universe",
  };
  const matches =
    expanded &&
    issuer &&
    directory?.issuers.filter((i) => i.name === issuer.name).length === 1
      ? summary.allocations.filter((a) => a.name === issuer.name)
      : [];
  const allocation =
    matches.length === 1
      ? matches[0]
      : holding
        ? {
            name: holding.name,
            weight: holding.weight_percent,
            gap: null,
            target: null,
          }
        : undefined;
  const description =
    area === "portfolio" && typeof view === "object" && view.market_date
      ? "Latest market data · " + calendarDate(view.market_date)
      : undefined;
  const target = valid
    ? { issuer, listing }
    : directory && expanded
      ? preferredIssuer(directory, summary)
      : undefined;
  return (
    <WorkspaceShell
      publication={{
        area,
        directory,
        comparison:
          directory && typeof comparison === "object" ? comparison : undefined,
        ...target,
      }}
    >
      <div className="min-w-0 space-y-5">
        {(area === "portfolio" ||
          !directory ||
          (area === "company" && !valid)) &&
          (area !== "portfolio" || !expanded) && (
            <PageHeader
              title={titles[area]}
              badge={<ReadOnlyBadge />}
              description={description}
              className="mb-0"
            />
          )}
        {area !== "portfolio" ? (
          !directory ? (
            <Notice />
          ) : area === "company" ? (
            valid ? (
              <Suspense key={issuer.key + listing?.key} fallback={<Loading />}>
                <CompanyPanel
                  issuer={issuer}
                  listing={listing}
                  allocation={expanded ? allocation : undefined}
                />
              </Suspense>
            ) : (
              <Notice />
            )
          ) : area === "universe" ? (
            <UniverseWorkspace
              directory={directory}
              calendar={params.view === "calendar"}
            />
          ) : (
            <ResearchWorkspace
              key={area}
              initialView="publications"
              publications={directory}
              shared={area}
            />
          )
        ) : expanded ? (
          <Suspense
            key={[section, query.window, query.month].join("-")}
            fallback={<Loading />}
          >
            <Section section={section} summary={summary} query={query} />
          </Suspense>
        ) : typeof view === "object" && view.holdings.length ? (
          <PortfolioHoldingsSection rows={holdingRows(view)} />
        ) : (
          <Notice shared={view === "unavailable"} />
        )}
      </div>
    </WorkspaceShell>
  );
}
