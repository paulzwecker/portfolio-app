"use client";
import { useState } from "react";
import { ListPagination, useListPage } from "@/components/app/list-pagination";
import { PageSection } from "@/components/app/page-section";
import { TableSearch } from "@/components/app/table-search";
import { PaperFigure } from "@/components/editor/paper-figures";
import { frequency } from "@/components/editor/paper";
import type { VisitorSeries } from "@/lib/visitor-portfolio";
import { calendarDate } from "./format";
import { selectStyle } from "./links";

export function Empty({ children }: { children: string }) {
  return (
    <p
      role="status"
      className="rounded-xl border bg-card p-5 text-sm text-muted-foreground"
    >
      {children}
    </p>
  );
}
export function money(value: string | null, unit: string) {
  return value === null
    ? "Unavailable"
    : new Intl.NumberFormat("en-GB", {
        style: "currency",
        currency: unit,
        maximumFractionDigits: 2,
      }).format(Number(value));
}
function graph(
  title: string,
  rows: VisitorSeries[],
  limit: number,
  type = "line",
) {
  const config = {
    title,
    kind: "chart",
    keys: rows.map((r) => r.key),
    type,
    limit,
  };
  return (
    <PaperFigure key={JSON.stringify(config)} raw={JSON.stringify(config)} />
  );
}
export function History({ series }: { series: VisitorSeries[] }) {
  const rows = series.filter((s) => frequency(s.key) === "price");
  const [limit, change] = useState(252);
  return (
    <PageSection
      title="Price and fair value"
      description="Split-adjusted closes and recorded valuations in the listing currency."
      actions={
        rows.length > 0 && (
          <select
            aria-label="Price history"
            className={selectStyle}
            value={limit}
            onChange={(e) => change(Number(e.target.value))}
          >
            {[63, 126, 252, 756, 1300].map((n) => (
              <option key={n} value={n}>
                {n === 1300 ? "All available" : "Last " + n + " dates"}
              </option>
            ))}
          </select>
        )
      }
    >
      {rows.length ? (
        graph("Value per share", rows.slice(0, 10), limit)
      ) : (
        <Empty>No price history is shared for this listing.</Empty>
      )}
    </PageSection>
  );
}

function source(row: VisitorSeries) {
  return row.points[0]?.source ?? "Reported";
}
function period(row: VisitorSeries) {
  return frequency(row.key);
}
function number(value: string) {
  return Number(value).toLocaleString("en-GB", { maximumSignificantDigits: 6 });
}

export function Statements({
  series,
  mix = false,
}: {
  series: VisitorSeries[];
  mix?: boolean;
}) {
  const options = mix
    ? [["segment", "Segments & operating data"]]
    : [
        ["annual", "Annual"],
        ["quarterly", "Quarterly"],
        ["segment", "Operating KPIs"],
      ];
  const [cadence, choose] = useState(
    options.find(([id]) => series.some((s) => period(s) === id))?.[0] ??
      options[0][0],
  );
  const rows = series.filter((s) => period(s) === cadence);
  return (
    <PageSection
      title={mix ? "Business mix" : "Financials & operating KPIs"}
      description={
        mix
          ? "Compare reported segments, geographic exposure and operating measures."
          : "Reported results, consensus, guidance and accepted projections where available."
      }
      actions={
        !mix && (
          <select
            className={selectStyle}
            aria-label="Reporting period"
            value={cadence}
            onChange={(e) => choose(e.target.value)}
          >
            {options.map(([id, text]) => (
              <option key={id} value={id}>
                {text}
              </option>
            ))}
          </select>
        )
      }
    >
      {rows.length ? (
        <Comparison key={cadence} rows={rows} />
      ) : (
        <Empty>No observations are available for this view.</Empty>
      )}
    </PageSection>
  );
}

function Comparison({ rows }: { rows: VisitorSeries[] }) {
  const [picks, set] = useState([
    rows.find((s) => /^revenue$|^net sales$/i.test(s.label))?.key ??
      rows[0].key,
  ]);
  const selected = rows.filter((s) => picks.includes(s.key));
  const [query, search] = useState("");
  const [kind, present] = useState("bar");
  const [origin, filter] = useState("");
  const sources = [...new Set(rows.map(source))];
  const visible = rows.filter(
    (s) =>
      (!origin || source(s) === origin) &&
      [s.label, s.unit, source(s)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const history = useListPage(
    [...new Set(visible.flatMap((s) => s.points.map((p) => p.day)))]
      .sort()
      .reverse(),
    JSON.stringify([origin, query]),
    12,
  );
  const days = history.items;
  const unit = selected[0]?.unit;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">
          Compare up to five series with the same unit.
        </span>
        <select
          className={selectStyle}
          value={kind}
          aria-label="Chart type"
          onChange={(e) => present(e.target.value)}
        >
          <option value="bar">Bars</option>
          <option value="line">Lines</option>
          <option value="area">Area</option>
        </select>
      </div>
      {selected.length ? (
        graph("Selected metrics", selected, 24, kind)
      ) : (
        <Empty>Select a metric below to start a chart.</Empty>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <TableSearch
          label="Search metrics"
          value={query}
          onChange={search}
          placeholder="Find a metric"
          resultCount={visible.length}
          totalCount={rows.length}
        />
        {sources.length > 1 && (
          <select
            className={selectStyle}
            value={origin}
            aria-label="Source"
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All sources</option>
            {sources.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
      </div>
      {visible.length ? (
        <div
          className="max-h-[34rem] overflow-auto rounded-xl border bg-card"
          role="region"
          aria-label="Financial and operating data"
          tabIndex={0}
        >
          <table className="w-full text-right text-xs tabular-nums">
            <caption className="sr-only">
              Latest reported and forecast periods. Select rows to chart.
            </caption>
            <thead className="sticky top-0 z-10 bg-muted">
              <tr>
                <th
                  className="sticky left-0 bg-muted px-3 py-3 text-left"
                  scope="col"
                >
                  Metric
                </th>
                {days.map((d) => (
                  <th className="min-w-28 px-3 py-3" key={d} scope="col">
                    {calendarDate(d)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {visible.map((s) => {
                const checked = picks.includes(s.key);
                const replace =
                  !checked &&
                  (picks.length >= 5 || (!!unit && s.unit !== unit));
                const values = new Map(s.points.map((p) => [p.day, p.value]));
                return (
                  <tr key={s.key} className={checked ? "bg-primary/5" : ""}>
                    <th scope="row" className="sticky left-0 bg-card text-left">
                      <button
                        type="button"
                        aria-pressed={checked}
                        className="block min-h-12 w-[42vw] max-w-72 px-3 py-2 text-left font-medium wrap-anywhere hover:bg-muted"
                        onClick={() =>
                          set(
                            checked
                              ? picks.filter((k) => k !== s.key)
                              : replace
                                ? [s.key]
                                : [...picks, s.key],
                          )
                        }
                      >
                        <span className={checked ? "text-primary" : ""}>
                          {s.label}
                        </span>
                        <span className="mt-1 block text-[11px] font-normal text-muted-foreground">
                          {source(s)} · {s.unit} ·{" "}
                          {checked
                            ? "Selected"
                            : replace
                              ? "Show alone"
                              : "Compare"}
                        </span>
                      </button>
                    </th>
                    {days.map((d) => (
                      <td className="px-3 py-2" key={d}>
                        {values.has(d) ? number(values.get(d)!) : "—"}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No matching metrics.</Empty>
      )}
      <ListPagination label="reporting dates" list={history} />
    </div>
  );
}
