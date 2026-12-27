import { describe, it, expect } from "vitest";
import {
  defaultDistribution,
  distributionLabel,
  drawDistribution,
  kindsFor,
  noteLimit,
  observationLimit,
  validDistribution,
  type Distribution,
  type Domain,
} from "./distribution";

function dist(kind: Distribution["kind"], ...params: number[]): Distribution {
  return { kind, params, origin: "assumption" };
}
const sample = (d: Distribution) =>
  Array.from({ length: 10_000 }, (_, i) =>
    drawDistribution(d, i + 1, "sample"),
  );
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const quantile = (xs: number[], q: number) =>
  xs.slice().sort((a, b) => a - b)[Math.ceil(xs.length * q) - 1];

describe("Distribution definitions", () => {
  it("provides reusable physical defaults for every supported input, including a zero nominal", () => {
    for (const domain of Object.keys(kindsFor) as Domain[]) {
      for (const kind of kindsFor[domain]) {
        for (const nominal of [0, 0.001, 10, 1_000_000]) {
          const d = defaultDistribution(domain, nominal, kind);
          expect(validDistribution(d, domain)).toBe(true);
          expect(d.origin).toBe("assumption");
          expect(distributionLabel(d)).not.toContain("undefined");
          const x = drawDistribution(d, 42, "A");
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(1_000_000);
        }
      }
    }
    expect(defaultDistribution("time", 0).params[2]).toBeGreaterThanOrEqual(1);
  });
  it("rejects malformed, ambiguous or mismatched distributions on import", () => {
    const base = dist("normal", 15, 2);
    for (const invalid of [
      null,
      {},
      [],
      { ...base, properties: {} },
      { ...base, origin: undefined },
      { ...base, note: "x".repeat(noteLimit + 1) },
      { ...base, origin: "constructor" },
      { ...base, kind: "__proto__" },
      { ...base, params: "1,2" },
      dist("normal", 15),
      dist("normal", 15, 0),
      dist("uniform", 2, 1),
      dist("skew", 1, 2, NaN),
      dist("triangular", 3, 6, 5),
      dist("weibull", 0, 10),
      dist("exponential", 0),
      dist("categorical", 100),
      dist("categorical", 90, 8, 3),
      dist("categorical", 99, -1, 2),
      dist("lognormal", 10, 8),
      dist("poisson", 31),
      dist("binomial", 101),
      dist("bernoulli", 2, 0),
      dist("bernoulli", 3, 1.5),
      dist("empirical"),
      dist("empirical", 1, Infinity),
      dist("empirical", -1),
      dist("empirical", ...Array(observationLimit + 1).fill(2)),
    ])
      expect(validDistribution(invalid)).toBe(false);
    expect(validDistribution(base, "absence")).toBe(false);
    expect(validDistribution(dist("empirical", 10, 120), "absence")).toBe(
      false,
    );
    expect(validDistribution(dist("empirical", 0, 1.5), "count")).toBe(false);
    expect(validDistribution(dist("empirical", 0, 1), "speed")).toBe(false);
    expect(validDistribution(dist("binomial", 1), "failure")).toBe(false);
  });
  it("preserves source and optional notes without changing the paired operating draws", () => {
    const shape = dist("triangular", 5, 15, 30);
    const x = drawDistribution(shape, 99, "m1");
    for (const origin of ["assumption", "expert", "measured", "fitted"]) {
      const restored: unknown = JSON.parse(
        JSON.stringify({ ...shape, origin, note: "QA log 2026" }),
      );
      if (!validDistribution(restored, "time")) throw Error("Invalid source");
      expect(restored).toMatchObject({ origin, note: "QA log 2026" });
      expect(drawDistribution(restored, 99, "m1")).toBe(x);
      expect(drawDistribution(restored, 99, "m2")).not.toBe(x);
      expect(drawDistribution(restored, 100, "m1")).not.toBe(x);
    }
  });
});

describe("Physical draws", () => {
  it("matches an exponential clock to Weibull shape one and respects named outcome weights", () => {
    const times = sample(dist("exponential", 60));
    expect(times).toEqual(sample(dist("weibull", 1, 60)));
    expect(Math.abs(mean(times) - 60)).toBeLessThan(2);
    const results = sample(dist("categorical", 90, 0, 10));
    expect(new Set(results)).toEqual(new Set([0, 2]));
    expect(Math.abs(mean(results) - 0.2)).toBeLessThan(0.02);
  });
  it("respects the triangular mode at either boundary and the uniform range", () => {
    const low = sample(dist("triangular", 0, 0, 9)),
      high = sample(dist("triangular", 0, 9, 9));
    const flat = sample(dist("uniform", 0, 9));
    expect(Math.abs(mean(low) - 3)).toBeLessThan(0.1);
    expect(Math.abs(mean(high) - 6)).toBeLessThan(0.1);
    expect(Math.abs(mean(flat) - 4.5)).toBeLessThan(0.1);
    expect(low.every((v, i) => v <= flat[i] && flat[i] <= high[i])).toBe(true);
  });
  it("centers skew 0 on the same normal draws and reflects positive and negative tails", () => {
    const normal = sample(dist("normal", 100, 10));
    expect(sample(dist("skew", 100, 10, 0))).toEqual(normal);
    expect(Math.abs(mean(normal) - 100)).toBeLessThan(0.3);
    expect(sample(dist("normal", 0, 10)).every((n) => n >= 0)).toBe(true);
    const left = sample(dist("skew", 100, 10, -8)),
      right = sample(dist("skew", 100, 10, 8));
    expect(mean(left)).toBeLessThan(93);
    expect(mean(right)).toBeGreaterThan(107);
    expect(mean(left)).toBeLessThan(quantile(left, 0.5));
    expect(mean(right)).toBeGreaterThan(quantile(right, 0.5));
  });
  it("matches the lognormal median and P90, the Weibull scale and repeated empirical weights", () => {
    const tail = sample(dist("lognormal", 30, 60));
    expect(Math.abs(quantile(tail, 0.5) - 30)).toBeLessThan(1);
    expect(Math.abs(quantile(tail, 0.9) - 60)).toBeLessThan(2);
    const interval = sample(dist("weibull", 2, 50));
    expect(Math.abs(quantile(interval, 1 - Math.exp(-1)) - 50)).toBeLessThan(1);
    const evidence = sample(dist("empirical", 1, 1, 1, 5));
    expect(new Set(evidence)).toEqual(new Set([1, 5]));
    expect(Math.abs(mean(evidence) - 2)).toBeLessThan(0.1);
  });
  it("samples physical counts, individual absences and a failure's extra delay", () => {
    const counts = sample(dist("poisson", 3));
    expect(counts.every((n) => n >= 0 && Number.isInteger(n))).toBe(true);
    expect(Math.abs(mean(counts) - 3)).toBeLessThan(0.08);
    const misses = sample(dist("binomial", 15));
    expect(Math.abs(mean(misses) - 0.15)).toBeLessThan(0.02);
    expect(sample(dist("bernoulli", 15, 60))).toEqual(
      misses.map((n) => n * 60),
    );
    expect(drawDistribution(dist("binomial", 100), 42, "A")).toBe(1);
    expect(drawDistribution(dist("bernoulli", 0, 30), 42, "A")).toBe(0);
    expect(drawDistribution(dist("poisson", 0), 42, "A")).toBe(0);
  });
});
