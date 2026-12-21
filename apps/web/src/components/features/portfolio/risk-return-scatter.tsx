"use client";

import { useState } from "react";
import { usePortfolioSession } from "./portfolio-session";
import { formatNumber, formatPercent, dateOnly } from "@/lib/display";
import { cn } from "@/lib/utils";
import type { RiskPoint } from "@/lib/portfolio-risk";

type PlotPoint = Omit<RiskPoint, "observations"> & { observations?: number };
export type ScatterSeries = {
  key: string;
  kind: "portfolio" | "benchmark" | "holding";
  point: PlotPoint;
  color: string;
};

const percentage = (value: string | null | undefined) =>
  formatPercent(value ?? null, 2, "Unavailable");
const number = (value: string | null | undefined) =>
  formatNumber(value ?? null, 2);

function shortLabel(series: ScatterSeries) {
  return series.kind === "holding"
    ? (series.point.ticker ?? series.point.label)
    : series.point.label;
}

function axis(values: number[]) {
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const unrounded = Math.max((high - low) / 4, 0.01);
  const power = 10 ** Math.floor(Math.log10(unrounded));
  const step =
    ([1, 2, 2.5, 5, 10].find((factor) => factor * power >= unrounded) ?? 10) *
    power;
  const start = Math.floor(low / step);
  const end = Math.max(start + 1, Math.ceil(high / step));
  const ticks = Array.from(
    { length: end - start + 1 },
    (_, index) => (start + index) * step,
  );
  return {
    ticks,
    position: (value: number) => ((value / step - start) / (end - start)) * 100,
  };
}

function PointMarker({
  series,
  active,
}: {
  series: ScatterSeries;
  active?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block shrink-0 border border-background",
        series.kind === "benchmark"
          ? "size-3 rotate-45 rounded-[2px]"
          : "rounded-full",
        series.kind === "portfolio" && "size-3.5",
        series.kind === "holding" && "size-2.5",
        active && "ring-2 ring-ring ring-offset-2 ring-offset-card",
      )}
      style={{ backgroundColor: series.color }}
    />
  );
}

export function hasRiskPoint(point: PlotPoint) {
  return point.annual_return != null && point.annual_volatility != null;
}

export function RiskReturnScatter({
  portfolioId,
  series,
  expectedWeeks,
  minimumWeeks,
}: {
  portfolioId: string;
  series: ScatterSeries[];
  expectedWeeks?: number;
  minimumWeeks?: number;
}) {
  const [picked, setPicked] = usePortfolioSession(
    `portfolio:risk:${portfolioId}:series`,
    "portfolio",
  );
  const [hovered, setHovered] = useState<string>();
  const active =
    series.find((item) => item.key === (hovered ?? picked)) ?? series[0];
  const plotted = series.filter(({ point }) => hasRiskPoint(point));
  const x = axis(plotted.map(({ point }) => Number(point.annual_volatility)));
  const y = axis(plotted.map(({ point }) => Number(point.annual_return)));

  return (
    <div className="space-y-4">
      {plotted.length ? (
        <figure aria-label="Risk–return scatter" className="min-w-0 px-1 pt-1">
          <figcaption className="pl-1 text-xs font-medium text-muted-foreground">
            Annualized return
          </figcaption>
          <div className="relative ml-10 mr-3 mt-4 h-56 border-b border-l sm:ml-12 sm:h-72">
            {y.ticks.map((value) => (
              <div
                key={value}
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 border-t",
                  value === 0
                    ? "border-muted-foreground/45"
                    : "border-dashed border-border/75",
                )}
                style={{ bottom: `${y.position(value)}%` }}
              >
                <span className="absolute right-full top-0 mr-2 -translate-y-1/2 text-[10px] tabular-nums text-muted-foreground sm:text-xs">
                  {formatPercent(String(value), 1)}
                </span>
              </div>
            ))}
            {x.ticks.map((value) => (
              <div
                key={value}
                aria-hidden="true"
                className="absolute inset-y-0 border-l border-dashed border-border/75"
                style={{ left: `${x.position(value)}%` }}
              >
                <span className="absolute top-full mt-2 -translate-x-1/2 text-[10px] tabular-nums text-muted-foreground sm:text-xs">
                  {formatPercent(String(value), 1)}
                </span>
              </div>
            ))}
            {plotted.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-label={`Inspect ${item.point.label}${item.kind === "holding" ? ` · ${shortLabel(item)} ${item.point.venue ?? ""}` : ""}`}
                aria-pressed={picked === item.key}
                className={cn(
                  "absolute grid size-8 -translate-x-1/2 translate-y-1/2 place-items-center rounded-full focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-ring",
                  active?.key === item.key
                    ? "z-20"
                    : item.kind === "holding"
                      ? "z-0"
                      : "z-10",
                )}
                style={{
                  left: `${x.position(Number(item.point.annual_volatility))}%`,
                  bottom: `${y.position(Number(item.point.annual_return))}%`,
                }}
                onMouseEnter={() => setHovered(item.key)}
                onMouseLeave={() => setHovered(undefined)}
                onFocus={() => setHovered(item.key)}
                onBlur={() => setHovered(undefined)}
                onClick={() => setPicked(item.key)}
              >
                <PointMarker series={item} active={active?.key === item.key} />
              </button>
            ))}
          </div>
          <p className="ml-10 mt-7 text-center text-xs font-medium text-muted-foreground">
            Annualized volatility
          </p>
        </figure>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {minimumWeeks
            ? `This period needs at least ${minimumWeeks} eligible weekly returns to plot a series.`
            : "No eligible weekly returns for this period."}
        </p>
      )}
      <div
        role="group"
        aria-label="Series details"
        className="flex flex-wrap gap-1.5"
      >
        {series.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={picked === item.key}
            aria-label={`Show details for ${item.point.label}${item.kind === "holding" ? ` · ${shortLabel(item)} ${item.point.venue ?? ""}` : ""}`}
            className="inline-flex min-h-8 items-center gap-2 rounded-full border px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted aria-pressed:border-primary/45 aria-pressed:bg-primary/10 aria-pressed:text-foreground"
            onClick={() => {
              setHovered(undefined);
              setPicked(item.key);
            }}
          >
            <PointMarker series={item} /> {shortLabel(item)}
            {!hasRiskPoint(item.point) && " · limited history"}
          </button>
        ))}
      </div>
      {active && (
        <RiskPointDetails item={active} expectedWeeks={expectedWeeks} />
      )}
    </div>
  );
}

function RiskPointDetails({
  item,
  expectedWeeks,
}: {
  item: ScatterSeries;
  expectedWeeks?: number;
}) {
  const point = item.point;
  const fields = [
    ["Annualized return", percentage(point.annual_return)],
    ["Annualized volatility", percentage(point.annual_volatility)],
    ["Sharpe", number(point.sharpe)],
    ["Beta vs. SPYY", number(point.beta)],
    ["Annualized alpha", percentage(point.annual_alpha)],
  ];
  return (
    <section
      aria-label="Selected risk series"
      className="space-y-3 rounded-lg border bg-muted/35 px-3 py-3.5 sm:px-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-1.5">
        <h4 className="flex items-center gap-2 font-semibold">
          <PointMarker series={item} /> {point.label}
          {item.kind === "holding" &&
            ` · ${point.ticker}${point.venue ? " · " + point.venue : ""}`}
        </h4>
        <p className="text-xs tabular-nums text-muted-foreground">
          {expectedWeeks != null &&
            `${point.observations ?? 0} / ${expectedWeeks} weeks`}
          {point.first_week &&
            point.last_week &&
            ` · ${dateOnly(point.first_week)} to ${dateOnly(point.last_week)}`}
        </p>
      </div>
      {!hasRiskPoint(point) && (
        <p className="text-xs text-warning">
          This series has too few eligible weeks for the selected period.
        </p>
      )}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
