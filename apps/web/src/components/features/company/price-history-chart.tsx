"use client";

import { useId, useState, type PointerEvent } from "react";
import { ChartAxes, chartBounds } from "@/components/app/chart-axes";
import { EmptyState } from "@/components/app/empty-state";
import { useChartWidth } from "@/hooks/use-chart-width";
import type { ListingMarketData } from "@/lib/domain-contracts";
import { formatCurrency, marketDate } from "@/lib/display";

import {
  fairValueSegments,
  type PriceFairValueOverlay,
} from "./price-fair-value-overlay";
import { formatPrice } from "./company-formatters";

const closeWarnings: Partial<Record<ListingMarketData["freshness"], string>> = {
  STALE: "Stale close",
  QUALITY_CHECK: "Price needs review",
  NO_DATA: "Latest close unavailable",
};

export function PriceHistoryChart({
  market,
  observations,
  native = false,
  label,
  fairValue,
  entryThreshold,
  compactOverview = false,
}: {
  market: Partial<
    Pick<
      ListingMarketData,
      "native_history_reason" | "freshness" | "native_freshness"
    >
  > & {
    listing: Pick<ListingMarketData["listing"], "ticker" | "currency">;
    latest?: { id: string } | null;
    analytics?: Pick<ListingMarketData["analytics"], "input_issues">;
  };
  observations: (Pick<
    ListingMarketData["history"][number],
    "market_date" | "id" | "currency" | "split_adjusted_close" | "native_close"
  > & { provider?: string | null })[];
  native?: boolean;
  label?: string;
  fairValue?: PriceFairValueOverlay;
  entryThreshold?: { amount: string; basis: string };
  compactOverview?: boolean;
}) {
  const { containerRef, width } = useChartWidth();
  const fillId = useId();
  const [pointId, setPointId] = useState<string | null>(null);
  if (
    native
      ? Boolean(market.native_history_reason)
      : (market.analytics?.input_issues?.length ?? 0) > 0
  ) {
    return (
      <EmptyState
        title="Price series needs review"
        description={
          compactOverview
            ? "The prices in this period have incompatible inputs. See Prices & history for individual observations."
            : "The prices in this period have incompatible inputs. Individual observations are available below."
        }
      />
    );
  }

  const marker = fairValue?.currentMarker;
  const referenceLabel = marker
    ? "Current model fair value"
    : "Accepted fair value";
  const closeLabel = compactOverview
    ? native
      ? "Unadjusted close"
      : "Split-adjusted close"
    : "Closing price";
  const freshness = native ? market.native_freshness : market.freshness;
  const closeWarning =
    compactOverview && freshness ? closeWarnings[freshness] : undefined;
  const formatSummaryPrice = (
    value: string | null,
    currency: string | null,
  ) => {
    const magnitude = Math.abs(Number(value));
    return compactOverview && (magnitude === 0 || magnitude >= 0.01)
      ? formatCurrency(value, currency, 2)
      : formatPrice(value, currency);
  };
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
  if (available.length === 1 && !fairValue) {
    const point = available[0];
    return (
      <dl className="rounded-xl bg-muted/50 p-4">
        <dt className="text-xs font-medium text-muted-foreground">
          {closeLabel} · {marketDate(point.item.market_date)}
        </dt>
        <dd className="mt-2 text-2xl font-semibold tabular-nums">
          {formatSummaryPrice(point.raw ?? null, point.item.currency)}
        </dd>
        {closeWarning && (
          <dd className="mt-1 text-xs text-warning">{closeWarning}</dd>
        )}
        {compactOverview && point.item.provider === "EODHD_DEMO" && (
          <dd className="mt-1 text-xs text-muted-foreground">
            Indicative test-drive data
          </dd>
        )}
      </dl>
    );
  }
  if (available.length === 0) {
    const reference = fairValue?.currentValue;
    return (
      <div className="space-y-3">
        {reference != null && fairValue && (
          <div>
            <p className="text-xs text-muted-foreground">
              {referenceLabel} ·{" "}
              {marketDate(new Date(fairValue.referenceTime).toISOString())}
            </p>
            <p className="text-2xl font-semibold tabular-nums">
              {formatSummaryPrice(reference, fairValue.currency)}
            </p>
          </div>
        )}
        <EmptyState
          title="Price history is unavailable"
          description="No closing price is available for this listing in the selected period."
        />
      </div>
    );
  }

  const start = ordered[0].time;
  const lastClose = available[available.length - 1];
  const threshold =
    lastClose.item.id === market.latest?.id ? entryThreshold : undefined;
  const end = Math.max(
    ordered[ordered.length - 1].time,
    fairValue?.referenceTime ?? -Infinity,
  );
  const modelSegments = fairValue
    ? fairValueSegments(fairValue, start, end)
    : [];
  const showMarker = marker && marker.at >= start && marker.at <= end;
  const hasComparison = modelSegments.length > 0 || Boolean(showMarker);
  const { low, high } = chartBounds([
    ...available.map((point) => point.value!),
    ...modelSegments.map((point) => point.value),
    ...(showMarker ? [Number(marker.weightedFairValue)] : []),
    ...(threshold ? [Number(threshold.amount)] : []),
  ]);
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
  const closings = available.map(({ item, time, raw, value }) => ({
    id: item.id,
    time,
    close: raw ?? null,
    model:
      marker?.at === time
        ? marker.weightedFairValue
        : (fairValue?.valueAt(time) ?? null),
    value: value!,
  }));
  const closeTimes = new Set(closings.map((point) => point.time));
  const modelDates = modelSegments
    .filter(
      (segment) =>
        segment.from !== marker?.at &&
        !closeTimes.has(segment.from) &&
        fairValue?.changeTimes.includes(segment.from),
    )
    .map((segment) => ({
      id: `model-${segment.from}`,
      time: segment.from,
      close: null,
      model: segment.raw,
      value: segment.value,
    }));
  if (showMarker && !closeTimes.has(marker.at)) {
    modelDates.push({
      id: "current-model",
      time: marker.at,
      close: null,
      model: marker.weightedFairValue,
      value: Number(marker.weightedFairValue),
    });
  }
  const events = [...closings, ...modelDates].sort(
    (left, right) => left.time - right.time,
  );
  const selectedIndex = events.findIndex((point) => point.id === pointId);
  const index = selectedIndex < 0 ? events.length - 1 : selectedIndex;
  const selected = events[index];
  const currency = market.listing.currency ?? lastClose.item.currency;
  const eventModelLabel =
    selected.time === marker?.at ? "Current model" : "Fair value";
  const inspection = [
    marketDate(new Date(selected.time).toISOString()),
    selected.close !== null
      ? `Close ${formatPrice(selected.close, currency)}`
      : null,
    selected.model !== null
      ? `${eventModelLabel} ${formatPrice(selected.model, currency)}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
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
    const nearest = events.reduce((closest, point) =>
      Math.abs(x(closest.time) - px) <= Math.abs(x(point.time) - px)
        ? closest
        : point,
    );
    setPointId(nearest.id);
  }
  const tooltipWidth = Math.min(width - 8, 176);
  const tooltipHeight =
    selected.close !== null && selected.model !== null ? 65 : 47;
  const tooltipX = Math.max(
    4,
    Math.min(x(selected.time) - tooltipWidth / 2, width - tooltipWidth - 4),
  );
  const tooltipY =
    y(selected.value) < top + tooltipHeight + 12
      ? y(selected.value) + 8
      : y(selected.value) - tooltipHeight - 8;
  const reference = fairValue?.currentValue ?? null;
  return (
    <div ref={containerRef} className="min-w-0">
      <dl className="mb-2 flex flex-wrap gap-x-7 gap-y-2">
        <div>
          <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              aria-hidden="true"
              className="w-5 border-t-2 border-[var(--chart-1)]"
            />
            {closeLabel}
          </dt>
          <dd className="text-2xl font-semibold tracking-tight tabular-nums">
            {formatSummaryPrice(lastClose.raw ?? null, lastClose.item.currency)}
          </dd>
          <dd className="text-xs text-muted-foreground">
            {marketDate(lastClose.item.market_date)}
          </dd>
          {closeWarning && (
            <dd className="text-xs text-warning">{closeWarning}</dd>
          )}
          {compactOverview && lastClose.item.provider === "EODHD_DEMO" && (
            <dd className="text-xs text-muted-foreground">
              Indicative test-drive data
            </dd>
          )}
        </div>
        {hasComparison && (
          <div>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className={
                  marker
                    ? "mx-1 size-2 rotate-45 bg-chart-2"
                    : "w-5 border-t-2 border-dashed border-chart-2"
                }
              />
              {referenceLabel}
            </dt>
            <dd className="text-2xl font-semibold tracking-tight tabular-nums">
              {reference !== null
                ? formatSummaryPrice(reference, currency)
                : "Unavailable"}
            </dd>
            {reference !== null && fairValue && (
              <dd className="text-xs text-muted-foreground">
                {marker ? "Calculated" : "Known"}{" "}
                {marketDate(new Date(fairValue.referenceTime).toISOString())}
              </dd>
            )}
          </div>
        )}
        {threshold && (
          <div>
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden="true"
                className="size-0 border-x-[4px] border-b-[7px] border-x-transparent border-b-chart-3"
              />
              Price at model hurdle
            </dt>
            <dd className="text-2xl font-semibold tracking-tight tabular-nums">
              {formatSummaryPrice(threshold.amount, currency)}
            </dd>
            <dd className="text-xs text-muted-foreground">{threshold.basis}</dd>
          </div>
        )}
      </dl>
      {marker && modelSegments.length > 0 && (
        <p className="mb-1 inline-flex items-center gap-2 text-xs text-muted-foreground">
          <span className="w-5 border-t-2 border-dashed border-chart-2" />
          Earlier accepted fair values
        </p>
      )}
      {fairValue && !hasComparison && (
        <p className="mb-1 text-xs text-muted-foreground">
          No comparable fair value in this price window.
        </p>
      )}
      <span id={`${fillId}-help`} className="sr-only">
        {hasComparison
          ? "Use the arrow keys to inspect closing prices and model fair values."
          : "Use the arrow keys to inspect closing prices."}{" "}
        Home and End select the first and last observation.
      </span>
      <svg
        role="slider"
        tabIndex={0}
        aria-label={
          label ?? `Exact-listing price history for ${market.listing.ticker}`
        }
        aria-describedby={`${fillId}-help`}
        aria-valuemin={1}
        aria-valuemax={events.length}
        aria-valuenow={index + 1}
        aria-valuetext={inspection}
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full cursor-crosshair touch-pan-y rounded-md focus-visible:outline-2 focus-visible:outline-ring"
        onPointerMove={inspectPointer}
        onPointerDown={inspectPointer}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setPointId(null);
        }}
        onPointerCancel={() => setPointId(null)}
        onBlur={() => setPointId(null)}
        onFocus={() => setPointId(selected.id)}
        onKeyDown={(event) => {
          let next = index;
          if (event.key === "ArrowLeft" || event.key === "ArrowDown")
            next = Math.max(0, index - 1);
          else if (event.key === "ArrowRight" || event.key === "ArrowUp")
            next = Math.min(events.length - 1, index + 1);
          else if (event.key === "Home") next = 0;
          else if (event.key === "End") next = events.length - 1;
          else if (event.key === "Escape") {
            setPointId(null);
            return;
          } else return;
          event.preventDefault();
          setPointId(events[next].id);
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
          unit={`${hasComparison ? "Per listed share" : "Closing price"} · ${currency ?? "Currency unknown"}`}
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
        {modelSegments.map((segment) => (
          <g key={segment.from}>
            <line
              x1={x(segment.from)}
              x2={x(segment.to)}
              y1={y(segment.value)}
              y2={y(segment.value)}
              stroke="var(--chart-2)"
              strokeWidth={2.5}
              strokeDasharray="6 4"
            />
            {fairValue?.changeTimes.includes(segment.from) && (
              <rect
                x={x(segment.from) - 3.7}
                y={y(segment.value) - 3.7}
                width={7.4}
                height={7.4}
                fill="var(--chart-2)"
                stroke="var(--card)"
                transform={`rotate(45 ${x(segment.from)} ${y(segment.value)})`}
              />
            )}
          </g>
        ))}
        {showMarker && (
          <rect
            data-series="current-model-fair-value"
            x={x(marker.at) - 4.5}
            y={y(Number(marker.weightedFairValue)) - 4.5}
            width={9}
            height={9}
            fill="var(--chart-2)"
            stroke="var(--card)"
            transform={`rotate(45 ${x(marker.at)} ${y(Number(marker.weightedFairValue))})`}
          />
        )}
        {threshold && (
          <path
            data-series="current-entry-ceiling"
            aria-hidden="true"
            transform={`translate(${x(lastClose.time)},${y(Number(threshold.amount))})`}
            d="M0,-5 L5,4 L-5,4 Z"
            fill="var(--chart-3)"
            stroke="var(--card)"
          />
        )}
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
          r={selected.time === marker?.at ? 7 : 4.5}
          fill={
            selected.time === marker?.at
              ? "none"
              : selected.close !== null
                ? "var(--chart-1)"
                : "var(--chart-2)"
          }
          stroke={
            selected.time === marker?.at ? "var(--chart-2)" : "var(--card)"
          }
          strokeWidth={selected.time === marker?.at ? 1 : 2}
        />
        {pointId !== null && (
          <g
            aria-hidden="true"
            pointerEvents="none"
            transform={`translate(${tooltipX}, ${tooltipY})`}
          >
            <rect
              width={tooltipWidth}
              height={tooltipHeight}
              rx={8}
              fill="var(--popover)"
              stroke="var(--border)"
            />
            <text x={10} y={16} fontSize={11} className="fill-muted-foreground">
              {marketDate(new Date(selected.time).toISOString())}
            </text>
            <text
              x={10}
              y={34}
              fontSize={14}
              className="fill-foreground font-semibold"
            >
              {selected.close !== null
                ? `Close ${formatPrice(selected.close, currency)}`
                : `${eventModelLabel} ${formatPrice(selected.model, currency)}`}
            </text>
            {selected.close !== null && selected.model !== null && (
              <text x={10} y={54} fontSize={12} className="fill-foreground">
                {eventModelLabel} {formatPrice(selected.model, currency)}
              </text>
            )}
          </g>
        )}
      </svg>
    </div>
  );
}
