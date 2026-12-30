import { describe, it, expect } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { fleetSettings } from "./resource-capacity";
import { exampleResources } from "./resource-example";
import { simulateWeek } from "./week-engine";
import {
  applySetting,
  runTrialSet,
  replayPair,
  prepareResample,
} from "./monte-carlo-engine";
import {
  defaultMonteCarloInputs as ranges,
  sampleDraw,
} from "./monte-carlo-inputs";
import { playbackIndex } from "./trial-playback-index";
import { staffKey } from "./distribution-keys";
import { WEEK } from "./week-model";

const oneWeek = { weeks: 1, backlog: false };
function input() {
  const baseline = baselineV7Study();
  baseline.plan.orders = baseline.plan.orders.slice(0, 1);
  baseline.plan.commitments = [];
  return { baseline, variant: structuredClone(baseline) };
}
describe("Verified Monte Carlo replay", () => {
  it("adds a vehicle without adding a driver, matching manual planning through replay", () => {
    const baseline = baselineV7Study();
    baseline.options.dynamicLogistics = true;
    const variant = structuredClone(baseline);
    const input = { baseline, variant };
    const manual = fleetSettings(baseline.options, 3);
    const planned = simulateWeek(baseline.site, baseline.plan, manual);
    const fixed = {
      receiptDelayHours: 0,
      labPercent: 0,
      changeoverPercent: 0,
      processDraws: false,
    };
    const setting = { key: "vehicles" as const, value: 3 };
    const [pair] = runTrialSet(input, oneWeek, fixed, 1, [setting]);
    expect(planned.area).toBe(19_000);
    expect(pair.b.area).toBe(planned.area);
    const { b } = replayPair(input, oneWeek, setting, {}, fixed, pair);
    expect(b.study.options).toMatchObject({ vehicles: 3, drivers: 2 });
    expect(b.run.events).toEqual(planned.events);
    expect(variant).toEqual(baseline);
    expect(baseline.options.drivers).toBeUndefined();
  });
  it("resolves current inventory before varying only the chosen capacity", () => {
    const { baseline } = input();
    baseline.site = { ...baseline.site, ...exampleResources() };
    baseline.options = {
      ...baseline.options,
      dynamicLogistics: true,
      plantFleet: true,
      plantStations: true,
      drivers: 1,
    };
    baseline.site.vehicles![2].status = "available";
    const original = structuredClone(baseline);
    const fleet = { key: "vehicles" as const, value: 4 };
    const lab = { key: "labSlots" as const, value: 3 };
    const variant = applySetting(baseline, fleet);
    expect(variant.options).toMatchObject({
      vehicles: 4,
      vehicleSlots: 1,
      drivers: 1,
      labSlots: 2,
      plantStations: true,
    });
    expect(variant.options).not.toHaveProperty("plantFleet");
    const stations = applySetting(baseline, lab);
    expect(stations.options).toMatchObject({
      vehicles: 3,
      vehicleSlots: 1,
      drivers: 1,
      labSlots: 3,
      plantFleet: true,
    });
    expect(stations.options).not.toHaveProperty("plantStations");

    const study = { baseline, variant: baseline };
    const setting = { ...lab, and: [fleet] };
    const [pair] = runTrialSet(study, oneWeek, ranges, 42, [setting]);
    const { a, b } = replayPair(study, oneWeek, setting, {}, ranges, pair);
    expect(a.study.options).toMatchObject({
      vehicles: 3,
      vehicleSlots: 1,
      drivers: 1,
      labSlots: 2,
    });
    expect(b.study.options).toMatchObject({
      vehicles: 4,
      vehicleSlots: 1,
      drivers: 1,
      labSlots: 3,
    });
    expect(b.study.options).not.toHaveProperty("plantFleet");
    expect(b.study.options).not.toHaveProperty("plantStations");
    expect(baseline).toEqual(original);
  });
  it("recreates one decision combination without changing the saved plan or other pairs", () => {
    const study = input();
    const archived = structuredClone(study);
    const setting = {
      key: "vehicles" as const,
      value: 2,
      and: [{ key: "crewBonus" as const, value: 1 }],
    };
    const period = { weeks: 2, backlog: false, repeat: true };
    const result = runTrialSet(study, period, ranges, 42, [undefined, setting]);
    const before = structuredClone(result);
    const replay = () =>
      replayPair(study, period, setting, {}, ranges, result[1]);
    const { a, b } = structuredClone(replay());
    expect(a.metrics).toEqual(result[1].a);
    expect(b.metrics).toEqual(result[1].b);
    expect(b.study.options).toMatchObject({ vehicles: 2, crewBonus: 1 });
    expect(b.plans).toHaveLength(2);
    expect(b.run.events.length).toBeGreaterThan(0);
    expect(replay().b.run.events).toEqual(b.run.events);
    expect(result).toEqual(before);
    expect(study).toEqual(archived);
  });
  it("fails closed on any inconsistent metric or sampled value and shares identical plans", () => {
    const study = input();
    const [pair] = runTrialSet(study, oneWeek, ranges, 1, [undefined]);
    const open = (p: typeof pair) =>
      replayPair(study, oneWeek, undefined, {}, ranges, p);
    const { a, b } = structuredClone(open(pair));
    expect(a).toBe(b);
    expect(() =>
      open({
        ...pair,
        b: { ...pair.b, staffWaitMinutes: pair.b.staffWaitMinutes + 1 },
      }),
    ).toThrow(/does not match/);
    expect(() =>
      open({ ...pair, a: { ...pair.a, releaseHours: undefined } }),
    ).toThrow(/does not match/);
    expect(() =>
      open({ ...pair, draw: { ...pair.draw, labPercent: 37 } }),
    ).toThrow(/does not match/);
  });
  it("links a rescheduled order to the same demand even with event inputs only in the variant", () => {
    const study = input();
    study.baseline.plan.commitments = [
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
    const setting = { key: "film" as const, hours: 240 };
    const choices = {
      [staffKey("Früh")]: {
        kind: "binomial" as const,
        params: [3],
        origin: "assumption" as const,
      },
    };
    const inputs = {
      receiptDelayHours: 0,
      labPercent: 0,
      changeoverPercent: 0,
      processDraws: true,
    };
    const [pair] = runTrialSet(study, period, inputs, 42, [setting], choices);
    const { a, b } = replayPair(study, period, setting, choices, inputs, pair);
    expect(a.usesOrderIds).toBe(false);
    expect(b.usesOrderIds).toBe(true);
    expect(b.plans[0].orders).toHaveLength(2);
    const left = playbackIndex(a),
      right = playbackIndex(b);
    expect([...left.byKey.keys()].sort()).toEqual(
      [...right.byKey.keys()].sort(),
    );
    expect(left.byId.size).toBe(a.run.lots.length);
    expect(right.byId.size).toBe(b.run.lots.length);
  });
  it("changes just one run-wide range and leaves the original calendar reproducible", () => {
    const study = input();
    const resample = prepareResample(study, oneWeek, undefined, {});
    const [original] = runTrialSet(study, oneWeek, ranges, 42, [undefined]);
    const changed = { source: "labPercent" as const, seed: 12345 };
    const draw = sampleDraw(42, ranges, changed);
    expect(draw).toEqual({
      ...original.draw,
      labPercent: sampleDraw(changed.seed, ranges).labPercent,
    });
    expect(draw.labPercent).not.toBe(original.draw.labPercent);
    resample(ranges, 42, changed);
    expect(resample(ranges, 42, { ...changed, seed: 42 })).toEqual(original.b);
  });
});
