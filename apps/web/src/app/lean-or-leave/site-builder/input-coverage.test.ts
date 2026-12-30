import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { outcomeKey, processKey } from "./distribution-keys";
import { axesFor } from "./experiment-design";
import { fixedRanges } from "./experiment-file";
import { coveragePlan } from "./input-coverage";
import { initialForm } from "./monte-carlo";
import { prepareTrialSet } from "./monte-carlo-engine";
import { defaultMonteCarloInputs } from "./monte-carlo-inputs";
import type { ProcessBlock } from "./process-v7";

const duration = processKey("lab", "check");
const empirical = {
  kind: "empirical" as const,
  origin: "measured" as const,
  params: [10, 20],
};

function inspection(
  pass = 100,
  timing: Pick<ProcessBlock, "maxMinutes" | "durationDistribution"> = {},
) {
  const baseline = baselineV7Study();
  const outcomes = [
    { id: "pass", name: "Pass", probability: pass },
    { id: "fail", name: "Fail", probability: 100 - pass },
  ];
  baseline.site.workflows = [
    {
      id: "lab",
      name: "Lab",
      graph: {
        groups: [],
        blocks: [
          {
            id: "check",
            kind: "activity",
            name: "Inspection",
            minutes: 10,
            people: 1,
            outcomes,
            ...timing,
          },
          { id: "gate", kind: "decision", name: "Result" },
          { id: "release", kind: "event", name: "Release" },
          {
            id: "hold",
            kind: "activity",
            name: "Review",
            minutes: 15,
            people: 1,
          },
        ],
        edges: [
          { from: "check", to: "gate", kind: "information" },
          { from: "gate", to: "release", when: "pass" },
          { from: "gate", to: "hold", when: "fail" },
        ],
      },
    },
  ];
  baseline.plan.orders = baseline.plan.orders.slice(0, 1);
  baseline.plan.commitments = [];
  baseline.plan.orders[0].batches = 1;
  baseline.plan.orders[0].process = {
    modelId: "lab",
    stage: "resin",
    releaseId: "release",
  };
  const input = { baseline, variant: structuredClone(baseline) };
  const form = initialForm(1);
  form.inputs = { ...fixedRanges, processDraws: true };
  return { input, form, result: outcomeKey("lab", "check", outcomes) };
}

// Mirror the worker boundary. Only the first pair carries the seed's counters.
function worker({ input, form }: ReturnType<typeof inspection>) {
  const plan = coveragePlan(input, form);
  const simulate = prepareTrialSet(
    input,
    { weeks: 1, backlog: false },
    axesFor(form, form.extra),
    form.choices,
  );
  const aggregate = plan.aggregate();
  function run(
    seed = 42,
    before?: (record: ReturnType<typeof plan.collect>["record"]) => void,
  ) {
    const collector = plan.collect();
    before?.(collector.record);
    const pairs = simulate(form.inputs, seed, undefined, collector.record);
    collector.finish(pairs);
    aggregate.ingest(pairs[0]);
    return pairs;
  }
  return { plan, run, aggregate, simulate };
}

describe("Monte Carlo input coverage across the production calendar", () => {
  it("counts the actual result even when the variant reuses its control", () => {
    const study = inspection(55);
    const { run, aggregate, simulate } = worker(study);
    for (const seed of [42, 43]) {
      const [pair] = run(seed);
      expect(pair.a).toBe(pair.b);
      expect({ ...pair, coverage: undefined }).toEqual(
        simulate(study.form.inputs, seed)[0],
      );
      const choice = pair.a.blocked ? [0, 1] : [1, 0];
      expect([...pair.coverage!]).toEqual([...choice, ...choice]);
    }
    expect(aggregate.snapshot()).toMatchObject({
      total: 2,
      missing: 0,
      worst: { count: 2 },
    });
    study.form.choices[study.result] = "fixed";
    const pinned = worker(study);
    expect(pinned.run()[0].a.blocked).toBe(0);
    expect(pinned.aggregate.snapshot()).toMatchObject({
      total: 0,
      complete: true,
    });
  });

  it("tracks only the stochastic side of an outcome override", () => {
    const study = inspection(65);
    study.form.choices[study.result] = {
      kind: "categorical",
      origin: "expert",
      params: [0, 100],
    };
    const { run, aggregate } = worker(study);
    const [pair] = run();
    expect(pair.b.blocked).toBe(1);
    expect([...pair.coverage!]).toEqual(pair.a.blocked ? [0, 1] : [1, 0]);
    expect(aggregate.snapshot()).toMatchObject({
      total: 1,
      worst: { side: "Baseline", count: 1 },
    });
  });

  it("measures each setting's inclusive duration range and excludes fixed process seeds", () => {
    const study = inspection(100, { maxMinutes: 13 });
    study.form.lever = "vehicles";
    study.form.values = "1,2";
    const { run, aggregate } = worker(study);
    const [first, second] = run();
    expect(second.coverage).toBeUndefined();
    const counts = [...first.coverage!];
    expect(counts).toHaveLength(12);
    expect(counts.reduce((sum, n) => sum + n, 0)).toBe(3);
    expect(counts.slice(4, 8)).toEqual(counts.slice(0, 4));
    expect(counts.slice(8)).toEqual(counts.slice(0, 4));
    expect(aggregate.snapshot()).toMatchObject({ total: 3, missing: 0 });
    study.form.inputs.processDraws = false;
    expect(worker(study).plan.aggregate().snapshot().total).toBe(0);
  });

  it("separates event distributions on each side even when legacy process draws are off", () => {
    const study = inspection(50, { durationDistribution: empirical });
    study.form.inputs.processDraws = false;
    study.form.choices[duration] = { ...empirical, params: [30, 31, 32] };
    const { run, aggregate } = worker(study);
    const [pair] = run();
    expect(pair.coverage).toHaveLength(5);
    expect(pair.coverage!.slice(0, 2).reduce((a, b) => a + b)).toBe(1);
    expect(pair.coverage!.slice(2).reduce((a, b) => a + b)).toBe(1);
    expect(aggregate.snapshot()).toMatchObject({ total: 2, missing: 0 });
  });

  it("counts trial-wide ranges once per seed across all settings and resumes from a snapshot", () => {
    const study = inspection();
    study.form.inputs = { ...defaultMonteCarloInputs };
    study.form.lever = "vehicles";
    study.form.values = "1,2,3";
    const { plan, run, aggregate } = worker(study);
    run(42);
    const prior = aggregate.snapshot();
    const resumed = plan.aggregate(prior);
    resumed.ingest(run(43)[0]);
    expect(prior).toMatchObject({
      total: 3,
      worst: { side: "All settings", count: 1 },
    });
    expect(prior.counts.reduce((a, b) => a + b)).toBe(3);
    expect(resumed.snapshot()).toEqual(aggregate.snapshot());
    expect(resumed.snapshot().counts.reduce((a, b) => a + b)).toBe(6);
  });

  it("keeps an active source without a reading open when inspection blocks dispatch", () => {
    const study = inspection(0);
    study.form.choices.slitterStops = {
      kind: "poisson",
      origin: "expert",
      params: [1],
    };
    const { run, aggregate } = worker(study);
    expect(run()[0].b.blocked).toBe(1);
    expect(aggregate.snapshot()).toMatchObject({
      total: 1,
      ready: 0,
      missing: 1,
      complete: false,
      truncated: false,
      worst: { side: "Current plan", count: 0, occupied: 0 },
    });
  });

  it("counts a repeated lookup once and applies the draw floor, occupancy and tolerance", () => {
    const study = inspection(100, { durationDistribution: empirical });
    study.form.monitor.inputPrecision = "5";
    function assess(count: number, low: number) {
      const { run, aggregate } = worker(study);
      run(42, (record) => {
        for (let i = 1; i < count; i++) {
          const event = "lot-" + i,
            value = i <= low ? 10 : 20;
          record(-1, duration, event, value);
          record(-1, duration, event, value);
        }
      });
      return aggregate.snapshot();
    }
    expect(assess(29, 14)).toMatchObject({
      complete: false,
      worst: { count: 29 },
    });
    expect(assess(30, 25)).toMatchObject({
      complete: false,
      worst: { count: 30, occupied: 2 },
    });
    expect(assess(30, 15)).toMatchObject({
      complete: true,
      total: 2,
      ready: 2,
      worst: { count: 30 },
    });
  });

  it("does not mistake an unseen rare outcome for good coverage even inside the tolerance", () => {
    const study = inspection(99);
    study.form.monitor.inputPrecision = "5";
    const { run, aggregate } = worker(study);
    run(42, (record) => {
      for (let i = 1; i < 30; i++) record(-1, study.result, "lot-" + i, 0);
    });
    const coverage = aggregate.snapshot();
    expect(coverage).toMatchObject({
      ready: 0,
      complete: false,
      worst: { count: 30, occupied: 1, bins: 2 },
    });
    expect(coverage.worst!.error).toBeCloseTo(1);
  });

  it("rejects missing, truncated and out-of-support counters without accepting partial evidence", () => {
    const study = inspection(100, { durationDistribution: empirical });
    const { plan, run, aggregate } = worker(study);
    for (const [event, value] of [
      ["invalid", 11],
      ["x".repeat(4_000_001), 10],
    ] as const) {
      const [pair] = run(42, (record) => record(-1, duration, event, value));
      expect(pair.coverage).toHaveLength(0);
      const missing = plan.aggregate();
      missing.ingest({ ...pair, coverage: undefined });
      expect(missing.snapshot().truncated).toBe(true);
    }
    expect(aggregate.snapshot()).toMatchObject({
      complete: false,
      truncated: true,
      missing: 2,
    });
  });
});
