"use client";

import { useId, useState, type PointerEvent } from "react";
import { ChartAxes, chartBounds } from "@/components/app/chart-axes";
import { EmptyState } from "@/components/app/empty-state";
import { useChartWidth } from "@/hooks/use-chart-width";
import type { ListingMarketData } from "@/lib/domain-contracts";
import { marketDate } from "@/lib/display";

import { formatPrice } from "./company-formatters";

export function PriceHistoryChart({
  market,
  observations,
  native = false,
  label,
}: {
  market: ListingMarketData;
  observations: ListingMarketData["history"];
  native?: boolean;
  label?: string;
}) {
  const { containerRef, width } = useChartWidth();
  const fillId = useId();
  const [pointId, setPointId] = useState<string | null>(null);
  if (
    native
      ? Boolean(market.native_history_reason)
      : (market.analytics.input_issues?.length ?? 0) > 0
  ) {
    return (
      <EmptyState
        title="Price series needs review"
        description="The prices in this period have incompatible inputs. Individual observations are available below."
      />
    );
  }

  const ordered = observations
    .map((item) => {
      const raw = native ? item.native_close : item.split_adjusted_close;
      const value =
        raw == null || !Number.isFinite(Number(raw)) ? null : Number(raw);
      return { item, raw, value, time: Date.parse(item.market_date) };
    })
    .filter(({ time }) => Number.isFinite(time))
    .sort((a, b) => a.time - b.time);
  const available = ordered.filter((point) => point.value !== null);
  if (available.length === 1) {
    const point = available[0];
    return (
      <dl className="rounded-xl bg-muted/50 p-4">
        <dt className="text-xs font-medium text-muted-foreground">
          Closing price · {marketDate(point.item.market_date)}
        </dt>
        <dd className="mt-2 text-2xl font-semibold tabular-nums">
          {formatPrice(point.raw ?? null, point.item.currency)}
        </dd>
      </dl>
    );
  }
  if (available.length === 0) {
    return (
      <EmptyState
        title="Price history is unavailable"
        description="No closing price is available for this listing in the selected period."
      />
    );
  }

  const { low, high } = chartBounds(available.map(({ value }) => value!));
  const start = ordered[0].time,
    end = ordered[ordered.length - 1].time;
  const height = 230,
    left = 58,
    right = 12,
    top = 32,
    bottom = 32;
  const x = (time: number) =>
    left +
    (end === start ? 0.5 : (time - start) / (end - start)) *
      (width - left - right);
  const y = (value: number) =>
    top + ((high - value) / (high - low)) * (height - top - bottom);
  const selectedIndex = available.findIndex(
    (point) => point.item.id === pointId,
  );
  const index = selectedIndex < 0 ? available.length - 1 : selectedIndex;
  const selected = available[index];
  const segments: { path: string; startX: number; endX: number }[] = [];
  ordered.forEach(({ value, time }, i) => {
    if (value === null) return;
    const px = x(time);
    if (i === 0 || ordered[i - 1].value === null) {
      segments.push({ path: `M${px},${y(value)}`, startX: px, endX: px });
    } else {
      const segment = segments[segments.length - 1];
      segment.path += ` L${px},${y(value)}`;
      segment.endX = px;
    }
  });
  function inspectPointer(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const nearest = available.reduce((closest, point) =>
      Math.abs(x(closest.time) - px) <= Math.abs(x(point.time) - px)
        ? closest
        : point,
    );
    setPointId(nearest.item.id);
  }
  const latest = available[available.length - 1];
  const tooltipWidth = Math.min(width - 8, 152);
  const tooltipX = Math.max(
    4,
    Math.min(x(selected.time) - tooltipWidth / 2, width - tooltipWidth - 4),
  );
  const tooltipY =
    y(selected.value!) < top + 57
      ? y(selected.value!) + 9
      : y(selected.value!) - 53;
  return (
    <div ref={containerRef} className="min-w-0">
      <p className="text-2xl font-semibold tracking-tight tabular-nums">
        {formatPrice(latest.raw ?? null, latest.item.currency)}
      </p>
      <p className="mb-2 text-xs text-muted-foreground">
        {marketDate(latest.item.market_date)}
      </p>
      <span id={`${fillId}-help`} className="sr-only">
        Use the arrow keys to inspect closing prices. Home and End select the
        first and last close.
      </span>
      <svg
        role="slider"
        tabIndex={0}
        aria-label={
          label ?? `Exact-listing price history for ${market.listing.ticker}`
        }
        aria-describedby={`${fillId}-help`}
        aria-valuemin={1}
        aria-valuemax={available.length}
        aria-valuenow={index + 1}
        aria-valuetext={`${marketDate(selected.item.market_date)} · ${formatPrice(selected.raw ?? null, selected.item.currency)}`}
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full cursor-crosshair touch-pan-y rounded-md focus-visible:outline-2 focus-visible:outline-ring"
        onPointerMove={inspectPointer}
        onPointerDown={inspectPointer}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setPointId(null);
        }}
        onPointerCancel={() => setPointId(null)}
        onBlur={() => setPointId(null)}
        onFocus={() => setPointId(selected.item.id)}
        onKeyDown={(event) => {
          let next = index;
          if (event.key === "ArrowLeft" || event.key === "ArrowDown")
            next = Math.max(0, index - 1);
          else if (event.key === "ArrowRight" || event.key === "ArrowUp")
            next = Math.min(available.length - 1, index + 1);
          else if (event.key === "Home") next = 0;
          else if (event.key === "End") next = available.length - 1;
          else if (event.key === "Escape") {
            setPointId(null);
            return;
          } else return;
          event.preventDefault();
          setPointId(available[next].item.id);
        }}
      >
        <defs>
          <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity=".21" />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {segments.map(({ path, startX, endX }) => (
          <path
            key={path}
            d={`${path} L${endX},${height - bottom} L${startX},${height - bottom} Z`}
            fill={`url(#${fillId})`}
          />
        ))}
        <ChartAxes
          width={width}
          height={height}
          left={left}
          right={right}
          top={top}
          bottom={bottom}
          low={low}
          high={high}
          start={start}
          end={end}
          unit={`Closing price · ${selected.item.currency ?? market.listing.currency ?? "Currency unknown"}`}
        />
        <path
          d={segments.map((segment) => segment.path).join(" ")}
          fill="none"
          stroke="var(--chart-1)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {available.map(({ item, time, value }) => (
          <circle
            key={item.id}
            cx={x(time)}
            cy={y(value!)}
            r={available.length > 48 ? 1.8 : 3.5}
            fill="var(--chart-1)"
          />
        ))}
        <line
          x1={x(selected.time)}
          x2={x(selected.time)}
          y1={top}
          y2={height - bottom}
          stroke="var(--muted-foreground)"
          strokeOpacity=".5"
          strokeDasharray="3 4"
        />
        <circle
          cx={x(selected.time)}
          cy={y(selected.value!)}
          r={4.5}
          fill="var(--chart-1)"
          stroke="var(--card)"
          strokeWidth={2}
        />
        {pointId !== null && (
          <g
            aria-hidden="true"
            pointerEvents="none"
            transform={`translate(${tooltipX}, ${tooltipY})`}
          >
            <rect
              width={tooltipWidth}
              height={44}
              rx={8}
              fill="var(--popover)"
              stroke="var(--border)"
            />
            <text x={10} y={16} fontSize={11} className="fill-muted-foreground">
              {marketDate(selected.item.market_date)}
            </text>
            <text
              x={10}
              y={34}
              fontSize={14}
              className="fill-foreground font-semibold"
            >
              {formatPrice(selected.raw ?? null, selected.item.currency)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
