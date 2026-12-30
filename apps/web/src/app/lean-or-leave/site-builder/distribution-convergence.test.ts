import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { createTracker } from "./convergence";
import {
  distributionError,
  earliestCheck,
  trackedOutcomes,
} from "./distribution-convergence";
import { openExperiment, saveExperiment } from "./experiment-file";
import { parseForm } from "./monte-carlo";
import { runTrialSet, type TrialPair } from "./monte-carlo-engine";
import { labExample } from "./lab-example";
import { simulationForm } from "./simulation-draft";

const form = simulationForm();
form.monitor.automatic = false;
form.monitor.early = false;
const early = {
  ...form,
  monitor: { ...form.monitor, early: true, precision: "18" },
};
const pair = (a?: number, b?: number) =>
  ({ a: { otif: a }, b: { otif: b } }) as TrialPair;

describe("Convergence of paired outcome distributions", () => {
  it("uses a simultaneous distribution band across Lab outcomes, matched sides, settings and looks", () => {
    const lab = { ...form, lever: "labStaff" as const };
    const keys = ["otif", "area", "labWaitMinutes", "labStationMinutes"];
    expect(trackedOutcomes(lab)).toEqual(keys);
    expect(trackedOutcomes({ ...form, lever: "labSlots" })).toEqual([
      "otif",
      "area",
      "labStationMinutes",
    ]);
    expect(
      trackedOutcomes({
        ...form,
        extra: [lab],
        goals: [
          { metric: "area", target: "30", required: "95" },
          { metric: "freezerPeak", target: "20", required: "80" },
        ],
      }),
    ).toEqual([
      "otif",
      "area",
      "freezerPeak",
      "labWaitMinutes",
      "labStationMinutes",
    ]);
    expect(lab.monitor).toMatchObject({ mode: "distribution", precision: "8" });
    const first = earliestCheck(12, 8);
    expect(first).toBe(1000);
    expect(distributionError(1000, 12)).toBeCloseTo(7.147, 2);
    expect(distributionError(1000, 12)).toBeGreaterThan(
      distributionError(1000, 1),
    );
    expect(earliestCheck(1, 0.01)).toBeUndefined();
  });

  it(
    "reads queues, OTIF and released area from all three Lab comparisons",
    { timeout: 30000 },
    () => {
      const study = labExample(baselineV7Study());
      const lab = { ...form, lever: "labStaff" as const, values: "1, 2, 3" };
      const { gaps } = parseForm(lab);
      const pairs = runTrialSet(
        { baseline: study, variant: study },
        { weeks: 1, backlog: false },
        lab.inputs,
        42,
        gaps,
      );
      const tracker = createTracker(lab, gaps.length);
      tracker.ingest(
        pairs.map((pair) => [pair]),
        true,
      );
      const snapshot = tracker.snapshot();
      expect(snapshot).toMatchObject({
        size: 1,
        comparisons: 12,
        ready: 0,
        missing: false,
        projected: 1000,
      });
      const { keys, latest } = snapshot.distribution!;
      for (const [i, pair] of pairs.entries()) {
        for (const [j, key] of keys.entries()) {
          expect(latest.rows[i][j].change.mean).toBe(
            pair.b[key]! - pair.a[key]!,
          );
        }
      }
    },
  );

  it("shows a small sample without treating equal values or an impossible target as evidence", () => {
    const t = createTracker(early, 1);
    expect(
      t.ingest([[pair(60, 55), pair(60, 55), pair(60, 55)]], true).stop,
    ).toBe(false);
    expect(t.snapshot()).toMatchObject({
      size: 3,
      ready: 0,
      projected: 200,
      distribution: {
        checks: [],
        next: 50,
        latest: {
          n: 3,
          radius: undefined,
          rows: [[{ count: 3, change: { mean: -5, p10: -5, p90: -5 } }]],
        },
      },
    });
  });

  it("detects a change in the paired distribution when both sides and all three means stay the same", () => {
    const t = createTracker(early, 2);
    const stable = Array.from({ length: 200 }, (_, i) =>
      i % 2 ? pair(60, 60) : pair(40, 40),
    );
    const drift = stable
      .slice(0, 100)
      .concat(
        Array.from({ length: 100 }, (_, i) =>
          i % 2 ? pair(60, 40) : pair(40, 60),
        ),
      );
    expect(t.ingest([stable, drift], true).stop).toBe(false);
    const snapshot = t.snapshot();
    expect(snapshot).toMatchObject({
      size: 200,
      ready: 1,
      projected: 500,
      worst: { setting: 1, watch: 0 },
    });
    expect(snapshot.distribution!.latest.rows[1][0]).toMatchObject({
      baseline: { mean: 50, shift: 0 },
      variant: { mean: 50, shift: 0 },
      change: { mean: 0, median: 0, p10: -20, p90: 20, shift: 25 },
      ready: false,
      steady: 0,
      shift: 25,
    });
  });

  it("stops independently of target, worker batch sizes and ties, only after two steady checks", () => {
    const values = Array.from({ length: 300 }, (_, i) =>
      i % 5 ? pair(60, 60) : pair(60, 10),
    );
    for (const target of ["0", "90", ""]) {
      for (const step of [1, 13, 300]) {
        const t = createTracker(
          { ...early, monitor: { ...early.monitor, target } },
          1,
        );
        let used = 0;
        while (used < values.length) {
          const { take, stop } = t.ingest(
            [values.slice(used, used + step)],
            true,
          );
          used += take;
          if (stop) break;
        }
        expect(used).toBe(200);
        const snapshot = t.snapshot();
        expect(snapshot).toMatchObject({ size: 200, ready: 1, projected: 200 });
        expect(snapshot.distribution!.latest.rows[0][0]).toMatchObject({
          change: { mean: -10, median: 0, p10: -50, p90: 0, shift: 0 },
        });
      }
    }
  });

  it("never stops on missing or non-finite matched values, including after a checkpoint", () => {
    const t = createTracker(early, 1);
    t.ingest([Array(200).fill(pair(60, 65))], false);
    const earlier = t.snapshot();
    expect(earlier.ready).toBe(1);
    t.ingest([[pair(undefined, 50), pair(50, NaN)]], true);
    expect(t.snapshot()).toMatchObject({
      size: 202,
      missing: true,
      ready: 0,
      projected: undefined,
    });
    expect(t.ingest([Array(500).fill(pair(60, 65))], true).stop).toBe(false);
    const latest = t.snapshot().distribution!.latest;
    expect(latest.n).toBe(500);
    expect(latest.rows[0][0]).toMatchObject({
      count: 498,
      ready: false,
      shift: undefined,
    });
    expect(earlier.distribution!.checks).toHaveLength(3);
  });

  it("keeps all requested seeds on fixed runs with a bounded checkpoint history", () => {
    const t = createTracker(form, 1);
    const data = Array.from({ length: 100000 }, (_, i) =>
      pair(i % 100, (i + 1) % 100),
    );
    expect(t.ingest([data], true)).toEqual({ stop: false, take: 100000 });
    const snapshot = t.snapshot();
    expect(snapshot.ready).toBe(1);
    expect(snapshot.distribution!.checks).toHaveLength(19);
    expect(snapshot.distribution!.latest.rows[0][0].count).toBe(100000);
  });

  it("round-trips the chosen method and rejects unknown monitor fields and modes", () => {
    const baseline = baselineV7Study();
    const text = saveExperiment({
      input: { baseline, variant: baseline },
      form: early,
      period: { weeks: 1, backlog: false },
    });
    expect(openExperiment(text).form.monitor).toEqual(early.monitor);
    const saved = JSON.parse(text);
    for (const patch of [
      { mode: "unknown" },
      { ignored: 1 },
      { target: "foo" },
    ]) {
      saved.form.monitor = { ...early.monitor, ...patch };
      expect(() => openExperiment(JSON.stringify(saved))).toThrow();
    }
    const empty = { ...early.monitor, target: "" };
    expect(() => parseForm({ ...form, monitor: empty })).not.toThrow();
    expect(() =>
      parseForm({ ...form, monitor: { ...empty, mode: "rate" } }),
    ).toThrow();
  });
});
