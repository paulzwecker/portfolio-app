import type { GainHistory, ShadowBenchmark } from "@/lib/domain-contracts";

export const periods = [
  "Week",
  "Month",
  "MTD",
  "YTD",
  "1Y",
  "2Y",
  "3Y",
  "5Y",
  "All",
] as const;
export type Period = (typeof periods)[number];
export const metrics = {
  gain: { label: "Gain / loss", axis: "Cumulative security gain / loss · EUR" },
  net_gain: { label: "Account €", axis: "Net portfolio gain / loss · EUR" },
  cumulative_return: { label: "Return", axis: "Cumulative return · %" },
  portfolio_value: { label: "Value", axis: "Total portfolio value · EUR" },
  estimated_portfolio_value: {
    label: "Estimated account value",
    axis: "Estimated account value · EUR",
  },
  estimated_net_gain: {
    label: "Estimated account gain",
    axis: "Estimated account gain / loss · EUR",
  },
  estimated_cumulative_return: {
    label: "Estimated account return",
    axis: "Estimated cumulative account return · %",
  },
  estimated_drawdown: {
    label: "Estimated account drawdown",
    axis: "Estimated decline from previous account peak · %",
  },
  confirmed_holdings_value: {
    label: "Repriced holdings",
    axis: "Estimated value of last confirmed holdings and cash · EUR",
  },
  return_on_purchases: {
    label: "Gain on purchases",
    axis: "Security gain on cumulative purchases · %",
  },
  covered_market_value: {
    label: "Covered securities",
    axis: "Covered securities market value · EUR",
  },
  drawdown: { label: "Drawdown", axis: "Decline from previous peak · %" },
  covered_cumulative_return: {
    label: "Securities return",
    axis: "Covered securities cumulative return · %",
  },
  covered_drawdown: {
    label: "Securities drawdown",
    axis: "Decline from covered securities peak · %",
  },
  gain_drawdown: {
    label: "Security gains €",
    axis: "Decline from peak security gain · EUR",
  },
} as const;
export type Metric = keyof typeof metrics;
export const metricTabs = [
  "gain",
  "cumulative_return",
  "portfolio_value",
  "drawdown",
] as const;
export type MetricTab = (typeof metricTabs)[number];

export function primaryMetric(tab: MetricTab, history: GainHistory): Metric {
  if (history.account_source === "PARQET_EXPORT")
    return tab === "gain" ? "net_gain" : tab;
  if (tab === "drawdown") return "covered_drawdown";
  if (tab === "cumulative_return") return "covered_cumulative_return";
  return tab;
}

export function tabFor(metric: Metric): MetricTab {
  return metricTabs.find((tab) =>
    (bases[tab] as readonly Metric[]).includes(metric),
  )!;
}

export function initialMetric(history: GainHistory): Metric {
  if (
    history.points.some((p) => p.gain !== null) ||
    history.account_points?.some((p) => p.estimated_net_gain != null)
  )
    return firstMetric("gain", history);
  if (
    history.account_points?.some(
      (p) =>
        p.portfolio_value != null ||
        p.estimated_portfolio_value != null ||
        p.confirmed_holdings_value != null,
    )
  )
    return firstMetric("portfolio_value", history);
  return "gain";
}

export function firstMetric(tab: MetricTab, history: GainHistory): Metric {
  const options = bases[tab]
    .map((metric) => ({
      metric,
      day: securityMetric(metric)
        ? lastValuedDay(history.points, metric)
        : lastValuedDay(history.account_points ?? [], metric),
    }))
    .filter((option) => option.day);
  if (!options.length) return tab;
  if (!options.some(({ metric }) => estimatedMetric(metric)))
    return options[0].metric;
  // Show the freshest available basis. Equal dates retain the tab's original priority.
  return options.reduce((latest, option) =>
    option.day > latest.day ? option : latest,
  ).metric;
}

function lastValuedDay<T extends { day: string }>(
  points: T[],
  metric: keyof T,
) {
  return points.reduce(
    (last, point) =>
      point[metric] != null && point.day > last ? point.day : last,
    "",
  );
}

export function estimatedMetric(metric: Metric) {
  return metric.startsWith("estimated_");
}

export const bases = {
  gain: ["gain", "net_gain", "estimated_net_gain"],
  drawdown: [
    "drawdown",
    "estimated_drawdown",
    "covered_drawdown",
    "gain_drawdown",
  ],
  portfolio_value: [
    "portfolio_value",
    "estimated_portfolio_value",
    "covered_market_value",
    "confirmed_holdings_value",
  ],
  cumulative_return: [
    "cumulative_return",
    "estimated_cumulative_return",
    "covered_cumulative_return",
    "return_on_purchases",
  ],
} as const;

export const basisLabel = {
  drawdown: "Account %",
  gain_drawdown: "Security gains €",
  covered_cumulative_return: "Securities %",
  covered_drawdown: "Securities %",
  gain: "Securities €",
  net_gain: "Account €",
  portfolio_value: "Account €",
  confirmed_holdings_value: "Repriced holdings €",
  estimated_net_gain: "Estimated account €",
  estimated_portfolio_value: "Estimated account €",
  estimated_cumulative_return: "Estimated account %",
  estimated_drawdown: "Estimated account %",
  covered_market_value: "Securities €",
  cumulative_return: "Account %",
  return_on_purchases: "Gain on purchases %",
};

export function securityMetric(metric: Metric) {
  return (
    metric === "gain" ||
    metric === "gain_drawdown" ||
    metric === "covered_cumulative_return" ||
    metric === "covered_drawdown" ||
    metric === "return_on_purchases" ||
    metric === "covered_market_value"
  );
}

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
const percent = new Intl.NumberFormat("en-GB", {
  style: "percent",
  maximumFractionDigits: 2,
});
export const dayInMs = 86_400_000;

function yearsAgo(end: number, years: number) {
  const date = new Date(end);
  const year = date.getUTCFullYear() - years;
  const month = date.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay));
}

export function metricText(value: number | null, metric: Metric, axis = false) {
  if (value === null) return "Mark unavailable";
  const tab = tabFor(metric);
  if (
    tab === "cumulative_return" ||
    (tab === "drawdown" && metric !== "gain_drawdown")
  )
    return percent.format(value);
  return (axis ? axisEuros : euros).format(value);
}

function plotPaths(
  points: {
    time: number;
    value: number | null;
    comparisonValue: number | null;
    estimatedSince?: string | null;
  }[],
  field: "value" | "comparisonValue",
  x: (time: number) => number,
  y: (value: number) => number,
  breakOnEstimate: boolean,
) {
  const segments: Array<Array<{ x: number; y: number; estimated: boolean }>> =
    [];
  points.forEach((entry, i) => {
    if (entry[field] === null) return;
    const previous = points[i - 1];
    if (
      !previous ||
      previous[field] === null ||
      (breakOnEstimate && entry.estimatedSince !== previous.estimatedSince) ||
      entry.time - previous.time > dayInMs
    )
      segments.push([]);
    segments[segments.length - 1].push({
      x: x(entry.time),
      y: y(entry[field]),
      estimated: field === "value" && !!entry.estimatedSince,
    });
  });
  return segments.map((segment) => {
    const first = segment[0];
    const last = segment[segment.length - 1];
    const command = segment
      .map(
        (p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`,
      )
      .join(" ");
    return {
      firstX: first.x,
      estimated: first.estimated,
      singleY: segment.length === 1 ? first.y : null,
      area: `${command} L${last.x},${y(0)} L${first.x},${y(0)} Z`,
      line: command,
    };
  });
}

export function performanceWindow(
  history: GainHistory,
  metric: Metric,
  period: Period,
  asOf?: string | null,
  primaryValue = false,
  shadow: ShadowBenchmark | null = null,
) {
  const accountView = primaryValue && metric === "portfolio_value";
  const exportHistory = history.account_source === "PARQET_EXPORT";
  const raw = securityMetric(metric)
    ? history.points.map((point) => ({
        day: point.day,
        amount: point[metric] ?? null,
        confirmationDay: null,
        estimatedSince: null,
      }))
    : (history.account_points ?? []).map((point) => {
        const useEstimate =
          accountView &&
          !exportHistory &&
          point.portfolio_value == null &&
          point.estimated_since != null &&
          point.estimated_portfolio_value != null;
        return {
          day: point.day,
          amount:
            (useEstimate ? point.estimated_portfolio_value : point[metric]) ??
            null,
          estimatedSince:
            useEstimate || estimatedMetric(metric)
              ? point.estimated_since
              : null,
          confirmationDay:
            metric === "confirmed_holdings_value"
              ? point.holdings_confirmed_day
              : null,
        };
      });
  const compareCapital = accountView && exportHistory;
  const compareSecurities =
    accountView &&
    !exportHistory &&
    (history.points.some((p) => p.covered_market_value != null) ||
      raw.some((p) => p.estimatedSince));
  const compareShadow =
    shadow !== null && exportHistory && metric === "cumulative_return";
  const compareValues = compareCapital || compareSecurities || compareShadow;
  const comparisonValues = new Map<string, number>();
  const cashValues = new Map<string, number>();
  if (compareCapital || compareShadow) {
    for (const point of history.account_points ?? []) {
      if (compareCapital && point.net_contributed_capital != null)
        comparisonValues.set(point.day, Number(point.net_contributed_capital));
      if (point.cash_balance != null)
        cashValues.set(point.day, Number(point.cash_balance));
    }
  } else if (compareSecurities) {
    const accountDays = new Set(raw.map((point) => point.day));
    for (const point of history.points) {
      if (point.covered_market_value != null)
        comparisonValues.set(point.day, Number(point.covered_market_value));
      if (!accountDays.has(point.day))
        raw.push({
          day: point.day,
          amount: null,
          confirmationDay: null,
          estimatedSince: null,
        });
    }
  }
  const series = raw
    .map(({ day, amount, confirmationDay, estimatedSince }) => ({
      day,
      confirmationDay,
      estimatedSince,
      time: Date.parse(day),
      comparisonValue: comparisonValues.get(day) ?? null,
      cashBalance: cashValues.get(day) ?? null,
      value: amount === null ? null : Number(amount),
    }))
    .sort((left, right) => left.time - right.time);
  const asOfTime = asOf ? Date.parse(asOf) : NaN;
  const end = Math.max(
    series.at(-1)?.time ?? 0,
    Number.isFinite(asOfTime) ? Math.floor(asOfTime / dayInMs) * dayInMs : 0,
  );
  const endDate = new Date(end);
  const starts: Record<Period, number> = {
    Week: end - 6 * dayInMs,
    Month: end - 29 * dayInMs,
    MTD: Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), 1),
    YTD: Date.UTC(endDate.getUTCFullYear(), 0, 1),
    "1Y": yearsAgo(end, 1),
    "2Y": yearsAgo(end, 2),
    "3Y": yearsAgo(end, 3),
    "5Y": yearsAgo(end, 5),
    All: series[0]?.time ?? end,
  };
  const start = starts[period];
  const visible = series.filter((point) => point.time >= start);
  const linkedReturn =
    tabFor(metric) === "cumulative_return" && metric !== "return_on_purchases";
  const rangeReturn = linkedReturn && period !== "All";
  const prior = rangeReturn
    ? series.find((point) => point.time === start - dayInMs)
    : undefined;
  const base = prior?.value != null ? 1 + prior.value : 0;
  const baseline = Number.isFinite(base) && base > 0 ? prior : undefined;
  const firstObservation = series.find((point) => point.value !== null);
  const includesOrigin =
    start <= (series[0]?.time ?? end) ||
    (metric === "covered_cumulative_return" &&
      firstObservation?.value === 0 &&
      start <= firstObservation.time) ||
    (metric === "estimated_cumulative_return" &&
      firstObservation?.estimatedSince != null &&
      start <= Date.parse(firstObservation.estimatedSince));
  const missingReturnBaseline =
    rangeReturn &&
    !baseline &&
    !includesOrigin &&
    visible.some((point) => point.value !== null);
  // Re-express the API's chained index relative to the preceding close. The
  // chart cannot supply a missing close or link two independent estimate runs.
  const returnAnchor =
    baseline ?? (rangeReturn && includesOrigin ? firstObservation : undefined);
  const estimateRestart =
    metric === "estimated_cumulative_return" && returnAnchor
      ? visible.find(
          (point) =>
            point.value !== null &&
            point.estimatedSince !== returnAnchor.estimatedSince,
        )?.day
      : undefined;
  const windowPoints = visible.map((point) => {
    if (!rangeReturn || point.value === null) return point;
    if (
      missingReturnBaseline ||
      (estimateRestart && point.day >= estimateRestart)
    )
      return { ...point, value: null };
    if (!baseline) return point;
    return { ...point, value: (1 + point.value) / base - 1 };
  });
  const valued = windowPoints.filter(
    (p): p is typeof p & { value: number } => p.value !== null,
  );
  const chartBaseline = valued.length ? baseline : undefined;
  const datedPoints = chartBaseline
    ? [{ ...chartBaseline, value: 0 }, ...windowPoints]
    : windowPoints;
  const shadowPoints = compareShadow
    ? new Map(shadow.points.map((point) => [point.day, point]))
    : undefined;
  const shadowOpeningReturn = chartBaseline
    ? shadowPoints?.get(chartBaseline.day)?.cumulative_return
    : null;
  const shadowBase =
    shadowOpeningReturn == null ? 0 : 1 + Number(shadowOpeningReturn);
  const sharedInception =
    compareShadow &&
    shadow.points[0]?.day === series[0]?.day &&
    (!rangeReturn || includesOrigin);
  // Two independently linked series must use the same opening date.
  const hasSharedBaseline = chartBaseline ? shadowBase > 0 : sharedInception;
  const hasShadowReturns =
    hasSharedBaseline &&
    windowPoints.some(
      (point) => shadowPoints?.get(point.day)?.cumulative_return != null,
    );
  const points = datedPoints.map((point) => {
    const shadowPoint = shadowPoints?.get(point.day);
    if (!compareShadow) return { ...point, shadowPoint };
    const shadowReturn = shadowPoint?.cumulative_return;
    const comparable =
      hasShadowReturns && shadowReturn != null
        ? chartBaseline
          ? (1 + Number(shadowReturn)) / shadowBase - 1
          : Number(shadowReturn)
        : null;
    return {
      ...point,
      shadowPoint,
      comparisonValue:
        comparable !== null && Number.isFinite(comparable) ? comparable : null,
    };
  });
  const plotStart = chartBaseline?.time ?? start;
  const duration = end - plotStart;
  const x = (time: number) =>
    duration ? (1000 * (time - plotStart)) / duration : 500;
  const latest = valued.at(-1);
  const lastRecorded =
    latest ?? series.findLast((point) => point.value !== null);
  const calendarDays = Math.round((end - start) / dayInMs) + 1;
  const trough =
    tabFor(metric) === "drawdown" && valued.length
      ? valued.reduce((worst, p) => (p.value < worst.value ? p : worst))
      : null;
  const comparisonPoints = points.filter((p) => p.comparisonValue !== null);
  const amounts = [
    ...valued.map((p) => p.value),
    ...comparisonPoints.map((p) => p.comparisonValue!),
  ];
  const min = Math.min(0, ...amounts);
  const max = Math.max(0, ...amounts);
  const roughStep = (max - min) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep || 1));
  const step =
    ([1, 2, 5, 10].find((size) => size * magnitude >= roughStep) ?? 10) *
    magnitude;
  const bottomTick = Math.floor(min / step);
  const topTick = Math.ceil(max / step);
  const low = bottomTick * step;
  const high = topTick * step;
  const ticks = Array.from(
    { length: amounts.length ? topTick - bottomTick + 1 : 0 },
    (_, i) => (topTick - i) * step,
  );
  const y = (amount: number) =>
    high === low ? 100 : 8 + (184 * (high - amount)) / (high - low);
  const axisDate = new Intl.DateTimeFormat(
    "en-GB",
    duration > 120 * dayInMs
      ? { month: "short", year: "2-digit", timeZone: "UTC" }
      : { day: "numeric", month: "short", timeZone: "UTC" },
  );
  const paths = plotPaths(
    points,
    "value",
    x,
    y,
    metric !== "estimated_portfolio_value",
  );
  const comparisonPaths = compareValues
    ? plotPaths(points, "comparisonValue", x, y, false)
    : [];
  return {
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
    latestIndex: points.findLastIndex(
      (p) => p.value !== null || p.comparisonValue !== null,
    ),
    compareValues,
    compareCapital,
    compareShadow,
    comparisonPaths,
    latestComparison: comparisonPoints.at(-1),
    comparisonDays: comparisonPoints.length,
    estimatedDays: compareValues
      ? valued.filter((p) => p.estimatedSince).length
      : 0,
    returnStart:
      linkedReturn && !chartBaseline ? firstObservation?.day : undefined,
    returnBaseline: chartBaseline?.day,
    missingReturnBaseline,
    estimateRestart,
    lastRecorded,
    observedDays: valued.length,
    calendarDays,
  };
}
