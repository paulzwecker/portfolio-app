"use client";
import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { components } from "@portfolio/contracts";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { Metrics } from "./metrics";
import { PageSection } from "@/components/app/page-section";
import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import { TableSearch } from "@/components/app/table-search";
import { visitorHref } from "../portfolio-sections";
import { calendarDate, pct, shiftMonth } from "./format";
import { WeightBar } from "./summary";

type Data = components["schemas"];
const selectClass =
  "min-h-10 max-w-full rounded-lg border bg-card px-3 text-sm font-medium";
const emptyClass =
  "rounded-xl border bg-card p-5 text-sm text-muted-foreground";

export function Risk({
  view,
  summary,
}: {
  view: Data["VisitorRisk"];
  summary: Data["VisitorSummary"];
}) {
  const [order, setOrder] = useState<"volatility" | "annual_return">(
    "volatility",
  );
  const sorted = [...view.holdings].sort(
    (a, b) =>
      (b[order] === null ? -Infinity : Number(b[order])) -
      (a[order] === null ? -Infinity : Number(a[order])),
  );
  const rows = [view.portfolio, view.benchmark, ...sorted];
  return (
    <PageSection
      title="Risk"
      description={
        "Annualized weekly returns and volatility through " +
        calendarDate(view.through) +
        "."
      }
      actions={
        <nav
          className="flex items-center rounded-lg border bg-card p-1"
          aria-label="Risk period"
        >
          {["6M", "1Y", "3Y"].map((w) => (
            <Link
              aria-current={view.window === w ? "page" : undefined}
              prefetch={false}
              key={w}
              href={visitorHref("risk") + "&window=" + w}
              className="inline-flex min-h-9 items-center rounded-md px-3 text-sm font-medium text-muted-foreground aria-[current=page]:bg-muted aria-[current=page]:text-primary"
            >
              {w}
            </Link>
          ))}
        </nav>
      }
      contentClassName="space-y-5"
    >
      <Metrics
        items={[
          {
            label: "Portfolio volatility",
            value: pct(view.portfolio.volatility),
            note: "SPYY · " + pct(view.benchmark.volatility),
          },
          {
            label: "Annualized return",
            value: pct(view.portfolio.annual_return),
            note: "SPYY · " + pct(view.benchmark.annual_return),
          },
          {
            label: "Concentration",
            value: pct(summary.top_five),
            note: "Five largest exposures",
          },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Risk and return</h3>
        <select
          aria-label="Sort risk comparison"
          className={selectClass}
          value={order}
          onChange={(e) =>
            setOrder(
              e.target.value === "volatility" ? "volatility" : "annual_return",
            )
          }
        >
          <option value="volatility">Volatility ↓</option>
          <option value="annual_return">Return ↓</option>
        </select>
      </div>
      <ResponsiveDataTable
        caption="Risk and return"
        rows={rows}
        getRowKey={(row) => row.name + rows.indexOf(row)}
        columns={[
          {
            id: "name",
            header: "Investment",
            className: "w-[45%] font-medium",
            render: (r) => (
              <>
                {r.name}
                {r.ticker && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    {r.ticker}
                  </span>
                )}
              </>
            ),
          },
          {
            id: "volatility",
            header: "Volatility",
            className: "text-right",
            render: (r) => pct(r.volatility),
          },
          {
            id: "annual_return",
            header: "Annualized return",
            className: "text-right",
            render: (r) => pct(r.annual_return),
          },
        ]}
      />
    </PageSection>
  );
}

export function Calendar({
  view,
  today,
}: {
  view: Data["VisitorCalendar"];
  today: string;
}) {
  const [filter, setFilter] = useState("all");
  const events = view.events.filter(
    (e) => filter === "all" || (filter === "expected") === e.expected,
  );
  const days = Array.from(new Set(events.map((e) => e.day))).sort();
  return (
    <PageSection
      title="Earnings calendar"
      actions={
        <select
          aria-label="Filter filings"
          className={selectClass}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All events</option>
          <option value="reported">Reported</option>
          <option value="expected">Expected</option>
        </select>
      }
      contentClassName="space-y-3"
    >
      <nav
        aria-label="Month"
        className="flex items-center justify-between rounded-xl border bg-card px-2"
      >
        {([-1, 1] as const).map((offset) =>
          view.month === shiftMonth(today, 12 * offset) ? (
            <span
              aria-hidden
              key={offset}
              className={offset === 1 ? "order-3 size-11" : "size-11"}
            />
          ) : (
            <Link
              aria-label={offset === -1 ? "Previous month" : "Next month"}
              key={offset}
              prefetch={false}
              className={`flex size-11 items-center justify-center rounded-lg hover:bg-muted ${offset === 1 ? "order-3" : ""}`}
              href={
                visitorHref("calendar") +
                "&month=" +
                shiftMonth(view.month, offset)
              }
            >
              {offset === -1 ? (
                <ChevronLeft aria-hidden className="size-4" />
              ) : (
                <ChevronRight aria-hidden className="size-4" />
              )}
            </Link>
          ),
        )}
        <h3 className="order-2 font-semibold">
          {calendarDate(view.month, true)}
        </h3>
      </nav>
      {!days.length && (
        <p className={emptyClass}>
          No matching filings or announced results this month.
        </p>
      )}
      {days.map((day) => (
        <section
          key={day}
          className="grid items-start gap-3 sm:grid-cols-[9rem_1fr]"
        >
          <h3 className="pt-3 text-sm font-semibold">{calendarDate(day)}</h3>
          <ul className="divide-y rounded-xl border bg-card">
            {events
              .filter((e) => e.day === day)
              .map((e, index) => (
                <li
                  className="flex items-center justify-between gap-2 p-4 text-sm"
                  key={index}
                >
                  <div className="min-w-0 wrap-anywhere">
                    <p className="font-medium">{e.name}</p>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {[
                        e.ticker,
                        e.period_end
                          ? "Period ended " + calendarDate(e.period_end)
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs font-medium">
                    {e.expected ? "Expected results" : e.form}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </PageSection>
  );
}

export function Reviews({ view }: { view: Data["VisitorReview"] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All statuses");
  const rows = view.items
    .filter(
      (r) =>
        (filter === "All statuses" || r.status === filter) &&
        r.name.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""));
  const pager = useListPage(rows, query + ":" + filter, 12);
  return (
    <PageSection
      title="Review"
      description="Earnings review status for portfolio companies."
      actions={
        <>
          <TableSearch
            label="Filter by holding"
            placeholder="Find a holding"
            value={query}
            onChange={setQuery}
            resultCount={rows.length}
            totalCount={view.items.length}
          />
          <select
            aria-label="Review status"
            value={filter}
            className={selectClass}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option>All statuses</option>
            {Array.from(new Set(view.items.map((item) => item.status))).map(
              (status) => (
                <option key={status}>{status}</option>
              ),
            )}
          </select>
        </>
      }
    >
      {!rows.length ? (
        <p className={emptyClass}>No matching review items.</p>
      ) : (
        <ul
          className="grid gap-3 sm:grid-cols-2"
          aria-label="Portfolio review feed"
        >
          {pager.items.map((row, i) => (
            <li
              key={i}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"
            >
              <div className="min-w-0 wrap-anywhere">
                <h3 className="text-sm font-semibold">{row.name}</h3>
                {row.published && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Published {calendarDate(row.published)}
                  </p>
                )}
              </div>
              <span className="rounded-md bg-muted px-2.5 py-1 text-xs font-medium">
                {row.status}
              </span>
            </li>
          ))}
        </ul>
      )}
      <ListPagination label="review items" list={pager} />
    </PageSection>
  );
}

export function Transactions({ view }: { view: Data["VisitorTransactions"] }) {
  const months = Array.from(new Set(view.items.map((r) => r.month)));
  const page = useListPage(months, "months", 6);
  return (
    <PageSection
      title="Transaction history"
      description="Share of the month's bookings by activity type. Each booking counts equally."
    >
      {!months.length ? (
        <p className={emptyClass}>No recorded activity.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {page.items.map((month) => (
            <section key={month} className="rounded-xl border bg-card p-4">
              <h3 className="mb-2 font-semibold">
                {calendarDate(month, true)}
              </h3>
              <ul className="divide-y">
                {view.items
                  .filter((item) => item.month === month)
                  .map((item) => (
                    <li
                      className="grid grid-cols-2 items-center gap-2 py-3 text-sm"
                      key={item.kind}
                    >
                      <span className="capitalize">
                        {item.kind.toLowerCase().replaceAll("_", " ")}
                      </span>
                      <WeightBar weight={item.share} />
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <ListPagination list={page} label="months" />
    </PageSection>
  );
}
