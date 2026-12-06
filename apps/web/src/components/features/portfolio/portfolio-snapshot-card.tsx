"use client";

import { useState } from "react";
import type { Overview } from "@/lib/domain-contracts";
import { dateTime, marketDate, statusLabel } from "@/lib/display";
import { allocationItems } from "./portfolio-allocation-data";
import {
  countNote,
  currency,
  nullableNumber,
  percent,
  portfolioPositions,
} from "./portfolio-data";

function point(fraction: number) {
  const angle = Math.PI * fraction;
  return `${(100 - 93 * Math.cos(angle)).toFixed(4)} ${(100 - 93 * Math.sin(angle)).toFixed(4)}`;
}

function cashWeight(overview: Overview) {
  if (
    overview.snapshot?.completeness !== "COMPLETE" ||
    overview.valuation_status !== "VALUED" ||
    (nullableNumber(overview.base_market_value) ?? 0) <= 0
  ) {
    return null;
  }
  let weight = 0;
  const balances =
    (overview.applied_transaction_count ?? 0) > 0
      ? overview.cash_valuations
      : overview.snapshot.cash_positions;
  for (const balance of balances) {
    const cash = overview.cash_valuations.find(
      (item) => item.currency === balance.currency,
    );
    const value = nullableNumber(cash?.portfolio_weight ?? null);
    if (cash?.valuation_status !== "VALUED" || value === null) return null;
    weight += value;
  }
  return String(weight);
}

export function PortfolioSnapshotCard({
  overview,
  allocationHref = "#portfolio-allocation",
}: {
  overview: Overview;
  allocationHref?: string;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const stale = overview.holdings_freshness === "STALE";
  const issue = stale
    ? overview.holdings_age_days == null
      ? "Holdings need confirmation"
      : `Holdings need confirmation · snapshot ${countNote(overview.holdings_age_days, "day")} old`
    : overview.valuation_gaps.length
      ? countNote(overview.valuation_gaps.length, "missing valuation input")
      : overview.snapshot?.completeness === "PARTIAL"
        ? "Incomplete holdings snapshot"
        : null;
  const allocation = allocationItems(overview);
  const available = allocation.filter(
    (item) => (nullableNumber(item.weight) ?? 0) > 0,
  );
  const segments = [];
  let total = 0;
  for (const [index, item] of available.entries()) {
    const length = Number(item.weight);
    const gap = Math.min(0.0035, length * 0.12);
    const start = point(total + gap / 2);
    total += length;
    const end = point(Math.min(1, total - gap / 2));
    segments.push({
      ...item,
      color: `var(--chart-${(index % 5) + 1})`,
      path: `M ${start} A 93 93 0 0 1 ${end}`,
    });
  }
  const plotAvailable =
    overview.valuation_status === "VALUED" &&
    overview.snapshot?.completeness === "COMPLETE" &&
    allocation.every((item) => (nullableNumber(item.weight) ?? -1) >= 0) &&
    Math.abs(total - 1) < 0.001;
  const top = segments.filter((item) => item.kind === "security").slice(0, 3);
  const active = plotAvailable
    ? segments.find(
        (item) => item.key === (hoveredKey ?? focusedKey ?? selectedKey),
      )
    : undefined;
  const cashCount =
    (overview.applied_transaction_count ?? 0) > 0
      ? overview.cash_valuations.length
      : (overview.snapshot?.cash_positions.length ?? 0);
  const portfolioValue = currency(
    overview.base_market_value,
    overview.valuation_currency,
  );
  const value = active
    ? currency(active.baseValue, overview.valuation_currency)
    : portfolioValue;

  return (
    <div className="grid overflow-hidden rounded-xl border bg-card md:grid-cols-2">
      <div className="flex min-w-0 flex-col justify-center gap-3 p-5 sm:p-6">
        <div
          className={
            plotAvailable
              ? "relative mx-auto aspect-[2/1] w-full max-w-80"
              : "py-4 text-center"
          }
          onClick={(event) => {
            if (
              !(event.target instanceof Element) ||
              !event.target.closest("[data-allocation-segment]")
            ) {
              setSelectedKey(null);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setSelectedKey(null);
              setFocusedKey(null);
              setHoveredKey(null);
            }
          }}
        >
          {plotAvailable && (
            <svg
              viewBox="0 0 200 104"
              className="absolute inset-0 h-full w-full overflow-visible"
              role="group"
              aria-label="Portfolio allocation"
            >
              {segments.map((segment) => (
                <path
                  key={segment.key}
                  d={segment.path}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={active?.key === segment.key ? 16 : 12}
                  className="cursor-pointer touch-manipulation outline-none focus-visible:[stroke-width:16px]"
                  role="button"
                  tabIndex={0}
                  aria-label={`${segment.name}, ${currency(segment.baseValue, overview.valuation_currency)}, ${percent(segment.weight)} of portfolio`}
                  aria-pressed={selectedKey === segment.key}
                  data-allocation-segment=""
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse")
                      setHoveredKey(segment.key);
                  }}
                  onPointerLeave={() => {
                    setHoveredKey((key) => (key === segment.key ? null : key));
                  }}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(":focus-visible"))
                      setFocusedKey(segment.key);
                  }}
                  onBlur={() => setFocusedKey(null)}
                  onClick={() => {
                    setSelectedKey((key) =>
                      key === segment.key ? null : segment.key,
                    );
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    if (event.repeat) return;
                    setSelectedKey((key) =>
                      key === segment.key ? null : segment.key,
                    );
                  }}
                />
              ))}
            </svg>
          )}
          <div
            className={
              plotAvailable
                ? "pointer-events-none absolute inset-x-[10%] bottom-0 text-center"
                : ""
            }
            data-testid="allocation-value"
          >
            <p
              className="line-clamp-2 text-xs font-medium text-muted-foreground"
              title={active?.name}
            >
              {active?.name ??
                `Portfolio value · ${overview.valuation_currency}`}
            </p>
            <p className="mt-1 break-words text-3xl font-semibold tracking-tight tabular-nums lg:text-4xl">
              {value}
            </p>
          </div>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          {overview.valuation_status === "VALUED"
            ? `Valued ${dateTime(overview.valuation_as_of)}`
            : `Portfolio total ${statusLabel(overview.valuation_status).toLowerCase()}`}
        </p>
        <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-center text-xs text-muted-foreground">
          {overview.snapshot?.effective_at && (
            <span>
              Holdings snapshot {dateTime(overview.snapshot.effective_at)}
            </span>
          )}
          {overview.market_data_through && (
            <span>
              Latest selected price {marketDate(overview.market_data_through)}
            </span>
          )}
        </div>
        {issue && (
          <p className="text-center text-xs font-medium text-warning">
            {issue}
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-x-3 border-t pt-3 text-sm">
          <span>
            <strong className="font-semibold tabular-nums">
              {overview.snapshot ? portfolioPositions(overview).length : "—"}
            </strong>{" "}
            holdings
          </span>
          <span className="text-muted-foreground">
            {!overview.snapshot
              ? "No accepted holdings snapshot"
              : cashCount
                ? countNote(cashCount, "cash balance")
                : "No cash recorded"}
          </span>
        </div>
      </div>
      <div className="flex min-w-0 flex-col justify-center border-t bg-muted/25 p-5 sm:p-6 md:border-t-0 md:border-l">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-semibold">
            {plotAvailable ? "Largest exposures" : "Available exposures"}
          </h3>
          <a
            href={allocationHref}
            className="shrink-0 rounded-sm text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            Full allocation →
          </a>
        </div>
        {!top.length ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Allocation weights are unavailable.
          </p>
        ) : (
          <ul className="mt-3 divide-y">
            {top.map((item) => (
              <li
                key={item.key}
                className="flex items-center gap-2 py-2 text-sm"
              >
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: item.color }}
                />
                <span className="min-w-0 flex-1 break-words">{item.name}</span>
                <strong className="font-medium tabular-nums">
                  {percent(item.weight)}
                </strong>
              </li>
            ))}
          </ul>
        )}
        <dl className="mt-3 flex items-baseline justify-between gap-2 border-t pt-3 text-sm">
          <dt className="font-medium">Cash quota</dt>
          <dd className="font-medium tabular-nums">
            {percent(cashWeight(overview))}
          </dd>
        </dl>
      </div>
    </div>
  );
}
