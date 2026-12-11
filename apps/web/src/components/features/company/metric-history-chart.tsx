"use client";

import { useState, type PointerEvent, type ReactNode } from "react";
import { ChartContainer } from "@/components/app/chart-container";
import { ChartAxes, chartBounds } from "@/components/app/chart-axes";
import { useChartWidth } from "@/hooks/use-chart-width";
import { dateOnly, formatNumber, quantity } from "@/lib/display";
import type { DcfScenario } from "@/lib/domain-contracts";
import { fiscalHalf } from "./financial-statements/metric-outlook";

export type MetricHistoryPoint = {
  id: string;
  periodEnd: string;
  periodLabel: string;
  value: string;
  asOf?: string | null;
  asOfLabel?: string;
  source?: string | null;
};
export type MetricHistoryKind =
  "actual" | "consensus" | "estimate" | "guidance" | "model" | "research";
export type MetricHistoryCadence =
  "annual" | "half-year" | "quarterly" | "other";
export type MetricHistorySeries = {
  id: string;
  label: string;
  kind: MetricHistoryKind;
  points: MetricHistoryPoint[];
  modelScenario?: DcfScenario;
};
const seriesStyles: Record<
  MetricHistoryKind,
  { color: string; dash?: string }
> = {
  actual: { color: "var(--chart-1)" },
  consensus: { color: "var(--chart-2)", dash: "6 3" },
  estimate: { color: "var(--chart-3)", dash: "2 3" },
  guidance: { color: "var(--chart-4)", dash: "9 3 2 3" },
  model: { color: "var(--chart-5)", dash: "9 4" },
  research: { color: "var(--chart-4)", dash: "2 5" },
};
const modelCaseDashes = { BEAR: "3 4", BASE: undefined, BULL: "11 4" };

function seriesDash(line: Pick<MetricHistorySeries, "kind" | "modelScenario">) {
  return line.modelScenario
    ? modelCaseDashes[line.modelScenario]
    : seriesStyles[line.kind].dash;
}

const kindLabels: Record<MetricHistoryKind, string> = {
  actual: "Reported",
  guidance: "Management guidance",
  consensus: "Analyst consensus",
  estimate: "Analyst estimate",
  model: "Model",
  research: "Research forecast",
};

function fiscalTick(
  point: Pick<MetricHistoryPoint, "periodLabel" | "periodEnd"> & {
    showPeriodEnd?: boolean;
  },
) {
  const year = /\d{4}/.exec(point.periodLabel)?.[0].slice(-2);
  const quarter = /Q[1-4]/i.exec(point.periodLabel)?.[0].toUpperCase();
  const half = fiscalHalf(point.periodLabel);
  const suffix = point.showPeriodEnd
    ? ` · ${point.periodEnd.slice(5, 10)}`
    : "";
  if (quarter && year) return `${quarter} ’${year}${suffix}`;
  if (half && year) return `H${half} ’${year}${suffix}`;
  if (year && /^FY/i.test(point.periodLabel)) return `FY ’${year}${suffix}`;
  return dateOnly(point.periodEnd);
}

export function metricHistorySegments(
  points: MetricHistoryPoint[],
  cadence: MetricHistoryCadence,
) {
  const maxDays = { annual: 400, "half-year": 205, quarterly: 120, other: 0 }[
    cadence
  ];
  const segments: MetricHistoryPoint[][] = [];
  for (const point of [...points].sort((a, b) =>
    a.periodEnd.localeCompare(b.periodEnd),
  )) {
    const last = segments.at(-1);
    const previous = last?.at(-1);
    const days = previous
      ? (Date.parse(point.periodEnd) - Date.parse(previous.periodEnd)) /
        86400000
      : Infinity;
    if (last && days > 0 && days <= maxDays) last.push(point);
    else segments.push([point]);
  }
  return segments;
}

export function MetricHistoryChart({
  title,
  description,
  action,
  unit,
  cadence,
  series,
  guidanceRanges = [],
  periodSelection,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  unit: string;
  cadence: MetricHistoryCadence;
  series: MetricHistorySeries[];
  guidanceRanges?: { periodEnd: string; low: string; high: string }[];
  periodSelection?: {
    periodEnd: string;
    onSelect: (periodEnd: string) => void;
    onInspect?: () => void;
    grid?: {
      columns: {
        periodEnd: string;
        periodLabel: string;
        showPeriodEnd?: boolean;
      }[];
      labelWidth: number;
      minWidth: number;
      valueScale: 1 | 1000;
    };
  };
}) {
  const { containerRef, width } = useChartWidth();
  const [inspected, setInspected] = useState<string | null>(null);
  const validSeries = series
    .map((line) => ({
      ...line,
      points: line.points.filter(
        (p) =>
          p.value.trim() !== "" &&
          Number.isFinite(Number(p.value)) &&
          Number.isFinite(Date.parse(p.periodEnd)),
      ),
    }))
    .filter((line) => line.points.length);
  const observedPeriods = [
    ...new Set(
      validSeries.flatMap((line) => line.points.map((p) => p.periodEnd)),
    ),
  ].sort();
  if (!observedPeriods.length) return null;
  const grid = periodSelection?.grid;
  const periods = grid
    ? [...new Set(grid.columns.map((column) => column.periodEnd))].sort()
    : observedPeriods;
  const last = periods[periods.length - 1];
  const inspectedPeriod = periodSelection?.periodEnd ?? inspected;
  const selected =
    inspectedPeriod && periods.includes(inspectedPeriod)
      ? inspectedPeriod
      : last;
  const selectPeriod = periodSelection?.onSelect ?? setInspected;
  const selectedIndex = periods.indexOf(selected);
  const readback = validSeries.flatMap((line) =>
    line.points
      .filter((p) => p.periodEnd === selected)
      .map((point) => ({ line, point })),
  );
  const selectedColumn = grid?.columns.find(
    (column) => column.periodEnd === selected,
  );
  const label = selectedColumn
    ? `${selectedColumn.periodLabel}${selectedColumn.showPeriodEnd ? ` · ${selectedColumn.periodEnd}` : ""}`
    : [...new Set(readback.map(({ point }) => point.periodLabel))].join(" / ");
  const hasTrend =
    observedPeriods.length > 1 || Boolean(grid && periods.length > 1);
  const paired = !hasTrend && readback.length > 1;
  const pointValues = readback.map(({ point }) => Number(point.value));
  const minValue = Math.min(0, ...pointValues);
  const maxValue = Math.max(0, ...pointValues);
  const position = (value: number) =>
    ((value - minValue) / (maxValue - minValue || 1)) * 100;

  const start = Date.parse(periods[0]),
    end = Date.parse(last);
  const { low, high } = chartBounds(
    validSeries.flatMap((line) => line.points.map((p) => Number(p.value))),
  );
  const aligned =
    grid &&
    width >= Math.max(704, grid.minWidth) &&
    new Set(grid.columns.map((column) => column.periodEnd)).size ===
      grid.columns.length;
  const gridDates = aligned
    ? grid.columns.map((column) => column.periodEnd)
    : [];
  const left = aligned ? grid.labelWidth : 58,
    right = aligned ? 0 : 12,
    top = 34,
    bottom = 35,
    height = 219;
  const x = (date: string) => {
    const time = Date.parse(date);
    const fraction = aligned
      ? (gridDates.indexOf(date) + 0.5) / gridDates.length
      : end === start
        ? 0.5
        : (time - start) / (end - start);
    return left + fraction * (width - left - right);
  };
  const y = (value: string) =>
    top + ((high - Number(value)) / (high - low)) * (height - top - bottom);
  const actualEnds = validSeries
    .filter((line) => line.kind === "actual")
    .flatMap((line) => line.points.map((p) => p.periodEnd));
  const lastActual = actualEnds.sort().at(-1);
  const lastActualColumn = grid?.columns.find(
    (column) => column.periodEnd === lastActual,
  );
  const forecastStart =
    lastActual &&
    observedPeriods.find((date) => {
      if (date <= lastActual) return false;
      const column = grid?.columns.find(
        (candidate) => candidate.periodEnd === date,
      );
      return (
        !column ||
        !lastActualColumn ||
        fiscalTick({ ...column, showPeriodEnd: false }) !==
          fiscalTick({ ...lastActualColumn, showPeriodEnd: false })
      );
    });
  const boundary = forecastStart
    ? aligned
      ? x(forecastStart) - (width - left) / gridDates.length / 2
      : (x(lastActual!) + x(forecastStart)) / 2
    : null;
  const ticks = new Map(
    (grid?.columns ?? validSeries.flatMap((line) => line.points)).map(
      (point) => [point.periodEnd, fiscalTick(point)] as const,
    ),
  );
  const axisDates = [periods[0]];
  if (periodSelection && hasTrend) {
    const minSpacing = 83;
    const endX = x(last);
    for (const date of periods.slice(1, -1)) {
      const currentX = x(date);
      const previousX = x(axisDates.at(-1)!);
      if (currentX - previousX >= minSpacing && endX - currentX >= minSpacing)
        axisDates.push(date);
    }
    axisDates.push(last);
  }
  const currencyInMillions = /^([A-Z]{3}) million$/.exec(unit);
  const axisScale =
    grid?.valueScale ??
    (periodSelection &&
    currencyInMillions &&
    Math.max(Math.abs(high), Math.abs(low)) >= 1000
      ? 1000
      : 1);
  const axisUnit =
    axisScale === 1000 && currencyInMillions
      ? `${currencyInMillions[1]} bn`
      : unit;
  const labeledKinds = new Set<MetricHistoryKind>();
  const legend = validSeries.flatMap((line) => {
    if (!periodSelection || line.modelScenario) return [line];
    if (labeledKinds.has(line.kind)) return [];
    labeledKinds.add(line.kind);
    return [{ ...line, label: kindLabels[line.kind] }];
  });
  function inspect(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const target = ((event.clientX - rect.left) / rect.width) * width;
    selectPeriod(
      periods.reduce((nearest, date) =>
        Math.abs(x(date) - target) < Math.abs(x(nearest) - target)
          ? date
          : nearest,
      ),
    );
  }
  return (
    <ChartContainer
      title={title}
      description={description}
      source={action}
      className={
        grid ? "rounded-none border-0 p-0 shadow-none sm:p-0" : undefined
      }
    >
      <div ref={containerRef} className="min-w-0">
        {hasTrend && (
          <>
            <ul
              className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
              aria-label="Chart legend"
            >
              {legend.map((line) => (
                <li key={line.id} className="flex items-center gap-1.5">
                  <svg width="22" height="10" aria-hidden="true">
                    <line
                      x1="0"
                      x2="22"
                      y1="5"
                      y2="5"
                      stroke={seriesStyles[line.kind].color}
                      strokeWidth={line.modelScenario === "BASE" ? 3 : 2.5}
                      strokeDasharray={seriesDash(line)}
                    />
                  </svg>
                  {line.label}
                </li>
              ))}
            </ul>
            <svg
              viewBox={`0 0 ${width} ${height}`}
              role="slider"
              aria-label={`Inspect ${title} by fiscal period`}
              tabIndex={0}
              aria-valuemin={1}
              aria-valuemax={periods.length}
              aria-valuenow={selectedIndex + 1}
              aria-valuetext={`${label}, ${readback.length ? readback.map(({ line, point }) => `${line.label} ${quantity(point.value)} ${unit}`).join(", ") : "No comparable observations"}`}
              aria-keyshortcuts={
                periodSelection?.onInspect ? "Enter Space" : undefined
              }
              className="h-auto w-full cursor-crosshair touch-pan-y rounded-md focus-visible:outline-2 focus-visible:outline-ring"
              onPointerDown={inspect}
              onPointerMove={(event) => {
                if (!periodSelection || event.buttons === 1) inspect(event);
              }}
              onKeyDown={(event) => {
                let index = selectedIndex;
                if (event.key === "ArrowLeft" || event.key === "ArrowDown")
                  index = Math.max(0, index - 1);
                else if (event.key === "ArrowRight" || event.key === "ArrowUp")
                  index = Math.min(periods.length - 1, index + 1);
                else if (event.key === "Home") index = 0;
                else if (event.key === "End") index = periods.length - 1;
                else if (
                  (event.key === "Enter" || event.key === " ") &&
                  periodSelection?.onInspect
                ) {
                  event.preventDefault();
                  periodSelection.onInspect();
                  return;
                } else return;
                event.preventDefault();
                selectPeriod(periods[index]);
              }}
            >
              {grid && (
                <rect
                  width={width}
                  height={height}
                  fill="transparent"
                  aria-hidden="true"
                />
              )}
              {boundary !== null && (
                <g aria-hidden="true">
                  <rect
                    x={boundary}
                    y={top - 4}
                    width={width - right - boundary}
                    height={height - top - bottom + 4}
                    fill="var(--chart-2)"
                    opacity={0.07}
                  />
                  <line
                    x1={boundary}
                    x2={boundary}
                    y1={top - 4}
                    y2={height - bottom}
                    stroke="var(--border)"
                    strokeDasharray="4 4"
                  />
                  {(periodSelection || width - right - boundary > 68) && (
                    <text
                      x={periodSelection ? width - right - 4 : boundary + 6}
                      y={top - 9}
                      textAnchor={periodSelection ? "end" : undefined}
                      className="fill-muted-foreground text-[11px]"
                    >
                      Forecast
                    </text>
                  )}
                </g>
              )}
              {gridDates.map((date) => (
                <line
                  key={date}
                  data-fiscal-grid-date={date}
                  x1={x(date)}
                  x2={x(date)}
                  y1={top}
                  y2={height - bottom}
                  className="stroke-border/70"
                  strokeDasharray="3 5"
                  aria-hidden="true"
                />
              ))}
              <ChartAxes
                width={width}
                height={height}
                left={left}
                right={right}
                top={top}
                bottom={bottom}
                low={low / axisScale}
                high={high / axisScale}
                start={start}
                end={end}
                unit={axisUnit}
                periodTicks={
                  aligned
                    ? grid.columns.map((column) => ({
                        time: Date.parse(column.periodEnd),
                        label: fiscalTick(column),
                        alignedAt: x(column.periodEnd),
                      }))
                    : periodSelection
                      ? axisDates.map((date) => ({
                          time: Date.parse(date),
                          label: ticks.get(date)!,
                        }))
                      : undefined
                }
              />
              {guidanceRanges.map((range, index) => {
                const center = x(range.periodEnd);
                const top = y(range.high);
                const bottom = y(range.low);
                return (
                  <g key={`${range.periodEnd}:${index}`} aria-hidden="true">
                    <rect
                      x={center - 6}
                      y={top}
                      width={12}
                      height={Math.max(1, bottom - top)}
                      fill={seriesStyles.guidance.color}
                      opacity={0.16}
                    />
                    <path
                      d={`M${center - 6},${top}H${center + 6}M${center},${top}V${bottom}M${center - 6},${bottom}H${center + 6}`}
                      fill="none"
                      stroke={seriesStyles.guidance.color}
                      strokeWidth={1.5}
                    />
                  </g>
                );
              })}
              {validSeries.map((line) => (
                <g key={line.id}>
                  {metricHistorySegments(line.points, cadence)
                    .filter((segment) => segment.length > 1)
                    .map((segment) => (
                      <path
                        key={segment[0].id}
                        d={segment
                          .map(
                            (p, i) =>
                              `${i === 0 ? "M" : "L"}${x(p.periodEnd)},${y(p.value)}`,
                          )
                          .join(" ")}
                        fill="none"
                        stroke={seriesStyles[line.kind].color}
                        strokeWidth={line.modelScenario === "BASE" ? 3 : 2.5}
                        strokeLinejoin="round"
                        strokeDasharray={seriesDash(line)}
                      />
                    ))}
                  {line.points.map((point) => (
                    <circle
                      key={point.id}
                      cx={x(point.periodEnd)}
                      cy={y(point.value)}
                      r={
                        point.periodEnd ===
                        (periodSelection ? inspectedPeriod : selected)
                          ? 4
                          : 3
                      }
                      fill={
                        line.kind === "actual"
                          ? seriesStyles[line.kind].color
                          : "var(--card)"
                      }
                      stroke={seriesStyles[line.kind].color}
                      strokeWidth="2"
                    />
                  ))}
                </g>
              ))}
              {inspectedPeriod === selected && (
                <line
                  x1={x(selected)}
                  x2={x(selected)}
                  y1={top}
                  y2={height - bottom}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="2 4"
                  pointerEvents="none"
                />
              )}
            </svg>
          </>
        )}
        {periodSelection && !grid && hasTrend && (
          <div
            className="space-y-1.5 border-t pt-2"
            role="group"
            aria-label="Selected fiscal period values"
          >
            <p className="text-xs font-medium text-muted-foreground">
              {label} · {axisUnit}
            </p>
            <dl className="flex flex-wrap gap-x-4 gap-y-1.5">
              {readback.map(({ line, point }) => (
                <div
                  key={point.id + line.id}
                  className="flex min-w-0 items-baseline gap-1.5 text-xs"
                >
                  <dt className="break-words text-muted-foreground">
                    {line.label}
                  </dt>
                  <dd
                    className="shrink-0 font-semibold tabular-nums"
                    style={{ color: seriesStyles[line.kind].color }}
                  >
                    {formatNumber(String(Number(point.value) / axisScale), 2)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        {(!periodSelection || !hasTrend) && (
          <div className={hasTrend ? "mt-1 border-t pt-3" : ""}>
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              {label}
              {label !== selected && ` · ${dateOnly(selected)}`}
            </p>
            <dl className="divide-y">
              {readback.map(({ line, point }) => (
                <div
                  key={point.id + line.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-1.5"
                >
                  <dt className="min-w-0 break-words text-sm">
                    {line.label}
                    {(point.asOf || point.source) && (
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {[
                          point.source,
                          point.asOf &&
                            `${point.asOfLabel ?? "As of"} ${dateOnly(point.asOf)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                  </dt>
                  <dd className="break-words text-sm font-semibold tabular-nums">
                    {quantity(point.value)} {unit}
                  </dd>
                  {paired && (
                    <dd
                      className="relative my-1 h-2 w-full rounded-full bg-muted"
                      role="img"
                      aria-label={`${line.label} · ${quantity(point.value)} ${unit}`}
                    >
                      <span
                        aria-hidden
                        className="absolute inset-y-0 rounded-full"
                        style={{
                          left: `${Math.min(position(0), position(Number(point.value)))}%`,
                          width: `${Math.abs(position(Number(point.value)) - position(0))}%`,
                          background: seriesStyles[line.kind].color,
                          opacity: 0.5,
                        }}
                      />
                      <span
                        aria-hidden
                        className={`absolute top-1/2 size-2.5 -translate-y-1/2 border-2 ${line.kind === "actual" ? "rounded-full" : "rotate-45"}`}
                        style={{
                          left: `clamp(0px,calc(${position(Number(point.value))}% - 5px),calc(100% - 10px))`,
                          borderColor: seriesStyles[line.kind].color,
                          background:
                            line.kind === "actual"
                              ? seriesStyles[line.kind].color
                              : "var(--card)",
                        }}
                      />
                    </dd>
                  )}
                </div>
              ))}
            </dl>
            {paired && (
              <p className="mt-1 flex justify-between text-xs tabular-nums text-muted-foreground">
                <span>
                  {minValue.toLocaleString("en", {
                    maximumSignificantDigits: 5,
                  })}
                </span>
                <span>{unit}</span>
                <span>
                  {maxValue.toLocaleString("en", {
                    maximumSignificantDigits: 5,
                  })}
                </span>
              </p>
            )}
          </div>
        )}
      </div>
    </ChartContainer>
  );
}
