import { describe, expect, it } from "vitest";
import type { TrialMetrics, TrialPair } from "./monte-carlo-engine";
import {
  chanceCurve,
  hitTarget,
  parseTarget,
  summarizeTrials,
  startingTarget,
  targetScale,
} from "./monte-carlo-stats";

const empty: TrialMetrics = {
  area: 0,
  sale: 0,
  otif: undefined,
  dueRate: undefined,
  dueOrders: 0,
  orders: 0,
  loss: 0,
  setupHours: 0,
  releaseHours: undefined,
  freezerPeak: undefined,
  blocked: 0,
  open: 0,
  staffHours: 0,
  staffWaitMinutes: 0,
};
function pair(a: Partial<TrialMetrics>, b: Partial<TrialMetrics>): TrialPair {
  return {
    a: { ...empty, ...a },
    b: { ...empty, ...b },
    seed: 1,
    draw: { labPercent: 0, changeoverPercent: 0, receiptDelayHours: 0 },
  };
}

describe("Monte Carlo outcomes", () => {
  it("initialises thresholds on the baseline median and includes fractional boundary values", () => {
    const data = [
      pair({ otif: 35.987, staffHours: 9.991 }, { otif: 80, staffHours: 200 }),
    ];
    expect(startingTarget(data, "otif")).toBe("35.98");
    expect(startingTarget(data, "staffHours")).toBe("10");
    expect(startingTarget(data, "dueRate")).toBe("");
  });
  it("calculates change per seed before ranking instead of comparing percentiles", () => {
    const rows = [
      pair({ otif: 80 }, { otif: 20 }),
      pair({ otif: 10 }, { otif: 80 }),
      pair({ otif: 30 }, { otif: 50 }),
    ];
    const result = summarizeTrials(rows, "otif", 50);
    expect(result.a).toMatchObject({
      p10: 10,
      p50: 30,
      p90: 80,
      hits: 1,
      mean: 40,
    });
    expect(result.b).toMatchObject({
      p10: 20,
      p50: 50,
      p90: 80,
      hits: 2,
      mean: 50,
    });
    expect(result.delta).toMatchObject({
      p10: -60,
      p50: 20,
      p90: 70,
      mean: 10,
    });
    expect(result).toMatchObject({ wins: 2, ties: 0, losses: 1 });
    expect(rows.map((r) => r.a.otif)).toEqual([80, 10, 30]);
  });
  it("handles high and low targets inclusively with repeated outcomes and zero", () => {
    const rows = [
      pair({ loss: 2 }, { loss: 0 }),
      pair({ loss: 0 }, { loss: 0 }),
      pair({ loss: 1 }, { loss: 2 }),
    ];
    const s = summarizeTrials(rows, "loss", 0);
    expect(s.a.hits).toBe(1);
    expect(s.b.hits).toBe(2);
    expect(s.delta.values).toEqual([-2, 0, 1]);
    expect(s).toMatchObject({ wins: 1, ties: 1, losses: 1 });
    expect(hitTarget("otif", 90, 90)).toBe(true);
    expect(hitTarget("loss", 2, 1)).toBe(false);
  });
  it("shows each side's own denominator and computes changes only for complete pairs", () => {
    const s = summarizeTrials(
      [
        pair({}, { releaseHours: 3 }),
        pair({ releaseHours: 1 }, {}),
        pair({ releaseHours: 5 }, { releaseHours: 2 }),
        pair({ releaseHours: Infinity }, { releaseHours: NaN }),
      ],
      "releaseHours",
      2,
    );
    expect(s.a).toMatchObject({ count: 2, hits: 1 });
    expect(s.b).toMatchObject({ count: 2, hits: 1 });
    expect(s.delta).toMatchObject({ count: 1, p50: -3 });
    expect(s).toMatchObject({ wins: 1, ties: 0, losses: 0 });
  });
  it("returns no mean or percentiles when no orders are due", () => {
    const s = summarizeTrials([pair({}, {})], "dueRate", 0);
    expect(s.a).toMatchObject({
      count: 0,
      p10: undefined,
      p50: undefined,
      p90: undefined,
      mean: undefined,
    });
    expect(s.b.hits).toBe(0);
    expect(s.delta.count).toBe(0);
  });
  it("uses the nearest rank for discrete outcomes and even samples", () => {
    const rows = Array.from({ length: 20 }, (_, i) =>
      pair({}, { loss: 20 - i }),
    );
    expect(summarizeTrials(rows, "loss").b).toMatchObject({
      p10: 2,
      p50: 10,
      p90: 18,
      mean: 10.5,
    });
  });
});

describe("Interactive target", () => {
  it("allows decimal commas and refuses out-of-range or malformed values", () => {
    expect(parseTarget("otif", " 89,5 ")).toBe(89.5);
    expect(parseTarget("dueRate", "100")).toBe(100);
    expect(parseTarget("area", ".75")).toBe(0.75);
    expect(parseTarget("area", "120000")).toBe(120000);
    for (const text of [
      "",
      " ",
      "-1",
      "1,0.2",
      "1e3",
      "90%",
      "Infinity",
      "100.01",
      "..",
      "0x40",
    ]) {
      expect(parseTarget("otif", text)).toBeUndefined();
    }
  });
  it("preserves the full percent axis and gives constant outcomes a nonzero span", () => {
    const s = summarizeTrials([pair({}, {})], "area", 0);
    expect(targetScale("otif", s)).toEqual({ min: 0, max: 100, step: 1 });
    expect(targetScale("area", s)).toEqual({ min: 0, max: 1, step: 0.01 });
    expect(targetScale("loss", s)).toEqual({ min: 0, max: 1, step: 1 });
    const large = summarizeTrials(
      [pair({ area: 2000 }, { area: 12000 })],
      "area",
    );
    expect(targetScale("area", large)).toEqual({
      min: 1000,
      max: 13000,
      step: 100,
    });
  });
  it("plots one empirical step per distinct value for both directions", () => {
    expect(chanceCurve([], false, 0, 100)).toBe("");
    expect(chanceCurve([20, 20, 50, 80], false, 0, 100)).toBe(
      "M0 0 H20 V50 H50 V75 H80 V100 H100",
    );
    expect(chanceCurve([20, 20, 50, 80], true, 0, 100)).toBe(
      "M0 100 H20 V50 H50 V25 H80 V0 H100",
    );
    expect(chanceCurve([12, 12], true, 11, 13)).toBe("M0 100 H50 V0 H100");
  });
});
