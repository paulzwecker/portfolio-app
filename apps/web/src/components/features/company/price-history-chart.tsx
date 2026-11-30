"use client";

import { useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChartAxes, chartBounds } from "@/components/app/chart-axes";
import { EmptyState } from "@/components/app/empty-state";
import { useChartWidth } from "@/hooks/use-chart-width";
import type { ListingMarketData } from "@/lib/domain-contracts";
import { dateTime, marketDate } from "@/lib/display";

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
  if (available.length < 2) {
    return (
      <EmptyState
        title="Price history is unavailable"
        description="A price chart needs at least two closing prices for this listing."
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
  return (
    <div ref={containerRef} className="min-w-0">
      <svg
        role="img"
        aria-label={
          label ?? `Exact-listing price history for ${market.listing.ticker}`
        }
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full cursor-crosshair"
        onPointerDown={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          if (!rect.width) return;
          const px = ((event.clientX - rect.left) / rect.width) * width;
          const nearest = available.reduce((closest, point) =>
            Math.abs(x(closest.time) - px) <= Math.abs(x(point.time) - px)
              ? closest
              : point,
          );
          setPointId(nearest.item.id);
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
        {available.map(({ item, raw, time, value }) => (
          <circle
            key={item.id}
            cx={x(time)}
            cy={y(value!)}
            r={available.length > 48 ? 1.8 : 3.5}
            fill="var(--chart-1)"
          >
            <title>{`${marketDate(item.market_date)} · ${formatPrice(raw ?? null, item.currency)} · observed ${dateTime(item.observed_at)}`}</title>
          </circle>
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
      </svg>
      <div className="mt-2 flex min-w-0 items-center justify-between gap-2 border-t pt-2">
        <output className="text-xs text-muted-foreground">
          {marketDate(selected.item.market_date)}{" "}
          <strong className="ml-2 text-sm font-semibold tabular-nums text-foreground">
            {formatPrice(selected.raw ?? null, selected.item.currency)}
          </strong>
        </output>
        <div className="flex shrink-0 gap-1">
          <Button
            variant="outline"
            size="sm"
            className="size-9 p-0"
            aria-label="Previous closing price"
            disabled={index === 0}
            onClick={() => setPointId(available[index - 1].item.id)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="size-9 p-0"
            aria-label="Next closing price"
            disabled={index === available.length - 1}
            onClick={() => setPointId(available[index + 1].item.id)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}
