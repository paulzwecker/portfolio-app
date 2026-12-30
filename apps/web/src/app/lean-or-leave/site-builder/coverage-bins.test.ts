import { describe, expect, it } from "vitest";
import {
  coverageBins,
  integerBins,
  rangeBins,
  type CoverageBins,
} from "./coverage-bins";
import {
  distributionLimit,
  drawDistribution,
  type Distribution,
} from "./distribution";
import { sampleDraw, defaultMonteCarloInputs } from "./monte-carlo-inputs";

const input = (
  kind: Distribution["kind"],
  ...params: number[]
): Distribution => ({ kind, params, origin: "assumption" });

function checkDraws(bins: CoverageBins, draws: number[]) {
  const { expected, bin } = bins;
  expect(expected.length).toBeLessThanOrEqual(10);
  expect(expected.reduce((s, p) => s + p, 0)).toBeCloseTo(1, 12);
  const hits = expected.map(() => 0);
  for (const x of draws) hits[bin(x)]++;
  expect(hits.reduce((s, n) => s + n, 0)).toBe(draws.length);
  for (const [i, p] of expected.entries()) {
    expect(p).toBeGreaterThan(0);
    expect(hits[i]).toBeGreaterThan(0);
    expect(Math.abs(hits[i] / draws.length - p)).toBeLessThan(0.015);
  }
}

describe("Monte Carlo input coverage", () => {
  it("uses probability deciles, including skew, asymmetric and one-sided inputs", () => {
    for (const d of [
      input("triangular", 1, 2, 100),
      input("triangular", 3, 3, 7),
      input("uniform", 3, 10),
      input("normal", 100, 5),
      input("skew", 100, 5, 0),
      input("skew", 100, 5, 6),
      input("skew", 100, 5, -10),
      input("lognormal", 10, 70),
      input("weibull", 0.6, 100),
      input("exponential", 15),
    ]) {
      const bins = coverageBins(d)!;
      expect(bins.expected).toEqual(Array(10).fill(0.1));
      checkDraws(
        bins,
        Array.from({ length: 12000 }, (_, i) =>
          drawDistribution(d, i + 1, "event"),
        ),
      );
    }
  });

  it("does not split clamped values or demand inaccessible tails", () => {
    for (const d of [
      input("normal", 0, 15),
      input("normal", distributionLimit, 100),
      input("skew", 0, 1, -100),
      input("skew", distributionLimit, 1, 100),
      input("weibull", 0.1, distributionLimit),
      input("exponential", distributionLimit),
    ]) {
      const bins = coverageBins(d)!;
      expect(bins.expected.length).toBeLessThan(10);
      checkDraws(
        bins,
        Array.from({ length: 12000 }, (_, i) =>
          drawDistribution(d, i + 1, "clipped"),
        ),
      );
    }
    const skew = coverageBins(input("skew", 0, 1, -100))!;
    expect(skew.expected[1]).toBeCloseTo(0.5 - Math.atan(100) / Math.PI, 12);
    expect(skew.bin(0)).not.toBe(skew.bin(1));
    const tail = coverageBins(input("normal", -2, 1))!;
    expect(tail.expected[1]).toBeCloseTo(0.02275, 5);
    expect(tail.bin(0)).not.toBe(tail.bin(1));
  });

  it("counts unique observations with their empirical weights and ignores zero probability outcomes", () => {
    const empirical = coverageBins(input("empirical", 10, 2, 10, 6))!;
    expect(empirical.expected).toEqual([0.25, 0.25, 0.5]);
    expect([2, 4, 6, 10].map(empirical.bin)).toEqual([0, -1, 1, 2]);
    const choices = coverageBins(input("categorical", 0, 65, 0, 35))!;
    expect(choices.expected).toEqual([0.65, 0.35]);
    expect([0, 1, 2, 3].map(choices.bin)).toEqual([-1, 0, -1, 1]);
    const failure = coverageBins(input("bernoulli", 5, 15))!;
    expect(failure.expected).toEqual([0.95, 0.05]);
    expect([0, 1, 15].map(failure.bin)).toEqual([0, -1, 1]);
    expect(coverageBins(input("binomial", 5))!.bin(1)).toBe(1);
  });

  it("combines adjacent masses on long supports and includes count overflow at 30", () => {
    for (const d of [
      input("poisson", 1),
      input("poisson", 30),
      input(
        "empirical",
        ...Array.from({ length: 2048 }, (_, i) => Math.floor(i / 2)),
      ),
    ])
      checkDraws(
        coverageBins(d)!,
        Array.from({ length: 12000 }, (_, i) =>
          drawDistribution(d, i + 1, "count"),
        ),
      );
    const counts = coverageBins(input("poisson", 30))!;
    expect(counts.expected[counts.bin(30)]).toBeCloseTo(0.524283, 5);
    expect(counts.bin(31)).toBe(-1);
  });

  it("excludes fixed event and trial inputs", () => {
    for (const d of [
      input("poisson", 0),
      input("bernoulli", 0, 10),
      input("binomial", 100),
      input("empirical", 7, 7),
      input("categorical", 0, 100, 0),
    ])
      expect(coverageBins(d)).toBeUndefined();
    expect(rangeBins("labPercent", 0)).toBeUndefined();
  });

  it("covers integer duration ranges with inclusive, equally likely endpoints", () => {
    expect(integerBins(8, 8)).toBeUndefined();
    expect(integerBins(7, 8)!.expected).toEqual([0.5, 0.5]);
    const wide = integerBins(1, 1_000_000)!;
    expect(wide.expected).toEqual(Array(10).fill(0.1));
    expect([0, 1, 1.5, 100000, 100001, 1000000, 1000001].map(wide.bin)).toEqual(
      [-1, 0, -1, 0, 1, 9, -1],
    );
    checkDraws(
      integerBins(4, 16)!,
      Array.from({ length: 13 }, (_, i) => i + 4),
    );
  });

  it("weights each rounded trial-wide draw, including half-width endpoint intervals", () => {
    expect(rangeBins("receiptDelayHours", 1)!.expected).toEqual([0.75, 0.25]);
    expect(rangeBins("labPercent", 1)!.expected).toEqual([0.125, 0.75, 0.125]);
    const draws = Array.from({ length: 12000 }, (_, i) =>
      sampleDraw(i + 1, defaultMonteCarloInputs),
    );
    for (const key of [
      "receiptDelayHours",
      "labPercent",
      "changeoverPercent",
    ] as const) {
      checkDraws(
        rangeBins(key, defaultMonteCarloInputs[key])!,
        draws.map((d) => d[key]),
      );
    }
  });
});
