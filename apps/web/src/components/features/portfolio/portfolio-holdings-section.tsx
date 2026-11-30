"use client";

import { useMemo, useState } from "react";
import { PageSection } from "@/components/app/page-section";
import { HoldingRow, HoldingsColumns } from "./portfolio-holding-row";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HoldingsConfirmation } from "@/components/features/portfolio/holdings-confirmation";
import type { Overview } from "@/lib/domain-contracts";
import {
  countNote,
  type PortfolioHoldingRow,
  type SortDirection,
  type SortKey,
  sortPortfolioRows,
} from "@/components/features/portfolio/portfolio-data";

import { overviewGapRows } from "./allocation-review";

export function PortfolioHoldingsSection({
  overview,
  rows,
  onConfirmed,
}: {
  overview: Overview;
  rows: PortfolioHoldingRow[];
  onConfirmed: () => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("value");
  const [direction, setDirection] = useState<SortDirection>("descending");
  const [search, setSearch] = useState("");
  const sortedRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    const filtered = query
      ? rows.filter((row) =>
          [
            row.companyName,
            row.securityName,
            row.ticker,
            row.venue,
            row.listingCurrency,
            row.listingId,
          ].some((value) => value?.toLocaleLowerCase().includes(query)),
        )
      : rows;
    return sortPortfolioRows(filtered, sortKey, direction);
  }, [rows, sortKey, direction, search]);
  const companyGaps = useMemo(
    () => new Map(overviewGapRows(overview).map((gap) => [gap.id, gap])),
    [overview],
  );
  const withReturns = rows.some((row) => row.reviewedReturn != null);
  const holdingsPage = useListPage(
    sortedRows,
    JSON.stringify([overview.portfolio.id, search, sortKey, direction]),
    12,
  );
  function changeSearch(value: string) {
    holdingsPage.setPage(0);
    setSearch(value);
  }

  return (
    <PageSection
      id="portfolio-holdings"
      title="Holdings"
      description={
        overview.snapshot
          ? countNote(rows.length, "listing position")
          : "Holdings are unavailable."
      }
      contentClassName="space-y-4"
    >
      <div className="@container/holdings min-w-0 overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center gap-1.5 p-2.5 @min-[30rem]/holdings:gap-2 @min-[30rem]/holdings:p-3">
          <div className="relative min-w-0 max-w-md flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              aria-label="Find a position"
              placeholder="Find a position"
              value={search}
              onChange={(event) => changeSearch(event.target.value)}
              className="h-9 w-full rounded-md border bg-background pr-8 pl-8 text-sm placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => changeSearch("")}
                className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1.5 text-xs">
            <span className="hidden text-muted-foreground @min-[30rem]/holdings:inline">
              Sort by
            </span>
            <select
              aria-label="Sort holdings by"
              value={sortKey}
              onChange={(event) => {
                holdingsPage.setPage(0);
                setSortKey(event.target.value as SortKey);
              }}
              className="h-9 max-w-28 rounded-md border bg-background px-1.5 text-xs @min-[30rem]/holdings:max-w-48 @min-[30rem]/holdings:px-2 @min-[30rem]/holdings:text-sm"
            >
              <option value="value">Market value</option>
              <option value="weight">Current weight</option>
              <option value="company">Company</option>
              <option value="quantity">Quantity</option>
              <option value="price">Market price</option>
            </select>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Sort ${direction === "descending" ? "ascending" : "descending"}`}
              onClick={() => {
                holdingsPage.setPage(0);
                setDirection((current) =>
                  current === "descending" ? "ascending" : "descending",
                );
              }}
            >
              {direction === "descending" ? (
                <ArrowDown aria-hidden="true" className="size-4" />
              ) : (
                <ArrowUp aria-hidden="true" className="size-4" />
              )}
            </Button>
          </div>
        </div>
        <p
          role="status"
          aria-live="polite"
          className={
            search ? "px-3 pb-2 text-xs text-muted-foreground" : "sr-only"
          }
        >
          {search && `${sortedRows.length} of ${rows.length} matches`}
        </p>
        <HoldingsColumns
          withReturns={withReturns}
          baseCurrency={overview.valuation_currency}
        />
        <ul aria-label="Portfolio holdings and current valuation">
          {holdingsPage.items.map((row) => (
            <HoldingRow
              key={row.listingId}
              row={row}
              overview={overview}
              companyGap={
                row.companyId ? companyGaps.get(row.companyId) : undefined
              }
              withReturns={withReturns}
            />
          ))}
        </ul>
        {holdingsPage.pages > 1 && (
          <div className="px-3 pb-3 @min-[30rem]/holdings:px-4">
            <ListPagination list={holdingsPage} label="holdings" />
          </div>
        )}
        {sortedRows.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {rows.length
              ? "No matching holdings."
              : overview.snapshot
                ? "No positions recorded in this snapshot."
                : "A holdings snapshot has not been recorded."}
          </p>
        )}
      </div>

      <div id="holdings-confirmation" className="scroll-mt-6">
        <HoldingsConfirmation
          key={overview.snapshot?.id ?? "no-snapshot"}
          id="holdings-confirmation-details"
          overview={overview}
          onSaved={onConfirmed}
        />
      </div>
    </PageSection>
  );
}
