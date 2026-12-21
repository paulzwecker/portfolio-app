"use client";
import { useState } from "react";
import type { components } from "@portfolio/contracts";
import { ChartContainer } from "@/components/app/chart-container";
import { PageSection } from "@/components/app/page-section";
import { Metrics } from "./metrics";
import { pct, calendarDate } from "./format";

type Period = components["schemas"]["VisitorPeriod"];
function Curve({ period, metric }: { period: Period; metric: 1 | 2 }) {
  const rows = period.points;
  const [hover, setHover] = useState<number | null>(null);
  const index = hover ?? rows.length - 1;
  const values = rows.flatMap((row) =>
    row[metric] === null ? [] : [Number(row[metric])],
  );
  if (!values.length)
    return (
      <p className="text-sm text-muted-foreground">
        No verified series available for this period.
      </p>
    );
  const high = Math.max(0, ...values),
    low = Math.min(0, ...values);
  const span = high - low || 1;
  const start = Date.parse(period.start),
    width = Date.parse(period.end) - start || 1;
  const x = (i: number) => (100 * (Date.parse(rows[i][0]) - start)) / width;
  const y = (value: number) => 5 + (90 * (high - value)) / span;
  const path = rows
    .map((row, i) =>
      row[metric] === null
        ? ""
        : (i && rows[i - 1][metric] !== null ? "L" : "M") +
          x(i) +
          "," +
          y(Number(row[metric])),
    )
    .join(" ");
  const selected = rows[index];
  const inspect = (fraction: number) => {
    let nearest = 0;
    for (let i = 1; i < rows.length; i++) {
      if (Math.abs(x(i) - fraction) < Math.abs(x(nearest) - fraction))
        nearest = i;
    }
    setHover(nearest);
  };
  return (
    <>
      <div className="mb-3 flex justify-between text-sm font-medium tabular-nums">
        <span>{calendarDate(selected[0])}</span>
        <output>{pct(selected[metric])}</output>
      </div>
      <div className="flex items-stretch gap-2 text-xs text-muted-foreground tabular-nums">
        <div
          aria-hidden
          className="flex flex-col justify-between py-1.5 text-right"
        >
          {[high, high - span / 2, high - span].map((tick) => (
            <span key={tick}>{tick.toFixed(2)}%</span>
          ))}
        </div>
        <div
          className="relative h-40 min-w-0 flex-1 touch-pan-y sm:h-56"
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            inspect((100 * (event.clientX - box.left)) / box.width);
          }}
          onPointerDown={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            inspect((100 * (event.clientX - box.left)) / box.width);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") setHover(null);
          }}
        >
          <svg
            aria-hidden
            className="size-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {[5, 50, 95].map((line) => (
              <line
                key={line}
                y1={line}
                y2={line}
                x2="100"
                stroke="var(--border)"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <line
              y1={y(0)}
              y2={y(0)}
              x2="100"
              stroke="var(--muted-foreground)"
              strokeDasharray="3 4"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={path}
              fill="none"
              stroke="var(--primary)"
              strokeWidth="2.25"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-px bg-primary/35"
            style={{ left: x(index) + "%" }}
          >
            {selected[metric] !== null && (
              <span
                className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-card"
                style={{ top: y(Number(selected[metric])) + "%" }}
              />
            )}
          </div>
          <input
            type="range"
            min={0}
            max={rows.length - 1}
            aria-label="Inspect a performance date"
            aria-valuetext={
              calendarDate(selected[0]) + " · " + pct(selected[metric])
            }
            value={index}
            onChange={(event) => setHover(Number(event.target.value))}
            className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:inset-x-0 focus-visible:bottom-0 focus-visible:w-full"
          />
        </div>
      </div>
      <div className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground">
        <span>{calendarDate(period.start)}</span>
        <span>{calendarDate(period.end)}</span>
      </div>
    </>
  );
}

export function Performance({ periods }: { periods: Period[] }) {
  const [selected, setSelected] = useState("1Y");
  const [metric, setMetric] = useState<1 | 2>(1);
  const current = periods.find((p) => p.period === selected) ?? periods.at(-1);
  return (
    <PageSection
      title="Portfolio performance"
      actions={
        current && (
          <select
            aria-label="Performance chart period"
            className="min-h-10 rounded-lg border bg-card px-3 text-sm font-medium"
            value={current.period}
            onChange={(e) => setSelected(e.target.value)}
          >
            {periods.map((p) => (
              <option key={p.period} value={p.period}>
                {p.period}
              </option>
            ))}
          </select>
        )
      }
      contentClassName="space-y-3"
    >
      {!current ? (
        <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
          No verified account return history available.
        </p>
      ) : (
        <>
          <Metrics
            items={[
              {
                label: "Time-weighted return",
                value: pct(current.total_return),
                note: "SPYY · " + pct(current.benchmark),
              },
              {
                label: "Annualized IRR",
                value: pct(current.annualized_irr),
                note: "Money-weighted return",
              },
              {
                label: "Maximum drawdown",
                value: pct(current.drawdown),
                note: "Peak to trough",
              },
            ]}
          />
          <ChartContainer
            title={metric === 1 ? "Cumulative return" : "Drawdown"}
            description="Account performance · Gaps indicate missing valuations."
            source={
              <div
                className="flex rounded-lg bg-muted p-1"
                role="group"
                aria-label="Performance metric"
              >
                {([1, 2] as const).map((key) => (
                  <button
                    type="button"
                    key={key}
                    className="min-h-9 rounded-md px-3 text-sm font-medium aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm"
                    aria-pressed={metric === key}
                    onClick={() => setMetric(key)}
                  >
                    {key === 1 ? "Return" : "Drawdown"}
                  </button>
                ))}
              </div>
            }
          >
            <Curve
              key={current.period + metric}
              period={current}
              metric={metric}
            />
          </ChartContainer>
        </>
      )}
    </PageSection>
  );
}
