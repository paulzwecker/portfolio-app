import { afterEach, describe, expect, it, vi } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { outcomeKey, staffKey } from "./distribution-keys";
import { fixedRanges } from "./experiment-file";
import { initialForm, MAX_TRIALS, type MonteRequest } from "./monte-carlo";
import { prepareTrialSet, type TrialPair } from "./monte-carlo-engine";
import { trialSeed } from "./monte-carlo-inputs";
import {
  sensitivitySeed,
  sensitivitySources,
  startSensitivity,
} from "./sensitivity";
import {
  evaluateSensitivity,
  measureEffect,
  packReadings,
  type SensitivityReply,
  type SensitivityTask,
} from "./sensitivity-study";
import { MAX_PROCESS_SEED } from "./week-model";

function example(): MonteRequest {
  const baseline = baselineV7Study();
  baseline.plan.orders = baseline.plan.orders.slice(0, 1);
  return {
    input: { baseline, variant: structuredClone(baseline) },
    period: { weeks: 1, backlog: false },
    form: { ...initialForm(1), seed: String(MAX_PROCESS_SEED), trials: "4" },
  };
}

const sample = (...numbers: number[]) => new Float64Array(numbers);

describe("Jansen sensitivity estimates", () => {
  it("counts interactions in each total without normalizing the bars", () => {
    // Enumerate a complete independent design, including the redraw columns.
    // 3X + Y + 2XY has variance 14 for independent fair signs. Contributions
    // are 9, 1 and 4, so totals are 13/14 and 5/14 before Bessel correction.
    const n = 64;
    const series = (i: number, j: number) =>
      Float64Array.from({ length: n }, (_, row) => {
        const x = row & i ? 1 : -1;
        const y = row & j ? 1 : -1;
        return 3 * x + y + 2 * x * y;
      });
    const original = series(1, 2);
    const x = measureEffect(original, series(4, 2));
    const y = measureEffect(original, series(1, 8));
    expect(x.rms).toBeCloseTo(Math.sqrt(26));
    expect(y.rms).toBeCloseTo(Math.sqrt(10));
    expect(x.total).toBeCloseTo(((13 / 14) * (n - 1)) / n, 12);
    expect(y.total).toBeCloseTo(((5 / 14) * (n - 1)) / n, 12);
    expect(x.total! + y.total!).toBeGreaterThan(1);
    expect(x.changed).toBe(32);
    expect(x.peak).toEqual({ index: 3, before: 6, after: -4 });
  });

  it("agrees with directly recomputing the jackknife on every omitted pair", () => {
    const x = Array.from({ length: 50 }, (_, i) => 100 + (i % 5));
    const y = x.map((a, i) => a + (i % 4));
    const replicates = x.map((_, omit) => {
      const kept = x.filter((_, i) => i !== omit);
      const n = kept.length;
      const mean = kept.reduce((s, v) => s + v, 0) / n;
      const variance = kept.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
      const error = x.reduce(
        (s, v, i) => s + (i === omit ? 0 : (v - y[i]) ** 2),
        0,
      );
      return error / (2 * n * variance);
    });
    const mean = replicates.reduce((s, t) => s + t, 0) / x.length;
    const se = Math.sqrt(
      ((x.length - 1) / x.length) *
        replicates.reduce((s, t) => s + (t - mean) ** 2, 0),
    );
    expect(measureEffect(sample(...x), sample(...y)).se).toBeCloseTo(se, 12);
    const rare = new Float64Array(50);
    rare[2] = 1;
    expect(measureEffect(rare, new Float64Array(50)).se).toBeUndefined();
  });

  it("distinguishes missing, constant, unchanged, and noisy small samples", () => {
    const base = sample(1, 2, 3);
    expect(measureEffect(base, sample(NaN, NaN, Infinity))).toEqual({
      count: 0,
      changed: 0,
    });
    const partial = measureEffect(base, sample(NaN, 4, 1));
    expect(partial.count).toBe(2);
    expect(partial.rms).toBe(2);
    expect(partial.total).toBeUndefined();
    const constant = measureEffect(sample(1, 1, 1), base);
    expect(constant.total).toBeUndefined();
    expect(constant.rms).toBeGreaterThan(0);
    expect(measureEffect(base, base)).toEqual({
      count: 3,
      changed: 0,
      total: 0,
      rms: 0,
    });
    const noisy = measureEffect(base, sample(1, 2, 9));
    expect(noisy.total).toBe(6);
    expect(noisy.se).toBeUndefined();
    expect(() => measureEffect(base, sample(1, 2))).toThrow(/paired/);
  });
});

describe("Sensitivity design", () => {
  it("keeps all replacement seeds disjoint even if the full original series wraps", () => {
    const seeds = Array.from({ length: MAX_TRIALS }, (_, i) =>
      trialSeed(MAX_PROCESS_SEED - 3, i),
    );
    const redraws = seeds.map(sensitivitySeed);
    expect(new Set([...seeds, ...redraws]).size).toBe(2 * MAX_TRIALS);
    expect(redraws.slice(0, 5)).toEqual(seeds.slice(0, 5).map(sensitivitySeed));
    expect(redraws.every((seed) => seed > 0 && seed <= MAX_PROCESS_SEED)).toBe(
      true,
    );
  });

  it("resolves variant defaults, fixed choices and experiment overrides at the actual source", () => {
    const req = example();
    expect(sensitivitySources(req).map((s) => s.id)).toEqual([
      "receiptDelayHours",
      "labPercent",
      "changeoverPercent",
    ]);
    req.form.inputs = { ...fixedRanges, processDraws: true };
    const key = staffKey("Früh");
    req.input.baseline.options.uncertainty = {
      slitterStops: { kind: "poisson", origin: "expert", params: [5] },
    };
    req.input.variant.options.uncertainty = {
      receiptDelayHours: {
        kind: "uniform",
        origin: "measured",
        params: [1, 6],
      },
    };
    req.input.variant.site.uncertainty = {
      [key]: { kind: "binomial", origin: "expert", params: [100] },
    };
    expect(sensitivitySources(req).map((s) => s.id)).toEqual([
      "event:receiptDelayHours",
    ]);
    req.form.choices = {
      receiptDelayHours: "fixed",
      [key]: { kind: "empirical", origin: "expert", params: [50] },
    };
    const [row] = sensitivitySources(req);
    expect(row.change).toEqual({ source: "event", key });
    expect(row.source).toContain("Override");
    req.form.choices[key] = "fixed";
    expect(sensitivitySources(req)).toEqual([]);
  });

  it("shares the process seed across outcomes and legacy ranges only on linked orders", () => {
    const req = example();
    req.form.inputs = { ...fixedRanges, processDraws: true };
    const { variant } = req.input;
    const outcomes = [
      { id: "ok", name: "Pass", probability: 80 },
      { id: "bad", name: "Hold", probability: 20 },
    ];
    variant.site.workflows = [
      {
        id: "lab",
        name: "Lab",
        graph: {
          groups: [],
          edges: [],
          blocks: [
            {
              id: "test",
              kind: "activity",
              name: "Inspect",
              minutes: 5,
              outcomes,
            },
            {
              id: "timer",
              kind: "activity",
              name: "Wait",
              minutes: 3,
              maxMinutes: 6,
            },
          ],
        },
      },
    ];
    expect(sensitivitySources(req)).toEqual([]);
    variant.plan.orders[0].process = {
      modelId: "lab",
      stage: "resin",
      releaseId: "test",
    };
    const ids = () => sensitivitySources(req).map((s) => s.id);
    expect(ids()).toEqual(["processDraws"]);
    const key = outcomeKey("lab", "test", outcomes);
    req.form.choices = { [key]: "fixed" };
    expect(ids()).toEqual(["processDraws"]);
    variant.site.workflows[0].graph.blocks.pop();
    expect(ids()).toEqual([]);
    req.form.choices[key] = {
      kind: "categorical",
      origin: "expert",
      params: [80, 20],
    };
    expect(ids()).toEqual(["processDraws"]);
    req.form.inputs.processDraws = false;
    expect(ids()).toEqual([]);
  });

  it.each(["labPercent", "slitterStops"])(
    "matches independent complete alternate-seed simulations when %s is the only uncertainty",
    (field) => {
      const request = example();
      const { input, period, form } = request;
      form.inputs = { ...fixedRanges, processDraws: false };
      if (field === "labPercent") form.inputs.labPercent = 50;
      else
        form.choices = {
          slitterStops: { kind: "poisson", origin: "expert", params: [3] },
        };
      const sources = sensitivitySources(request);
      expect(sources).toHaveLength(1);
      const setting = { key: "vehicles" as const, value: 3 };
      const simulate = prepareTrialSet(input, period, [setting], form.choices);
      const first = Number(form.seed);
      const trials = Array.from(
        { length: 4 },
        (_, i) => simulate(form.inputs, trialSeed(first, i))[0],
      );
      const original = packReadings(trials, 4, first);
      const redraws = trials.map(
        ({ seed }) => simulate(form.inputs, sensitivitySeed(seed))[0].b,
      );
      const expected = measureEffect(
        original.releaseHours,
        Float64Array.from(redraws, (x) => x.releaseHours!),
      );
      expect(expected.changed).toBeGreaterThan(0);
      const [report] = evaluateSensitivity(
        { request, setting, original, sources },
        vi.fn(),
      );
      expect(report.metrics.releaseHours).toEqual(expected);
    },
  );
});

class Lane {
  onmessage!: (event: { data: SensitivityReply }) => void;
  onerror!: (event: Event) => void;
  terminate = vi.fn();
  task!: SensitivityTask;
  postMessage(task: SensitivityTask) {
    this.task = task;
  }
  finish() {
    this.onmessage({
      data: {
        results: this.task.sources.map(({ id }) => ({
          id,
          metrics: {} as never,
        })),
      },
    });
  }
}

describe("Sensitivity worker scheduling", () => {
  afterEach(() => vi.unstubAllGlobals());
  async function launch(
    ids = ["labPercent", "receiptDelayHours", "changeoverPercent"],
  ) {
    const lanes: Lane[] = [];
    vi.stubGlobal(
      "Worker",
      class extends Lane {
        constructor() {
          super();
          lanes.push(this);
        }
      },
    );
    const handlers = { progress: vi.fn(), done: vi.fn(), fail: vi.fn() };
    const rows = [MAX_PROCESS_SEED, 1, 2, 3].map(
      (seed, i) => ({ seed, b: { otif: 92 + i } }) as TrialPair,
    );
    const stop = startSensitivity(
      example(),
      undefined,
      rows,
      2,
      ids,
      handlers,
      2,
    );
    await Promise.resolve();
    return { lanes, stop, ...handlers };
  }
  it("sends only the chosen prefix and returns source order despite worker order", async () => {
    const {
      lanes: [a, b],
      done,
      progress,
    } = await launch();
    expect(a.task.original.otif).toEqual(sample(92, 93));
    expect(a.task.original.dueRate[0]).toBeNaN();
    b.finish();
    expect(progress).toHaveBeenLastCalledWith(2, 6);
    a.onmessage({ data: { completed: 3 } });
    expect(progress).toHaveBeenLastCalledWith(5, 6);
    a.finish();
    expect(progress).toHaveBeenLastCalledWith(6, 6);
    expect(done.mock.calls[0][0].map((r: { id: string }) => r.id)).toEqual([
      "labPercent",
      "receiptDelayHours",
      "changeoverPercent",
    ]);
    expect(a.terminate).toHaveBeenCalledOnce();
    expect(b.terminate).toHaveBeenCalledOnce();
  });
  it("ignores late responses after cancellation or failure and rejects invalid studies", async () => {
    const { lanes, stop, done, fail } = await launch();
    stop();
    lanes[0].finish();
    expect(done).not.toHaveBeenCalled();
    expect(fail).not.toHaveBeenCalled();
    const next = await launch();
    next.lanes[1].onmessage({ data: { error: "missing route" } });
    next.lanes[0].finish();
    expect(next.fail).toHaveBeenCalledWith("missing route");
    expect(next.done).not.toHaveBeenCalled();
    expect(next.lanes[0].terminate).toHaveBeenCalled();
    expect((await launch(["unknown"])).fail).toHaveBeenCalledOnce();
    expect(
      (await launch(["labPercent", "labPercent"])).fail,
    ).toHaveBeenCalledOnce();
    expect(() =>
      packReadings([{ seed: 1 }, { seed: 2 }] as TrialPair[], 2, 9),
    ).toThrow(/seeds/);
    expect(() => packReadings([], 1, 1)).toThrow(/at least two/);
  });
});
