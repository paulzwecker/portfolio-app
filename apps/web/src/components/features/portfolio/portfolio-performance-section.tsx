"use client";

import { useId, useMemo, useState } from "react";
import { isGainHistory, type GainHistory } from "@/lib/domain-contracts";
import { marketDate } from "@/lib/display";
import { ChartContainer } from "@/components/app/chart-container";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";

const euros = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});

const axisEuros = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
  notation: "compact",
  maximumFractionDigits: 2,
});
const dayInMs = 86_400_000;
const periods = ["30D", "YTD", "1Y", "All"] as const;
type Period = (typeof periods)[number];

function gainWindow(history: GainHistory, period: Period) {
  const series = history.points
    .map((point) => ({
      day: point.day,
      time: Date.parse(point.day),
      gain: point.gain === null ? null : Number(point.gain),
    }))
    .sort((left, right) => left.time - right.time);
  const end = series[series.length - 1].time;
  const lastYear = new Date(end);
  lastYear.setUTCFullYear(lastYear.getUTCFullYear() - 1);
  const starts: Record<Period, number> = {
    "30D": end - 29 * dayInMs,
    YTD: Date.UTC(new Date(end).getUTCFullYear(), 0, 1),
    "1Y": lastYear.getTime(),
    All: series[0].time,
  };
  const points = series.filter((point) => point.time >= starts[period]);
  const start = points[0].time;
  const duration = end - start;
  const x = (time: number) =>
    duration ? (1000 * (time - start)) / duration : 500;
  const amounts = points.flatMap((point) =>
    point.gain === null ? [] : [point.gain],
  );
  const minGain = Math.min(0, ...amounts);
  const maxGain = Math.max(0, ...amounts);
  const roughStep = (maxGain - minGain) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep || 1));
  const step =
    ([1, 2, 5, 10].find((size) => size * magnitude >= roughStep) ?? 10) *
    magnitude;
  const bottomTick = Math.floor(minGain / step);
  const topTick = Math.ceil(maxGain / step);
  const low = bottomTick * step;
  const high = topTick * step;
  const ticks = Array.from(
    { length: topTick - bottomTick + 1 },
    (_, i) => (topTick - i) * step,
  );
  const y = (amount: number) =>
    high === low ? 100 : 8 + (184 * (high - amount)) / (high - low);
  const segments: Array<Array<{ x: number; y: number }>> = [];
  points.forEach((entry, i) => {
    if (entry.gain === null) return;
    if (!i || points[i - 1].gain === null) segments.push([]);
    segments[segments.length - 1].push({ x: x(entry.time), y: y(entry.gain) });
  });
  const axisDate = new Intl.DateTimeFormat(
    "en-GB",
    duration > 120 * dayInMs
      ? { month: "short", year: "2-digit", timeZone: "UTC" }
      : { day: "numeric", month: "short", timeZone: "UTC" },
  );
  const paths = segments.map((segment) => {
    const first = segment[0];
    const last = segment[segment.length - 1];
    const command = segment
      .map(
        (p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`,
      )
      .join(" ");
    return {
      firstX: first.x,
      area: `${command} L${last.x},${y(0)} L${first.x},${y(0)} Z`,
      // A single valued day still gets a visible rounded mark.
      line: segment.length === 1 ? `${command} l0.01,0` : command,
    };
  });
  return { points, start, end, duration, x, y, paths, axisDate, ticks };
}

function GainChart({ history }: { history: GainHistory }) {
  const chartId = useId();
  const [period, setPeriod] = useState<Period>("All");
  const [selected, setSelected] = useState<number | null>(null);
  const { points, start, end, duration, x, y, paths, axisDate, ticks } =
    useMemo(() => gainWindow(history, period), [history, period]);
  const index = Math.min(selected ?? points.length - 1, points.length - 1);
  const point = points[index];
  return (
    <ChartContainer
      title="Cumulative security gain / loss"
      description={`${history.open_positions} current and ${history.closed_positions} exited positions · including net dividends and trade costs.`}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p
            className={`text-3xl font-semibold tracking-tight tabular-nums ${point.gain === null || point.gain === 0 ? "" : point.gain > 0 ? "text-positive" : "text-negative"}`}
          >
            {point.gain === null
              ? "Mark unavailable"
              : euros.format(point.gain)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {marketDate(point.day)}
          </p>
        </div>
        <div
          role="group"
          aria-label="Performance chart period"
          className="flex gap-0.5 rounded-lg bg-muted p-1"
        >
          {periods.map((option) => (
            <button
              type="button"
              key={option}
              aria-pressed={period === option}
              onClick={() => {
                setPeriod(option);
                setSelected(null);
              }}
              className="min-h-8 rounded-md px-2.5 text-xs font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              {option}
            </button>
          ))}
        </div>
      </div>
      {paths.length === 0 ? (
        <p className="my-5 rounded-md bg-muted p-4 text-sm">
          No valued observations in this period.
        </p>
      ) : (
        <div className="mt-5">
          <div className="mb-2 text-xs font-medium text-muted-foreground">
            Gain / loss · EUR
          </div>
          <div className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3">
            <div
              aria-hidden="true"
              className="relative h-48 text-right text-xs text-muted-foreground tabular-nums sm:h-56"
            >
              <span className="invisible">
                {
                  ticks
                    .map((tick) => axisEuros.format(tick))
                    .sort((a, b) => b.length - a.length)[0]
                }
              </span>
              {ticks.map((tick) => (
                <span
                  key={tick}
                  style={{ top: `${y(tick) / 2}%` }}
                  className="absolute right-0 -translate-y-1/2"
                >
                  {axisEuros.format(tick)}
                </span>
              ))}
            </div>
            <div className="relative h-48 min-w-0 sm:h-56">
              <svg
                viewBox="0 0 1000 200"
                preserveAspectRatio="none"
                className="h-full w-full touch-pan-y"
                role="img"
                aria-label="Daily cumulative security gain and loss in euros. Gaps indicate unavailable marks."
                onPointerMove={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const time =
                    start +
                    (duration * (event.clientX - rect.left)) / rect.width;
                  let nearest = 0;
                  for (let i = 1; i < points.length; i++) {
                    if (
                      Math.abs(points[i].time - time) <
                      Math.abs(points[nearest].time - time)
                    )
                      nearest = i;
                  }
                  setSelected(nearest);
                }}
              >
                <defs>
                  <linearGradient
                    id={chartId}
                    x1="0"
                    x2="0"
                    y1="0"
                    y2="200"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop
                      offset={y(0) / 200}
                      stopColor={
                        ticks.length === 1
                          ? "var(--muted-foreground)"
                          : "var(--positive)"
                      }
                    />
                    <stop
                      offset={y(0) / 200}
                      stopColor={
                        ticks.length === 1
                          ? "var(--muted-foreground)"
                          : "var(--negative)"
                      }
                    />
                  </linearGradient>
                </defs>
                {ticks.map((tick) => (
                  <line
                    key={tick}
                    x1="0"
                    x2="1000"
                    y1={y(tick)}
                    y2={y(tick)}
                    stroke="var(--border)"
                    strokeDasharray="4 5"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                <line
                  x1="0"
                  x2="1000"
                  y1={y(0)}
                  y2={y(0)}
                  stroke="var(--muted-foreground)"
                  opacity=".55"
                  vectorEffect="non-scaling-stroke"
                />
                {paths.map((path) => (
                  <g key={path.firstX}>
                    <path
                      d={path.area}
                      fill={`url(#${chartId})`}
                      fillOpacity=".13"
                    />
                    <path
                      d={path.line}
                      fill="none"
                      stroke={`url(#${chartId})`}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                ))}
                <line
                  x1={x(point.time)}
                  x2={x(point.time)}
                  y1="0"
                  y2="200"
                  stroke="var(--muted-foreground)"
                  opacity=".65"
                  strokeDasharray="3 4"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              {point.gain !== null && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card"
                  style={{
                    left: `${x(point.time) / 10}%`,
                    top: `${y(point.gain) / 2}%`,
                  }}
                />
              )}
            </div>
            <div
              className={`col-start-2 mt-2 flex text-xs text-muted-foreground ${duration ? "justify-between" : "justify-center"}`}
            >
              <span>{axisDate.format(start)}</span>
              {duration > 2 * dayInMs && (
                <span>{axisDate.format((start + end) / 2)}</span>
              )}
              {duration > 0 && <span>{axisDate.format(end)}</span>}
            </div>
          </div>
        </div>
      )}
      <label className="mt-4 flex items-center gap-3 text-xs text-muted-foreground">
        Inspect date
        <input
          className="h-5 min-w-0 flex-1 accent-primary"
          type="range"
          aria-label="Inspect a performance date"
          aria-valuetext={`${marketDate(point.day)}: ${point.gain === null ? "Mark unavailable" : euros.format(point.gain)}`}
          min="0"
          max={points.length - 1}
          value={index}
          onChange={(event) => setSelected(Number(event.target.value))}
        />
      </label>
      {history.provisional.length > 0 && (
        <p className="mt-3 text-xs text-warning">
          Provisional · dividend review open for{" "}
          {history.provisional.join(", ")}.
        </p>
      )}
      <details className="mt-3 border-t pt-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer font-medium">
          What this chart includes
        </summary>
        <p className="mt-2 leading-relaxed">
          Values show cumulative gains through each date. Excludes cash
          balances, interest and account transfers
          {history.excluded.length
            ? `, plus ${history.excluded.join(", ")}`
            : ""}
          . Reference closes and FX carry forward for up to seven calendar days.
          Gaps indicate unavailable marks.
        </p>
      </details>
    </ChartContainer>
  );
}

export function PortfolioPerformanceSection({ id }: { id: string }) {
  const state = useResearch(`portfolios/${id}/gain-history`, isGainHistory);
  return (
    <section id="portfolio-performance">
      {state.data === undefined ? (
        <PendingOrError error={state.error} retry={state.retry} />
      ) : state.data?.portfolio_id === id ? (
        <GainChart history={state.data} />
      ) : (
        <EmptyState
          title="Historical portfolio performance is unavailable"
          description="A reconciled securities history has yet to be published for this portfolio."
        />
      )}
    </section>
  );
}
