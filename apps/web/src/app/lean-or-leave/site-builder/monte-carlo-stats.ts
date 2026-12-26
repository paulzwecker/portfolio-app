import type { TrialMetrics, TrialPair } from "./monte-carlo-engine";

function measure(
  label: string,
  unit: string,
  lower: boolean,
  description: string,
) {
  return { label, unit, lower, description };
}

export const metrics = {
  otif: measure(
    "OTIF · all orders",
    "%",
    false,
    "Full, on-time deliveries as a share of all orders, including later deadlines.",
  ),
  dueRate: measure(
    "OTIF · due orders",
    "%",
    false,
    "Full, on-time deliveries among orders due by the end of the run.",
  ),
  area: measure(
    "Released area",
    "m²",
    false,
    "Slit tape area released by the end of the run.",
  ),
  sale: measure(
    "Direct sales",
    "kg",
    false,
    "Resin sold directly by the end of the run.",
  ),
  loss: measure(
    "Outtime losses",
    "lots",
    true,
    "Lots that exceeded their allowed time outside cold storage.",
  ),
  freezerPeak: measure(
    "Peak freezer load",
    "slots",
    true,
    "Most slots occupied or reserved at the same time, including opening stock.",
  ),
  releaseHours: measure(
    "Mean release time",
    "h",
    true,
    "Average time from lot start to quality release per released slit roll. Pending rolls are excluded.",
  ),
  setupHours: measure(
    "Changeover time",
    "h",
    true,
    "Total time spent on machine setups.",
  ),
  staffHours: measure(
    "Crew time",
    "h",
    true,
    "Work hours assigned to named crew, excluding breaks and walking.",
  ),
  staffWaitMinutes: measure(
    "Waiting for staff",
    "min",
    true,
    "Total time operations waited for staff.",
  ),
  blocked: measure(
    "Blocked lots",
    "lots",
    true,
    "Lots marked blocked by the end of the run.",
  ),
  open: measure(
    "Open lots",
    "lots",
    true,
    "Lots still open at the end of the run.",
  ),
} satisfies Partial<Record<keyof TrialMetrics, ReturnType<typeof measure>>>;
export type MetricKey = keyof typeof metrics;

export function parseTarget(metric: MetricKey, text: string) {
  const clean = text.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(clean)) return undefined;
  const n = Number(clean);
  const max = metrics[metric].unit === "%" ? 100 : Number.MAX_SAFE_INTEGER;
  return n <= max ? n : undefined;
}

export function hitTarget(metric: MetricKey, value: number, target: number) {
  return metrics[metric].lower ? value <= target : value >= target;
}

function measured(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value);
}

// Nearest rank keeps percentiles on observed values, including discrete lot counts.
function distribution(values: number[], hits = 0) {
  values.sort((a, b) => a - b);
  const count = values.length;
  const quantile = (q: number) =>
    count ? values[Math.ceil(q * count) - 1] : undefined;
  return {
    values,
    count,
    hits,
    mean: count ? values.reduce((sum, v) => sum + v, 0) / count : undefined,
    p10: quantile(0.1),
    p50: quantile(0.5),
    p90: quantile(0.9),
  };
}

export function summarizeTrials(
  rows: readonly TrialPair[],
  metric: MetricKey,
  target?: number,
) {
  const baseline: number[] = [],
    variant: number[] = [],
    changes: number[] = [];
  let aHits = 0,
    bHits = 0,
    wins = 0,
    ties = 0;
  for (const { a, b } of rows) {
    const x = a[metric],
      y = b[metric];
    if (measured(x)) {
      baseline.push(x);
      if (target !== undefined && hitTarget(metric, x, target)) aHits++;
    }
    if (measured(y)) {
      variant.push(y);
      if (target !== undefined && hitTarget(metric, y, target)) bHits++;
    }
    if (measured(x) && measured(y)) {
      const delta = y - x;
      changes.push(delta);
      if (delta === 0) ties++;
      else if (metrics[metric].lower ? delta < 0 : delta > 0) wins++;
    }
  }
  return {
    a: distribution(baseline, aHits),
    b: distribution(variant, bHits),
    delta: distribution(changes),
    wins,
    ties,
    losses: changes.length - wins - ties,
  };
}

export type TrialSummary = ReturnType<typeof summarizeTrials>;

// Start with an observed value from the fixed baseline. Round toward
// inclusion so that a fractional median itself still meets the threshold.
export function startingTarget(rows: readonly TrialPair[], metric: MetricKey) {
  const { a, b } = summarizeTrials(rows, metric);
  const median = a.p50 ?? b.p50;
  if (median === undefined) return "";
  const round = metrics[metric].lower ? Math.ceil : Math.floor;
  return String(round(median * 100) / 100);
}

export function targetScale(metric: MetricKey, { a, b }: TrialSummary) {
  if (metrics[metric].unit === "%") return { min: 0, max: 100, step: 1 };
  const low = Math.min(a.values[0] ?? Infinity, b.values[0] ?? Infinity);
  const high = Math.max(a.values.at(-1) ?? 0, b.values.at(-1) ?? 0);
  const whole = ["lots", "slots", "min"].includes(metrics[metric].unit);
  const span = Math.max(1, high - low);
  const step = Math.max(
    whole ? 1 : 0.01,
    10 ** (Math.floor(Math.log10(span)) - 2),
  );
  const pad = Math.max(step, span * 0.1);
  const min = Number.isFinite(low) ? Math.max(0, Math.floor(low - pad)) : 0;
  return { min, max: Math.ceil(high + pad), step };
}

// Empirical step function. At an observed value, equality counts as a hit.
// The target marker comes from the actual inclusive count, including all ties.
export function chanceCurve(
  sorted: readonly number[],
  lower: boolean,
  min: number,
  max: number,
) {
  if (!sorted.length) return "";
  let path = lower ? "M0 100" : "M0 0";
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i + 1] === sorted[i]) continue;
    const x = (100 * (sorted[i] - min)) / (max - min);
    const y = (100 * (i + 1)) / sorted.length;
    path += ` H${x} V${lower ? 100 - y : y}`;
  }
  return path + " H100";
}
