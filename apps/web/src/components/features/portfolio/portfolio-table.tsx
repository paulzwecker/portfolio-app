"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  Columns3,
  Funnel,
  Search,
  X,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { cn } from "@/lib/utils";
import type { SortDirection } from "./portfolio-data";
import { usePortfolioSession } from "./portfolio-session";
import {
  TablePopover,
  ColumnFilterForm,
  columnFilterLabel,
  matchesColumnFilter,
  type ColumnFilter,
} from "./table-filters";

export type TableColumn<Row> = {
  id: string;
  label: string;
  kind: "number" | "date" | "category" | "text";
  read: (entry: Row) => string | null;
  sortValue?: (entry: Row) => string | null;
  currency?: (entry: Row) => string | null;
  display?: (value: string, entry: Row) => string;
  title?: string;
  align?: "left";
  unit?: string;
  signed?: boolean;
  multiple?: boolean;
  group?: string;
};

const preferenceEvent = "portfolio:table-columns";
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

function columnSelection(stored: string, defaults: string[]): string[] {
  try {
    const list: unknown = JSON.parse(stored);
    if (Array.isArray(list) && list.every((id) => typeof id === "string"))
      return list;
  } catch {
    // Use the table defaults when there is no readable preference.
  }
  return defaults;
}

export function usePortfolioTable(
  preference: string,
  defaults: string[],
  initialSort: string,
  direction: SortDirection = "descending",
) {
  const stored = useSyncExternalStore(
    subscribeColumns,
    () => readColumns(preference),
    () => "",
  );
  const [localColumns, setLocalColumns] = useState<string[] | null>(null);
  const [sort, setSort] = usePortfolioSession(preference + ":sort", {
    id: initialSort,
    direction,
  });
  const [search, setSearch] = usePortfolioSession(preference + ":search", "");
  const [filters, setFilters] = usePortfolioSession<
    Record<string, ColumnFilter>
  >(preference + ":filters", {});
  const selected = localColumns ?? columnSelection(stored, defaults);
  function chooseColumns(ids: string[]) {
    try {
      window.localStorage.setItem(preference, JSON.stringify(ids));
      window.dispatchEvent(new Event(preferenceEvent));
      setLocalColumns(null);
    } catch {
      setLocalColumns(ids);
    }
  }
  function applyFilter(id: string, filter?: ColumnFilter) {
    setFilters((current) => {
      const next = { ...current };
      if (filter) next[id] = filter;
      else delete next[id];
      return next;
    });
  }
  return {
    preference,
    defaults,
    selected,
    sort,
    setSort,
    search,
    setSearch,
    filters,
    setFilters,
    chooseColumns,
    applyFilter,
  };
}

export function PortfolioTable<Row>({
  controls,
  columns,
  rows,
  pinned,
  groups,
  searchLabel,
  searchValues,
  tableLabel,
  paginationLabel,
  status,
  empty,
  noMatches,
  mobileSummary = false,
  trailing,
  dense = false,
  renderRow,
}: {
  controls: ReturnType<typeof usePortfolioTable>;
  columns: TableColumn<Row>[];
  rows: Row[];
  pinned: string;
  groups: ReadonlyArray<readonly [string, string | undefined]>;
  searchLabel: string;
  searchValues: (entry: Row) => (string | null | undefined)[];
  tableLabel: string;
  paginationLabel: string;
  status?: ReactNode;
  empty: string;
  noMatches: string;
  mobileSummary?: boolean;
  trailing?: string;
  dense?: boolean;
  renderRow: (
    entry: Row,
    columns: TableColumn<Row>[],
    compact: boolean,
    sorted: Row[],
  ) => ReactNode;
}) {
  const {
    preference,
    defaults: defaultColumns,
    selected,
    sort,
    setSort,
    search,
    setSearch,
    filters,
    setFilters,
    chooseColumns,
    applyFilter,
  } = controls;
  const [fullTable, setFullTable] = usePortfolioSession(
    mobileSummary ? preference + ":full-table" : null,
    false,
  );
  const position = usePortfolioSession(preference + ":page", {
    scope: "",
    page: 0,
  });
  const frame = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (!mobileSummary || !frame.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setNarrow(entry.contentRect.width < 576),
    );
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [mobileSummary]);
  const compact = mobileSummary && narrow && !fullTable;
  const visible = columns.filter(
    ({ id }) => id === pinned || selected.includes(id),
  );
  const displayed = compact
    ? visible.filter(({ id }) => id === pinned)
    : visible;
  const active = columns.flatMap((column) =>
    filters[column.id] ? [{ column, filter: filters[column.id] }] : [],
  );
  const sortsBy = visible.find(({ id }) => id === sort.id) ?? visible[0];
  const query = controls.search.trim().toLocaleLowerCase();
  const searched = query
    ? rows.filter((entry) =>
        searchValues(entry).some((value) =>
          value?.toLocaleLowerCase().includes(query),
        ),
      )
    : rows;
  const filtered = searched.filter((entry) =>
    active.every(({ column, filter }) =>
      matchesColumnFilter(
        column.read(entry),
        column,
        filter,
        column.currency?.(entry),
      ),
    ),
  );
  const sortDirection = sortsBy.id === sort.id ? sort.direction : "ascending";
  const sorted = !sort.id
    ? filtered
    : filtered.sort((a, b) => {
        const sortValue = sortsBy.sortValue ?? sortsBy.read;
        const left = sortValue(a);
        const right = sortValue(b);
        if (left === null) return right === null ? 0 : 1;
        if (right === null) return -1;
        if (sortsBy.currency) {
          const byCurrency = (sortsBy.currency(a) ?? "").localeCompare(
            sortsBy.currency(b) ?? "",
          );
          if (byCurrency) return byCurrency;
        }
        const comparison =
          sortsBy.kind === "number"
            ? Number(left) - Number(right)
            : left.localeCompare(right, undefined, { sensitivity: "base" });
        return sortDirection === "ascending" ? comparison : -comparison;
      });
  const page = useListPage(
    sorted,
    JSON.stringify([preference, search, sortsBy.id, sortDirection, filters]),
    12,
    position,
  );
  const withFilters = query || active.length > 0;
  return (
    <div
      ref={frame}
      className="@container/portfolio-table min-w-0 overflow-hidden rounded-xl border bg-card"
    >
      <div
        className={cn(
          "flex items-center justify-between gap-2 p-2.5 @min-[30rem]/portfolio-table:p-3",
          mobileSummary && "@max-[20rem]/portfolio-table:flex-wrap",
          mobileSummary && narrow && fullTable && "flex-wrap",
          dense && "p-2 @min-[30rem]/portfolio-table:p-2",
        )}
      >
        <div
          className={cn(
            "relative min-w-0 max-w-md flex-1",
            mobileSummary && "@max-[20rem]/portfolio-table:basis-full",
            mobileSummary &&
              narrow &&
              fullTable &&
              "max-w-none flex-[1_1_100%]",
          )}
        >
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            aria-label={searchLabel}
            placeholder={searchLabel}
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
        {mobileSummary && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 shrink-0 @min-[36rem]/portfolio-table:hidden"
            onClick={() => setFullTable(!fullTable)}
          >
            {fullTable ? "Summary" : "Full table"}
          </Button>
        )}
        <TablePopover
          title="Visible columns"
          buttonLabel="Choose columns"
          trigger={
            <>
              <Columns3 aria-hidden="true" /> Columns
            </>
          }
          triggerClassName={cn(
            buttonVariants({
              variant: "outline",
              size: "sm",
              className: "h-9",
            }),
            compact && "hidden",
          )}
        >
          {(close) => (
            <>
              <div className="max-h-72 space-y-3 overflow-y-auto">
                {groups.map(([label, group]) => (
                  <fieldset key={label}>
                    <legend className="mb-1 text-xs font-medium text-muted-foreground">
                      {label}
                    </legend>
                    {columns
                      .filter(
                        (column) =>
                          column.id !== pinned && column.group === group,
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
        </TablePopover>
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
                {column.label} · {columnFilterLabel(column, filter)}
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
      {status}
      <div
        role="region"
        aria-label={`Scrollable ${paginationLabel} table`}
        tabIndex={0}
        className="relative overflow-x-auto overscroll-x-contain focus-visible:outline-ring"
      >
        <table
          aria-label={tableLabel}
          className={cn(
            "min-w-full border-separate border-spacing-0",
            compact && "w-full table-fixed",
          )}
        >
          <thead>
            <tr>
              {displayed.map((column) => {
                const { id, label } = column;
                const selectedSort = !!sort.id && sortsBy.id === id;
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
                      "border-y bg-muted px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground @min-[42rem]/portfolio-table:px-3",
                      id === pinned && "sticky left-0 z-[2]",
                      dense &&
                        "px-0 @min-[32rem]/portfolio-table:px-1 @min-[42rem]/portfolio-table:px-1",
                      filter && "border-b-primary bg-muted/95",
                    )}
                  >
                    <div
                      className={cn(
                        "flex items-center",
                        dense &&
                          "@max-[32rem]/portfolio-table:grid @max-[32rem]/portfolio-table:grid-cols-[auto_auto] @max-[32rem]/portfolio-table:justify-center",
                        id !== pinned &&
                          column.align !== "left" &&
                          "justify-end",
                      )}
                    >
                      <span
                        title={column.title}
                        className={dense ? "col-span-2 text-center" : undefined}
                      >
                        {label}
                      </span>
                      <button
                        type="button"
                        className={cn(
                          headerButton,
                          dense && "size-6",
                          selectedSort && "text-primary",
                        )}
                        aria-label={`Sort by ${label}`}
                        title={
                          column.currency
                            ? `Sort by ${label} within each currency`
                            : `Sort by ${label}`
                        }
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
                      <TablePopover
                        title={`Filter ${label}`}
                        buttonLabel={`Filter ${label}`}
                        trigger={
                          <Funnel
                            className={cn("size-3.5", filter && "fill-current")}
                            aria-hidden="true"
                          />
                        }
                        triggerClassName={cn(
                          headerButton,
                          dense && "size-6",
                          filter && "bg-primary/15 text-primary",
                        )}
                      >
                        {(close) => (
                          <ColumnFilterForm
                            column={column}
                            values={searched.map(column.read)}
                            currencies={
                              column.currency && searched.map(column.currency)
                            }
                            filter={filter}
                            onApply={(next) => applyFilter(id, next)}
                            close={close}
                          />
                        )}
                      </TablePopover>
                    </div>
                  </th>
                );
              })}
              {trailing && !compact && (
                <th className="border-y bg-muted px-3 text-right text-xs font-medium text-muted-foreground">
                  {trailing}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {page.items.map((entry) =>
              renderRow(entry, displayed, compact, sorted),
            )}
          </tbody>
        </table>
      </div>
      {page.pages > 1 && (
        <div className="px-3 pb-3 @min-[30rem]/portfolio-table:px-4">
          <ListPagination list={page} label={paginationLabel} />
        </div>
      )}
      {sorted.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {rows.length ? noMatches : empty}
        </p>
      )}
    </div>
  );
}
