"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  Columns3,
  Funnel,
  Search,
  X,
} from "lucide-react";
import { PageSection } from "@/components/app/page-section";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { Button, buttonVariants } from "@/components/ui/button";
import { useResearch } from "@/hooks/use-research";
import type { Overview } from "@/lib/domain-contracts";
import { isHoldingDecisions } from "@/lib/portfolio-decisions";
import { cn } from "@/lib/utils";
import { HoldingsConfirmation } from "./holdings-confirmation";
import { overviewGapRows } from "./allocation-review";
import { HoldingRow } from "./portfolio-holding-row";
import {
  countNote,
  type PortfolioHoldingRow,
  type SortDirection,
} from "./portfolio-data";
import { holdingsColumns } from "./holdings-columns";
import {
  holdingFilterLabel,
  HoldingsFilterForm,
  HoldingsPopover,
  matchesHoldingFilter,
  type HoldingFilter,
} from "./holdings-filter";

const defaultColumns = [
  "holding",
  "value",
  "price",
  "weight",
  "reviewed-return",
  "model",
  "model-type",
];
const preferenceEvent = "portfolio:holdings-columns";
const headerButton =
  "grid size-7 shrink-0 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-ring";

function subscribeColumns(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(preferenceEvent, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(preferenceEvent, notify);
  };
}

function readColumns(key: string) {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function columnSelection(stored: string): string[] {
  try {
    const list: unknown = JSON.parse(stored);
    if (Array.isArray(list) && list.every((id) => typeof id === "string"))
      return list;
  } catch {
    // Use the table defaults when there is no readable preference.
  }
  return defaultColumns;
}

export function PortfolioHoldingsSection({
  overview,
  rows,
  onConfirmed,
}: {
  overview: Overview;
  rows: PortfolioHoldingRow[];
  onConfirmed: () => void;
}) {
  const preference = `portfolio:holdings-columns:${overview.portfolio.id}`;
  const stored = useSyncExternalStore(
    subscribeColumns,
    () => readColumns(preference),
    () => "",
  );
  const [localColumns, setLocalColumns] = useState<string[] | null>(null);
  const [sort, setSort] = useState<{ id: string; direction: SortDirection }>({
    id: "value",
    direction: "descending",
  });
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, HoldingFilter>>({});
  const [chosenModels, setChosenModels] = useState<Record<string, string>>({});
  const columns = useMemo(
    () => holdingsColumns(overview.valuation_currency),
    [overview.valuation_currency],
  );
  const selected = localColumns ?? columnSelection(stored);
  const visible = columns.filter(
    ({ id }) => id === "holding" || selected.includes(id),
  );
  const active = columns.flatMap((column) =>
    filters[column.id] ? [{ column, filter: filters[column.id] }] : [],
  );
  const sortsBy = visible.find(({ id }) => id === sort.id) ?? visible[0];
  const needsModels =
    rows.some(({ companyId }) => companyId !== null) &&
    columns.some(
      ({ id, group }) =>
        group === "model" && (selected.includes(id) || filters[id]),
    );
  const modelState = useResearch(
    `portfolios/${encodeURIComponent(overview.portfolio.id)}/decisions`,
    isHoldingDecisions,
    0,
    needsModels,
  );
  const entries = useMemo(() => {
    const gaps = new Map(overviewGapRows(overview).map((gap) => [gap.id, gap]));
    const decisions = new Map(
      modelState.data?.map(({ company_id, models }) => [company_id, models]),
    );
    return rows.map((row) => {
      const companyId = row.companyId;
      const models = (companyId ? (decisions.get(companyId) ?? []) : []).filter(
        (model) =>
          model.listing_id
            ? model.listing_id === row.listingId
            : model.listing === `${row.venue}:${row.ticker}`,
      );
      return {
        row,
        models,
        model:
          models.length === 1
            ? models[0]
            : models.find(({ id }) => id === chosenModels[row.listingId]),
        gap: companyId ? gaps.get(companyId) : undefined,
      };
    });
  }, [overview, modelState.data, rows, chosenModels]);

  const query = search.trim().toLocaleLowerCase();
  const searched = query
    ? entries.filter(({ row, models }) =>
        [
          row.companyName,
          row.securityName,
          row.ticker,
          row.venue,
          row.listingCurrency,
          row.listingId,
          ...models.map(({ name }) => name),
        ].some((value) => value?.toLocaleLowerCase().includes(query)),
      )
    : entries;
  const filtered = searched.filter((entry) =>
    active.every(({ column, filter }) =>
      matchesHoldingFilter(column.read(entry), column, filter),
    ),
  );
  const sortDirection = sortsBy.id === sort.id ? sort.direction : "ascending";
  const sorted = filtered.sort((a, b) => {
    const left = sortsBy.read(a);
    const right = sortsBy.read(b);
    if (left === null) return right === null ? 0 : 1;
    if (right === null) return -1;
    const comparison =
      sortsBy.kind === "number"
        ? Number(left) - Number(right)
        : left.localeCompare(right, undefined, { sensitivity: "base" });
    return sortDirection === "ascending" ? comparison : -comparison;
  });
  const page = useListPage(
    sorted,
    JSON.stringify([
      overview.portfolio.id,
      search,
      sortsBy.id,
      sortDirection,
      filters,
    ]),
    12,
  );
  const withFilters = query || active.length > 0;
  const expectedMetrics = entries.some(({ models }) =>
    models.some((model) => !model.metrics || !model.model_type),
  );
  function chooseColumns(ids: string[]) {
    setLocalColumns(ids);
    try {
      window.localStorage.setItem(preference, JSON.stringify(ids));
      window.dispatchEvent(new Event(preferenceEvent));
    } catch {
      // The chooser still works for the open page.
    }
  }
  function applyFilter(id: string, filter?: HoldingFilter) {
    setFilters((current) => {
      const next = { ...current };
      if (filter) next[id] = filter;
      else delete next[id];
      return next;
    });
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
        <div className="flex items-center justify-between gap-2 p-2.5 @min-[30rem]/holdings:p-3">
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
              onChange={(event) => setSearch(event.target.value)}
              className="h-9 w-full rounded-md border bg-background pr-8 pl-8 text-sm placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <HoldingsPopover
            title="Visible columns"
            buttonLabel="Choose columns"
            trigger={
              <>
                <Columns3 aria-hidden="true" /> Columns
              </>
            }
            triggerClassName={buttonVariants({
              variant: "outline",
              size: "sm",
              className: "h-9",
            })}
          >
            {(close) => (
              <>
                <div className="max-h-72 space-y-3 overflow-y-auto">
                  {(
                    [
                      ["Position", undefined],
                      ["Model and scenarios", "model"],
                    ] as const
                  ).map(([label, group]) => (
                    <fieldset key={label}>
                      <legend className="mb-1 text-xs font-medium text-muted-foreground">
                        {label}
                      </legend>
                      {columns
                        .filter(
                          (column) =>
                            column.id !== "holding" && column.group === group,
                        )
                        .map(({ id, label }) => (
                          <label
                            key={id}
                            className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted"
                          >
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              checked={selected.includes(id)}
                              onChange={(event) =>
                                chooseColumns(
                                  event.target.checked
                                    ? [...selected, id]
                                    : selected.filter((item) => item !== id),
                                )
                              }
                            />
                            {label}
                          </label>
                        ))}
                    </fieldset>
                  ))}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => chooseColumns(defaultColumns)}
                  >
                    Reset columns
                  </Button>
                  <Button type="button" size="sm" onClick={close}>
                    Done
                  </Button>
                </div>
              </>
            )}
          </HoldingsPopover>
        </div>
        {withFilters && (
          <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2 text-xs">
            <p role="status" className="font-medium tabular-nums">
              {sorted.length} of {rows.length} matches
            </p>
            {active.map(({ column, filter }) => (
              <button
                key={column.id}
                type="button"
                aria-label={`Remove ${column.label} filter`}
                onClick={() => applyFilter(column.id)}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1.5 text-foreground hover:bg-primary/20"
              >
                <span className="truncate">
                  {column.label} · {holdingFilterLabel(column, filter)}
                </span>
                <X aria-hidden="true" className="size-3 shrink-0" />
              </button>
            ))}
            {active.length > 0 && (
              <Button
                className="ml-auto"
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setFilters({})}
              >
                Reset all filters
              </Button>
            )}
          </div>
        )}
        {needsModels && (!modelState.data || expectedMetrics) && (
          <p
            role="status"
            className="border-t px-3 py-2 text-xs text-muted-foreground"
          >
            {modelState.error ? (
              <>
                Model data is unavailable.{" "}
                <button
                  className="font-medium text-primary underline"
                  onClick={modelState.retry}
                >
                  Retry
                </button>
              </>
            ) : expectedMetrics ? (
              "Model types and metrics require the current API."
            ) : (
              "Loading accepted models…"
            )}
          </p>
        )}
        <div
          role="region"
          aria-label="Scrollable holdings table"
          tabIndex={0}
          className="relative overflow-x-auto overscroll-x-contain focus-visible:outline-ring"
        >
          <table
            aria-label="Portfolio holdings and current valuation"
            className="min-w-full border-separate border-spacing-0"
          >
            <thead>
              <tr>
                {visible.map((column) => {
                  const { id, label } = column;
                  const selectedSort = sortsBy.id === id;
                  const SortIcon = !selectedSort
                    ? ArrowDownUp
                    : sortDirection === "ascending"
                      ? ArrowUp
                      : ArrowDown;
                  const filter = filters[id];
                  return (
                    <th
                      key={id}
                      scope="col"
                      aria-sort={selectedSort ? sortDirection : undefined}
                      className={cn(
                        "border-y bg-muted px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground @min-[42rem]/holdings:px-3",
                        id === "holding" && "sticky left-0 z-[2]",
                        filter && "border-b-primary bg-muted/95",
                      )}
                    >
                      <div
                        className={cn(
                          "flex items-center",
                          id !== "holding" && "justify-end",
                        )}
                      >
                        <span title={column.title}>{label}</span>
                        <button
                          type="button"
                          className={cn(
                            headerButton,
                            selectedSort && "text-primary",
                          )}
                          aria-label={`Sort by ${label}`}
                          title={`Sort by ${label}`}
                          onClick={() =>
                            setSort({
                              id,
                              direction: selectedSort
                                ? sortDirection === "ascending"
                                  ? "descending"
                                  : "ascending"
                                : column.kind === "number" ||
                                    column.kind === "date"
                                  ? "descending"
                                  : "ascending",
                            })
                          }
                        >
                          <SortIcon className="size-3.5" aria-hidden="true" />
                        </button>
                        <HoldingsPopover
                          title={`Filter ${label}`}
                          buttonLabel={`Filter ${label}`}
                          trigger={
                            <Funnel
                              className={cn(
                                "size-3.5",
                                filter && "fill-current",
                              )}
                              aria-hidden="true"
                            />
                          }
                          triggerClassName={cn(
                            headerButton,
                            filter && "bg-primary/15 text-primary",
                          )}
                        >
                          {(close) => (
                            <HoldingsFilterForm
                              column={column}
                              values={searched.map(column.read)}
                              filter={filter}
                              onApply={(next) => applyFilter(id, next)}
                              close={close}
                            />
                          )}
                        </HoldingsPopover>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {page.items.map((entry) => (
                <HoldingRow
                  key={entry.row.listingId}
                  entry={entry}
                  overview={overview}
                  columns={visible}
                  onChooseModel={(modelId) =>
                    setChosenModels((current) => ({
                      ...current,
                      [entry.row.listingId]: modelId,
                    }))
                  }
                />
              ))}
            </tbody>
          </table>
        </div>
        {page.pages > 1 && (
          <div className="px-3 pb-3 @min-[30rem]/holdings:px-4">
            <ListPagination list={page} label="holdings" />
          </div>
        )}
        {sorted.length === 0 && (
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
