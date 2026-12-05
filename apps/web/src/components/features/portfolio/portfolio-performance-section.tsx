"use client";

import Link from "next/link";
import {
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  isGainHistory,
  readShadowBenchmark,
  type GainHistory,
  type Overview,
} from "@/lib/domain-contracts";
import { formatCurrency, marketDate } from "@/lib/display";
import { ChartContainer } from "@/components/app/chart-container";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";

import { DividendChart } from "./dividend-chart";
import { ShadowReturnDetails } from "./shadow-return-details";
import {
  bases,
  basisLabel,
  dayInMs,
  estimatedMetric,
  firstMetric,
  metrics,
  metricTabs,
  metricText,
  performanceWindow,
  periods,
  primaryMetric,
  securityMetric,
  tabFor,
  type Metric,
  type Period,
} from "./performance-plot";

const missingInputs: Record<Metric, string> = {
  gain: "Needs recorded transactions, closing prices and exchange rates.",
  gain_drawdown:
    "Needs recorded transactions, closing prices and exchange rates.",
  covered_market_value:
    "Needs reconciled daily values for the covered securities.",
  return_on_purchases:
    "Needs the cumulative cost of purchases, including fees.",
  covered_cumulative_return:
    "Needs dated securities values and purchase costs. A settlement during a pricing gap can interrupt the return history.",
  covered_drawdown:
    "Needs dated securities values and purchase costs. A settlement during a pricing gap can interrupt the return history.",
  portfolio_value:
    "Needs a dated holdings and cash balance with closing prices and FX.",
  confirmed_holdings_value:
    "Needs confirmed positions and cash with eligible closing prices and FX.",
  estimated_portfolio_value:
    "Needs confirmed opening balances, plus closing prices and exchange rates for the account.",
  estimated_net_gain:
    "Needs account closing values and the cash amounts for recorded deposits and withdrawals.",
  estimated_cumulative_return:
    "Needs account closing values and the cash amounts for recorded deposits and withdrawals.",
  estimated_drawdown: "Needs an estimated account return history.",
  net_gain:
    "Needs reconciled account values and dated deposits and withdrawals.",
  cumulative_return:
    "Needs reconciled account values and dated deposits and withdrawals.",
  drawdown: "Needs a cash-flow-adjusted account return history.",
};

function GainChart({
  history,
  overview,
  published,
  setPublished,
}: {
  published: boolean;
  setPublished: (value: boolean) => void;
  history: GainHistory;
  overview: Overview;
}) {
  const chartId = useId();
  const exportHistory = history.account_source === "PARQET_EXPORT";
  const [metric, setMetric] = useState<Metric>(() =>
    exportHistory || !history.points.length ? "portfolio_value" : "gain",
  );
  const [dividends, setDividends] = useState(false);
  const [otherViews, setOtherViews] = useState(false);
  const [period, setPeriod] = useState<Period>("All");
  const [selected, setSelected] = useState<number | null>(null);
  const [showShadow, setShowShadow] = useState(false);
  const shadow = useMemo(
    () => readShadowBenchmark(history.shadow_benchmark),
    [history.shadow_benchmark],
  );
  const canCompareShadow =
    shadow !== null && exportHistory && metric === "cumulative_return";
  const {
    points,
    start,
    plotStart,
    end,
    duration,
    x,
    y,
    paths,
    axisDate,
    ticks,
    trough,
    latest,
    latestIndex,
    lastRecorded,
    observedDays,
    calendarDays,
    compareValues,
    compareCapital,
    compareShadow,
    comparisonPaths,
    latestComparison,
    comparisonDays,
    estimatedDays,
    returnStart,
    returnBaseline,
    missingReturnBaseline,
    estimateRestart,
  } = useMemo(
    () =>
      performanceWindow(
        history,
        dividends ? primaryMetric("gain", history) : metric,
        period,
        overview.valuation_as_of,
        !otherViews && !dividends,
        showShadow ? shadow : null,
      ),
    [
      history,
      metric,
      dividends,
      otherViews,
      period,
      overview.valuation_as_of,
      showShadow,
      shadow,
    ],
  );
  const index = Math.max(
    0,
    Math.min(selected ?? latestIndex, points.length - 1),
  );
  const point = points[index];
  const headline = trough ?? latest;
  const pointX = point ? x(point.time) / 10 : 0;
  const inspectedAmount = point?.value ?? point?.comparisonValue;
  const pointY = inspectedAmount == null ? 0 : y(inspectedAmount) / 2;
  const currentValueAvailable =
    !exportHistory &&
    metric === "portfolio_value" &&
    overview.valuation_status === "VALUED" &&
    overview.snapshot?.completeness === "COMPLETE" &&
    overview.base_market_value !== null &&
    overview.valuation_as_of;
  const tab = tabFor(metric);
  const valueMetric = tab === "portfolio_value";
  const exportAccount = exportHistory && metric === primaryMetric(tab, history);
  const comparisonLabel = compareCapital
    ? "Net contributed capital"
    : compareShadow
      ? "SPYY shadow portfolio"
      : "Securities excluding cash";
  const comparisonAriaLabel = compareCapital
    ? "net contributed capital"
    : compareShadow
      ? comparisonLabel
      : "securities";
  const shadowCash = point?.shadowPoint?.cash_balance ?? null;
  const purchaseShortfall = point?.shadowPoint?.purchase_shortfall ?? null;
  const withdrawalFundingSale =
    point?.shadowPoint?.withdrawal_funding_sale ?? null;
  const tooltipWidth = compareShadow ? 11 : 8;
  const inspected = point
    ? [
        marketDate(point.day),
        ...(compareValues
          ? [
              `${comparisonAriaLabel} ${metricText(point.comparisonValue, metric)}`,
            ]
          : []),
        compareShadow
          ? `account return ${metricText(point.value, metric)}`
          : compareValues
            ? `${point.estimatedSince ? "estimated account" : "account"} including cash ${metricText(point.value, metric)}`
            : metricText(point.value, metric),
        ...(compareCapital || compareShadow
          ? [`cash balance ${metricText(point.cashBalance, "portfolio_value")}`]
          : []),
        ...(compareShadow
          ? [
              `SPYY cash ${formatCurrency(shadowCash, "EUR")}`,
              ...(purchaseShortfall !== null && Number(purchaseShortfall) > 0
                ? [
                    `purchase shortfall ${formatCurrency(purchaseShortfall, "EUR")}`,
                  ]
                : []),
              ...(withdrawalFundingSale !== null &&
              Number(withdrawalFundingSale) > 0
                ? [
                    `withdrawal funding sale ${formatCurrency(withdrawalFundingSale, "EUR")}`,
                  ]
                : []),
            ]
          : []),
      ].join(", ")
    : undefined;
  const hasRepricedValues = history.account_points?.some(
    (p) => p.confirmed_holdings_value != null,
  );
  const ledgerHref = `/portfolio/ledger?portfolio=${overview.portfolio.id}`;
  function chooseMetric(option: Metric) {
    setMetric(option);
    setSelected(null);
  }

  function inspectPointer(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary) return;
    const plot = event.currentTarget.getBoundingClientRect();
    const time =
      plotStart + (duration * (event.clientX - plot.left)) / plot.width;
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

  const navigation = (
    <div
      role="group"
      aria-label="Performance metric"
      className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 min-[360px]:grid-cols-3 sm:grid-cols-5"
    >
      {metricTabs.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={!dividends && tab === option}
          className="min-h-10 rounded-md px-1 text-xs font-medium text-muted-foreground min-[480px]:px-2 min-[480px]:text-sm aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
          onClick={() => {
            setDividends(false);
            chooseMetric(
              otherViews
                ? firstMetric(option, history)
                : primaryMetric(option, history),
            );
          }}
        >
          {metrics[option].label}
        </button>
      ))}
      <button
        type="button"
        aria-pressed={dividends}
        className="min-h-10 rounded-md px-1 text-xs font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground"
        onClick={() => {
          setDividends(true);
          if (published) setPublished(false);
        }}
      >
        Dividends
      </button>
    </div>
  );
  if (dividends) {
    return (
      <ChartContainer title="Portfolio performance">
        {navigation}
        <DividendChart
          history={history}
          period={period}
          start={start}
          end={end}
          onPeriod={setPeriod}
        />
      </ChartContainer>
    );
  }
  return (
    <ChartContainer title="Portfolio performance">
      {navigation}
      {!exportHistory && (
        <details
          className="mb-3 text-xs text-muted-foreground"
          open={otherViews}
          onToggle={(event) => {
            const open = event.currentTarget.open;
            setOtherViews(open);
            if (!open) {
              chooseMetric(primaryMetric(tab, history));
              if (published) setPublished(false);
            }
          }}
        >
          <summary className="cursor-pointer">Other performance views</summary>
          <div
            role="group"
            aria-label={`${tab === "gain" ? "Gain" : metrics[tab].label} basis`}
            className="mb-3 flex flex-wrap gap-1"
          >
            {bases[tab]
              .filter(
                (basis) =>
                  basis !== "confirmed_holdings_value" || hasRepricedValues,
              )
              .map((basis) => (
                <button
                  key={basis}
                  type="button"
                  aria-pressed={metric === basis}
                  onClick={() => chooseMetric(basis)}
                  className="min-h-9 rounded-full border border-transparent px-3 text-xs font-medium text-muted-foreground aria-pressed:border-border aria-pressed:bg-muted aria-pressed:text-foreground"
                >
                  {basisLabel[basis]}
                </button>
              ))}
          </div>
        </details>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            {tab === "drawdown"
              ? "Maximum observed drawdown in view"
              : compareValues && !compareShadow
                ? headline?.estimatedSince
                  ? "Estimated account value including cash · EUR"
                  : "Account value including cash · EUR"
                : exportAccount && metric === "cumulative_return"
                  ? "Account time-weighted return (TTWROR) · %"
                  : metrics[metric].axis}
          </p>
          <p
            className={`text-3xl font-semibold tracking-tight tabular-nums ${headline?.value == null || headline.value === 0 || valueMetric ? "" : headline.value > 0 ? "text-positive" : "text-negative"}`}
          >
            {headline?.value != null
              ? metricText(headline.value, metric)
              : "Unavailable"}
          </p>
          {headline && (
            <p className="mt-1 text-xs text-muted-foreground">
              {trough ? "Low on" : "As of"} {marketDate(headline.day)}
              {trough &&
                latest &&
                trough.day !== latest.day &&
                ` · Latest observation ${marketDate(latest.day)}`}
              {headline.confirmationDay &&
                ` · Holdings confirmed ${marketDate(headline.confirmationDay)}`}
              {headline.estimatedSince &&
                ` · Estimate since ${marketDate(headline.estimatedSince)}`}
            </p>
          )}
          {exportAccount && latest && points.at(-1)?.value === null && (
            <p className="mt-1 text-xs text-warning">
              {metrics[tab].label} unavailable at the latest close,{" "}
              {marketDate(points[points.length - 1].day)}.
            </p>
          )}
        </div>
        {(lastRecorded || compareValues) && (
          <div
            role="group"
            aria-label="Performance chart period"
            className="flex flex-wrap gap-0.5 rounded-lg bg-muted p-1"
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
                className="min-h-9 rounded-md px-2.5 text-xs font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
              >
                {option}
              </button>
            ))}
          </div>
        )}
      </div>
      {returnBaseline && (
        <p className="mt-2 text-xs text-muted-foreground">
          0% at the close on {marketDate(returnBaseline)}.
          {metric === "covered_cumulative_return" &&
            " Excludes uninvested cash."}
        </p>
      )}
      {returnStart && latest && (
        <p className="mt-2 text-xs text-muted-foreground">
          {exportAccount
            ? "Return since inception."
            : `Cumulative since ${marketDate(latest.estimatedSince ?? returnStart)}.`}
          {metric === "covered_cumulative_return" &&
            " Excludes uninvested cash."}
        </p>
      )}
      {estimateRestart && latest && (
        <p className="mt-2 text-xs text-warning">
          The estimate restarted on {marketDate(estimateRestart)}.
        </p>
      )}
      {metric === "return_on_purchases" && latest && (
        <p className="mt-2 text-xs text-muted-foreground">
          Cumulative gain as a share of purchase costs.
        </p>
      )}
      {canCompareShadow && (
        <button
          type="button"
          aria-pressed={showShadow}
          className="mt-3 min-h-9 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:border-chart-2 aria-pressed:bg-muted aria-pressed:text-foreground"
          onClick={() => {
            setShowShadow((visible) => !visible);
            setSelected(null);
          }}
        >
          Compare with SPYY
        </button>
      )}
      {paths.length > 0 || comparisonPaths.length > 0 ? (
        <div className="mt-5">
          {compareValues ? (
            <div className="mb-3 space-y-1 text-xs text-muted-foreground">
              <p>
                <span
                  aria-hidden="true"
                  className="mr-2 inline-block w-4 align-middle border-t-2 border-dashed border-chart-2"
                />
                {comparisonLabel}
                {latestComparison && (
                  <>
                    {" "}
                    · {metricText(
                      latestComparison.comparisonValue,
                      metric,
                    )} on {marketDate(latestComparison.day)}
                  </>
                )}
              </p>
              <p>
                <span
                  aria-hidden="true"
                  className="mr-2 inline-block size-2 rounded-full bg-primary"
                />
                {compareShadow ? (
                  <>Actual account · {observedDays} dated returns in view</>
                ) : (
                  <>
                    Account including cash · {observedDays - estimatedDays}{" "}
                    dated{" "}
                    {observedDays - estimatedDays === 1
                      ? "valuation"
                      : "valuations"}{" "}
                    in view
                  </>
                )}
              </p>
              {estimatedDays > 0 && (
                <p>
                  <span
                    aria-hidden="true"
                    className="mr-2 inline-block w-4 align-middle border-t-2 border-chart-3"
                  />
                  Estimated account including cash · {estimatedDays}{" "}
                  {estimatedDays === 1 ? "day" : "days"}
                </p>
              )}
              {!compareCapital && !compareShadow && (
                <p>
                  {comparisonDays.toLocaleString("en-GB")} days have a
                  securities value. A historical account total also requires
                  dated cash balances.
                </p>
              )}
            </div>
          ) : observedDays === 1 ? (
            <p className="mb-2 text-xs text-muted-foreground">
              One observed date in this period.
            </p>
          ) : observedDays < calendarDays ? (
            <p className="mb-2 text-xs text-muted-foreground">
              {observedDays.toLocaleString("en-GB")} of{" "}
              {calendarDays.toLocaleString("en-GB")} calendar days have a value.
            </p>
          ) : null}
          {tab === "drawdown" && (
            <div className="mb-2 text-xs font-medium text-muted-foreground">
              {metrics[metric].axis}
            </div>
          )}
          <div className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3">
            <div
              aria-hidden="true"
              className="relative h-48 text-right text-xs text-muted-foreground tabular-nums sm:h-56"
            >
              <span className="invisible">
                {
                  ticks
                    .map((tick) => metricText(tick, metric, true))
                    .sort((a, b) => b.length - a.length)[0]
                }
              </span>
              {ticks.map((tick) => (
                <span
                  key={tick}
                  style={{ top: `${y(tick) / 2}%` }}
                  className="absolute right-0 -translate-y-1/2"
                >
                  {metricText(tick, metric, true)}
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
              aria-valuetext={inspected}
              className="relative h-48 min-w-0 cursor-crosshair touch-pan-y select-none rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-56"
              onKeyDown={inspectKey}
              onFocus={() => setSelected((previous) => previous ?? latestIndex)}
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
                          : valueMetric
                            ? "var(--primary)"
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
                {comparisonPaths
                  .filter((path) => path.singleY === null)
                  .map((path) => (
                    <path
                      key={path.firstX}
                      d={path.line}
                      fill="none"
                      stroke="var(--chart-2)"
                      strokeWidth="2"
                      strokeDasharray="5 3"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                {paths
                  .filter((path) => path.singleY === null)
                  .map((path) => (
                    <g key={path.firstX}>
                      <path
                        d={path.area}
                        fill={
                          compareValues && path.estimated
                            ? "var(--chart-3)"
                            : `url(#${chartId})`
                        }
                        fillOpacity=".13"
                      />
                      <path
                        d={path.line}
                        fill="none"
                        stroke={
                          compareValues && path.estimated
                            ? "var(--chart-3)"
                            : `url(#${chartId})`
                        }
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
              {comparisonPaths
                .filter((path) => path.singleY !== null)
                .map((path) => (
                  <span
                    key={path.firstX}
                    aria-hidden="true"
                    className="pointer-events-none absolute size-1.5 -translate-x-1/2 -translate-y-1/2 bg-chart-2"
                    style={{
                      left: `${path.firstX / 10}%`,
                      top: `${path.singleY! / 2}%`,
                    }}
                  />
                ))}
              {paths.map(
                (path) =>
                  path.singleY !== null && (
                    <span
                      key={path.firstX}
                      aria-hidden="true"
                      className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-card"
                      style={{
                        left: `${path.firstX / 10}%`,
                        top: `${path.singleY / 2}%`,
                        backgroundColor:
                          compareValues && path.estimated
                            ? "var(--chart-3)"
                            : undefined,
                      }}
                    />
                  ),
              )}
              {inspectedAmount != null && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card"
                  style={{ left: `${pointX}%`, top: `${pointY}%` }}
                />
              )}
              {compareShadow && point?.comparisonValue != null && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute size-1.5 -translate-x-1/2 -translate-y-1/2 bg-chart-2 ring-2 ring-card"
                  style={{
                    left: `${pointX}%`,
                    top: `${y(point.comparisonValue) / 2}%`,
                  }}
                />
              )}
              {selected !== null && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute z-10 max-w-full rounded-md border bg-card px-2.5 py-1.5 text-xs text-card-foreground shadow-md"
                  style={{
                    width: `${tooltipWidth}rem`,
                    left: `clamp(0px, calc(${pointX}% - ${tooltipWidth / 2}rem), max(0px, calc(100% - ${tooltipWidth}rem)))`,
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
                    {compareValues &&
                      (point.estimatedSince ? "Est. account · " : "Account · ")}
                    {metricText(point.value, metric)}
                  </strong>
                  {compareValues && (
                    <span className="block">
                      {comparisonLabel} ·{" "}
                      {metricText(point.comparisonValue, metric)}
                    </span>
                  )}
                  {(compareCapital || compareShadow) && (
                    <span className="block">
                      Cash · {metricText(point.cashBalance, "portfolio_value")}
                    </span>
                  )}
                  {compareShadow && (
                    <>
                      <span className="block">
                        SPYY cash · {formatCurrency(shadowCash, "EUR")}
                      </span>
                      {purchaseShortfall !== null &&
                        Number(purchaseShortfall) > 0 && (
                          <span className="block">
                            Purchase shortfall ·{" "}
                            {formatCurrency(purchaseShortfall, "EUR")}
                          </span>
                        )}
                      {withdrawalFundingSale !== null &&
                        Number(withdrawalFundingSale) > 0 && (
                          <span className="block">
                            Withdrawal funding sale ·{" "}
                            {formatCurrency(withdrawalFundingSale, "EUR")}
                          </span>
                        )}
                    </>
                  )}
                  {point.confirmationDay && (
                    <span className="block text-muted-foreground">
                      Holdings confirmed {marketDate(point.confirmationDay)}
                    </span>
                  )}
                  {point.estimatedSince && (
                    <span className="block text-muted-foreground">
                      Estimate since {marketDate(point.estimatedSince)}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div
              className={`col-start-2 mt-2 flex text-xs text-muted-foreground ${duration ? "justify-between" : "justify-center"}`}
            >
              <span>{axisDate.format(plotStart)}</span>
              {duration > 2 * dayInMs && (
                <span>{axisDate.format((plotStart + end) / 2)}</span>
              )}
              {duration > 0 && <span>{axisDate.format(end)}</span>}
            </div>
          </div>
        </div>
      ) : (
        <div
          role="status"
          className="mt-4 rounded-lg bg-muted/50 px-3 py-4 text-sm text-muted-foreground"
        >
          {lastRecorded || compareValues ? (
            <>
              <p>
                {missingReturnBaseline ? (
                  `Return needs a usable closing return on ${marketDate(new Date(start - dayInMs).toISOString())}.`
                ) : estimateRestart ? (
                  `The estimate restarted on ${marketDate(estimateRestart)}.`
                ) : lastRecorded ? (
                  <>
                    Last observation {marketDate(lastRecorded.day)}, outside
                    this period.
                  </>
                ) : (
                  "No valuations in this period."
                )}
              </p>
              <button
                type="button"
                className="mt-1 min-h-9 font-medium text-primary underline"
                onClick={() => setPeriod("All")}
              >
                Show all history
              </button>
            </>
          ) : (
            <>
              <p>
                {exportAccount
                  ? "The imported activity and available closing prices do not cover this metric."
                  : missingInputs[metric]}
              </p>
              {!exportAccount && !securityMetric(metric) && (
                <Link
                  className="mt-1 inline-flex min-h-9 items-center font-medium text-primary underline"
                  href={
                    estimatedMetric(metric)
                      ? `/portfolio/activity?portfolio=${overview.portfolio.id}`
                      : ledgerHref
                  }
                >
                  {estimatedMetric(metric)
                    ? "Review transactions"
                    : "Review holdings and cash activity"}
                </Link>
              )}
            </>
          )}
        </div>
      )}
      {compareShadow && shadow && (
        <ShadowReturnDetails
          shadow={shadow}
          start={start}
          end={end}
          hasComparableReturns={comparisonPaths.length > 0}
        />
      )}
      {currentValueAvailable && (
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
          <span className="text-muted-foreground">
            Current valuation · {marketDate(currentValueAvailable)}
          </span>
          <strong className="tabular-nums">
            {formatCurrency(
              overview.base_market_value,
              overview.valuation_currency,
            )}
          </strong>
        </div>
      )}
      {exportAccount && (
        <div className="mt-3 space-y-1 text-xs text-muted-foreground">
          <p>
            Parqet export
            {history.account_export_through &&
              ` through ${marketDate(history.account_export_through)}`}{" "}
            · updated from subsequent bookings and closing prices.
          </p>
          {history.account_coverage_issues?.map((issue) => (
            <p className="text-warning" key={issue}>
              {issue}
            </p>
          ))}
        </div>
      )}
      {(securityMetric(metric) || (compareValues && !compareCapital)) && (
        <div className="mt-3 space-y-1 text-xs text-muted-foreground">
          <p>
            {history.securities_source === "TRANSACTIONS"
              ? `From recorded transactions · ${history.open_positions} open · ${history.closed_positions} exited`
              : "From published securities history"}
          </p>
          {!!history.quantity_differences?.length && (
            <p className="text-warning">
              Check recorded quantities against confirmed holdings for{" "}
              {history.quantity_differences.join(", ")}.
            </p>
          )}
          {securityMetric(metric) &&
            ((history.securities_source === "TRANSACTIONS" &&
              history.has_published_securities) ||
              published) && (
              <button
                type="button"
                className="min-h-8 font-medium text-primary underline"
                onClick={() => setPublished(!published)}
              >
                {published
                  ? "Use recorded transactions"
                  : "View published history"}
              </button>
            )}
        </div>
      )}
      {securityMetric(metric) &&
        metric !== "covered_market_value" &&
        history.provisional.length > 0 && (
          <p className="mt-3 text-xs text-warning">
            Dividend review open for {history.provisional.length}{" "}
            {history.provisional.length === 1 ? "position" : "positions"}.
          </p>
        )}
      <details className="mt-3 border-t pt-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer font-medium">
          What this chart includes
        </summary>
        <p className="mt-2 leading-relaxed">
          {metric === "gain" && (
            <>
              {history.open_positions} current and {history.closed_positions}{" "}
              exited positions. Includes recorded net dividends and trade costs.
              Excludes cash balances, interest and account transfers
              {history.excluded.length
                ? `, plus ${history.excluded.join(", ")}`
                : ""}
              .{" "}
              {history.securities_source === "TRANSACTIONS"
                ? "Quantities carry forward between bookings. Each open position needs its session close. Weekends and documented exchange holidays use the preceding session. ECB rates carry forward for up to seven calendar days."
                : "Reference closes and FX carry forward for up to seven calendar days."}
              {history.provisional.length > 0 &&
                ` Open dividend reviews: ${history.provisional.join(", ")}.`}
            </>
          )}
          {metric === "return_on_purchases" &&
            "Cumulative EUR security gain, including net dividends and trade costs, divided by total EUR purchases including fees through that date. Reinvested proceeds count as new purchases. The ratio covers the securities included in the gain history and excludes cash."}
          {(metric === "covered_cumulative_return" ||
            metric === "covered_drawdown") &&
            "Linked daily returns of the covered securities since their first verified close. Purchases enter at the start of each day, and sales and dividends settle at the end. Cash balances and excluded securities are outside this measure."}
          {metric === "covered_drawdown" &&
            " Each drawdown is the percentage decline of this series from its prior peak, which may precede the selected window."}
          {metric === "covered_market_value" &&
            "The EUR value of the open securities included in the gain history. Cash balances and excluded securities are outside this measure."}
          {metric === "portfolio_value" &&
            "The value of securities and cash, expressed in euros. Deposits and withdrawals change portfolio value."}
          {compareCapital &&
            " Net contributed capital tracks the external capital paid in less capital withdrawn. Trading within the account leaves it unchanged."}
          {metric === "confirmed_holdings_value" &&
            "Each estimate reprices the most recently confirmed positions and cash at closing prices and exchange rates. Later trades and cash movements require a new confirmation."}
          {estimatedMetric(metric) &&
            "The estimate carries confirmed balances forward and applies your recorded transactions on their effective dates. Each close uses available prices and exchange rates. A new series starts if a confirmation changes balances in a way the recorded transactions cannot explain."}
          {(metric === "estimated_net_gain" ||
            metric === "estimated_cumulative_return") &&
            " Deposits and withdrawals are removed from account performance."}
          {metric === "estimated_drawdown" &&
            " Drawdown measures the decline from the estimated account return’s previous peak within the same series."}
          {metric === "net_gain" &&
            (exportHistory
              ? "Account value including cash, less net contributed capital through each date."
              : "The change in total portfolio value since its verified opening valuation, after subtracting net deposits. Deposits and withdrawals use their euro value on the flow date.")}
          {metric === "cumulative_return" &&
            (exportHistory
              ? "Daily account returns are linked from inception. External cash flows are removed so adding or withdrawing capital does not itself produce a return."
              : "Daily returns treat deposits and withdrawals as end-of-day cash flows.")}
          {tab === "cumulative_return" &&
            metric !== "return_on_purchases" &&
            " The selected period measures change from the preceding close when that observation is available."}
          {metric === "drawdown" &&
            "Each point shows the percentage decline of the cash-flow-adjusted return index from its previous high. The headline identifies the deepest observed decline in the selected window. A previous high may fall before the window."}
          {metric === "gain_drawdown" &&
            "Each point measures how far cumulative security gains fell below their previous observed peak in euros. The peak starts at €0 and may fall before the selected window. Cash balances and account transfers are excluded."}
          {securityMetric(metric) &&
            metric !== "gain" &&
            history.excluded.length > 0 &&
            ` Excluded: ${history.excluded.join(", ")}.`}
          {securityMetric(metric) &&
            metric !== "gain" &&
            metric !== "covered_market_value" &&
            history.provisional.length > 0 &&
            ` Open dividend reviews: ${history.provisional.join(", ")}.`}
        </p>
      </details>
    </ChartContainer>
  );
}

export function PortfolioPerformanceSection({
  overview,
}: {
  overview: Overview;
}) {
  const id = overview.portfolio.id;
  const [published, setPublished] = useState(false);
  const state = useResearch(
    `portfolios/${id}/gain-history${published ? "?securities_basis=published" : ""}`,
    isGainHistory,
  );
  return (
    <section id="portfolio-performance">
      {state.data === undefined ? (
        <PendingOrError error={state.error} retry={state.retry} />
      ) : state.data?.portfolio_id === id ? (
        <GainChart
          key={`${id}:${state.data.account_source ?? "legacy"}`}
          history={state.data}
          overview={overview}
          published={published}
          setPublished={setPublished}
        />
      ) : (
        <EmptyState
          title="Historical portfolio performance is unavailable"
          description="No reconciled security gains or dated account valuations are available for this portfolio."
          actions={
            <Link
              className="text-sm font-medium text-primary underline"
              href={`/portfolio/ledger?portfolio=${id}`}
            >
              Review holdings and cash activity
            </Link>
          }
        />
      )}
    </section>
  );
}
