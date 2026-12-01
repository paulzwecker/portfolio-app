"use client";

import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  BriefcaseBusiness,
  ChevronRight,
  LogOut,
} from "lucide-react";
import { useState } from "react";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { ServiceStatus } from "@/components/app/service-status";
import { companyResearchHref } from "@/components/features/company/company-navigation";
import {
  overviewGapRows,
  formatGap,
} from "@/components/features/portfolio/allocation-review";
import { allocationItems } from "@/components/features/portfolio/portfolio-allocation-data";
import { marketDate, formatCurrency, formatPercent } from "@/lib/display";
import { PortfolioPerformanceSection } from "@/components/features/portfolio/portfolio-performance-section";
import { useResearch } from "@/hooks/use-research";
import {
  isOverview,
  isPortfolios,
  type Overview,
} from "@/lib/domain-contracts";

function InvestmentGaps({ overview }: { overview: Overview }) {
  const rows = overviewGapRows(overview);
  const candidates = (["add", "trim", "exit"] as const).flatMap((kind) => {
    const largest = rows.find((row) => row.kind === kind);
    return largest ? [largest] : [];
  });
  const aligned = rows.some((row) => row.kind === "aligned");
  const targetDate = overview.target_revision?.effective_at;
  return (
    <section
      aria-label="Investment gaps"
      className="overflow-hidden rounded-xl border bg-card"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 pt-3 sm:px-5">
        <h2 className="text-base font-semibold">Investment gaps</h2>
        <Link
          href="/portfolio#portfolio-allocation"
          className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-primary"
        >
          All gaps <ArrowUpRight aria-hidden className="size-3.5" />
        </Link>
      </header>
      {candidates.length > 0 ? (
        <>
          <p className="px-4 text-xs text-muted-foreground sm:px-5">
            Largest gap in each direction
            {targetDate ? " · Targets effective " + marketDate(targetDate) : ""}
          </p>
          <ul className="grid divide-y sm:grid-flow-col sm:auto-cols-fr sm:divide-x sm:divide-y-0">
            {candidates.map((row) => {
              const href = row.held
                ? `/portfolio/${overview.portfolio.id}/decisions?company=${encodeURIComponent(row.id)}`
                : companyResearchHref(row.id, { fromPortfolio: true });
              const Icon =
                row.kind === "exit"
                  ? LogOut
                  : row.kind === "add"
                    ? ArrowUpRight
                    : ArrowDownRight;
              return (
                <li key={row.id} className="min-w-0">
                  <Link
                    href={href}
                    className="flex min-h-16 items-center gap-3 px-4 py-2 hover:bg-muted/40 sm:px-5"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground">
                      <Icon aria-hidden className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-muted-foreground">
                        {row.label}
                      </span>
                      <span className="block break-words text-sm font-semibold">
                        {row.name}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-sm font-semibold tabular-nums">
                      {formatGap(row.gap)}
                    </span>
                    <ChevronRight
                      aria-hidden
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-5">
          {!overview.target_revision
            ? "An accepted target allocation is needed to compare position sizes."
            : aligned
              ? "All comparable company weights are at target."
              : "Comparable position weights and accepted targets are needed to show a gap."}
        </p>
      )}
    </section>
  );
}

function PortfolioSummary({ id }: { id: string }) {
  const { data, error, retry } = useResearch(
    `portfolios/${id}/overview`,
    isOverview,
  );
  if (!data) return <PendingOrError error={error} retry={retry} />;
  const leaders = allocationItems(data)
    .filter((row) => Number(row.weight) > 0)
    .slice(0, 5);
  // Use a shared, labelled axis so small portfolio weights are easy to compare.
  const largest = Number(leaders[0]?.weight ?? 0);
  const weightAxis =
    [0.05, 0.1, 0.25, 0.5, 1].find((limit) => limit >= largest) ??
    Math.ceil(largest);
  const ledgerOwnsHoldings =
    data.holdings_authority?.source === "ACCEPTED_LEDGER";
  const review =
    data.snapshot?.completeness === "PARTIAL"
      ? "Incomplete holdings"
      : data.holdings_freshness === "STALE"
        ? ledgerOwnsHoldings
          ? "Review ledger"
          : "Confirm holdings"
        : data.valuation_gaps.length > 0 || data.valuation_status !== "VALUED"
          ? "Review valuation"
          : null;
  return (
    <>
      <section
        aria-label="Portfolio snapshot"
        className="grid min-w-0 grid-cols-[minmax(0,2fr)_minmax(6rem,1fr)] overflow-hidden rounded-xl border bg-card sm:grid-cols-[2fr_1fr_1fr]"
      >
        <Link
          href={
            review === "Review ledger"
              ? "/portfolio/ledger"
              : review === "Confirm holdings"
                ? "/portfolio#holdings-confirmation"
                : "/portfolio#portfolio-overview"
          }
          className="group min-w-0 border-r p-4 hover:bg-muted/35 sm:p-5"
        >
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            Portfolio value · {data.valuation_currency}
            <ChevronRight aria-hidden className="size-3" />
          </span>
          <strong className="mt-1 block break-words text-2xl tracking-tight tabular-nums sm:text-4xl">
            {formatCurrency(data.base_market_value, data.valuation_currency)}
          </strong>
          <span className="block text-xs text-muted-foreground">
            {data.valuation_as_of
              ? marketDate(data.valuation_as_of)
              : "Valuation date unavailable"}
          </span>
          {review && (
            <span className="mt-1 inline-block text-xs font-semibold text-warning">
              {review}
            </span>
          )}
        </Link>
        <Link
          href="/portfolio#portfolio-holdings"
          className="min-w-0 p-4 hover:bg-muted/35 sm:p-5"
        >
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            Holdings <ChevronRight aria-hidden className="size-3" />
          </span>
          <strong className="mt-1 block text-2xl tabular-nums sm:text-4xl">
            {data.snapshot?.positions.length ?? "—"}
          </strong>
        </Link>
        <div className="hidden border-l p-5 sm:block">
          <p className="text-xs text-muted-foreground">Latest price date</p>
          <p className="mt-2 text-lg font-semibold">
            {data.market_data_through
              ? marketDate(data.market_data_through)
              : "Unavailable"}
          </p>
        </div>
      </section>
      <InvestmentGaps overview={data} />
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1.7fr)_minmax(16rem,1fr)]">
        <PortfolioPerformanceSection overview={data} />
        <section
          aria-label="Largest exposures"
          className="rounded-xl border bg-card p-4"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Largest exposures</h2>
            <Link
              href="/portfolio#portfolio-allocation"
              className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-primary"
            >
              Allocation <ArrowUpRight aria-hidden className="size-3.5" />
            </Link>
          </div>
          {data.valuation_status !== "VALUED" && (
            <p className="text-xs text-warning">Partial valuation coverage</p>
          )}
          {leaders.length > 0 ? (
            <ol className="divide-y">
              {leaders.map((row) => (
                <li key={row.key}>
                  <Link
                    href={row.href ?? "/portfolio#portfolio-allocation"}
                    className="block rounded py-2 hover:bg-muted/45"
                  >
                    <span className="flex justify-between gap-2 text-sm">
                      <span className="min-w-0 break-words">{row.name}</span>
                      <span className="font-semibold tabular-nums">
                        {formatPercent(row.weight, 2)}
                      </span>
                    </span>
                    <span
                      aria-hidden
                      className="mt-1.5 block h-1 overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{
                          width: `${(Number(row.weight) / weightAxis) * 100}%`,
                        }}
                      />
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <p className="py-3 text-sm text-muted-foreground">
              Position weights unavailable.
            </p>
          )}
          {leaders.length > 0 && (
            <div
              aria-hidden="true"
              className="flex justify-between border-t pt-1.5 text-[11px] tabular-nums text-muted-foreground"
            >
              <span>0%</span>
              <span>{formatPercent(String(weightAxis), 1)} of portfolio</span>
            </div>
          )}
        </section>
      </div>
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
      <div className="space-y-3">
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
