import {
  distributionTracker,
  type Stability,
} from "./distribution-convergence";
import type { HorizonInput } from "./horizon";
import type { Coverage } from "./input-coverage";
import type { TrialPair } from "./monte-carlo-engine";
import type { MonteForm } from "./monte-carlo";
import {
  hitTarget,
  metrics,
  parseTarget,
  type MetricKey,
} from "./monte-carlo-stats";
import {
  probabilityBand,
  projectTrials,
  runningMoments,
} from "./convergence-math";

export type Monitor = {
  automatic?: boolean;
  inputPrecision?: string;
  mode?: "rate" | "distribution";
  metric: MetricKey;
  target: string;
  precision: string;
  early: boolean;
};
export const defaultMonitor = (): Monitor => ({
  metric: "otif",
  target: "90",
  precision: "2",
  early: false,
});
export const MIN_READINGS = 30;
export function validTolerance(value?: string) {
  const n =
    typeof value === "string" && value.length <= 12
      ? parseTarget("otif", value)
      : undefined;
  return n !== undefined && n >= 0.01 && n <= 25;
}
export function validateMonitor(m: Monitor, hasGoals: boolean) {
  if (
    !m ||
    (m.mode !== undefined && m.mode !== "distribution" && m.mode !== "rate") ||
    typeof m.early !== "boolean" ||
    typeof m.metric !== "string" ||
    !Object.hasOwn(metrics, m.metric) ||
    typeof m.target !== "string" ||
    m.target.length > 28 ||
    (!hasGoals &&
      !(m.mode === "distribution" && m.target === "") &&
      parseTarget(m.metric, m.target) === undefined)
  )
    throw Error("Set a valid threshold for live convergence.");
  if (
    (m.automatic !== undefined && typeof m.automatic !== "boolean") ||
    (m.automatic && (m.mode !== "distribution" || !m.early))
  )
    throw Error(
      "Automatic runs require distribution checks and stopping at convergence.",
    );
  if (m.inputPrecision !== undefined && !validTolerance(m.inputPrecision))
    throw Error(
      "Choose an input tolerance between 0.01 and 25 percentage points.",
    );
  if (!validTolerance(m.precision))
    throw Error("Choose a precision between 0.01 and 25 percentage points.");
}

type Watch = {
  metric?: MetricKey;
  label: string;
  target: number;
  required?: number;
};
export function watches({ goals, monitor }: MonteForm): Watch[] {
  const tests = goals.length ? goals : [{ ...monitor, required: undefined }];
  const result: Watch[] = tests.map(({ metric, target, required }) => {
    const { label, unit, lower } = metrics[metric];
    return {
      metric,
      target: parseTarget(metric, target)!,
      required: required ? parseTarget("otif", required) : undefined,
      label:
        label +
        (lower ? " ≤ " : " ≥ ") +
        target +
        (unit === "%" ? "" : " ") +
        unit,
    };
  });
  if (result.length > 1)
    result.push({ label: "All targets together", target: 0 });
  return result;
}

type Counts = { hits: number; count: number };
export function reading({ hits, count }: Counts, comparisons: number) {
  const band = probabilityBand(hits, count, comparisons);
  const rate = count ? (100 * hits) / count : undefined;
  const error =
    rate === undefined ? 100 : Math.max(rate - band.low, band.high - rate);
  return { ...band, hits, count, rate, error };
}
export type Reading = ReturnType<typeof reading>;
// A checkpoint stores only hits and denominators, in setting-major order.
// An emitted snapshot shares these immutable points with the next update.
type Checkpoint = { n: number; counts: Uint32Array };
export type Snapshot = {
  coverage?: Coverage;
  autoReady?: boolean;
  distribution?: Stability;
  history: readonly Checkpoint[];
  size: number;
  tolerance: number;
  comparisons: number;
  watches: Watch[];
  readings: Reading[][];
  ready: number;
  missing: boolean;
  projected?: number;
  worst: { setting: number; watch: number };
};

export function meetsPrecision(r: Reading, n: number, tolerance: number) {
  return n >= MIN_READINGS && r.count === n && r.error <= tolerance;
}

function observe(values: TrialPair["b"], tests: Watch[], counters: Counts[]) {
  let complete = true,
    joint = true;
  for (let k = 0; k < tests.length; k++) {
    const { metric, target } = tests[k];
    const counter = counters[k];
    if (!metric) {
      if (complete) {
        counter.count++;
        if (joint) counter.hits++;
      }
    } else {
      const value = values[metric];
      if (value === undefined || !Number.isFinite(value)) {
        complete = false;
        continue;
      }
      counter.count++;
      if (hitTarget(metric, value, target)) counter.hits++;
      else joint = false;
    }
  }
}

// One counter per planned probability, including the intersection. No
// assumption of independence between objectives or decision settings.
export function createTracker(
  form: MonteForm,
  settings: number,
  input?: HorizonInput,
  prior?: Coverage,
) {
  if (form.monitor.mode === "distribution")
    return distributionTracker(form, settings, input, prior);
  const tests = watches(form);
  const tolerance = parseTarget("otif", form.monitor.precision)!;
  const comparisons = tests.length * settings;
  const records = Array.from({ length: settings }, () =>
    tests.map(() => ({ count: 0, hits: 0 })),
  );
  let size = 0,
    stride = 1;
  let history: Checkpoint[] = [];
  function add(batch: TrialPair[][], i: number) {
    for (let j = 0; j < settings; j++)
      observe(batch[j][i].b, tests, records[j]);
    size++;
    // Double the spacing before the chart outgrows its budget. This keeps
    // the same seed checkpoints regardless of batch sizes and worker count.
    if (size > 120 * stride) {
      stride *= 2;
      history = history.filter(
        (p) => p.n === MIN_READINGS || p.n % stride === 0,
      );
    }
    if (size % stride === 0) {
      const counts = new Uint32Array(2 * comparisons);
      let offset = 0;
      for (const row of records)
        for (const { hits, count } of row) {
          counts[offset++] = hits;
          counts[offset++] = count;
        }
      history.push({ n: size, counts });
    }
  }
  function snapshot(): Snapshot {
    let ready = 0,
      missing = false,
      max = -1,
      worst = { setting: 0, watch: 0 };
    const readings = records.map((row, setting) =>
      row.map((c, watch) => {
        const r = reading(c, comparisons);
        if (r.count !== size) missing = true;
        if (meetsPrecision(r, size, tolerance)) ready++;
        if (r.error > max) {
          max = r.error;
          worst = { setting, watch };
        }
        return r;
      }),
    );
    const r = readings[worst.setting][worst.watch];
    // All streams have the same n if complete. Show the projection for
    // today's widest band, not a promise about the future slowest stream.
    const estimate =
      !missing && size >= MIN_READINGS
        ? projectTrials(r.hits, r.count, comparisons, tolerance)
        : undefined;
    return {
      size,
      comparisons,
      tolerance,
      watches: tests,
      readings,
      ready,
      missing,
      worst,
      projected: estimate,
      history: history.slice(),
    };
  }
  // Check only fixed seed indices so worker completion order can never
  // select the stopping point. Existing prefixes are restored without stopping.
  function ingest(batch: TrialPair[][], allowStop: boolean) {
    for (let i = 0; i < batch[0].length; i++) {
      add(batch, i);
      if (
        allowStop &&
        form.monitor.early &&
        size >= MIN_READINGS &&
        size % (size < 1000 ? 10 : size < 10000 ? 100 : 500) === 0 &&
        records.every((row) =>
          row.every(
            (c) =>
              c.count === size &&
              meetsPrecision(reading(c, comparisons), size, tolerance),
          ),
        )
      )
        return { take: i + 1, stop: true };
    }
    return { take: batch[0].length, stop: false };
  }
  return { ingest, snapshot };
}

export type Point = {
  n: number;
  count: number;
  value: number;
  low?: number;
  high?: number;
};
export type Trace =
  | { kind: "rate"; watch: number }
  | { kind: "mean" | "change"; metric: MetricKey };
export function tracePoints(
  rows: TrialPair[],
  s: Snapshot,
  trace: Trace,
  setting?: number,
) {
  const points: Point[] = [];
  // Keep the first precision checkpoint in larger series. The noisy warm-up
  // would otherwise determine the y scale even after thousands of trials.
  const first = s.size >= 2 * MIN_READINGS ? MIN_READINGS : 1;
  const history = s.history.filter((p) => p.n >= first && p.n < s.size);
  if (
    trace.kind === "rate" &&
    (setting !== undefined || s.readings.length === 1)
  ) {
    const index = setting ?? 0;
    const offset = 2 * (index * s.watches.length + trace.watch);
    for (const { n, counts } of history) {
      const hits = counts[offset],
        count = counts[offset + 1];
      if (count)
        points.push({
          n,
          count,
          value: (100 * hits) / count,
          ...probabilityBand(hits, count, s.comparisons),
        });
    }
    const { count, rate, low, high } = s.readings[index][trace.watch];
    if (rate !== undefined)
      points.push({ n: s.size, count, value: rate, low, high });
    return points;
  }

  // Only scan the selected column for ad-hoc means and paired changes.
  // Multi-setting callers without an index can still supply an isolated row.
  const moments = runningMoments();
  const counters = s.watches.map(() => ({ count: 0, hits: 0 }));
  let i = 0;
  for (const n of [...history.map((p) => p.n), s.size]) {
    if (trace.kind === "rate") {
      while (i < n) observe(rows[i++].b, s.watches, counters);
      const { hits, count } = counters[trace.watch];
      if (count)
        points.push({
          n,
          count,
          value: (100 * hits) / count,
          ...probabilityBand(hits, count, s.comparisons),
        });
      continue;
    }
    while (i < n) {
      const { a, b } = rows[i++];
      const x = b[trace.metric],
        y = a[trace.metric];
      if (x !== undefined && (trace.kind === "mean" || y !== undefined))
        moments.add(trace.kind === "mean" ? x : x - y!);
    }
    const { mean, low, high, count } = moments.summary();
    if (mean === undefined) continue;
    const bounded = trace.kind === "mean" && metrics[trace.metric].unit === "%";
    points.push({
      n,
      count,
      value: mean,
      low: bounded && low !== undefined ? Math.max(0, low) : low,
      high: bounded && high !== undefined ? Math.min(100, high) : high,
    });
  }
  return points;
}
