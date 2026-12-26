import { describe, it, expect } from "vitest";
import { createTracker, defaultMonitor } from "./convergence";
import { initialForm, parseForm, trialLimit } from "./monte-carlo";
import { extendRun, type RunResult } from "./monte-carlo-run";
import { saveExperiment, openExperiment } from "./experiment-file";
import { baselineV7Study } from "./baseline-v7";
import type { TrialPair } from "./monte-carlo-engine";

const form = {
  ...initialForm(1),
  monitor: { ...defaultMonitor(), precision: "25", early: true },
};
const row = (otif?: number, freezerPeak?: number) =>
  ({ b: { otif, freezerPeak } }) as TrialPair;
describe("Precision for the planned objectives", () => {
  it("tracks joint readings, inverse directions, every variant and excludes incomplete observations", () => {
    const goals = [
      { metric: "otif" as const, target: "90", required: "95" },
      { metric: "freezerPeak" as const, target: "10", required: "80" },
    ];
    const t = createTracker({ ...form, goals }, 2);
    const one = [
      row(91, 11),
      row(88, 10),
      row(90, 10),
      row(95),
      row(undefined, 9),
    ];
    const two = [
      row(90, 10),
      row(89, 11),
      row(91, 9),
      row(99, 10),
      row(98, 10),
    ];
    t.ingest([one, two], true);
    const snapshot = t.snapshot();
    expect(snapshot).toMatchObject({
      size: 5,
      comparisons: 6,
      missing: true,
      ready: 0,
      projected: undefined,
    });
    expect(snapshot.readings[0]).toMatchObject([
      { count: 4, hits: 3 },
      { count: 4, hits: 3 },
      { count: 3, hits: 1 },
    ]);
    expect(snapshot.readings[1][2]).toMatchObject({ count: 5, hits: 4 });
    const rest = Array(500).fill(row(95, 9));
    expect(t.ingest([rest, rest], true)).toEqual({ take: 500, stop: false });
    expect(t.snapshot().ready).toBe(3);
  });
  it("stops at the first qualifying whole checkpoint regardless of chunk size", () => {
    const series = Array(130).fill(row(100));
    for (const chunk of [1, 3, 7, 16, 130]) {
      const t = createTracker(form, 1);
      let used = 0;
      while (used < series.length) {
        const { take, stop } = t.ingest(
          [series.slice(used, used + chunk)],
          true,
        );
        used += take;
        if (stop) break;
      }
      expect(used).toBe(30);
      expect(t.snapshot()).toMatchObject({ ready: 1, size: 30, projected: 30 });
    }
  });
  it("waits for the uncertain variant and uses the widest rate for its projection", () => {
    const t = createTracker(form, 2);
    const a = Array(30).fill(row(100)),
      b = a.map((_, i) => row(i % 2 ? 100 : 10));
    expect(t.ingest([a, b], true)).toEqual({ stop: false, take: 30 });
    const now = t.snapshot();
    expect(now.worst).toEqual({ setting: 1, watch: 0 });
    expect(now.ready).toBe(1);
    expect(now.projected).toBeGreaterThan(30);
    expect(t.ingest([a, b], true).stop).toBe(true);
  });
  it("does not interpret a small constant sample as proof, and never stops fixed runs", () => {
    const t = createTracker(
      { ...form, monitor: { ...form.monitor, early: false } },
      1,
    );
    const rows = Array(100).fill(row(0));
    expect(t.ingest([rows.slice(0, 5)], true).stop).toBe(false);
    expect(t.snapshot().readings[0][0].high).toBeGreaterThan(50);
    expect(t.snapshot().projected).toBeUndefined();
    expect(t.ingest([rows], true).stop).toBe(false);
    expect(t.snapshot().ready).toBe(1);
  });
  it("extends without rerunning existing seeds or changing the earlier stopping settings", () => {
    const result = { request: { form }, snapshot: { size: 30 } } as RunResult;
    const next = extendRun(result, 10000);
    expect(next.form.trials).toBe("10030");
    expect(next.form.monitor.early).toBe(false);
    expect(result.request.form.monitor.early).toBe(true);
    for (const n of [0, -5, 1.1, 100000])
      expect(() => extendRun(result, n)).toThrow();
  });
  it("validates the in-browser limits per setting and across the grid", () => {
    expect(parseForm({ ...form, trials: "100000" }).count).toBe(100000);
    const grid = {
      ...form,
      lever: "vehicles" as const,
      values: "1,2,3,4",
      trials: "50000",
    };
    expect(parseForm(grid).count).toBe(50000);
    expect(() => parseForm({ ...grid, trials: "50001" })).toThrow(/50,000/);
    expect(trialLimit(36)).toBe(5555);
    for (const patch of [
      { precision: "0" },
      { precision: "26" },
      { target: "101" },
      { precision: "-1" },
      { early: 1 },
      { metric: "garbage" },
    ]) {
      expect(() =>
        parseForm({
          ...form,
          monitor: { ...form.monitor, ...patch },
        } as typeof form),
      ).toThrow();
    }
  });
  it("migrates V18.4 experiments without silently enabling precision stopping and saves monitor choices", () => {
    const baseline = baselineV7Study();
    const text = saveExperiment({
      input: { baseline, variant: baseline },
      form,
      period: { weeks: 1, backlog: false },
    });
    expect(openExperiment(text).form.monitor).toEqual(form.monitor);
    const legacy = JSON.parse(text);
    delete legacy.form.monitor;
    expect(() => openExperiment(JSON.stringify(legacy))).toThrow();
    legacy.schema = 1;
    expect(openExperiment(JSON.stringify(legacy)).form.monitor).toEqual(
      defaultMonitor(),
    );
  });
});
