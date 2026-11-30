"use client";

import {
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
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
    { length: amounts.length ? topTick - bottomTick + 1 : 0 },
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

function gainText(gain: number | null) {
  return gain === null ? "Mark unavailable" : euros.format(gain);
}

function GainChart({ history }: { history: GainHistory }) {
  const chartId = useId();
  const [period, setPeriod] = useState<Period>("All");
  const [selected, setSelected] = useState<number | null>(null);
  const { points, start, end, duration, x, y, paths, axisDate, ticks } =
    useMemo(() => gainWindow(history, period), [history, period]);
  const index = Math.min(selected ?? points.length - 1, points.length - 1);
  const point = points[index];
  const latest = points[points.length - 1];
  const pointX = x(point.time) / 10;
  const pointY = point.gain === null ? 0 : y(point.gain) / 2;

  function inspectPointer(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary) return;
    const plot = event.currentTarget.getBoundingClientRect();
    const time = start + (duration * (event.clientX - plot.left)) / plot.width;
    // Binary search keeps dragging inexpensive even across years of daily marks.
    let left = 0;
    let right = points.length - 1;
    while (left < right) {
      const middle = Math.floor((left + right) / 2);
      if (points[middle].time < time) left = middle + 1;
      else right = middle;
    }
    const previous = Math.max(0, left - 1);
    setSelected(
      Math.abs(points[previous].time - time) <=
        Math.abs(points[left].time - time)
        ? previous
        : left,
    );
  }

  function inspectKey(event: KeyboardEvent<HTMLDivElement>) {
    let next = index;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        next--;
        break;
      case "ArrowRight":
      case "ArrowUp":
        next++;
        break;
      case "PageDown":
        next -= 10;
        break;
      case "PageUp":
        next += 10;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = points.length - 1;
        break;
      case "Escape":
        setSelected(null);
        return;
      default:
        return;
    }
    event.preventDefault();
    setSelected(Math.max(0, Math.min(points.length - 1, next)));
  }

  return (
    <ChartContainer
      title="Cumulative security gain / loss"
      description={`${history.open_positions} current and ${history.closed_positions} exited positions`}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p
            className={`text-3xl font-semibold tracking-tight tabular-nums ${latest.gain === null || latest.gain === 0 ? "" : latest.gain > 0 ? "text-positive" : "text-negative"}`}
          >
            {gainText(latest.gain)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            As of {marketDate(latest.day)}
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
          <div
            role="slider"
            tabIndex={0}
            aria-label="Inspect a performance date"
            aria-describedby={`${chartId}-help`}
            aria-valuemin={0}
            aria-valuemax={points.length - 1}
            aria-valuenow={index}
            aria-valuetext={`${marketDate(point.day)}, ${gainText(point.gain)}`}
            className="relative h-48 min-w-0 cursor-crosshair touch-pan-y select-none rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-56"
            onKeyDown={inspectKey}
            onFocus={() =>
              setSelected((previous) => previous ?? points.length - 1)
            }
            onBlur={() => setSelected(null)}
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return;
              event.currentTarget.focus({ preventScroll: true });
              event.currentTarget.setPointerCapture(event.pointerId);
              inspectPointer(event);
            }}
            onPointerMove={inspectPointer}
            onPointerUp={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                inspectPointer(event);
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
            }}
            onPointerLeave={(event) => {
              if (
                event.pointerType === "mouse" &&
                !event.currentTarget.hasPointerCapture(event.pointerId)
              )
                setSelected(null);
            }}
            onPointerCancel={() => setSelected(null)}
          >
            <span id={`${chartId}-help`} className="sr-only">
              Use the arrow keys to inspect each day. Home and End select the
              first and last day.
            </span>
            <svg
              viewBox="0 0 1000 200"
              preserveAspectRatio="none"
              className="h-full w-full"
              aria-hidden="true"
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
              {paths.length > 0 && (
                <line
                  x1="0"
                  x2="1000"
                  y1={y(0)}
                  y2={y(0)}
                  stroke="var(--muted-foreground)"
                  opacity=".55"
                  vectorEffect="non-scaling-stroke"
                />
              )}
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
              {selected !== null && (
                <line
                  x1={x(point.time)}
                  x2={x(point.time)}
                  y1="0"
                  y2="200"
                  stroke="var(--muted-foreground)"
                  opacity=".7"
                  strokeDasharray="3 4"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
            {paths.length === 0 && (
              <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-muted-foreground">
                No valued observations in this period.
              </p>
            )}
            {point.gain !== null && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card"
                style={{ left: `${pointX}%`, top: `${pointY}%` }}
              />
            )}
            {selected !== null && (
              <div
                role="tooltip"
                className="pointer-events-none absolute z-10 w-32 max-w-full rounded-md border bg-card px-2.5 py-1.5 text-xs text-card-foreground shadow-md"
                style={{
                  left: `clamp(0px, calc(${pointX}% - 4rem), max(0px, calc(100% - 8rem)))`,
                  top: `${pointY}%`,
                  transform:
                    pointY > 50
                      ? "translateY(calc(-100% - 8px))"
                      : "translateY(8px)",
                }}
              >
                <span className="block text-muted-foreground">
                  {marketDate(point.day)}
                </span>
                <strong className="block tabular-nums">
                  {gainText(point.gain)}
                </strong>
              </div>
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
          Cumulative gains include recorded net dividends and trade costs.
          Excludes cash balances, interest and account transfers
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
