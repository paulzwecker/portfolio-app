"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { dateOnly, formatNumber } from "@/lib/display";

type MixCategory = { id: string; label: string; href?: string };

export type MixPeriod = {
  end: string;
  period: string;
  asOf?: string;
  source: string;
  publisher?: string;
  slices: Array<{ id: string; label: string; share: number; amount?: number }>;
  issues: number;
  total?: number;
};

const colors = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "color-mix(in srgb, var(--chart-1) 54%, var(--card))",
  "color-mix(in srgb, var(--chart-2) 54%, var(--card))",
  "color-mix(in srgb, var(--chart-3) 54%, var(--card))",
  "color-mix(in srgb, var(--chart-4) 54%, var(--card))",
];

function shareLabel(share: number) {
  if (share > 0 && share < 0.05) return "<0.1%";
  return `${formatNumber(String(share), 1)}%`;
}

export function CompanyMixComparison({
  title,
  basis,
  sourceTitle,
  periods,
  categories,
  amountUnit,
  totalLabel = "Reported total",
}: {
  title: string;
  basis: string;
  sourceTitle?: string;
  periods: MixPeriod[];
  categories: MixCategory[];
  amountUnit?: string;
  totalLabel?: string;
}) {
  const [selectedEnd, setSelectedEnd] = useState(periods.at(-1)?.end);
  const viewport = useRef<HTMLDivElement>(null);
  const columns = periods.map((period) => {
    const slices = new Map(period.slices.map((slice) => [slice.id, slice]));
    const covered = period.slices.reduce((sum, slice) => sum + slice.share, 0);
    const exceedsScale = covered > 100.000001;
    return {
      ...period,
      slices,
      covered,
      exceedsScale,
      uncovered: exceedsScale ? null : covered >= 99.999999 ? 0 : 100 - covered,
    };
  });
  const selected =
    columns.find((period) => period.end === selectedEnd) ?? columns.at(-1);
  const visibleCategories = categories
    .map((category, index) => ({
      ...category,
      color: colors[index % colors.length],
    }))
    .filter((category) =>
      columns.some((period) => period.slices.has(category.id)),
    );

  useEffect(() => {
    const element = viewport.current;
    if (element) element.scrollLeft = element.scrollWidth - element.clientWidth;
  }, []);

  if (!selected) return null;
  return (
    <section
      className="min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5"
      aria-label={title}
    >
      <div>
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{basis}</p>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
        <p className="text-muted-foreground" aria-live="polite">
          <span className="font-semibold text-foreground">
            {selected.period}
          </span>
          {" · "}Ended{" "}
          <time dateTime={selected.end}>{dateOnly(selected.end)}</time>
        </p>
        <a
          href={selected.source}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          {sourceTitle ?? selected.publisher ?? "Source"}
          {selected.asOf && ` · ${dateOnly(selected.asOf)}`}
        </a>
      </div>
      <div
        ref={viewport}
        role="region"
        aria-label={`${title} by fiscal period`}
        tabIndex={0}
        className="overflow-x-auto rounded-lg border [scroll-padding-inline-start:6rem] focus-visible:outline-2 focus-visible:outline-ring sm:[scroll-padding-inline-start:11rem]"
      >
        <table
          className="w-full table-fixed border-separate border-spacing-0 text-xs tabular-nums"
          style={{ minWidth: `${6 + 4.5 * columns.length}rem` }}
        >
          <caption className="sr-only">
            {title} composition and values. Select a period to see its source.
          </caption>
          <colgroup>
            <col className="w-24 sm:w-44" />
            {columns.map((period) => (
              <col key={period.end} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 border-r border-b bg-card px-2 text-left align-bottom sm:px-3"
              >
                <div
                  aria-hidden="true"
                  className="flex h-28 flex-col justify-between pb-1 text-right text-[10px] font-medium text-muted-foreground"
                >
                  <span>100%</span>
                  <span>50%</span>
                  <span>0%</span>
                </div>
                <span className="flex min-h-11 items-center py-1 font-medium">
                  {amountUnit ? `Share · ${amountUnit}` : "Reported share"}
                </span>
              </th>
              {columns.map((period) => (
                <th scope="col" key={period.end} className="border-b p-0">
                  <button
                    type="button"
                    aria-pressed={selected.end === period.end}
                    onClick={(event) => {
                      setSelectedEnd(period.end);
                      event.currentTarget.scrollIntoView({
                        block: "nearest",
                        inline: "nearest",
                      });
                    }}
                    className="block w-full px-1 pt-2 hover:bg-muted/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:bg-primary/10"
                  >
                    <span
                      aria-hidden="true"
                      className="relative flex h-28 justify-center"
                    >
                      <span className="absolute inset-x-0 top-0 border-t border-border/70" />
                      <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
                      <span className="absolute inset-x-0 bottom-0 border-b border-border" />
                      {period.exceedsScale ? (
                        <span className="self-center text-xs text-warning">
                          Check shares
                        </span>
                      ) : (
                        <span
                          className="relative flex h-full w-4/5 max-w-14 flex-col-reverse overflow-hidden rounded-sm"
                          style={{
                            background:
                              "repeating-linear-gradient(135deg, var(--muted), var(--muted) 4px, var(--border) 4px, var(--border) 5px)",
                          }}
                        >
                          {visibleCategories.map(({ id, color }) => {
                            const share = period.slices.get(id)?.share;
                            if (!share) return null;
                            return (
                              <span
                                key={id}
                                className="w-full shrink-0"
                                style={{
                                  backgroundColor: color,
                                  height: `${share}%`,
                                }}
                              />
                            );
                          })}
                        </span>
                      )}
                    </span>
                    <span className="flex min-h-11 items-center justify-center py-1 leading-tight">
                      {period.period}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleCategories.map(({ id, label, href, color }) => (
              <tr key={id}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-r border-b bg-card px-2 py-2 text-left font-medium sm:px-3"
                >
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: color }}
                    />
                    {href ? (
                      <Link
                        href={href}
                        aria-label={`View ${label} historical trend`}
                        className="text-primary underline-offset-4 hover:underline"
                      >
                        {label}
                      </Link>
                    ) : (
                      label
                    )}
                  </div>
                </th>
                {columns.map((period) => {
                  const slice = period.slices.get(id);
                  return (
                    <td
                      key={period.end}
                      className={`border-b px-1 py-2 text-center ${selected.end === period.end ? "bg-primary/10" : ""}`}
                    >
                      {slice ? (
                        <>
                          <span className="font-medium">
                            {shareLabel(slice.share)}
                          </span>
                          {slice.amount !== undefined && (
                            <span className="block text-muted-foreground">
                              {formatNumber(String(slice.amount), 1)}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          —<span className="sr-only"> Unavailable</span>
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            {amountUnit && (
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-r border-b bg-card px-2 py-2 text-left font-medium sm:px-3"
                >
                  {totalLabel}
                </th>
                {columns.map((period) => (
                  <td
                    key={period.end}
                    className={`border-b px-1 py-2 text-center ${selected.end === period.end ? "bg-primary/10" : ""}`}
                  >
                    {formatNumber(
                      period.total === undefined ? null : String(period.total),
                      1,
                      "—",
                    )}
                  </td>
                ))}
              </tr>
            )}
            <tr>
              <th
                scope="row"
                className="sticky left-0 z-10 border-r bg-card px-2 py-2 text-left font-normal text-muted-foreground sm:px-3"
              >
                Uncovered share
              </th>
              {columns.map((period) => (
                <td
                  key={period.end}
                  className={`px-1 py-2 text-center text-muted-foreground ${selected.end === period.end ? "bg-primary/10" : ""}`}
                >
                  {period.uncovered === null ? (
                    <span className="text-warning">
                      {shareLabel(period.covered)} reported
                    </span>
                  ) : (
                    shareLabel(period.uncovered)
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        Shading shows share outside the available categories. Figures may be
        rounded.
        {columns.some((period) => period.exceedsScale) &&
          " Charts omit periods where reported shares exceed 100%."}
        {selected.issues > 0 &&
          ` ${selected.issues} ${selected.issues === 1 ? "category has" : "categories have"} conflicting or invalid figures in ${selected.period}.`}
      </p>
    </section>
  );
}
