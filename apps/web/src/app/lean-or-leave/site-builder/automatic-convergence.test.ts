import { afterEach, describe, it, expect, vi } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { createTracker } from "./convergence";
import { coveragePlan } from "./input-coverage";
import { parseForm, trialLimit, type MonteRequest } from "./monte-carlo";
import type { TrialPair } from "./monte-carlo-engine";
import { sampleDraw } from "./monte-carlo-inputs";
import {
  canResume,
  extendRun,
  launchSeries,
  type RunResult,
} from "./monte-carlo-run";
import { simulationForm } from "./simulation-draft";
import type { PoolTask, PoolReply } from "./monte-carlo-pool";

const baseline = baselineV7Study();
const input = { baseline, variant: baseline };
const form = simulationForm();
form.lever = "vehicles";
form.values = "1, 2";
form.trials = "3";
form.inputs = { ...form.inputs, receiptDelayHours: 1, processDraws: false };
form.monitor = { ...form.monitor, precision: "20,5", inputPrecision: "5,0" };
const request: MonteRequest = {
  input,
  period: { weeks: 1, backlog: false },
  form,
};
const plan = coveragePlan(input, form);
function batch(
  start: number,
  count: number,
  delay = (i: number) => Number(i % 4 === 0),
) {
  const rows: TrialPair[][] = [[], []];
  for (let i = start; i < start + count; i++) {
    const seed = 42 + i,
      a = { otif: 60 },
      draw = { ...sampleDraw(seed, form.inputs), receiptDelayHours: delay(i) };
    const pairs = rows.map((row, j) => {
      const pair = { seed, draw, a, b: { otif: 60 + j } } as TrialPair;
      row.push(pair);
      return pair;
    });
    plan.collect().finish(pairs);
  }
  return rows;
}

afterEach(() => vi.unstubAllGlobals());
describe("Automatic Monte Carlo stopping", () => {
  it("uses the safety ceiling only as a guard and refuses unattainable or invalid criteria", () => {
    expect(parseForm(form).count).toBe(trialLimit(2));
    expect(parseForm({ ...form, values: "1,2,3" }).count).toBe(50000);
    for (const patch of [
      { precision: "0.1" },
      { early: false },
      { mode: "rate" as const },
      { inputPrecision: "0" },
      { inputPrecision: "25.5" },
    ]) {
      expect(() =>
        parseForm({ ...form, monitor: { ...form.monitor, ...patch } }),
      ).toThrow();
    }
    expect(() => createTracker(form, 1, input)).toThrow(/settings/);
    const tracker = createTracker(form, 2, input);
    expect(() => tracker.ingest([[], batch(0, 1)[1]], true)).toThrow(/missing/);
    expect(() => tracker.ingest(batch(1, 1), true)).toThrow(/seed/);
  });
  it("continues after distributions settle until all input probabilities pass at an official checkpoint", () => {
    const t = createTracker(form, 2, input);
    expect(
      t.ingest(
        batch(0, 200, () => 0),
        true,
      ).stop,
    ).toBe(false);
    expect(t.snapshot()).toMatchObject({
      autoReady: false,
      ready: 2,
      comparisons: 2,
      coverage: {
        ready: 0,
        complete: false,
        worst: { occupied: 1, error: 25 },
      },
      projected: 300,
    });
    t.ingest(
      batch(200, 70, () => 1),
      true,
    );
    expect(t.snapshot()).toMatchObject({
      autoReady: false,
      coverage: { complete: true },
    });
    expect(
      t.ingest(
        batch(270, 80, () => 0),
        true,
      ),
    ).toEqual({ stop: true, take: 30 });
    expect(t.snapshot()).toMatchObject({
      autoReady: true,
      size: 300,
      coverage: { complete: true, total: 1, ready: 1, worst: { count: 300 } },
    });
  });
  it("needs the slowest setting to settle twice, even if other settings and all inputs passed earlier", () => {
    const data = batch(0, 503);
    data[1].slice(0, 50).forEach((p) => (p.b.otif = 100));
    const t = createTracker(form, 2, input);
    expect(t.ingest(data, true)).toEqual({ stop: true, take: 500 });
    expect(
      t
        .snapshot()
        .distribution?.checks.map((p) => p.rows.map((r) => r[0].ready)),
    ).toEqual([
      [false, false],
      [false, false],
      [true, false],
      [true, false],
      [true, true],
    ]);
  });
  it("interrupts incomplete evidence without calling it convergence", () => {
    for (const issue of ["input", "outcome"]) {
      const t = createTracker(form, 2, input),
        data = batch(0, 200);
      if (issue === "input") delete data[0][3].coverage;
      else data[1][11].b.otif = NaN;
      expect(t.ingest(data, true)).toEqual({ take: 50, stop: true });
      expect(t.snapshot()).toMatchObject({
        autoReady: false,
        missing: issue === "outcome",
        coverage: { truncated: issue === "input" },
      });
    }
  });
  it("resumes a paired prefix with compact counters, retaining each seed exactly once", async () => {
    const lanes: Lane[] = [];
    class Lane {
      task!: PoolTask;
      onmessage!: (event: { data: PoolReply }) => void;
      terminate = vi.fn();
      constructor() {
        lanes.push(this);
      }
      postMessage(task: PoolTask) {
        this.task = task;
      }
      step() {
        const { start, count } = this.task;
        this.onmessage({ data: { rows: batch(start, count), elapsed: 1 } });
      }
    }
    vi.stubGlobal("Worker", Lane);
    const finish = vi.fn<(r: RunResult) => void>();
    const callbacks = { update: vi.fn(), finish, fail: vi.fn() };
    const job = launchSeries(request, 0, 1, callbacks);
    await Promise.resolve();
    for (let i = 0; i < 30 && lanes.at(-1)!.task.start < 110; i++)
      lanes.at(-1)!.step();
    job.keep();
    const paused = finish.mock.calls[0][0];
    expect(canResume(paused)).toBe(true);
    const prefix = paused.snapshot.size;
    expect(paused.output.rows[0].every((p) => !p.coverage)).toBe(true);
    expect(() => extendRun(paused, 30)).toThrow();
    launchSeries(paused, 0, 1, callbacks);
    await Promise.resolve();
    expect(lanes.at(-1)!.task.start).toBe(prefix);
    for (let i = 0; i < 50 && finish.mock.calls.length < 2; i++)
      lanes.at(-1)!.step();
    expect(callbacks.fail).not.toHaveBeenCalled();
    const result = finish.mock.calls[1][0];
    expect(result.reason).toBe("precision");
    expect(result.added).toBe(200 - prefix);
    expect(canResume(result)).toBe(false);
    expect(result.snapshot).toMatchObject({
      size: 200,
      autoReady: true,
      coverage: { counts: new Float64Array([150, 50]) },
    });
    expect(paused.snapshot.coverage?.worst?.count).toBe(prefix);
    expect(result.output.rows[1].map((p) => p.seed)).toEqual(
      Array.from({ length: 200 }, (_, i) => 42 + i),
    );
  });
});
