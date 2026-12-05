"use client";

import { useState } from "react";
import { companyResearchHref } from "../company/company-navigation";
import { useResearch } from "@/hooks/use-research";
import { isHoldingDecisions } from "@/lib/portfolio-decisions";
import { ModelValueSignals } from "./model-value-signals";
import { AllocationGapSummary, GapFilter } from "./allocation-gap-summary";
import {
  formatGap,
  overviewGapRows,
  type AllocationFilter,
} from "./allocation-review";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import Link from "next/link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { Overview } from "@/lib/domain-contracts";
import { dateTime, statusLabel } from "@/lib/display";
import {
  currency,
  nullableNumber,
  percent,
} from "@/components/features/portfolio/portfolio-data";

export function AllocationTargetGaps({ overview }: { overview: Overview }) {
  const [filter, setFilter] = useState<AllocationFilter>("all");
  const [showModels, setShowModels] = useState(false);
  const valuations = useResearch(
    `portfolios/${overview.portfolio.id}/decisions`,
    isHoldingDecisions,
    0,
    showModels,
  );
  const gaps = overviewGapRows(overview);
  const largest = Math.max(
    0,
    ...gaps.map((row) => Math.abs(nullableNumber(row.gap) ?? 0)),
  );
  const filtered = gaps.filter(
    (row) => filter === "all" || filter === row.kind,
  );
  const gapPage = useListPage(filtered, overview.portfolio.id + filter, 4);
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(15rem,1fr)]">
      <Card role="region" aria-labelledby="strategic-gaps-title">
        <CardHeader className="flex flex-wrap items-start justify-between gap-3 sm:flex-row">
          <div className="min-w-0 flex-1">
            <h3 id="strategic-gaps-title" className="text-lg font-semibold">
              Largest strategic gaps
            </h3>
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
              const gap = nullableNumber(row.gap);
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
                  <div className="space-y-2">
                    <AllocationGapSummary weights={row} />
                    {gap !== null && largest > 0 && (
                      <div
                        className="relative h-1.5 rounded-full bg-muted"
                        aria-hidden="true"
                      >
                        <span
                          className={`absolute inset-y-0 rounded-full ${gap >= 0 ? "left-1/2 bg-primary" : "right-1/2 bg-chart-2"}`}
                          style={{
                            width: `${(Math.abs(gap) / largest) * 50}%`,
                          }}
                        />
                        <span className="absolute -inset-y-0.5 left-1/2 w-px bg-muted-foreground" />
                      </div>
                    )}
                  </div>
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
      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold">Cash allocation</h3>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs text-muted-foreground">Current</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                {percent(overview.current_cash_weight ?? null)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">
                Strategic target
              </dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                {percent(
                  overview.target_revision?.strategic_cash_weight ?? null,
                )}
              </dd>
            </div>
          </dl>
          {overview.cash_allocation_gap != null && (
            <p className="border-t pt-3 text-sm">
              Gap to target{" "}
              <span className="ml-1 font-semibold tabular-nums">
                {formatGap(overview.cash_allocation_gap)}
              </span>
            </p>
          )}
          {overview.target_revision && (
            <p className="text-xs text-muted-foreground">
              Target accepted{" "}
              {dateTime(
                overview.target_revision.accepted_at ??
                  overview.target_revision.recorded_at,
              )}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
