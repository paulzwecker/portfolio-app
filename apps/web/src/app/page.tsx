"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  BriefcaseBusiness,
  ClipboardList,
} from "lucide-react";
import { useState } from "react";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { ServiceStatus } from "@/components/app/service-status";
import { PortfolioSnapshotCard } from "@/components/features/portfolio/portfolio-overview-section";
import { PortfolioPerformanceSection } from "@/components/features/portfolio/portfolio-performance-section";
import { useResearch } from "@/hooks/use-research";
import { isOverview, isPortfolios } from "@/lib/domain-contracts";

const destinations = [
  {
    href: "/portfolio",
    title: "Holdings",
    note: "Positions, values and weights",
    icon: BriefcaseBusiness,
  },
  {
    href: "/decisions",
    title: "Decisions",
    note: "Allocation priorities and targets",
    icon: ClipboardList,
  },
  {
    href: "/research",
    title: "Research",
    note: "Company evidence and reviews",
    icon: BookOpen,
  },
];

function PortfolioSummary({ id }: { id: string }) {
  const { data, error, retry } = useResearch(
    `portfolios/${id}/overview`,
    isOverview,
  );
  if (!data) return <PendingOrError error={error} retry={retry} />;
  return (
    <>
      <PortfolioSnapshotCard
        overview={data}
        allocationHref="/portfolio#portfolio-allocation"
      />
      {data.holdings_freshness === "STALE" ||
      data.snapshot?.completeness === "PARTIAL" ||
      data.valuation_gaps.length > 0 ? (
        <Link
          href="/portfolio#portfolio-overview"
          className="flex items-center justify-between gap-3 rounded-lg border border-warning/35 bg-warning/5 px-4 py-3 text-sm font-medium text-warning hover:underline"
        >
          {data.snapshot?.completeness === "PARTIAL"
            ? "Some positions may be missing from this snapshot"
            : data.holdings_freshness === "STALE"
              ? "Your holdings need confirmation"
              : "Some holdings are missing valuation inputs"}
          <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
        </Link>
      ) : null}
      <PortfolioPerformanceSection id={id} />
    </>
  );
}

export default function Home() {
  const { data, error, retry } = useResearch("portfolios", isPortfolios);
  const portfolio = data?.[0];
  const [showConnection, setShowConnection] = useState(false);

  return (
    <>
      <PageHeader
        title="Overview"
        description={portfolio?.name}
        demo={portfolio?.is_demo}
      />
      <div className="space-y-5">
        {portfolio ? (
          <PortfolioSummary id={portfolio.id} />
        ) : data ? (
          <EmptyState
            title="No portfolio yet"
            description="Your holdings, allocation and performance will appear here once a portfolio is added."
            icon={<BriefcaseBusiness aria-hidden="true" className="size-5" />}
          />
        ) : (
          <PendingOrError error={error} retry={retry} />
        )}
        <nav
          aria-label="Explore your portfolio"
          className="grid gap-2 sm:grid-cols-3"
        >
          {destinations.map(({ href, title, note, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group flex min-w-0 items-center gap-3 rounded-xl border bg-card p-3 hover:border-primary/50 sm:p-4"
            >
              <Icon
                aria-hidden="true"
                className="size-5 shrink-0 text-primary"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{title}</span>
                <span className="block text-xs leading-5 text-muted-foreground">
                  {note}
                </span>
              </span>
              <ArrowUpRight
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"
              />
            </Link>
          ))}
        </nav>
        <details
          className="text-sm text-muted-foreground"
          onToggle={(event) => setShowConnection(event.currentTarget.open)}
        >
          <summary className="w-fit cursor-pointer py-2">
            Connection details
          </summary>
          {showConnection && (
            <div className="mt-2 max-w-md">
              <ServiceStatus />
            </div>
          )}
        </details>
      </div>
    </>
  );
}
