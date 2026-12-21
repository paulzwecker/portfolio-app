"use client";

import Link from "next/link";
import { Info } from "lucide-react";
import {
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import {
  isGainHistory,
  readPeriodKpis,
  type PerformanceMetrics,
  readShadowBenchmark,
  type GainHistory,
  type Overview,
} from "@/lib/domain-contracts";
import { formatCurrency, marketDate } from "@/lib/display";
import { ChartContainer } from "@/components/app/chart-container";
import { EmptyState, PendingOrError } from "@/components/app/empty-state";
import { useResearch } from "@/hooks/use-research";

import { DividendChart } from "./dividend-chart";
import {
  PerformanceIndicators,
  type PerformanceIndicator,
} from "./performance-indicators";
import { usePortfolioSession } from "./portfolio-session";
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

const indicators = [
  {
    key: "ttwror",
    label: "Time-weighted return",
    description: "True time-weighted rate of return",
  },
  {
    key: "annualized_irr",
    label: "Annualized IRR",
    description: "Annualized money-weighted return (interner Zinsfuß)",
  },
  {
    key: "max_drawdown",
    label: "Maximum drawdown",
    description: "Largest observed decline from a peak",
  },
  {
    key: "net_dividends",
    label: "Total dividends",
    description: "Net dividends received during the period",
  },
] as const;

function indicatorValue(
  metrics: PerformanceMetrics | null | undefined,
  key: keyof PerformanceMetrics,
) {
  const value = metrics?.[key];
  if (value == null) return "Unavailable";
  return key === "net_dividends"
    ? formatCurrency(value, "EUR")
    : metricText(Number(value), "cumulative_return") +
        (key === "annualized_irr" ? " p.a." : "");
}

import { MaskedValue } from "@/components/app/masked-value";
import type { PlotHistory, RelativePeriod } from "./performance-plot";
import { fraction } from "./visitor/data";

function GainChart({
  history: account,
  shared,
  overview,
  published,
  setPublished,
}: {
  published: boolean;
  setPublished: (value: boolean) => void;
  history?: GainHistory;
  shared?: RelativePeriod[];
  overview?: Overview;
}) {
  const chartId = useId();
  const history = useMemo<PlotHistory>(
    () => account ?? { points: [] },
    [account],
  );
  const exportHistory = history.account_source === "PARQET_EXPORT";
  const session = `portfolio:performance:${overview?.portfolio.id ?? "publication"}:${history.account_source ?? "legacy"}`;
  const [choice, setMetric] = usePortfolioSession<Metric>(
    session + ":metric",
    () =>
      shared
        ? "cumulative_return"
        : exportHistory || !history.points.length
          ? "portfolio_value"
          : "gain",
  );
  const metric = shared && choice !== "drawdown" ? "cumulative_return" : choice;
  const [dividends, setDividends] = usePortfolioSession(
    session + ":dividends",
    false,
  );
  const [otherViews, setOtherViews] = usePortfolioSession(
    session + ":other-views",
    false,
  );
  const [requested, setPeriod] = usePortfolioSession<Period>(
    session + ":period",
    "All",
  );
  const relative =
    shared?.find((p) => p.period === requested) ??
    shared?.find((p) => p.period === "All") ??
    shared?.[0];
  const period = relative?.period ?? requested;
  const [selected, setSelected] = useState<number | null>(null);
  const [showShadow, setShowShadow] = usePortfolioSession(
    session + ":shadow",
    false,
  );
  const shadow = useMemo(
    () => readShadowBenchmark(history.shadow_benchmark),
    [history.shadow_benchmark],
  );
  const canCompareShadow = shadow !== null && exportHistory;
  const periodKpis = useMemo(
    () =>
      relative
        ? {
            period: relative.period,
            start: relative.start,
            end: relative.end,
            actual: {
              ttwror: fraction(relative.total_return),
              annualized_irr: fraction(relative.annualized_irr),
              max_drawdown: fraction(relative.drawdown),
              net_dividends: null,
            },
            shadow: null,
            actual_curve: undefined,
          }
        : readPeriodKpis(history.period_kpis, period),
    [history.period_kpis, period, relative],
  );
  // A filtered API curve opens at the close preceding its first day.
  const intervalStart =
    periodKpis &&
    (periodKpis.actual_curve
      ? new Date(Date.parse(periodKpis.start) - 86_400_000)
          .toISOString()
          .slice(0, 10)
      : periodKpis.start);
  const showAnnualized =
    !!periodKpis &&
    !!intervalStart &&
    Date.parse(periodKpis.end) - Date.parse(intervalStart) >= 365 * 86_400_000;
  const interval =
    periodKpis && intervalStart
      ? `${marketDate(intervalStart)} – ${marketDate(periodKpis.end)}`
      : undefined;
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

    compareValues,
    compareCapital,
    compareShadow,
    comparisonPaths,
    capitalPaths,
    latestCapital,
    latestComparison,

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
        overview?.valuation_as_of,
        !otherViews && !dividends,
        showShadow ? shadow : null,
        periodKpis,
        relative,
      ),
    [
      history,
      metric,
      dividends,
      otherViews,
      period,
      overview?.valuation_as_of,
      showShadow,
      shadow,
      periodKpis,
      relative,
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
    overview &&
    !exportHistory &&
    metric === "portfolio_value" &&
    overview.valuation_status === "VALUED" &&
    overview.snapshot?.completeness === "COMPLETE" &&
    overview.base_market_value !== null &&
    overview.valuation_as_of;
  const tab = tabFor(metric);
  const valueMetric = tab === "portfolio_value";
  const exportAccount =
    !!shared || (exportHistory && metric === primaryMetric(tab, history));
  const comparisonLabel = compareShadow
    ? "SPYY shadow portfolio"
    : compareCapital
      ? "Net contributed capital"
      : "Securities excluding cash";
  const comparisonAriaLabel = compareShadow
    ? comparisonLabel
    : compareCapital
      ? "net contributed capital"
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
        ...(compareShadow && compareCapital
          ? [
              `net contributed capital ${metricText(point.capitalValue, metric)}`,
            ]
          : []),
        compareShadow
          ? `${tab === "cumulative_return" ? "account return" : "account " + metrics[tab].label.toLowerCase()} ${metricText(point.value, metric)}`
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
  const ledgerHref = `/portfolio/ledger?portfolio=${overview?.portfolio.id ?? "publication"}`;
  const comparing = showShadow && canCompareShadow;
  const summaryCards: PerformanceIndicator[] = indicators.map(
    ({ key, label, description }) => ({
      key,
      label,
      description,
      value:
        key === "annualized_irr" && periodKpis && !showAnnualized
          ? "Needs 1 year"
          : indicatorValue(periodKpis?.actual, key),
      comparison:
        relative && key === "ttwror" && relative.benchmark !== null
          ? metricText(
              Number(fraction(relative.benchmark)),
              "cumulative_return",
            )
          : comparing && (key !== "annualized_irr" || showAnnualized)
            ? indicatorValue(periodKpis?.shadow, key)
            : undefined,
      context:
        key === "ttwror"
          ? interval
          : key === "annualized_irr" &&
              showAnnualized &&
              periodKpis?.actual.annualized_irr == null
            ? "Requires complete dated cash flows and a unique rate."
            : undefined,
    }),
  );
  const selectedIndicator = dividends
    ? "net_dividends"
    : metric === "cumulative_return"
      ? "ttwror"
      : metric === "drawdown"
        ? "max_drawdown"
        : "chart";
  const matchingCard = summaryCards.find(
    ({ key }) => key === selectedIndicator,
  );
  const chartLabel =
    tab === "drawdown"
      ? "Maximum observed drawdown in view"
      : compareValues && valueMetric
        ? headline?.estimatedSince
          ? "Estimated account value including cash · EUR"
          : "Account value including cash · EUR"
        : metrics[metric].axis;
  const observedValue = headline?.value ?? null;
  const usePeriodSummary = dividends || Boolean(matchingCard && periodKpis);
  const headlineValue = usePeriodSummary
    ? matchingCard?.value
    : observedValue === null
      ? undefined
      : metricText(observedValue, metric);
  const chartCard: PerformanceIndicator = {
    key: selectedIndicator,
    label: matchingCard?.label ?? chartLabel,
    description: matchingCard?.description,
    value: headlineValue ?? "Unavailable",
    comparison: relative
      ? matchingCard?.comparison
      : comparing
        ? usePeriodSummary
          ? matchingCard?.comparison
          : latestComparison?.comparisonValue != null
            ? metricText(latestComparison.comparisonValue, metric)
            : "Unavailable"
        : undefined,
    context:
      selectedIndicator === "ttwror" && interval
        ? interval
        : !dividends && headline && headlineValue !== "Unavailable"
          ? [
              `${trough ? "Low on" : "As of"} ${marketDate(headline.day)}`,
              trough &&
                latest &&
                trough.day !== latest.day &&
                `Latest observation ${marketDate(latest.day)}`,
              headline.confirmationDay &&
                `Holdings confirmed ${marketDate(headline.confirmationDay)}`,
              headline.estimatedSince &&
                `Estimate since ${marketDate(headline.estimatedSince)}`,
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined,
    tone:
      !dividends &&
      !valueMetric &&
      observedValue &&
      headlineValue !== "Unavailable"
        ? observedValue > 0
          ? "positive"
          : "negative"
        : undefined,
  };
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
      className="mb-4 grid grid-cols-5 gap-0.5 rounded-lg bg-muted p-1"
    >
      {metricTabs.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={!dividends && tab === option}
          disabled={
            !!shared && (option === "gain" || option === "portfolio_value")
          }
          className="min-h-10 rounded-md px-0.5 text-[0.6875rem] font-medium text-muted-foreground min-[480px]:px-2 min-[480px]:text-sm aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
          onClick={() => {
            setDividends(false);
            chooseMetric(
              shared
                ? option
                : otherViews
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
        disabled={!!shared}
        className="min-h-10 rounded-md px-0.5 text-[0.6875rem] font-medium text-muted-foreground min-[480px]:text-sm aria-pressed:bg-card aria-pressed:text-foreground"
        onClick={() => {
          setDividends(true);
          if (published) setPublished(false);
        }}
      >
        Dividends
      </button>
    </div>
  );
  const controls = (
    <>
      <PerformanceIndicators
        key={dividends ? "dividends" : metric}
        cards={[
          chartCard,
          ...summaryCards
            .filter(({ key }) => key !== selectedIndicator)
            .map((card) =>
              shared && card.key === "net_dividends"
                ? { ...card, value: <MaskedValue /> }
                : card,
            ),
        ]}
      />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Performance chart period"
          className="grid w-full grid-cols-9 rounded-lg bg-muted p-1 sm:flex sm:w-auto sm:gap-0.5"
        >
          {periods.map((option) => (
            <button
              type="button"
              key={option}
              aria-label={option}
              aria-pressed={period === option}
              disabled={!!shared && !shared.some((p) => p.period === option)}
              onClick={() => {
                setPeriod(option);
                setSelected(null);
              }}
              className="min-h-10 min-w-0 rounded-md text-[11px] font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm sm:min-h-9 sm:px-2 sm:text-xs"
            >
              {option === "Week" || option === "Month" ? (
                <>
                  <span className="sm:hidden">
                    {option === "Week" ? "1W" : "1M"}
                  </span>
                  <span className="hidden sm:inline">{option}</span>
                </>
              ) : (
                option
              )}
            </button>
          ))}
        </div>
        {canCompareShadow && (
          <button
            type="button"
            aria-pressed={showShadow}
            className="min-h-9 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:border-chart-2 aria-pressed:bg-muted aria-pressed:text-foreground"
            onClick={() => {
              setShowShadow((visible) => !visible);
              setSelected(null);
            }}
          >
            Compare with SPYY shadow portfolio
          </button>
        )}
      </div>
      {navigation}
    </>
  );
  if (dividends && account)
    return (
      <ChartContainer title="Portfolio performance">
        {controls}
        <DividendChart
          history={account}
          period={period}
          start={start}
          end={end}
          shadow={showShadow ? shadow : null}
        />
      </ChartContainer>
    );
  return (
    <ChartContainer
      title="Portfolio performance"
      source={
        exportAccount &&
        !!history.account_coverage_issues?.length && (
          <details className="relative">
            <summary
              title="Performance data gaps"
              className="flex size-8 cursor-pointer list-none items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden"
            >
              <Info className="size-4" aria-hidden="true" />
              <span className="sr-only">Performance data gaps</span>
            </summary>
            <ul className="absolute right-0 z-10 mt-1 w-64 max-w-[70vw] space-y-2 rounded-lg border bg-card p-3 text-warning shadow-md">
              {history.account_coverage_issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </details>
        )
      }
    >
      {controls}
      {!shared && !exportHistory && (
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
      {exportAccount && latest && points.at(-1)?.value === null && (
        <p className="mt-1 text-xs text-warning">
          {metrics[tab].label} unavailable at the latest close,{" "}
          {marketDate(points[points.length - 1].day)}.
        </p>
      )}
      {returnBaseline && (
        <p className="mt-2 text-xs text-muted-foreground">
          0% at the close on {marketDate(returnBaseline)}.
          {metric === "covered_cumulative_return" &&
            " Excludes uninvested cash."}
        </p>
      )}
      {returnStart && latest && (
        <p className="mt-2 text-xs text-muted-foreground">
          {relative
            ? "Cumulative since " + marketDate(relative.start) + "."
            : exportAccount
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
      {paths.length > 0 || comparisonPaths.length > 0 ? (
        <div className="mt-5">
          {compareValues && (
            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>
                <span
                  aria-hidden="true"
                  className="mr-1.5 inline-block w-4 align-middle border-t-2 border-primary"
                />
                {headline?.estimatedSince
                  ? "Estimated account including cash"
                  : "Actual account"}
              </span>
              <span>
                <span
                  aria-hidden="true"
                  className="mr-1.5 inline-block w-4 align-middle border-t-2 border-dashed border-chart-2"
                />
                {comparisonLabel}
                {!compareShadow &&
                  latestComparison &&
                  ` · ${metricText(latestComparison.comparisonValue, metric)}`}
                {!compareShadow &&
                  latestComparison &&
                  latestComparison.day !== points.at(-1)?.day &&
                  ` on ${marketDate(latestComparison.day)}`}
              </span>
              {compareCapital && compareShadow && (
                <span>
                  <span
                    aria-hidden="true"
                    className="mr-1.5 inline-block w-4 align-middle border-t-2 border-dotted border-chart-3"
                  />
                  Net contributed capital
                  {latestCapital &&
                    ` · ${metricText(latestCapital.capitalValue, metric)}`}
                </span>
              )}
            </div>
          )}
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
                {capitalPaths.map((path) =>
                  path.singleY === null ? (
                    <path
                      key={path.firstX}
                      d={path.line}
                      fill="none"
                      stroke="var(--chart-3)"
                      strokeWidth="2"
                      strokeDasharray="2 4"
                      vectorEffect="non-scaling-stroke"
                    />
                  ) : (
                    <line
                      key={path.firstX}
                      x1={path.firstX - 1}
                      x2={path.firstX + 1}
                      y1={path.singleY}
                      y2={path.singleY}
                      stroke="var(--chart-3)"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                    />
                  ),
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
                  {compareCapital && compareShadow && (
                    <span className="block">
                      Net contributed capital ·{" "}
                      {metricText(point.capitalValue, metric)}
                    </span>
                  )}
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
                      ? `/portfolio/activity?portfolio=${overview?.portfolio.id ?? "publication"}`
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
          metricLabel={metrics[tab].label}
          hasComparison={comparisonPaths.length > 0}
        />
      )}
      {overview && currentValueAvailable && (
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
      {(securityMetric(metric) || (compareValues && !exportHistory)) && (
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
        history.provisional &&
        history.provisional.length > 0 && (
          <p className="mt-3 text-xs text-warning">
            Dividend review open for {history.provisional.length}{" "}
            {history.provisional.length === 1 ? "position" : "positions"}.
          </p>
        )}
    </ChartContainer>
  );
}

export function PortfolioPerformanceSection({
  overview,
  shared,
}:
  | { overview: Overview; shared?: never }
  | { shared: RelativePeriod[]; overview?: never }) {
  const id = overview?.portfolio.id ?? "publication";
  const [published, setPublished] = usePortfolioSession(
    `portfolio:performance:${id}:published`,
    false,
  );
  const state = useResearch(
    `portfolios/${id}/gain-history${published ? "?securities_basis=published" : ""}`,
    isGainHistory,
    0,
    !!overview,
  );
  return (
    <section id="portfolio-performance">
      {shared ? (
        shared.length ? (
          <GainChart
            key="public"
            shared={shared}
            published={false}
            setPublished={setPublished}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Historical portfolio performance is unavailable
          </p>
        )
      ) : state.data === undefined ? (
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
