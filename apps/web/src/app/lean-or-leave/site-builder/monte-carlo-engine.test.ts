import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { compareHorizon, projectHorizon } from "./horizon";
import { trialProgress } from "./monte-carlo";
import {
  freezerPeak,
  prepareTrialSet,
  runTrial,
  runTrialSet,
  withGap,
} from "./monte-carlo-engine";
import {
  defaultMonteCarloInputs as ranges,
  sampleDraw,
  sampleStudy,
} from "./monte-carlo-inputs";
import { currentPlanning, scheduleRules } from "./planning-rules";
import { simulateWeek } from "./week-engine";
import { MAX_PROCESS_SEED, WEEK, type WeekEvent } from "./week-model";

const week = { weeks: 1, backlog: false };
const fixed = {
  receiptDelayHours: 0,
  labPercent: 0,
  changeoverPercent: 0,
  processDraws: false,
};
const film = (hours: number) => ({ key: "film" as const, hours });

function firstOrder() {
  const baseline = baselineV7Study();
  baseline.plan.orders = baseline.plan.orders.slice(0, 1);
  baseline.plan.commitments = [];
  return { baseline, variant: structuredClone(baseline) };
}

describe("Monte Carlo production calendar", () => {
  it("reports each finished comparison within a trial without changing paired results", () => {
    const simulate = prepareTrialSet(firstOrder(), week, [undefined, film(24)]);
    const done: number[] = [];
    const rows = simulate(ranges, MAX_PROCESS_SEED, (n) => done.push(n));
    expect(done).toEqual([1, 2]);
    expect(rows).toEqual(simulate(ranges, MAX_PROCESS_SEED));
    expect(trialProgress(done[0], 2, MAX_PROCESS_SEED)).toEqual({
      trial: 1,
      seed: MAX_PROCESS_SEED,
      setting: 2,
      settings: 2,
      completed: 0.5,
    });
    expect(trialProgress(done[1], 2, MAX_PROCESS_SEED)).toEqual({
      trial: 2,
      seed: 1,
      setting: 1,
      settings: 2,
      completed: 1,
    });
    expect(trialProgress(1, 1, 42)).toMatchObject({
      trial: 2,
      seed: 43,
      setting: 1,
      completed: 1,
    });
  });

  it("recovers the deterministic comparison and derives workload and release time from real events", () => {
    const input = firstOrder();
    const { site, plan, options } = input.baseline;
    const run = simulateWeek(site, plan, options);
    const row = runTrial(input, week, fixed, 1);
    expect(row.a).toBe(row.b);
    expect(row.a).toMatchObject({
      area: 6000,
      otif: 100,
      dueRate: 100,
      orders: 1,
      dueOrders: 1,
      setupHours: run.setup / 60,
      freezerPeak: Math.max(
        ...site.assets
          .filter((a) => a.kind === "freezer")
          .map((a) => run.peak[a.id] ?? 0),
      ),
    });
    const hours = run.events.flatMap((e) =>
      (e.crew ?? []).map(() => (e.end - e.start) / 60),
    );
    expect(row.a.staffHours).toBeCloseTo(hours.reduce((sum, n) => sum + n, 0));
    const releases = run.lots.flatMap((l) =>
      l.items
        .filter((i) => i.kind === "slit" && i.release !== undefined)
        .map((i) => (i.release! - l.start!) / 60),
    );
    expect(row.a.releaseHours).toBeCloseTo(
      releases.reduce((sum, n) => sum + n, 0) / releases.length,
    );
    expect(row.a.staffHours).toBeGreaterThan(0);
    expect(row.a).not.toHaveProperty("events");
    expect(row.a).not.toHaveProperty("lots");
  });

  it("pairs the same shocks across candidates, keeps promises pinned and can replay a row in isolation", () => {
    const input = firstOrder();
    const order = input.variant.plan.orders[0];
    order.due = WEEK * 3;
    order.batches = 1;
    input.variant.plan.orders.push({ ...order, id: "extra" });
    const before = structuredClone(input);
    const gaps = [undefined, film(0), film(168)];
    const rows = runTrialSet(input, week, ranges, 42, gaps);
    expect(rows[0].a).toBe(rows[0].b);
    for (const [i, row] of rows.entries()) {
      expect(row.seed).toBe(42);
      expect(row.draw).toEqual(sampleDraw(42, ranges));
      expect(row.a).toBe(rows[0].a);
      expect(row.b).toMatchObject({ orders: 1, dueOrders: 1 });
      expect(row).toEqual(runTrial(input, week, ranges, 42, gaps[i]));
    }
    expect(rows[1].b.area).toBeGreaterThan(0);
    expect(rows[2].b).toMatchObject({
      area: 0,
      open: 2,
      releaseHours: undefined,
    });
    expect(input).toEqual(before);
  });

  it("freezes planned releases before sampling the actual lab duration and reuses the plan", () => {
    const input = firstOrder();
    const variant = withGap(input.variant, film(24));
    const nominal = scheduleRules(variant.site, [variant.plan], variant.options)
      .plans[0];
    const actual = sampleStudy(variant, 1, ranges);
    function meanHours(plan: typeof nominal) {
      const { lots } = simulateWeek(actual.site, plan, actual.options);
      const minutes = lots.flatMap((l) =>
        l.items
          .filter((i) => i.kind === "slit" && i.release !== undefined)
          .map((i) => i.release! - l.start!),
      );
      return minutes.reduce((sum, n) => sum + n, 0) / minutes.length / 60;
    }
    const simulate = prepareTrialSet(input, week, [film(24)]);
    const first = simulate(ranges, 1);
    expect(first[0].b.releaseHours).toBeCloseTo(meanHours(nominal));
    expect(first[0].b.releaseHours).not.toBeCloseTo(meanHours(actual.plan));
    simulate(ranges, 2);
    expect(simulate(ranges, 1)).toEqual(first);
  });

  it("uses the same multiweek demand and calendars as Compare with fixed lab measurements", () => {
    const input = firstOrder();
    const ranges = { ...fixed, changeoverPercent: 20, receiptDelayHours: 24 };
    const period = { weeks: 4, backlog: false, repeat: true };
    const [normal, late] = runTrialSet(input, period, ranges, 31, [
      undefined,
      film(240),
    ]);
    const baseline = sampleStudy(input.baseline, 31, ranges);
    const variant = withGap(sampleStudy(input.variant, 31, ranges), film(240));
    const expected = compareHorizon({ baseline, variant }, period);
    expect(normal.a.orders).toBe(2);
    expect(normal.a).toBe(late.a);
    expect(late.a.orders).toBe(late.b.orders);
    expect(expected.a).toMatchObject({
      area: late.a.area,
      setupHours: late.a.setupHours,
    });
    expect(expected.b).toMatchObject({
      area: late.b.area,
      dueRate: late.b.dueRate,
      loss: late.b.loss,
    });
  });

  it("moves an unplanned release earlier without changing customer demand or absolute deadlines", () => {
    const input = firstOrder();
    input.baseline.plan.commitments = [
      {
        id: "future",
        productId: "h1-a-c",
        week: 3,
        target: 6000,
        tolerance: 10,
        priority: 1,
        due: WEEK,
      },
    ];
    const period = { weeks: 3, backlog: true };
    const baseline = sampleStudy(input.baseline, 42, ranges);
    const variant = withGap(sampleStudy(input.variant, 42, ranges), film(240));
    const { plans, adjusted } = projectHorizon({ baseline, variant }, period);
    expect(plans[2].orders[0]).toMatchObject({
      id: "future",
      target: 6000,
      due: WEEK,
    });
    expect(adjusted[0].orders[1]).toEqual({
      ...plans[2].orders[0],
      due: 3 * WEEK,
    });
    const [zero, long] = runTrialSet(input, period, ranges, 42, [
      film(0),
      film(240),
    ]);
    for (const result of [zero.a, zero.b, long.a, long.b])
      expect(result).toMatchObject({ orders: 2, dueOrders: 2 });
    expect(long.b.area).toBe(
      compareHorizon({ baseline, variant }, period).b.area,
    );
  });

  it("pairs sampled work when a decision pulls demand into a different release week", () => {
    const { baseline } = firstOrder();
    baseline.plan.commitments = [
      {
        id: "future",
        productId: "h1-a-c",
        week: 3,
        target: 6000,
        tolerance: 10,
        priority: 1,
        due: WEEK,
      },
    ];
    baseline.site.materials!.find(
      (m) => m.id === "h1",
    )!.inspection!.uncertainty = {
      sampling: { kind: "uniform", params: [5, 40], origin: "assumption" },
    };
    const period = { weeks: 3, backlog: true };
    const variant = withGap(structuredClone(baseline), film(1));
    const input = { baseline, variant };
    const { adjusted, variantIds } = projectHorizon(input, period);
    expect(adjusted[1].orders[0].id).toBe("future");
    expect(variantIds.get("W2-future")).toBe("W3-future");
    const simulate = prepareTrialSet(input, period, [undefined]);
    const [first] = simulate(fixed, 42);
    const [second] = simulate(fixed, 43);
    expect(first.a.staffHours).not.toEqual(second.a.staffHours);
    expect(first.a.staffHours).toEqual(first.b.staffHours);
    expect(second.a.staffHours).toEqual(second.b.staffHours);
  });

  it("enables nominal bookings at zero gap and leaves an early manual pin to the calendar", () => {
    const input = firstOrder();
    const pin = { batch: 1, step: "O1", assetId: "F2", at: 0 };
    input.variant.plan.orders[0].bookings = [pin];
    const { site, plan, options } = withGap(input.variant, film(0));
    const schedule = scheduleRules(site, [plan], options);
    expect(schedule.targets).toContainEqual(
      expect.objectContaining({ step: "U1", source: "plant" }),
    );
    expect(schedule.targets).toContainEqual(
      expect.objectContaining({ ...pin, source: "manual" }),
    );
    expect(schedule.conflicts[0]).toMatch(/Manual start conflicts/);
    const { a, b } = runTrial(input, week, fixed, 1, film(0));
    expect(a).not.toBe(b);
    expect(b.area).toBe(6000);
    expect(input.variant.plan.rules).toBeUndefined();
    // At this gap, the earliest film start itself is outside the permitted
    // booking horizon. Invalid bookings invalidate the whole comparison.
    expect(() =>
      runTrialSet(input, week, fixed, 1, [film(0), film(8735)]),
    ).toThrow(/Variant · 8735 h .*operation times/);
  });

  it("never equates a missing denominator or pending quality check with zero", () => {
    const input = firstOrder();
    input.baseline.plan.orders[0].due = WEEK * 2;
    const { a, b } = runTrial(input, week, fixed, 1, film(168));
    expect(a.dueRate).toBeUndefined();
    expect(b.dueRate).toBeUndefined();
    expect(b.releaseHours).toBeUndefined();
    expect(b.otif).toBe(0);
  });

  it("retains product overrides, calendar weeks, cadence and manual bookings when one elapsed gap changes", () => {
    const { variant } = firstOrder();
    const pin = { batch: 1, step: "O1", assetId: "F2", at: 2 * WEEK };
    variant.plan.orders[0].bookings = [pin];
    variant.plan.rules = {
      ...currentPlanning,
      overrides: { "h1-a-c": { film: { unit: "hours", value: 3 } } },
    };
    const next = withGap(variant, film(72));
    expect(next.plan.rules).toEqual({
      ...variant.plan.rules,
      film: { unit: "hours", value: 72 },
    });
    expect(variant.plan.rules.film).toEqual({ unit: "weeks", value: 1 });
    const { targets } = scheduleRules(next.site, [next.plan], next.options);
    expect(targets).toContainEqual(
      expect.objectContaining({ ...pin, source: "manual" }),
    );
    expect(targets).toContainEqual(
      expect.objectContaining({ step: "U1", source: "product" }),
    );
  });

  it("counts simultaneous reservations and opening stock across freezers, never independent peaks or unrelated storage", () => {
    const { baseline } = firstOrder();
    const { site, plan, options } = baseline;
    const run = simulateWeek(site, plan, options);
    const asset = site.assets.find((a) => a.kind === "freezer")!;
    const store = (
      assetId: string,
      start: number,
      end: number,
      units: number,
    ): WeekEvent => ({
      kind: "storage",
      lotId: "lot",
      label: "slots",
      assetId,
      start,
      end,
      units,
    });
    site.assets = site.assets.filter((a) => a.kind !== "freezer");
    expect(freezerPeak(baseline, run)).toBeUndefined();
    site.assets.push({ ...asset, id: "A" }, { ...asset, id: "B" });
    run.opening = { A: 4, B: 2, dispatch: 10 };
    run.peak = { A: 14, B: 12 };
    run.events = [
      store("A", 0, 10, 10),
      store("B", 10, 20, 10),
      store("A", 15, 17, 3),
      store("dispatch", 0, 100, 800),
    ];
    expect(freezerPeak(baseline, run)).toBe(19);
  });

  it("stops a series on an invalid study or trial setting", () => {
    const input = firstOrder();
    expect(() => runTrial(input, week, ranges, 0)).toThrow(/seed/i);
    expect(() => runTrial(input, week, ranges, 1, film(0.1))).toThrow(
      /whole hours/,
    );
    expect(() => runTrial(input, week, ranges, 1, film(52 * 168))).toThrow(
      /whole hours/,
    );
    input.variant.options.freezerOpening = 100;
    input.variant.options.freezerSlots = 1;
    expect(() => runTrial(input, week, fixed, 1)).toThrow(
      /Variant · .*Opening stock/,
    );
    input.baseline.plan.orders = [];
    expect(() => runTrial(input, week, fixed, 1)).toThrow(/baseline order/);
  });
});
