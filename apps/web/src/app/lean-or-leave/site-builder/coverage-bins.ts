import { distributionLimit, type Distribution } from "./distribution";

export type CoverageBins = {
  expected: number[];
  bin: (value: number) => number;
};

// Keep indivisible outcomes intact. For long supports, group neighbouring
// values by the decile of their probability midpoint. This avoids requiring
// a separate hit for e.g. every integer in the tail of a Poisson draw.
function discrete(
  weights: number[],
  value = (i: number) => i,
): CoverageBins | undefined {
  const count = weights.filter((p) => p > 0).length;
  if (count < 2) return;
  const bins = new Map<number, number>();
  const expected: number[] = [];
  let cumulative = 0,
    previous = -1;
  for (const [i, p] of weights.entries()) {
    if (p <= 0) continue;
    const group =
      count <= 10 ? i : Math.min(9, Math.floor(10 * (cumulative + p / 2)));
    if (group !== previous) expected.push(0);
    expected[expected.length - 1] += p;
    bins.set(value(i), expected.length - 1);
    previous = group;
    cumulative += p;
  }
  return { expected, bin: (x) => bins.get(x) ?? -1 };
}

// The Box–Muller pair has uniform angle. Folding the second coordinate
// positive and projecting onto (1, shape) gives R cos(angle − atan(shape))
// for angle in [0, π]. Integrate the Rayleigh survival probability over
// angles with positive projection. Only needed to prepare skew cut points.
function positiveTail(shape: number) {
  const start = -Math.atan(shape);
  const step = (Math.PI / 2 - start) / 512;
  const factors = Array.from(
    { length: 512 },
    (_, i) => -0.5 / Math.cos(start + step * (i + 0.5)) ** 2,
  );
  return (z: number) => {
    let mass = 0;
    for (const k of factors) mass += Math.exp(k * z * z);
    return (mass * step) / Math.PI;
  };
}

const normalDeciles = [
  -1.2815515655446004, -0.8416212335729143, -0.5244005127080409,
  -0.2533471031357997, 0, 0.2533471031357997, 0.5244005127080409,
  0.8416212335729143, 1.2815515655446004,
];

function normalBins(
  location: number,
  scale: number,
  shape = 0,
): CoverageBins | undefined {
  if (!shape && location >= 0 && location <= distributionLimit)
    return deciles((_, i) => location + scale * normalDeciles[i]);
  const right = positiveTail(shape),
    left = positiveTail(-shape);
  const cdf = (z: number) => (z < 0 ? left(-z) : 1 - right(z));
  // Very strong skew at either clamp can put all nine deciles on the
  // same endpoint. Still track the small but attainable opposite tail.
  const atZero = cdf(-location / scale);
  const belowLimit = cdf((distributionLimit - location) / scale);
  if (atZero === 1 || belowLimit === 0) return;
  if (atZero >= 0.9 || belowLimit <= 0.1) {
    const lower = atZero >= 0.9;
    const p = lower ? atZero : belowLimit;
    return {
      expected: [p, 1 - p],
      bin: (x) =>
        x >= 0 && x <= distributionLimit
          ? Number(lower ? x > 0 : x === distributionLimit)
          : -1,
    };
  }
  return deciles((p) => {
    // All deciles lie inside the Rayleigh radius's 90th percentile (< 3).
    let low = -3,
      high = 3;
    for (let i = 0; i < 32; i++) {
      const z = (low + high) / 2;
      if (cdf(z) < p) low = z;
      else high = z;
    }
    return location + scale * high;
  });
}

// A cut through a point mass at a clamp would split identical draws.
// Merge such deciles and retain the actual probability of each stratum.
function deciles(
  quantile: (p: number, index: number) => number,
  min = 0,
  max = distributionLimit,
): CoverageBins | undefined {
  const cuts: number[] = [];
  const expected: number[] = [];
  let previous = 0;
  for (let i = 1; i < 10; i++) {
    const cut = quantile(i / 10, i - 1);
    if (cut < min || cut >= max || cut <= cuts[cuts.length - 1]) continue;
    cuts.push(cut);
    expected.push((i - previous) / 10);
    previous = i;
  }
  if (!cuts.length) return;
  expected.push((10 - previous) / 10);
  return {
    expected,
    bin: (x) => {
      if (!(x >= min && x <= max)) return -1;
      let i = 0;
      while (i < cuts.length && x > cuts[i]) i++;
      return i;
    },
  };
}

// Classify the raw draw before conversion to minutes, staffing or speed.
// A fixed source has no uncertainty to cover.
export function coverageBins({
  kind,
  params,
}: Distribution): CoverageBins | undefined {
  const [a, b, c] = params;
  switch (kind) {
    case "categorical":
      return discrete(params.map((p) => p / 100));
    case "bernoulli":
    case "binomial":
      return discrete(
        [1 - a / 100, a / 100],
        (i) => i * (kind === "binomial" ? 1 : b),
      );
    case "empirical": {
      const counts = new Map<number, number>();
      for (const x of params) counts.set(x, (counts.get(x) ?? 0) + 1);
      const values = [...counts.keys()].sort((x, y) => x - y);
      return discrete(
        values.map((x) => counts.get(x)! / params.length),
        (i) => values[i],
      );
    }
    case "poisson": {
      let mass = Math.exp(-a),
        total = mass;
      const weights = [mass];
      for (let k = 1; k < 30; k++) {
        mass *= a / k;
        weights.push(mass);
        total += mass;
      }
      weights.push(1 - total); // drawDistribution caps the count at 30.
      return discrete(weights);
    }
    case "triangular":
      return deciles(
        (p) =>
          p < (b - a) / (c - a)
            ? a + Math.sqrt(p * (c - a) * (b - a))
            : c - Math.sqrt((1 - p) * (c - a) * (c - b)),
        a,
        c,
      );
    case "uniform":
      return deciles((p) => a + p * (b - a), a, b);
    case "exponential":
      return deciles((p) => -a * Math.log1p(-p));
    case "weibull":
      return deciles((p) => b * (-Math.log1p(-p)) ** (1 / a));
    case "lognormal": {
      const sigma = (Math.log(b) - Math.log(a)) / normalDeciles[8];
      return deciles((_, i) =>
        Math.exp(Math.log(a) + sigma * normalDeciles[i]),
      );
    }
    case "skew":
      return normalBins(a, b, c);
    case "normal":
      return normalBins(a, b);
  }
}

// sampledDuration selects a whole minute uniformly, both endpoints included.
// Count integer values in each stratum without constructing a large table.
export function integerBins(
  min: number,
  max: number,
): CoverageBins | undefined {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max <= min) return;
  const count = max - min + 1;
  const groups = Math.min(count, 10);
  const start = (i: number) => Math.ceil((i * count) / groups);
  return {
    expected: Array.from(
      { length: groups },
      (_, i) => (start(i + 1) - start(i)) / count,
    ),
    bin: (x) =>
      Number.isInteger(x) && x >= min && x <= max
        ? Math.floor(((x - min) * groups) / count)
        : -1,
  };
}

// sampleDraw rounds a triangular variate. Integrating between half-integers
// retains the endpoint mass, including the 75:25 split for a one-hour delay.
export function rangeBins(
  key: "receiptDelayHours" | "labPercent" | "changeoverPercent",
  range: number,
): CoverageBins | undefined {
  if (!Number.isInteger(range) || range <= 0) return;
  const oneSided = key === "receiptDelayHours";
  const min = oneSided ? 0 : -range;
  const cdf = (x: number) => {
    if (x >= range) return 1;
    if (x < 0) return (1 + x / range) ** 2 / 2;
    return 1 - (1 - x / range) ** 2 / (oneSided ? 1 : 2);
  };
  let previous = 0;
  const weights = Array.from({ length: range - min + 1 }, (_, i) => {
    const next = cdf(min + i + 0.5);
    const mass = next - previous;
    previous = next;
    return mass;
  });
  return discrete(weights, (i) => min + i);
}
