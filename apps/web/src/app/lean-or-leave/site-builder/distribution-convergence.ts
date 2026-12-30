import { coveragePlan, type Coverage } from "./input-coverage";
import type { HorizonInput } from "./horizon";
import { trialSeed } from "./monte-carlo-inputs";
import type { Snapshot } from "./convergence";
import type { MonteForm } from "./monte-carlo";
import type { TrialPair } from "./monte-carlo-engine";
import { parseTarget, type MetricKey } from "./monte-carlo-stats";

// One fixed seed schedule for live, replayed and extended runs. Allocate
// the error budget across all possible looks, even ones we never reach.
const checkpoints = [
  50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000, 15000,
  20000, 30000, 50000, 75000, 100000,
];

export const distributionPrecision = "8";

// Do not simulate any more rows after the last reachable decision point.
export const lastCheckpoint = (limit: number) =>
  checkpoints.findLast((n) => n <= limit) ?? 0;

export function trackedOutcomes(form: MonteForm) {
  const keys = new Set([
    form.monitor.metric,
    ...form.goals.map((g) => g.metric),
  ]);
  const decisions = [form, ...form.extra].map((axis) => axis.lever);
  if (decisions.includes("labStaff") || decisions.includes("labSlots")) {
    keys.add("otif");
    keys.add("area");
    if (decisions.includes("labStaff")) keys.add("labWaitMinutes");
    keys.add("labStationMinutes");
  }
  return [...keys];
}

// Dvoretzky–Kiefer–Wolfowitz bound for every threshold at once. A union
// bound across checkpoints, settings, outcomes and all three distributions
// permits stopping at any listed checkpoint. No independence between settings
// (or between baseline and variant) is assumed. Seed pairs must be iid.
export function distributionError(n: number, comparisons: number) {
  return Math.min(
    100,
    100 *
      Math.sqrt(
        Math.log((2 * 3 * comparisons * checkpoints.length) / 0.05) / (2 * n),
      ),
  );
}

export function earliestCheck(
  comparisons: number,
  tolerance: number,
  from = 0,
) {
  return checkpoints.find(
    (n, i) =>
      i >= Math.max(2, from) && distributionError(n, comparisons) <= tolerance,
  );
}

// Maximum movement of the cumulative share from the previous checkpoint
// to this one. Every earlier value is still in the sample. Evaluate only
// after each complete group of ties, including zero and negative changes.
function profile(values: Float64Array, previousSize: number) {
  const prior = previousSize ? values.slice(0, previousSize).sort() : undefined;
  const n = values.length;
  values.sort();
  let j = 0,
    distance = 0,
    sum = 0;
  for (let i = 0; i < n; i++) {
    const value = values[i];
    sum += value;
    if (!prior || values[i + 1] === value) continue;
    while (j < prior.length && prior[j] <= value) j++;
    distance = Math.max(distance, Math.abs(j / prior.length - (i + 1) / n));
  }
  const percentile = (q: number) =>
    n ? values[Math.ceil(q * n) - 1] : undefined;
  return {
    mean: n ? sum / n : undefined,
    p10: percentile(0.1),
    median: percentile(0.5),
    p90: percentile(0.9),
    shift: prior ? 100 * distance : undefined,
  };
}

function measure(rows: TrialPair[], key: MetricKey, previousSize: number) {
  const a = new Float64Array(rows.length),
    b = new Float64Array(rows.length),
    d = new Float64Array(rows.length);
  let count = 0;
  for (const pair of rows) {
    const x = pair.a[key],
      y = pair.b[key];
    if (
      x === undefined ||
      y === undefined ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    )
      continue;
    a[count] = x;
    b[count] = y;
    d[count] = y - x;
    count++;
  }
  const prior = count === rows.length ? previousSize : 0;
  const baseline = profile(a.subarray(0, count), prior);
  const variant = profile(b.subarray(0, count), prior);
  const change = profile(d.subarray(0, count), prior);
  const shift = prior
    ? Math.max(baseline.shift!, variant.shift!, change.shift!)
    : undefined;
  return { count, baseline, variant, change, shift };
}

type Check = ReturnType<typeof measure> & { steady: number; ready: boolean };
type Checkpoint = { n: number; radius?: number; rows: Check[][] };
export type Stability = {
  keys: MetricKey[];
  checks: readonly Checkpoint[];
  latest: Checkpoint;
  next?: number;
};

// Keep references to the output's pairs. Sort a single numeric column per
// side only at geometric checkpoints, and retain just its compact summary.
export function distributionTracker(
  form: MonteForm,
  settings: number,
  input?: HorizonInput,
  prior?: Coverage,
) {
  const auto = form.monitor.automatic;
  const plan = auto && input ? coveragePlan(input, form) : undefined;
  if (auto && plan?.settings !== settings)
    throw Error(
      "Check the input plans and all decision settings before starting.",
    );
  const coverage = plan?.aggregate(prior);
  const keys = trackedOutcomes(form);
  const tolerance = parseTarget("otif", form.monitor.precision)!;
  const comparisons = keys.length * settings;
  const pairs: TrialPair[][] = Array.from({ length: settings }, () => []);
  const checks: Checkpoint[] = [];
  let size = 0,
    missing = false;
  function checkpoint(official: boolean): Checkpoint {
    const prior = checks.at(-1);
    const radius = official ? distributionError(size, comparisons) : undefined;
    const rows = pairs.map((row, j) =>
      keys.map((key, k) => {
        const result = measure(row, key, prior?.n ?? 0);
        const steady =
          result.shift !== undefined && result.shift <= tolerance
            ? 1 + (prior?.rows[j][k].steady ?? 0)
            : 0;
        const ready =
          steady >= 2 && radius !== undefined && radius <= tolerance;
        return { ...result, steady, ready };
      }),
    );
    return { n: size, radius, rows };
  }
  function ingest(batch: TrialPair[][], allowStop: boolean) {
    if (
      auto &&
      (batch.length !== settings ||
        batch.some((row) => row.length !== batch[0].length))
    )
      throw Error("A decision setting is missing trials.");
    for (let i = 0; i < batch[0].length; i++) {
      if (coverage) {
        const seed = trialSeed(Number(form.seed), size);
        if (batch.some((row) => row[i].seed !== seed))
          throw Error("A trial seed is missing or out of order.");
        // The old rows restore outcome history. Their input counters are
        // already in the compact snapshot supplied when resuming.
        if (!prior || allowStop) coverage.ingest(batch[0][i]);
      }
      for (let j = 0; j < settings; j++) {
        const pair = batch[j][i];
        pairs[j].push(pair);
        if (
          !missing &&
          keys.some(
            (k) => !Number.isFinite(pair.a[k]) || !Number.isFinite(pair.b[k]),
          )
        )
          missing = true;
      }
      size++;
      if (size !== checkpoints[checks.length]) continue;
      const point = checkpoint(true);
      checks.push(point);
      const covered = coverage?.snapshot();
      if (allowStop && auto && (missing || covered?.truncated))
        return { take: i + 1, stop: true };
      if (
        allowStop &&
        form.monitor.early &&
        (!covered || covered.complete) &&
        !missing &&
        point.rows.every((row) => row.every((r) => r.ready))
      )
        return { take: i + 1, stop: true };
    }
    return { take: batch[0].length, stop: false };
  }
  function snapshot(): Snapshot {
    const latest = checks.at(-1) ?? checkpoint(false);
    let ready = 0,
      max = -1,
      worst = { setting: 0, watch: 0 },
      from = checks.length;
    latest.rows.forEach((row, setting) =>
      row.forEach((r, watch) => {
        if (r.ready) ready++;
        // A new drift violation needs two more checks before it can clear.
        if (r.steady === 0) from = checks.length + 1;
        const weight =
          r.count !== latest.n
            ? Infinity
            : (r.ready ? 0 : 100) + (r.shift ?? 0);
        if (weight > max) {
          max = weight;
          worst = { setting, watch };
        }
      }),
    );
    const inputs = coverage?.snapshot();
    const autoReady =
      !!inputs &&
      inputs.complete &&
      !missing &&
      latest.n === size &&
      ready === comparisons;
    return {
      ...(inputs && { coverage: inputs, autoReady }),
      size,
      comparisons,
      tolerance,
      missing,
      worst,
      ready: missing ? 0 : ready,
      projected: missing
        ? undefined
        : autoReady || (!auto && ready === comparisons)
          ? size
          : earliestCheck(comparisons, tolerance, from),
      distribution: {
        keys,
        checks: checks.slice(),
        latest,
        next: checkpoints[checks.length],
      },
      watches: [],
      readings: [],
      history: [],
    };
  }
  return { ingest, snapshot };
}
