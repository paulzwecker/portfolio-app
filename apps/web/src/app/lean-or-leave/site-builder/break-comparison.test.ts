import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { compareBreaks, coverageConflict } from "./break-comparison";
import { compareHorizon, projectHorizon } from "./horizon";
import { breakModes, defaultShiftPolicy, type BreakMode } from "./shift-policy";
import { simulatePeriod } from "./week-engine";
import { week, year } from "./study-results";

function experiment() {
  const baseline = baselineV7Study();
  baseline.plan.orders = baseline.plan.orders.slice(0, 2);
  baseline.plan.commitments = [];
  const variant = structuredClone(baseline);
  variant.site.shiftPolicy = { ...defaultShiftPolicy(), seed: 35 };
  variant.plan.orders.pop();
  variant.plan.orders[0].bookings = [
    { batch: 1, step: "mix", assetId: "M2", at: 180 },
  ];
  variant.options.breakMode = "staggered";
  variant.options.outageAsset = "M2";
  variant.options.outageStart = 360;
  variant.options.outageMinutes = 90;
  return { baseline, variant };
}

describe("Break comparison", () => {
  it("uses the same pinned demand, variant bookings, stops and roster, and reuses the active run", () => {
    const input = experiment();
    const snapshot = JSON.stringify(input);
    const current = compareHorizon(input, week).b;
    const runs: BreakMode[] = [];
    const results = compareBreaks({ input, period: week, current }, (mode) =>
      runs.push(mode),
    );
    expect(runs).toEqual(["fixed", "random", "adaptive"]);
    expect(results.map((r) => r.mode)).toEqual(breakModes);
    expect(results[1].metrics).toBe(current);
    const plans = projectHorizon(input, week).adjusted;
    expect(plans[0].orders).toHaveLength(2);
    expect(plans[0].orders[0].bookings).toEqual(
      input.variant.plan.orders[0].bookings,
    );
    const { site, options } = input.variant;
    for (const { mode, metrics } of results) {
      expect(metrics.issues).toEqual([]);
      expect(metrics.orders).toBe(2);
      expect(metrics.shifts?.mode).toBe(mode);
      expect(metrics.shifts?.required).toBeGreaterThan(0);
      expect(metrics.shifts?.taken).toBe(metrics.shifts?.required);
      const run = simulatePeriod(site, plans, { ...options, breakMode: mode });
      expect(metrics.staffWaitMinutes).toBe(
        run.events
          .filter((e) => e.kind === "staff")
          .reduce((n, e) => n + e.end - e.start, 0),
      );
      expect(metrics.area).toBe(run.area);
      expect(metrics.otif).toBe((100 * run.onTime) / 2);
      expect(metrics.setupHours).toBe(run.setup / 60);
      expect(run.shifts).toMatchObject(metrics.shifts!);
      expect(metrics.shifts).not.toHaveProperty("events");
    }
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it("keeps the selected period for one week, repeated plans and the year", () => {
    const input = experiment();
    for (const period of [
      week,
      { weeks: 4, backlog: false, repeat: true },
      year,
    ]) {
      const { plans, adjusted } = projectHorizon(input, period);
      expect(adjusted).toHaveLength(period.weeks);
      const demand = (series: typeof plans) =>
        series.map((p) =>
          p.orders.map((o) => [o.id, o.routeId, o.release, o.due, o.batches]),
        );
      expect(demand(adjusted)).toEqual(demand(plans));
    }
  });

  it("keeps missed breaks or infeasible coverage out of positive gain indicators", () => {
    const input = experiment();
    const report = compareHorizon(input, week).b;
    const shifts = { ...report.shifts!, taken: 12, required: 12, conflicts: 0 };
    expect(coverageConflict({ ...report, shifts })).toBe(false);
    expect(
      coverageConflict({ ...report, shifts: { ...shifts, taken: 11 } }),
    ).toBe(true);
    expect(
      coverageConflict({ ...report, shifts: { ...shifts, conflicts: 1 } }),
    ).toBe(true);
  });
});
