import {
  VisitorNavigation,
  type Area,
} from "@/components/features/portfolio/visitor/navigation";
import { Directory } from "@/components/features/portfolio/visitor/directory";
import { CompanyReader } from "@/components/features/portfolio/visitor/company";
import { identifyHolding } from "@/components/features/portfolio/visitor/links";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight, ChartNoAxesCombined, Eye } from "lucide-react";
import { ThemeSelector } from "@/components/app/theme-selector";
import { PageHeader } from "@/components/app/page-header";
import { Metrics } from "@/components/features/portfolio/visitor/metrics";
import { Button } from "@/components/ui/button";
import { PortfolioTabs } from "@/components/features/portfolio/portfolio-tabs";
import {
  sections,
  type PortfolioSection,
} from "@/components/features/portfolio/portfolio-sections";
import {
  Allocation,
  Exposure,
  Holdings,
  Strategy,
} from "@/components/features/portfolio/visitor/summary";
import { Performance } from "@/components/features/portfolio/visitor/performance";
import {
  Calendar,
  Reviews,
  Risk,
  Transactions,
} from "@/components/features/portfolio/visitor/sections";
import {
  calendarDate,
  pct,
  shiftMonth,
} from "@/components/features/portfolio/visitor/format";
import {
  type VisitorSummary,
  type VisitorDirectory,
  type VisitorIssuer,
  type VisitorListing,
  visitorCompany,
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
  title: "Visitor view · Portfolio Research",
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

async function PerformancePanel() {
  const data = await visitorPerformance();
  return typeof data === "object" ? (
    <Performance periods={data.periods} />
  ) : (
    <Notice />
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
  issuer,
  listing,
}: {
  issuer: VisitorIssuer;
  listing?: VisitorListing;
}) {
  const company = await visitorCompany(issuer.key, listing?.key ?? "none");
  return typeof company === "object" ? (
    <CompanyReader data={company} issuer={issuer} listing={listing} />
  ) : (
    <Notice />
  );
}
async function Section({
  directory,
  section,
  view,
  query,
}: {
  section: PortfolioSection;
  directory?: VisitorDirectory;
  view: VisitorSummary;
  query: Query;
}) {
  switch (section) {
    case "overview":
      return (
        <>
          <Metrics
            items={[
              {
                label: "Largest holding",
                value: pct(view.holdings[0].weight_percent),
                note: view.holdings[0].name,
              },
              {
                label: "Top five exposures",
                value: pct(view.top_five),
                note: "Share of total portfolio",
              },
              {
                label: "Cash weight",
                value: pct(view.cash.weight),
                note: "Target · " + pct(view.cash.target, "Not set"),
              },
            ]}
          />
          <Suspense fallback={<Loading />}>
            <PerformancePanel />
          </Suspense>
          <Holdings view={view} compact directory={directory} />
          <Exposure view={view} />
        </>
      );
    case "holdings":
      return <Holdings view={view} directory={directory} />;
    case "allocation":
      return <Allocation view={view} />;
    case "strategy":
      return <Strategy view={view} />;
    case "calendar": {
      const today = new Date().toISOString().slice(0, 7);
      const q = query.month;
      const month =
        typeof q === "string" &&
        q >= shiftMonth(today, -12) &&
        q <= shiftMonth(today, 12)
          ? q
          : today;
      const calendar = await visitorCalendar(month);
      return typeof calendar === "object" ? (
        <Calendar today={today} view={calendar} />
      ) : (
        <Notice />
      );
    }
    case "risk": {
      const risk = await visitorRisk(
        query.window === "3Y" || query.window === "6M" ? query.window : "1Y",
      );
      return typeof risk === "object" ? (
        <Risk summary={view} view={risk} />
      ) : (
        <Notice />
      );
    }
    case "decision-context": {
      const review = await visitorReview();
      return typeof review === "object" ? (
        <Reviews view={review} />
      ) : (
        <Notice />
      );
    }
    case "transactions": {
      const transactions = await visitorTransactions();
      return typeof transactions === "object" ? (
        <Transactions view={transactions} />
      ) : (
        <Notice />
      );
    }
  }
}

export default async function VisitorPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const [summary, params, research] = await Promise.all([
    visitorSummary(),
    searchParams,
    visitorDirectory(),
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
  const area: Area =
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
  const description =
    area === "company" && valid
      ? [
          listing?.ticker,
          listing?.venue,
          listing?.currency,
          holding && pct(holding.weight_percent) + " of portfolio",
        ]
          .filter(Boolean)
          .join(" · ")
      : area === "portfolio" && typeof view === "object" && view.market_date
        ? "Latest market data · " + calendarDate(view.market_date)
        : undefined;
  return (
    <div
      className={
        directory
          ? "min-h-dvh md:grid md:grid-cols-[var(--app-sidebar-width)_minmax(0,1fr)]"
          : undefined
      }
    >
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      {directory && expanded && (
        <VisitorNavigation
          directory={directory}
          portfolio={summary}
          area={area}
          issuer={issuer}
          listing={listing}
        />
      )}
      <div className="mx-auto w-full min-w-0 max-w-[var(--app-content-width)] px-[var(--app-page-gutter)] pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-14">
        <header className="flex flex-wrap items-center gap-2 border-b py-3">
          <a
            href="/portfolio"
            aria-label="Portfolio home"
            className={
              "flex items-center gap-2 text-lg font-bold tracking-tight" +
              (directory ? " md:hidden" : "")
            }
          >
            <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
              <ChartNoAxesCombined className="size-5" aria-hidden="true" />
            </span>
            <span className="hidden min-[380px]:inline">
              Portfolio<span className="text-primary">.</span>
            </span>
          </a>
          <div className="ml-auto flex items-center gap-2">
            <ThemeSelector />
            <Button asChild size="sm" variant="outline">
              <Link href="/portfolio/overview" prefetch={false}>
                Open workspace <ArrowUpRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 space-y-5 pt-5 sm:pt-7"
        >
          <PageHeader
            title={titles[area]}
            badge={
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                <Eye className="size-4" aria-hidden /> Visitor view · Read only
              </span>
            }
            description={description}
            className="mb-0"
          />
          {area !== "portfolio" ? (
            !directory ? (
              <Notice />
            ) : area === "company" ? (
              valid ? (
                <Suspense
                  key={issuer.key + listing?.key}
                  fallback={<Loading />}
                >
                  <CompanyPanel issuer={issuer} listing={listing} />
                </Suspense>
              ) : (
                <Notice />
              )
            ) : (
              <Directory key={area} area={area} directory={directory} />
            )
          ) : expanded ? (
            <>
              <PortfolioTabs section={section} visitor />
              <Suspense
                key={[section, query.window, query.month].join("-")}
                fallback={<Loading />}
              >
                <Section
                  directory={directory}
                  view={summary}
                  section={section}
                  query={query}
                />
              </Suspense>
            </>
          ) : typeof view === "object" && view.holdings.length ? (
            <Holdings view={view} />
          ) : (
            <Notice shared={view === "unavailable"} />
          )}
        </main>
      </div>
    </div>
  );
}
