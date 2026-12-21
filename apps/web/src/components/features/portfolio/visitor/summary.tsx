"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MetricCard } from "@/components/app/metric-card";
import { PageSection } from "@/components/app/page-section";
import { TableSearch } from "@/components/app/table-search";
import { ResponsiveDataTable } from "@/components/app/responsive-data-table";
import { companyHref, identifyHolding, linkStyle } from "./links";
import type {
  VisitorDirectory,
  VisitorPortfolio,
  VisitorSummary,
} from "@/lib/visitor-portfolio";
import { visitorHref } from "../portfolio-sections";
import { pct, calendarDate } from "./format";

export function WeightBar({ weight }: { weight: string | null }) {
  return (
    <div className="flex items-center justify-end gap-3">
      {weight !== null && (
        <div
          aria-hidden
          className="hidden h-2 flex-1 overflow-hidden rounded-full bg-muted sm:block"
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: weight + "%" }}
          />
        </div>
      )}
      <span className="min-w-16 text-right font-medium tabular-nums">
        {pct(weight)}
      </span>
    </div>
  );
}

export function Holdings({
  view,
  compact = false,
  directory,
}: {
  view: VisitorPortfolio;
  compact?: boolean;
  directory?: VisitorDirectory;
}) {
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState("weight");
  const rows = compact
    ? view.holdings.slice(0, 5)
    : view.holdings.filter((r) =>
        (r.name + " " + r.ticker)
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      );
  if (!compact && order === "name")
    rows.sort((a, b) => a.name.localeCompare(b.name));
  return (
    <PageSection
      title={compact ? "Largest holdings" : "Portfolio holdings"}
      description={
        compact
          ? "Share of the total portfolio, including cash."
          : "Weights include cash in the total. Only securities are listed."
      }
      actions={
        compact ? (
          <Link
            href={visitorHref("holdings")}
            prefetch={false}
            className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-primary"
          >
            All holdings <ArrowRight className="size-4" aria-hidden />
          </Link>
        ) : (
          <>
            <TableSearch
              label="Search holdings"
              placeholder="Find a holding"
              value={query}
              onChange={setQuery}
              resultCount={rows.length}
              totalCount={view.holdings.length}
            />
            <select
              aria-label="Order holdings"
              className="min-h-10 rounded-lg border bg-card px-2 text-sm"
              value={order}
              onChange={(e) => setOrder(e.target.value)}
            >
              <option value="weight">Weight ↓</option>
              <option value="name">Name A–Z</option>
            </select>
          </>
        )
      }
    >
      <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full table-fixed text-left text-sm">
          <caption className="sr-only">Securities by portfolio weight</caption>
          <thead className="border-b bg-muted/50 text-xs font-medium text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-3">
                Security
              </th>
              <th
                scope="col"
                className="w-[36%] px-4 py-3 text-right sm:w-[44%]"
              >
                Weight
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((h, i) => {
              const target = identifyHolding(directory, h);
              return (
                <tr key={h.ticker + i}>
                  <th
                    scope="row"
                    className="px-4 py-3 font-medium wrap-anywhere"
                  >
                    {target ? (
                      <Link
                        href={companyHref(target.issuer, target.listing)}
                        className={linkStyle}
                        prefetch={false}
                      >
                        {h.name}
                      </Link>
                    ) : (
                      h.name
                    )}
                    <span className="mt-0.5 block text-xs font-normal tracking-wide text-muted-foreground">
                      {h.ticker}
                    </span>
                  </th>
                  <td className="px-4 py-3">
                    <WeightBar weight={h.weight_percent} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && (
          <p className="p-5 text-sm text-muted-foreground">
            No matching holdings.
          </p>
        )}
      </div>
    </PageSection>
  );
}

export function Exposure({ view }: { view: VisitorSummary }) {
  const [area, setArea] = useState<"country" | "technology">("country");
  return (
    <PageSection
      title="Portfolio exposure"
      description="Share of invested value, excluding cash. Expand a row to see contributors."
      actions={
        <div
          className="flex rounded-lg border bg-card p-1"
          role="group"
          aria-label="Exposure type"
        >
          {(["country", "technology"] as const).map((key) => (
            <button
              type="button"
              className="min-h-9 rounded-md px-3 text-sm font-medium capitalize text-muted-foreground aria-pressed:bg-secondary aria-pressed:text-foreground"
              aria-pressed={key === area}
              key={key}
              onClick={() => setArea(key)}
            >
              {key}
            </button>
          ))}
        </div>
      }
    >
      <div className="divide-y rounded-xl border bg-card text-sm">
        {view[area].map((row) => (
          <details key={row.label} className="group px-4">
            <summary className="grid min-h-12 cursor-pointer grid-cols-[minmax(0,1fr)_36%] items-center gap-3 sm:grid-cols-2">
              <span className="font-medium wrap-anywhere">
                <span
                  aria-hidden
                  className="mr-2 inline-block text-primary group-open:rotate-90"
                >
                  ›
                </span>
                {row.label}
              </span>
              <WeightBar weight={row.weight} />
            </summary>
            <p className="pb-4 text-muted-foreground">
              {row.tickers.join(" · ")}
            </p>
          </details>
        ))}
        {!view[area].length && (
          <p className="p-4 text-muted-foreground">
            Exposure is unavailable for this valuation.
          </p>
        )}
      </div>
    </PageSection>
  );
}

export function Allocation({ view }: { view: VisitorSummary }) {
  const [targeted, setTargeted] = useState(false);
  const rows = [...view.allocations, view.cash].filter(
    (row) => !targeted || row.target !== null,
  );
  return (
    <PageSection
      title="Allocation"
      description="Current holdings and cash against accepted targets. The gap is target minus current weight in percentage points."
      actions={
        <button
          aria-pressed={targeted}
          type="button"
          onClick={() => setTargeted(!targeted)}
          className="min-h-10 rounded-lg border bg-card px-3 text-sm font-medium aria-pressed:border-primary aria-pressed:text-primary"
        >
          With targets only
        </button>
      }
    >
      {rows.length ? (
        <ResponsiveDataTable
          caption="Current and target weights"
          rows={rows}
          getRowKey={(row) => row.name + "-" + rows.indexOf(row)}
          columns={[
            {
              id: "name",
              header: "Holding",
              render: (r) => r.name,
              className: "w-[40%] font-medium",
            },
            {
              id: "current",
              header: "Current",
              className: "text-right",
              render: (r) => pct(r.weight),
            },
            {
              id: "target",
              header: "Target",
              className: "text-right",
              render: (r) => pct(r.target, "No target"),
            },
            {
              id: "gap",
              header: "Gap",
              className: "text-right",
              render: (r) =>
                r.gap === null ? (
                  "—"
                ) : (
                  <span
                    className={
                      Number(r.gap) === 0 ? "" : "font-medium text-primary"
                    }
                  >
                    {Number(r.gap) > 0 ? "+" : ""}
                    {r.gap} pp
                  </span>
                ),
            },
          ]}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          No target weights have been published for these holdings.
        </p>
      )}
    </PageSection>
  );
}

export function Strategy({ view }: { view: VisitorSummary }) {
  const policy = view.strategy;
  return (
    <div className="space-y-7">
      <PageSection
        title="Investment strategy"
        description={
          policy
            ? "Current investment criteria · " + calendarDate(policy.effective)
            : "No investment criteria have been recorded."
        }
      >
        {policy && (
          <div className="grid gap-3 sm:grid-cols-2">
            <MetricCard
              label="Required return"
              value={pct(policy.required_return)}
              note="Per year"
            />
            <MetricCard
              label="Position limit"
              value={pct(policy.max_position, "Not set")}
              note="Share of the portfolio"
            />
          </div>
        )}
      </PageSection>
      <PageSection
        title="Position sizing"
        description="The largest current allocations and the strategic cash target."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <MetricCard
            label="Largest five exposures"
            value={pct(view.top_five)}
          />
          <MetricCard
            label="Strategic cash"
            value={pct(view.cash.target, "No target")}
            note={"Current cash · " + pct(view.cash.weight)}
          />
        </div>
        <Link
          href={visitorHref("allocation")}
          prefetch={false}
          className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary"
        >
          Compare target weights <ArrowRight className="size-4" aria-hidden />
        </Link>
      </PageSection>
    </div>
  );
}
