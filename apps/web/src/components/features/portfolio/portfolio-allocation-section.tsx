"use client";

import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { allocationItems } from "./portfolio-allocation-data";
import Link from "next/link";
import { ChartContainer } from "@/components/app/chart-container";
import { EmptyState } from "@/components/app/empty-state";
import { PageSection } from "@/components/app/page-section";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  GapRow,
  sortedByGap,
} from "@/components/features/portfolio/decision-components";
import type { Overview } from "@/lib/domain-contracts";
import { dateTime, statusLabel } from "@/lib/display";
import {
  currency,
  nullableNumber,
  percent,
} from "@/components/features/portfolio/portfolio-data";

function percentWidth(value: string | null) {
  const parsed = nullableNumber(value);
  if (parsed === null || parsed < 0) return undefined;
  return `${Math.min(100, parsed * 100)}%`;
}

export function PortfolioAllocationSection({
  overview,
}: {
  overview: Overview;
}) {
  const items = allocationItems(overview);
  const composition = useListPage(items, overview.portfolio.id, 8);
  const gaps = sortedByGap(overview.companies).filter(
    (row) => row.allocation_gap !== null,
  );
  return (
    <PageSection
      id="portfolio-allocation"
      title="Allocation and exposure"
      description="Compare current weights with your strategic targets."
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
        <ChartContainer
          title="Current composition"
          description="Portfolio weight by holding and cash currency."
          source={`Base currency · ${overview.valuation_currency}`}
        >
          {items.length === 0 ? (
            <EmptyState
              title="Portfolio composition unavailable"
              description="Weights appear once holdings and cash balances have been valued."
            />
          ) : (
            <div className="divide-y">
              {composition.items.map((item, index) => {
                const width = percentWidth(item.weight);
                return (
                  <div
                    key={item.key}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-2.5 sm:grid-cols-[minmax(125px,0.9fr)_minmax(0,1.1fr)_4.5rem]"
                  >
                    <div className="min-w-0">
                      {item.href ? (
                        <Link
                          href={item.href}
                          className="block truncate text-sm font-medium hover:text-primary"
                        >
                          {item.name}
                        </Link>
                      ) : (
                        <span className="block truncate text-sm font-medium">
                          {item.name}
                        </span>
                      )}
                      <span className="block truncate text-xs text-muted-foreground">
                        {item.detail}
                      </span>
                    </div>
                    <div
                      className="col-span-2 row-start-2 h-2 overflow-hidden rounded-full bg-muted sm:col-span-1 sm:col-start-2 sm:row-start-1"
                      aria-hidden="true"
                    >
                      {width && (
                        <div
                          className="h-full rounded-full"
                          style={{
                            width,
                            background: `var(--chart-${((composition.start + index) % 5) + 1})`,
                          }}
                        />
                      )}
                    </div>
                    <span className="text-right text-sm font-medium tabular-nums">
                      {percent(item.weight)}
                    </span>
                    {item.weight === null && (
                      <span className="text-xs text-muted-foreground sm:col-start-2">
                        {statusLabel(item.status)} · weight unavailable
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <ListPagination list={composition} label="allocation" />
        </ChartContainer>

        <div className="space-y-4">
          <Card
            className="shadow-none"
            role="region"
            aria-labelledby="strategic-gaps-title"
          >
            <CardHeader className="pb-2">
              <CardTitle id="strategic-gaps-title" className="text-sm">
                Largest strategic gaps
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                A positive gap shows how far the holding is below its target.
              </p>
            </CardHeader>
            <CardContent className="space-y-1">
              {gaps.length === 0 ? (
                <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
                  {overview.target_revision
                    ? "Allocation gaps are unavailable until the holdings and valuation inputs are comparable."
                    : "No accepted strategic target revision."}
                </p>
              ) : (
                gaps
                  .slice(0, 6)
                  .map((row) => <GapRow key={row.company.id} row={row} />)
              )}
            </CardContent>
          </Card>
          <Card className="shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">
                Cash by original currency
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {(overview.snapshot?.cash_positions ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No cash balances are present in the accepted holdings
                  snapshot.
                </p>
              ) : (
                (overview.snapshot?.cash_positions ?? []).map((cash) => {
                  const valuation = overview.cash_valuations.find(
                    (item) => item.currency === cash.currency,
                  );
                  return (
                    <div
                      key={cash.currency}
                      className="flex flex-wrap items-start justify-between gap-2 border-b pb-2 last:border-0 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-medium">
                          {currency(cash.balance, cash.currency)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Original balance · {cash.currency}
                        </p>
                      </div>
                      <div className="text-right text-sm tabular-nums">
                        {valuation?.valuation_status === "VALUED"
                          ? currency(
                              valuation.base_market_value,
                              overview.valuation_currency,
                            )
                          : statusLabel(
                              valuation?.valuation_status ?? "UNAVAILABLE",
                            )}
                        <p className="text-xs text-muted-foreground">
                          Weight {percent(valuation?.portfolio_weight ?? null)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
          <Card className="shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Target mix</CardTitle>
            </CardHeader>
            <CardContent>
              {overview.target_revision ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs text-muted-foreground">
                        Invested target
                      </p>
                      <p className="mt-1 text-lg font-semibold tabular-nums">
                        {percent(overview.target_revision.invested_weight)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">
                        Strategic cash
                      </p>
                      <p className="mt-1 text-lg font-semibold tabular-nums">
                        {percent(
                          overview.target_revision.strategic_cash_weight,
                        )}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Accepted{" "}
                    {dateTime(
                      overview.target_revision.accepted_at ??
                        overview.target_revision.recorded_at,
                    )}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No accepted strategic target revision is available.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </PageSection>
  );
}
