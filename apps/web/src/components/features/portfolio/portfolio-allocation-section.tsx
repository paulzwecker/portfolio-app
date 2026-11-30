"use client";

import { useState } from "react";
import { companyResearchHref } from "../company/company-navigation";
import { useResearch } from "@/hooks/use-research";
import { isHoldingDecisions } from "@/lib/portfolio-decisions";
import { ModelValueSignals } from "./model-value-signals";
import { AllocationGapSummary, GapFilter } from "./allocation-gap-summary";
import { overviewGapRows, type AllocationFilter } from "./allocation-review";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { allocationItems } from "./portfolio-allocation-data";
import Link from "next/link";
import { ChartContainer } from "@/components/app/chart-container";
import { EmptyState } from "@/components/app/empty-state";
import { PageSection } from "@/components/app/page-section";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  const [filter, setFilter] = useState<AllocationFilter>("all");
  const [showModels, setShowModels] = useState(false);
  const valuations = useResearch(
    `portfolios/${overview.portfolio.id}/decisions`,
    isHoldingDecisions,
    0,
    showModels,
  );
  const gaps = overviewGapRows(overview);
  const filtered = gaps.filter(
    (row) => filter === "all" || filter === row.kind,
  );
  const gapPage = useListPage(filtered, overview.portfolio.id + filter, 4);
  return (
    <PageSection
      id="portfolio-allocation"
      title="Allocation and exposure"
      description="Compare current weights with your strategic targets."
    >
      <Card role="region" aria-labelledby="strategic-gaps-title">
        <CardHeader className="flex flex-wrap items-start justify-between gap-3 sm:flex-row">
          <div className="min-w-0 flex-1">
            <CardTitle id="strategic-gaps-title" className="text-lg">
              Largest strategic gaps
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Companies ordered by the size of the gap between accepted target
              and current weight. An exit review requires an explicit 0% target.
            </p>
            {overview.snapshot && overview.holdings_freshness !== "FRESH" && (
              <p className="mt-1 text-xs text-warning">
                Holdings as of {dateTime(overview.snapshot.effective_at)}. Check
                quantities before acting on these gaps.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <GapFilter value={filter} onChange={setFilter} />
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={showModels}
                onChange={(event) => setShowModels(event.target.checked)}
              />
              Show valuation context
            </label>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {!overview.target_revision && (
            <p className="mb-2 text-sm text-muted-foreground">
              No accepted strategic target revision.
            </p>
          )}
          {showModels && !valuations.data && (
            <p role="status" className="mb-2 text-sm text-muted-foreground">
              {valuations.error ? (
                <>
                  Valuations are unavailable.{" "}
                  <button
                    type="button"
                    onClick={valuations.retry}
                    className="underline"
                  >
                    Retry valuations
                  </button>
                </>
              ) : (
                "Loading accepted models…"
              )}
            </p>
          )}
          <ul className="divide-y" aria-label="Ranked allocation gaps">
            {gapPage.items.map((row) => {
              const models =
                valuations.data?.find(
                  (company) => company.company_id === row.id,
                )?.models ?? [];
              const model = models.length === 1 ? models[0] : null;
              return (
                <li
                  key={row.id}
                  className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,.8fr)] sm:items-center sm:gap-4"
                >
                  <div>
                    <Link
                      className="block break-words font-semibold hover:text-primary"
                      href={companyResearchHref(row.id, {
                        fromPortfolio: true,
                        listingId: row.listingId,
                      })}
                    >
                      {row.name}
                    </Link>
                    {row.held && (
                      <Link
                        className="mt-1 inline-flex text-xs font-medium text-primary hover:underline"
                        href={`/portfolio/${overview.portfolio.id}/decisions?company=${encodeURIComponent(row.id)}`}
                      >
                        Valuation and evidence →
                      </Link>
                    )}
                  </div>
                  <AllocationGapSummary weights={row} />
                  {showModels && valuations.data && (
                    <div className="text-sm sm:col-span-2">
                      {model ? (
                        <>
                          <p className="mb-1 font-medium">
                            {model.name} · {model.listing}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Price {currency(model.price, model.currency)} · Fair
                            value {currency(model.fair_value, model.currency)} ·{" "}
                            {model.price_date
                              ? dateTime(model.price_date)
                              : "Price date unavailable"}{" "}
                            · {statusLabel(model.price_status).toLowerCase()}
                          </p>
                          <ModelValueSignals model={model} />
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {models.length
                            ? `${models.length} accepted models. Open valuation and evidence to select a model.`
                            : row.held
                              ? "No accepted valuation is available for this holding."
                              : "Model context is available for held companies."}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {filtered.length === 0 && (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              {!gaps.length
                ? "No company holdings or accepted targets are available for comparison."
                : "No companies match this allocation signal."}
            </p>
          )}
          <ListPagination list={gapPage} label="allocation gaps" />
        </CardContent>
      </Card>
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
