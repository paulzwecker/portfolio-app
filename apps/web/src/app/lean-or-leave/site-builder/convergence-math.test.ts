import { describe, expect, it } from "vitest";
import {
  probabilityBand,
  projectTrials,
  runningMoments,
} from "./convergence-math";

describe("Anytime hit-rate confidence bands", () => {
  it("keeps an unknown rate open, including when every reading agrees", () => {
    expect(probabilityBand(0, 0)).toEqual({ low: 0, high: 100 });
    expect(probabilityBand(0, 1).high).toBeCloseTo(97.5, 10);
    expect(probabilityBand(1, 1).low).toBeCloseTo(2.5, 10);
    expect(probabilityBand(0, 30).low).toBe(0);
    expect(probabilityBand(30, 30).high).toBe(100);
    expect(probabilityBand(30, 30).low).toBeCloseTo(83.88175316, 7);
    expect(probabilityBand(0, 100000).high).toBeCloseTo(0.00932412648, 9);
  });

  // Independent reference values from scipy.special.betaln and scipy.optimize.brentq.
  it("covers both tails of the mixture, allowing for simultaneous comparisons", () => {
    const single = probabilityBand(22, 30);
    const four = probabilityBand(22, 30, 4);
    expect(single.low).toBeCloseTo(45.05950707, 7);
    expect(single.high).toBeCloseTo(92.36839443, 7);
    expect(four.low).toBeCloseTo(41.30218462, 7);
    expect(four.high).toBeCloseTo(93.85900228, 7);
    const rare = probabilityBand(1, 100000, 504);
    expect(rare.low).toBeCloseTo(8.8497865e-11, 13);
    expect(rare.high).toBeCloseTo(0.01919318472, 9);
    const balanced = probabilityBand(50000, 100000, 36);
    expect(balanced.low).toBeCloseTo(49.2075377, 7);
    expect(balanced.high).toBeCloseTo(50.7924623, 7);
  });

  it("controls the probability of ever excluding the true rate over repeated looks", () => {
    // Enumerate the surviving mass of all Bernoulli paths. Remove a path at
    // its first miss, including paths that would recover on a later look.
    for (const p of [0.01, 0.3, 0.5, 0.9]) {
      let mass = [1];
      for (let n = 1; n <= 80; n++) {
        mass = Array.from({ length: n + 1 }, (_, h) => {
          const { low, high } = probabilityBand(h, n);
          if (100 * p < low || 100 * p > high) return 0;
          return (mass[h] ?? 0) * (1 - p) + (mass[h - 1] ?? 0) * p;
        });
      }
      expect(
        mass.reduce((sum, value) => sum + value, 0),
      ).toBeGreaterThanOrEqual(0.95);
    }
  });
});

describe("Precision planning in percentage points", () => {
  it("projects total readings using the larger distance from the observed rate", () => {
    expect(projectTrials(1, 2, 1, 1)).toBe(42758);
    expect(projectTrials(22, 30, 4, 1)).toBe(39316);
    expect(projectTrials(8, 30, 4, 1)).toBe(39316);
    expect(projectTrials(30, 30, 4, 1)).toBe(828);
    expect(projectTrials(0, 30, 4, 0.01)).toBe(107464);
    expect(projectTrials(50000, 100000, 1, 1)).toBe(100000);
  });

  it("avoids predictions from absent data or unworkable precision", () => {
    expect(projectTrials(0, 0, 1, 5)).toBeUndefined();
    expect(projectTrials(1, 2, 1, 0)).toBeUndefined();
    expect(projectTrials(1, 2, 1, 0.00001)).toBeUndefined();
  });
});

describe("Pointwise mean estimates", () => {
  it("excludes missing values and never claims complete precision based on ties", () => {
    const stats = runningMoments();
    stats.add(NaN);
    stats.add(Infinity);
    expect(stats.summary()).toEqual({ count: 0 });
    stats.add(0);
    expect(stats.summary()).toEqual({ count: 1, mean: 0 });
    stats.add(0);
    expect(stats.summary()).toEqual({ count: 2, mean: 0, sd: 0 });
    stats.add(-3);
    expect(stats.summary().mean).toBe(-1);
    expect(stats.summary().sd).toBeCloseTo(Math.sqrt(3), 10);
  });

  it("retains small variance on top of a large value", () => {
    const stats = runningMoments();
    for (const x of [1, 2, 3]) stats.add(1e12 + x);
    expect(stats.summary()).toMatchObject({ count: 3, mean: 1e12 + 2, sd: 1 });
  });

  it("matches Student mean intervals for short and long samples", () => {
    const stats = runningMoments();
    let i = 0;
    for (const [n, expected] of [
      [2, -4.85310237],
      [12, 4.20914201],
      [30, 12.21275327],
      [100000, 49821.5775254],
    ]) {
      while (i < n) stats.add(++i);
      const { low, high } = stats.summary();
      expect(low).toBeCloseTo(expected, 4);
      expect(high).toBeCloseTo(n + 1 - expected, 4);
    }
  });
});
