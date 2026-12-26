import { kindLabels, type Distribution } from "./distribution";
import { outcomeKey } from "./distribution-keys";
import {
  experimentRows,
  resolveDraws,
  type Setting,
} from "./experiment-design";
import { groupTrial } from "./group-trial";
import { comparisonOrders } from "./horizon";
import type { MonteRequest } from "./monte-carlo";
import {
  prepareResample,
  type Resample,
  type TrialMetrics,
  type TrialPair,
} from "./monte-carlo-engine";
import { trialSeed } from "./monte-carlo-inputs";
import { metrics, type MetricKey } from "./monte-carlo-stats";
import { MAX_PROCESS_SEED, orderProcesses } from "./week-model";

export type SensitivitySource = {
  id: string;
  label: string;
  source: string;
  change: Omit<Resample, "seed">;
};

function variableDraw({ kind, params }: Distribution, roster: boolean) {
  switch (kind) {
    case "poisson":
      return params[0] > 0;
    case "binomial":
    case "bernoulli":
      return params[0] > 0 && params[0] < 100;
    case "empirical":
      // Even at a constant absence rate, the identities of absent staff vary.
      return params.some(
        (x) => x !== params[0] || (roster && x > 0 && x < 100),
      );
    default:
      return true;
  }
}

// Process results and legacy duration ranges share a binding's seed. These
// cannot be attributed separately. Inspect the same subgraphs the orders run,
// including result ports at group boundaries and any fixed probability tables.
function hasProcessDraws(
  { input }: MonteRequest,
  values: Record<string, Distribution>,
) {
  const models = new Map(input.variant.site.workflows?.map((m) => [m.id, m]));
  const seen = new Set<string>();
  for (const order of comparisonOrders(input).orders) {
    for (const { modelId, groupId } of orderProcesses(order)) {
      const key = JSON.stringify([modelId, groupId]);
      const model = models.get(modelId);
      if (!model || seen.has(key)) continue;
      seen.add(key);
      const graph = groupId
        ? groupTrial(model.graph, groupId).graph
        : model.graph;
      for (const block of graph.blocks) {
        if ((block.maxMinutes ?? 0) > (block.minutes ?? 0)) return true;
        if (!block.outcomes) continue;
        const id = outcomeKey(modelId, block.id, block.outcomes);
        const weights =
          values[id]?.params ?? block.outcomes.map((o) => o.probability);
        if (weights.filter((x) => x > 0).length > 1) return true;
      }
    }
  }
  return false;
}

export function sensitivitySources(request: MonteRequest): SensitivitySource[] {
  const { choices, inputs } = request.form;
  const rows = experimentRows(request.input);
  const { b } = resolveDraws(rows, choices);
  const sources: SensitivitySource[] = [];
  for (const [id, label] of [
    ["receiptDelayHours", "Inbound delay"],
    ["labPercent", "Lab measurement"],
    ["changeoverPercent", "Changeover time"],
  ] as const)
    if (inputs[id])
      sources.push({
        id,
        label,
        source: "Run-wide example",
        change: { source: id },
      });
  for (const { id, label, source, shift, categories } of rows) {
    const distribution = b[id];
    if (!distribution || categories || !variableDraw(distribution, !!shift))
      continue;
    sources.push({
      id: "event:" + id,
      label,
      source: [
        source,
        kindLabels[distribution.kind],
        choices[id] ? "Override" : "Model",
      ].join(" · "),
      change: { source: "event", key: id },
    });
  }
  if (inputs.processDraws && hasProcessDraws(request, b))
    sources.push({
      id: "processDraws",
      label: "Process outcomes and time ranges",
      source: "Linked processes · Shared seed per binding",
      change: { source: "processDraws" },
    });
  return sources;
}

// Move half a period around the seed ring. Each new stream is disjoint from
// all 100,000 possible original trials, even across wraparound and extensions.
// All pick-freeze columns use the same second draw vector for a given row.
export function sensitivitySeed(seed: number) {
  return trialSeed(seed, Math.floor(MAX_PROCESS_SEED / 2));
}

export type Effect = {
  count: number;
  changed: number;
  rms?: number;
  total?: number;
  se?: number;
  peak?: { index: number; before: number; after: number };
};

export type SensitivityResult = {
  id: string;
  metrics: Record<MetricKey, Effect>;
};

// Jansen total-effect index: mean squared paired change / (2 × variance of
// the original output). Interactions count towards every involved source.
// Estimates can exceed one. Never clip, normalize or fill a missing KPI.
export function measureEffect(before: Float64Array, after: Float64Array) {
  if (before.length !== after.length) throw Error("Check paired readings.");
  const result: Effect = { count: 0, changed: 0 };
  let mean = 0,
    m2 = 0,
    squared = 0,
    largest = 0;
  for (let i = 0; i < before.length; i++) {
    const x = before[i],
      y = after[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const deviation = x - mean;
    mean += deviation / ++result.count;
    m2 += deviation * (x - mean);
    const diff = Math.abs(y - x);
    squared += diff * diff;
    if (diff) result.changed++;
    if (diff > largest) {
      largest = diff;
      result.peak = { index: i, before: x, after: y };
    }
  }
  const n = result.count;
  if (!n || !Number.isFinite(squared)) return result;
  result.rms = Math.sqrt(squared / n);
  if (n < 2 || n !== before.length || !(m2 > 0) || !Number.isFinite(m2))
    return result;
  const total = squared / n / (2 * (m2 / (n - 1)));
  if (!Number.isFinite(total)) return result;
  result.total = total;
  if (n < 30 || !result.changed) return result;

  // Delete an entire pair per replicate, updating both the numerator and
  // denominator in O(1). A constant leave-one-out sample cannot support a
  // standard error. This descriptive jackknife never controls stopping.
  let center = 0,
    spread = 0;
  for (let i = 0; i < n; i++) {
    const reduced = m2 - ((before[i] - mean) ** 2 * n) / (n - 1);
    if (reduced <= Number.EPSILON * n * m2) return result;
    const sum = Math.max(0, squared - (after[i] - before[i]) ** 2);
    const replicate = sum / (n - 1) / (2 * (reduced / (n - 2)));
    const shift = replicate - center;
    center += shift / (i + 1);
    spread += shift * (replicate - center);
  }
  if (spread > 0 && Number.isFinite(spread))
    result.se = Math.sqrt(((n - 1) / n) * spread);
  return result;
}

const keys = Object.keys(metrics) as MetricKey[];
type Columns = Record<MetricKey, Float64Array>;
function columns(n: number) {
  return Object.fromEntries(
    keys.map((k) => [k, new Float64Array(n)]),
  ) as Columns;
}

function record(values: Columns, i: number, row: TrialMetrics) {
  for (const k of keys) values[k][i] = row[k] ?? NaN;
}

// Pack only the requested prefix and only variant KPI columns. Structured
// cloning a large study should never copy the full baseline or unused rows.
export function packReadings(rows: TrialPair[], count: number, first: number) {
  if (!Number.isInteger(count) || count < 2 || count > rows.length)
    throw Error("Choose at least two completed trials for sensitivity.");
  const original = columns(count);
  for (let i = 0; i < count; i++) {
    if (rows[i].seed !== trialSeed(first, i))
      throw Error("Trial seeds do not match the saved experiment.");
    record(original, i, rows[i].b);
  }
  return original;
}

export type SensitivityTask = {
  request: MonteRequest;
  setting?: Setting;
  original: Columns;
  sources: SensitivitySource[];
};

export type SensitivityReply =
  { error: string } | { completed: number } | { results: SensitivityResult[] };

export function evaluateSensitivity(
  { request, setting, original, sources }: SensitivityTask,
  progress: (completed: number) => void,
) {
  const { input, period, form } = request;
  const simulate = prepareResample(input, period, setting, form.choices);
  const n = original.otif.length;
  const changed = columns(n);
  const first = Number(form.seed);
  let last = performance.now();
  return sources.map(({ id, label, change }, index) => {
    for (let i = 0; i < n; i++) {
      const seed = trialSeed(first, i);
      try {
        record(
          changed,
          i,
          simulate(form.inputs, seed, {
            ...change,
            seed: sensitivitySeed(seed),
          }),
        );
      } catch (e) {
        throw Error(
          label +
            " · Trial " +
            (i + 1) +
            " · Seed " +
            seed +
            " · " +
            (e instanceof Error ? e.message : "Check the plan and try again."),
        );
      }
      const now = performance.now();
      if (now - last >= 120) {
        progress(index * n + i + 1);
        last = now;
      }
    }
    const effects = {} as Record<MetricKey, Effect>;
    for (const key of keys)
      effects[key] = measureEffect(original[key], changed[key]);
    return { id, metrics: effects };
  });
}
