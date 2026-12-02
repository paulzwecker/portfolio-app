import type { GainHistory } from "@/lib/domain-contracts";

export const periods = ["30D", "YTD", "1Y", "All"] as const;
export type Period = (typeof periods)[number];
export const metrics = {
  gain: { label: "Gain / loss", axis: "Cumulative security gain / loss · EUR" },
  net_gain: { label: "Account €", axis: "Net portfolio gain / loss · EUR" },
  cumulative_return: { label: "Return", axis: "Cumulative return · %" },
  portfolio_value: { label: "Value", axis: "Total portfolio value · EUR" },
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

export function tabFor(metric: Metric): MetricTab {
  if (metric === "net_gain") return "gain";
  if (metric === "gain_drawdown" || metric === "covered_drawdown")
    return "drawdown";
  if (
    metric === "return_on_purchases" ||
    metric === "covered_cumulative_return"
  )
    return "cumulative_return";
  if (
    metric === "covered_market_value" ||
    metric === "confirmed_holdings_value"
  )
    return "portfolio_value";
  return metric;
}

export function initialMetric(history: GainHistory): Metric {
  if (history.points.some((p) => p.gain !== null)) return "gain";
  if (history.account_points?.some((p) => p.portfolio_value !== null))
    return "portfolio_value";
  if (history.account_points?.some((p) => p.confirmed_holdings_value != null))
    return "confirmed_holdings_value";
  return "gain";
}

export function firstMetric(tab: MetricTab, history: GainHistory): Metric {
  return (
    bases[tab].find((metric) =>
      securityMetric(metric)
        ? history.points.some((p) => p[metric] != null)
        : history.account_points?.some((p) => p[metric] != null),
    ) ?? tab
  );
}

export const bases = {
  gain: ["gain", "net_gain"],
  drawdown: ["drawdown", "covered_drawdown", "gain_drawdown"],
  portfolio_value: [
    "portfolio_value",
    "covered_market_value",
    "confirmed_holdings_value",
  ],
  cumulative_return: [
    "cumulative_return",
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

export function metricText(value: number | null, metric: Metric, axis = false) {
  if (value === null) return "Mark unavailable";
  if (
    metric === "cumulative_return" ||
    metric === "covered_cumulative_return" ||
    metric === "covered_drawdown" ||
    metric === "return_on_purchases" ||
    metric === "drawdown"
  )
    return percent.format(value);
  return (axis ? axisEuros : euros).format(value);
}

export function performanceWindow(
  history: GainHistory,
  metric: Metric,
  period: Period,
  asOf?: string | null,
) {
  const raw = securityMetric(metric)
    ? history.points.map((point) => ({
        day: point.day,
        amount: point[metric] ?? null,
        confirmationDay: null,
      }))
    : (history.account_points ?? []).map((point) => ({
        day: point.day,
        amount: point[metric] ?? null,
        confirmationDay:
          metric === "confirmed_holdings_value"
            ? point.holdings_confirmed_day
            : null,
      }));
  const series = raw
    .map(({ day, amount, confirmationDay }) => ({
      day,
      confirmationDay,
      time: Date.parse(day),
      value: amount === null ? null : Number(amount),
    }))
    .sort((left, right) => left.time - right.time);
  const asOfTime = asOf ? Date.parse(asOf) : NaN;
  const end = Math.max(
    series.at(-1)?.time ?? 0,
    Number.isFinite(asOfTime) ? Math.floor(asOfTime / dayInMs) * dayInMs : 0,
  );
  const lastYear = new Date(end);
  lastYear.setUTCFullYear(lastYear.getUTCFullYear() - 1);
  const starts: Record<Period, number> = {
    "30D": end - 29 * dayInMs,
    YTD: Date.UTC(new Date(end).getUTCFullYear(), 0, 1),
    "1Y": lastYear.getTime(),
    All: series[0]?.time ?? end,
  };
  const start = starts[period];
  const points = series.filter((point) => point.time >= start);
  const duration = end - start;
  const x = (time: number) =>
    duration ? (1000 * (time - start)) / duration : 500;
  const valued = points.filter(
    (p): p is typeof p & { value: number } => p.value !== null,
  );
  const latest = valued.at(-1);
  const lastRecorded =
    latest ?? series.findLast((point) => point.value !== null);
  const calendarDays = Math.round(duration / dayInMs) + 1;
  const trough =
    tabFor(metric) === "drawdown" && valued.length
      ? valued.reduce((worst, p) => (p.value < worst.value ? p : worst))
      : null;
  const amounts = valued.map((point) => point.value);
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
  const segments: Array<Array<{ x: number; y: number }>> = [];
  points.forEach((entry, i) => {
    if (entry.value === null) return;
    const previous = points[i - 1];
    if (
      !previous ||
      previous.value === null ||
      entry.time - previous.time > dayInMs
    )
      segments.push([]);
    segments[segments.length - 1].push({ x: x(entry.time), y: y(entry.value) });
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
      singleY: segment.length === 1 ? first.y : null,
      area: `${command} L${last.x},${y(0)} L${first.x},${y(0)} Z`,
      line: command,
    };
  });
  return {
    points,
    start,
    end,
    duration,
    x,
    y,
    paths,
    axisDate,
    ticks,
    trough,
    latest,
    latestIndex: latest ? points.indexOf(latest) : -1,
    lastRecorded,
    observedDays: valued.length,
    calendarDays,
  };
}
