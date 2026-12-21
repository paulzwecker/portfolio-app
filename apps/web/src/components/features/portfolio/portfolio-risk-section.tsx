"use client";

import { useRouter } from "next/navigation";
import type { components } from "@portfolio/contracts";
import type { VisitorSummary } from "@/lib/visitor-portfolio";
import { fraction } from "./visitor/data";
import Link from "next/link";
import { PageSection } from "@/components/app/page-section";
import { PendingOrError } from "@/components/app/empty-state";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { useResearch } from "@/hooks/use-research";
import { dateOnly, dateTime, formatPercent } from "@/lib/display";
import type { Overview } from "@/lib/domain-contracts";
import {
  isPortfolioRisk,
  riskWindows,
  type PortfolioRisk,
  type RiskWindow,
} from "@/lib/portfolio-risk";
import { companyResearchHref } from "../company/company-navigation";
import { SharedExposures } from "../investor-agents/shared-exposures";
import { PortfolioEventExposure } from "./portfolio-event-exposure";
import { usePortfolioSession } from "./portfolio-session";
import { sortPortfolioRows, type PortfolioHoldingRow } from "./portfolio-data";
import {
  hasRiskPoint,
  RiskReturnScatter,
  type ScatterSeries,
} from "./risk-return-scatter";

const holdingColors = ["var(--chart-2)", "var(--chart-3)", "var(--chart-5)"];

type PublishedRisk = components["schemas"]["VisitorRisk"];
function relativeRisk(
  risk: PublishedRisk,
  summary: VisitorSummary,
  rows: PortfolioHoldingRow[],
) {
  const point = (item: PublishedRisk["portfolio"], listing?: string) => ({
    label: item.name,
    ticker: item.ticker,
    listing_id: listing,
    venue: undefined,
    annual_return: fraction(item.annual_return),
    annual_volatility: fraction(item.volatility),
  });
  return {
    through: risk.through,
    portfolio: point(risk.portfolio),
    benchmark: point(risk.benchmark),
    holdings: risk.holdings.map((item, index) => {
      const matches = rows.filter((row) => row.ticker === item.ticker);
      return point(
        item,
        matches.length === 1 ? matches[0].listingId : "series-" + index,
      );
    }),
    concentration: {
      top_five_weight: fraction(summary.top_five),
      as_of: null,
      positions: summary.allocations
        .filter((a) => a.weight !== null)
        .slice(0, 5)
        .map((a, i) => ({
          company_id: null,
          listing_id: "exposure-" + i,
          name: a.name,
          weight: fraction(a.weight),
        })),
    },
    issues: [],
    expected_weeks: undefined,
    minimum_weeks: undefined,
  };
}
function Concentration({
  data,
}: {
  data:
    | PortfolioRisk["concentration"]
    | ReturnType<typeof relativeRisk>["concentration"];
}) {
  return (
    <Card>
      <CardHeader className="space-y-2">
        <h3 className="text-lg font-semibold">Concentration</h3>
        <div>
          <p className="text-2xl font-semibold tabular-nums">
            {formatPercent(data.top_five_weight, 2, "Unavailable")}
          </p>
          <p className="text-xs text-muted-foreground">
            Largest {data.positions.length || "five"} exposures as a share of
            total portfolio value
          </p>
        </div>
      </CardHeader>
      <CardContent>
        {data.positions.length ? (
          <ul className="space-y-3" aria-label="Largest concentration weights">
            {data.positions.map((row) => (
              <li key={row.company_id ?? row.listing_id}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  {row.company_id ? (
                    <Link
                      href={companyResearchHref(row.company_id, {
                        fromPortfolio: true,
                      })}
                      className="min-w-0 break-words hover:text-primary"
                    >
                      {row.name}
                    </Link>
                  ) : (
                    <span className="min-w-0 break-words">{row.name}</span>
                  )}
                  <span className="shrink-0 font-semibold tabular-nums">
                    {formatPercent(row.weight, 2)}
                  </span>
                </div>
                <div
                  className="mt-1.5 h-1.5 rounded-full bg-muted"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full bg-chart-2"
                    style={{
                      width: `${Math.min(100, Number(row.weight) * 100)}%`,
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {data.top_five_weight === null
              ? "A complete current valuation is needed to show concentration."
              : "There are no valued security positions."}
          </p>
        )}
        {data.as_of && (
          <p className="mt-4 text-xs text-muted-foreground">
            Valuation as of {dateTime(data.as_of)}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function PortfolioRiskSection({
  overview,
  shared,
  rows,
}: (
  | { overview: Overview; shared?: never }
  | {
      shared: { risk: PublishedRisk; summary: VisitorSummary };
      overview?: never;
    }
) & { rows: PortfolioHoldingRow[] }) {
  const router = useRouter();
  const portfolioId = overview?.portfolio.id ?? "publication";
  const session = `portfolio:risk:${portfolioId}`;
  const [localWindow, changeWindow] = usePortfolioSession<RiskWindow>(
    session + ":period",
    "1Y",
  );
  const window = shared?.risk.window ?? localWindow;
  const setWindow = (period: RiskWindow) =>
    shared
      ? router.push("/portfolio/visitor?tab=risk&window=" + period, {
          scroll: false,
        })
      : changeWindow(period);
  const [selected, setSelected] = usePortfolioSession<string[] | null>(
    session + ":holdings",
    null,
  );
  const [query, setQuery] = usePortfolioSession(session + ":search", "");
  const risk = useResearch(
    `portfolios/${portfolioId}/risk?window=${window}`,
    isPortfolioRisk,
    0,
    !!overview,
  );
  const view = shared
    ? relativeRisk(shared.risk, shared.summary, rows)
    : risk.data?.portfolio_id === portfolioId && risk.data.window === window
      ? risk.data
      : undefined;
  const byListing = new Map(view?.holdings.map((row) => [row.listing_id, row]));
  const defaults = sortPortfolioRows(rows, "weight", "descending")
    .map(({ listingId }) => byListing.get(listingId))
    .flatMap((point) =>
      point?.listing_id && hasRiskPoint(point) ? [point.listing_id] : [],
    )
    .slice(0, 3);
  const active = selected ?? defaults;
  const choices =
    view?.holdings.filter((point) =>
      [point.label, point.ticker, point.venue].some((value) =>
        value?.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    ) ?? [];
  const selectedCount =
    view?.holdings.filter(
      ({ listing_id }) => listing_id && active.includes(listing_id),
    ).length ?? 0;
  const series: ScatterSeries[] = view
    ? [
        {
          key: "portfolio",
          kind: "portfolio",
          point: view.portfolio,
          color: "var(--primary)",
        },
        {
          key: "benchmark",
          kind: "benchmark",
          point: { ...view.benchmark, label: "SPYY fund" },
          color: "var(--chart-4)",
        },
        ...view.holdings.flatMap((point, index): ScatterSeries[] =>
          point.listing_id && active.includes(point.listing_id)
            ? [
                {
                  key: point.listing_id,
                  kind: "holding",
                  point,
                  color: holdingColors[index % holdingColors.length],
                },
              ]
            : [],
        ),
      ]
    : [];

  return (
    <PageSection id="portfolio-risk" title="Risk" contentClassName="space-y-5">
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2.4fr)_minmax(14rem,1fr)]">
        <Card className="min-w-0">
          <CardHeader className="flex flex-wrap items-start justify-between gap-3 sm:flex-row">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold">Risk and return</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {view
                  ? `Through ${dateOnly(view.through)}`
                  : "Weekly EUR returns"}
              </p>
            </div>
            <div
              role="group"
              aria-label="Risk period"
              className="flex rounded-lg bg-muted p-1"
            >
              {riskWindows.map((period) => (
                <button
                  key={period}
                  type="button"
                  aria-pressed={period === window}
                  onClick={() => setWindow(period)}
                  className="min-h-8 rounded-md px-3 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
                >
                  {period}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {!view ? (
              <PendingOrError
                error={
                  risk.error ??
                  (risk.data
                    ? "The selected risk period could not be verified."
                    : undefined)
                }
                retry={risk.retry}
              />
            ) : (
              <>
                <p
                  className="text-xs tabular-nums text-muted-foreground"
                  aria-label="Comparison coverage"
                >
                  {window} · Weekly EUR returns
                  {"observations" in view.portfolio &&
                    "observations" in view.benchmark &&
                    (hasRiskPoint(view.portfolio) &&
                    hasRiskPoint(view.benchmark) &&
                    view.portfolio.observations === view.benchmark.observations
                      ? ` · ${view.portfolio.observations} / ${view.expected_weeks} shared weeks for Portfolio and SPYY fund`
                      : ` · Portfolio ${view.portfolio.observations} / ${view.expected_weeks} weeks · SPYY fund ${view.benchmark.observations} / ${view.expected_weeks} weeks`)}
                </p>
                {view.holdings.length > 0 && (
                  <details className="space-y-3 rounded-lg border px-3 py-2.5">
                    <summary className="cursor-pointer text-sm font-medium">
                      Holdings to compare{" "}
                      <span className="ml-1 text-xs text-muted-foreground">
                        {selectedCount} selected
                      </span>
                    </summary>
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium">
                        Find a holding
                        <input
                          type="search"
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                          className="h-9 min-w-0 rounded-md border bg-background px-2.5 text-sm"
                        />
                      </label>
                      <button
                        type="button"
                        className="min-h-9 rounded-md px-2 text-xs font-medium text-primary hover:underline"
                        onClick={() => setSelected([])}
                      >
                        Clear holdings
                      </button>
                    </div>
                    <div className="grid max-h-56 gap-1 overflow-y-auto sm:grid-cols-2">
                      {choices.map((point) => {
                        const id = point.listing_id;
                        if (!id) return null;
                        return (
                          <label
                            key={id}
                            className="flex min-w-0 cursor-pointer items-start gap-2 rounded-md p-1.5 text-xs hover:bg-muted"
                          >
                            <input
                              type="checkbox"
                              checked={active.includes(id)}
                              onChange={(event) =>
                                setSelected(
                                  event.target.checked
                                    ? [...active, id]
                                    : active.filter(
                                        (selectedId) => selectedId !== id,
                                      ),
                                )
                              }
                              className="mt-0.5 shrink-0"
                            />
                            <span className="min-w-0 break-words">
                              {point.label}
                              <br />
                              <span className="text-muted-foreground">
                                {point.ticker} · {point.venue}
                                {!hasRiskPoint(point) && " · limited history"}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                      {!choices.length && (
                        <p className="text-xs text-muted-foreground">
                          No holdings match.
                        </p>
                      )}
                    </div>
                  </details>
                )}
                <RiskReturnScatter
                  portfolioId={portfolioId}
                  series={series}
                  expectedWeeks={view.expected_weeks}
                  minimumWeeks={view.minimum_weeks}
                />
                {view.issues.length > 0 && (
                  <ul
                    className="space-y-1 text-xs text-warning"
                    aria-label="Risk data coverage"
                  >
                    {view.issues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                )}
                {"risk_free_source_url" in view && (
                  <details className="border-t pt-3 text-xs leading-5 text-muted-foreground">
                    <summary className="cursor-pointer font-medium text-foreground">
                      Method and coverage
                    </summary>
                    <p className="mt-2">
                      Portfolio returns adjust for external cash flows. SPYY and
                      holdings use their own listing total returns converted to
                      EUR. Weeks end on Friday, using the last scheduled local
                      close when an exchange is closed. Missing expected closes
                      leave gaps.
                    </p>
                    <p className="mt-2">
                      Volatility is the annualized standard deviation of weekly
                      returns. Sharpe uses weekly excess returns over €STR. Beta
                      measures sensitivity to SPYY, and alpha measures
                      annualized excess return after accounting for that
                      sensitivity. The period requires {view.minimum_weeks} of{" "}
                      {view.expected_weeks} weeks.
                    </p>
                    {view.risk_free_source_url && (
                      <a
                        className="mt-2 inline-flex font-medium text-primary hover:underline"
                        href={view.risk_free_source_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        ECB compounded €STR index · {view.risk_free_weeks} weeks
                      </a>
                    )}
                  </details>
                )}
              </>
            )}
          </CardContent>
        </Card>
        {view && <Concentration data={view.concentration} />}
      </div>
      {overview && (
        <>
          <PortfolioEventExposure overview={overview} />
          <div id="shared-exposures" className="scroll-mt-20">
            <SharedExposures portfolioId={portfolioId} />
          </div>
        </>
      )}
    </PageSection>
  );
}
