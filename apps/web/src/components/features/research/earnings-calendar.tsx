"use client";
import type { VisitorDirectory } from "@/lib/visitor-portfolio";
import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  ArrowUpRight,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";
import { marketDate, formatPercent } from "@/lib/display";
import { driverLabel, isCalendar, type Calendar } from "@/lib/research-hub";

import { useRouter } from "next/navigation";
import type { components } from "@portfolio/contracts";
import { useMemo } from "react";
type PublishedCalendar = components["schemas"]["VisitorCalendar"];
type Entry = Calendar["events"][number];
type CalendarEvent =
  Entry | (PublishedCalendar["events"][number] & { company: string });
const today = () => new Date().toISOString().slice(0, 10);
const monthLabel = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
function shift(month: string, n: number) {
  const d = new Date(month + "-01");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
function reported(a: Entry["actuals"][number]) {
  return a.unit.toLowerCase() === "ratio"
    ? formatPercent(a.value, 2)
    : new Intl.NumberFormat("en", {
        notation: "compact",
        maximumFractionDigits: 2,
      }).format(Number(a.value)) +
        " " +
        a.unit;
}
function EventDetail({ event: e }: { event: CalendarEvent }) {
  return (
    <aside
      aria-label="Filing details"
      className="min-w-0 space-y-4 rounded-xl border bg-card p-4 text-sm"
    >
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
        <span>{marketDate(e.day)}</span>
        <span className="rounded-full bg-primary/10 px-2 py-1 text-primary">
          {e.expected ? "Expected" : e.form}
        </span>
      </div>
      <div>
        {"company_id" in e ? (
          <>
            <Link
              href={`/portfolio/company/${e.company_id}${e.listing_id ? "?listing=" + e.listing_id : ""}`}
              className="text-lg font-semibold hover:underline"
            >
              {e.company}
            </Link>
            <p className="line-clamp-2 text-muted-foreground">{e.title}</p>
          </>
        ) : (
          <>
            <h3 className="text-lg font-semibold">{e.company}</h3>
            {e.expected && <p>Expected results</p>}
          </>
        )}
        {e.period_end && (
          <p className="mt-1 text-xs text-muted-foreground">
            Period ending {marketDate(e.period_end)}
          </p>
        )}
      </div>
      {"company_id" in e && (
        <>
          <section className="space-y-2 border-t pt-3">
            <h3 className="font-semibold">
              {e.captured_at ? "Pre-release" : "Current model"} · Base Y1
            </h3>
            {e.captured_at ? (
              <p className="text-xs text-muted-foreground">
                Saved {marketDate(e.captured_at)}
              </p>
            ) : (
              !e.expected && (
                <p className="text-xs text-muted-foreground">
                  No pre-release snapshot
                </p>
              )
            )}
            {e.assumptions.length ? (
              <dl className="space-y-2">
                {e.assumptions.map((a) => (
                  <div className="flex justify-between gap-2" key={a.field}>
                    <dt>{driverLabel(a.field)}</dt>
                    <dd className="font-semibold tabular-nums">
                      {a.unit === "ratio"
                        ? formatPercent(a.value, 2)
                        : a.value + " bn"}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-muted-foreground">No model inputs available</p>
            )}
          </section>
          {!e.expected && (
            <section className="space-y-2 border-t pt-3">
              <h3 className="font-semibold">Reported</h3>
              {e.actuals.length ? (
                <dl className="space-y-2">
                  {e.actuals.map((a, i) => (
                    <div className="flex justify-between gap-2" key={i}>
                      <dt>
                        {driverLabel(a.metric)}{" "}
                        <span className="text-xs text-muted-foreground">
                          {a.period}
                        </span>
                      </dt>
                      <dd className="text-right font-semibold tabular-nums">
                        {reported(a)}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-muted-foreground">
                  No figures linked to this filing
                </p>
              )}
            </section>
          )}
          {e.url && (
            <a
              href={e.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              {e.expected ? "Issuer calendar" : "View filing"}
              <ArrowUpRight size={14} />
            </a>
          )}
        </>
      )}
    </aside>
  );
}

export function EarningsCalendar({
  portfolio,
  shared,
  directory,
  todayMonth,
  basePath = "/portfolio/visitor?tab=calendar",
}: {
  portfolio?: string;
  shared?: PublishedCalendar;
  directory?: VisitorDirectory;
  todayMonth?: string;
  basePath?: string;
}) {
  const router = useRouter();
  const [localMonth, changeMonth] = useState(() => today().slice(0, 7));
  const month = shared?.month ?? localMonth;
  const setMonth = (next: string) =>
    shared
      ? router.push(basePath + "&month=" + next, { scroll: false })
      : changeMonth(next);
  const publishedEvents = useMemo(
    () =>
      directory
        ? directory.issuers
            .flatMap((i) =>
              i.filing_date?.startsWith(month + "-")
                ? [
                    {
                      name: i.name,
                      company: i.name,
                      day: i.filing_date,
                      ticker: i.listings[0]?.ticker ?? null,
                      form: "Filing" as const,
                      period_end: null,
                      expected: false,
                    },
                  ]
                : [],
            )
            .sort((a, b) => a.day.localeCompare(b.day))
        : shared?.events.map((event) => ({ ...event, company: event.name })),
    [shared, directory, month],
  );
  const [selected, select] = useState<CalendarEvent>();
  const [query, search] = useState("");
  const [results, filter] = useState(false);
  const state = useResearch(
    (portfolio ? "portfolios/" + portfolio : "universe") +
      "/earnings-calendar/" +
      month,
    isCalendar,
    0,
    !shared && !directory,
  );
  const events = (publishedEvents ?? state.data?.events ?? []).filter(
    (e) =>
      (!results ||
        e.expected ||
        ("actuals" in e && e.actuals.length) ||
        ["10-K", "10-Q", "20-F", "EARNINGS_RELEASE", "ANNUAL_REPORT"].includes(
          e.form,
        )) &&
      [e.company, e.ticker, e.form]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const active =
    selected && events.includes(selected)
      ? selected
      : (events.find((e) => e.day >= today()) ?? events[0]);
  const first = new Date(month + "-01");
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const days = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const group = days.get(event.day) ?? [];
    group.push(event);
    days.set(event.day, group);
  }
  return (
    <section aria-label="Earnings calendar" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            aria-label="Previous month"
            disabled={!!todayMonth && month <= shift(todayMonth, -12)}
            onClick={() => setMonth(shift(month, -1))}
          >
            <ChevronLeft />
          </Button>
          <h2 className="min-w-36 text-center text-lg font-semibold">
            {monthLabel.format(first)}
          </h2>
          <Button
            size="sm"
            variant="outline"
            aria-label="Next month"
            disabled={!!todayMonth && month >= shift(todayMonth, 12)}
            onClick={() => setMonth(shift(month, 1))}
          >
            <ChevronRight />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setMonth(todayMonth ?? today().slice(0, 7))}
          >
            Today
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <input
            type="search"
            aria-label="Filter filings"
            placeholder="Company, ticker or form"
            value={query}
            onChange={(e) => search(e.target.value)}
            className="h-9 min-w-0 rounded-lg border bg-card px-3"
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={results}
              onChange={(e) => filter(e.target.checked)}
            />
            Results only
          </label>
        </div>
      </div>
      {!publishedEvents && !state.data ? (
        <PendingOrError {...state} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-2 font-semibold">
              <CalendarDays size={15} />
              {portfolio || shared ? "Holdings" : "Universe"} · {events.length}{" "}
              events
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-primary" />
              Filed
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full bg-sky-500" />
              Expected
            </span>
          </div>
          {!events.length && (
            <p className="rounded-xl border bg-card p-4 text-sm">
              No matching filings or announced releases this month.
            </p>
          )}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
            <div className="grid max-h-72 overflow-auto rounded-xl border bg-card lg:max-h-none lg:grid-cols-7">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
                <div
                  key={day}
                  className="hidden bg-muted/60 p-2 text-center text-xs font-medium text-muted-foreground lg:block"
                >
                  {day}
                </div>
              ))}
              {Array.from(
                { length: Math.ceil((offset + count) / 7) * 7 },
                (_, i) => {
                  const n = i - offset + 1;
                  const day = month + "-" + String(n).padStart(2, "0");
                  const group = days.get(day) ?? [];
                  return (
                    <div
                      key={i}
                      className={`min-w-0 border-t p-1.5 lg:block lg:min-h-28 lg:border-r ${!group.length ? "hidden" : ""} ${n < 1 || n > count ? "bg-muted/40" : active?.day === day ? "bg-primary/5" : ""}`}
                    >
                      {n > 0 && n <= count && (
                        <div
                          className={
                            "mb-1 w-fit rounded-full px-1.5 text-xs leading-5 " +
                            (day === today()
                              ? "bg-primary text-primary-foreground"
                              : "text-muted-foreground")
                          }
                        >
                          {n}
                        </div>
                      )}
                      <div className="space-y-1 lg:max-h-28 lg:overflow-auto">
                        {group.map((e, j) => (
                          <button
                            key={j}
                            onMouseEnter={() => select(e)}
                            onFocus={() => select(e)}
                            onClick={() => select(e)}
                            aria-pressed={active === e}
                            aria-label={[e.company, e.form, e.day].join(" ")}
                            className={
                              "block w-full truncate rounded-md px-1.5 py-1 text-left text-xs font-semibold aria-pressed:ring-1 aria-pressed:ring-current aria-pressed:ring-inset " +
                              (e.expected
                                ? "bg-sky-500/10 text-sky-700 dark:text-sky-300"
                                : "bg-primary/10 text-primary")
                            }
                          >
                            {e.ticker || e.company}{" "}
                            <span className="font-normal">{e.form}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                },
              )}
            </div>
            {active && <EventDetail event={active} />}
          </div>
        </>
      )}
    </section>
  );
}
