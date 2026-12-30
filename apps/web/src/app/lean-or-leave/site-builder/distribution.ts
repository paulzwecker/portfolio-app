import { percentile, resultIndex } from "./process-results";
import type { ProcessBlock } from "./process-v7";

export type Domain =
  "time" | "interval" | "speed" | "count" | "absence" | "failure" | "outcome";

export const originLabels = {
  assumption: "Assumption",
  expert: "Expert estimate",
  measured: "Measured",
  fitted: "Fitted",
};

export const kindLabels = {
  triangular: "Triangular",
  normal: "Normal",
  skew: "Skew normal",
  lognormal: "Lognormal",
  uniform: "Uniform",
  weibull: "Weibull",
  exponential: "Exponential",
  categorical: "Categorical",
  empirical: "Empirical",
  poisson: "Poisson",
  binomial: "Binomial · per person",
  bernoulli: "Bernoulli · delay on failure",
};
type Kind = keyof typeof kindLabels;

export type Distribution = {
  kind: Kind;
  params: number[];
  origin: keyof typeof originLabels;
  note?: string;
};
export type Evidence = Pick<Distribution, "origin" | "note">;

const continuous = [
  "triangular",
  "normal",
  "skew",
  "lognormal",
  "uniform",
  "weibull",
  "exponential",
  "empirical",
] as const;
export const kindsFor: Record<Domain, readonly Kind[]> = {
  time: continuous,
  speed: continuous,
  interval: [
    "weibull",
    "exponential",
    "lognormal",
    "triangular",
    "normal",
    "skew",
    "uniform",
    "empirical",
  ],
  absence: ["binomial", "empirical"],
  outcome: ["categorical"],
  failure: ["bernoulli"],
  count: ["poisson", "empirical"],
};

export const parameterLabels: Record<Kind, string[]> = {
  triangular: ["Minimum", "Most likely", "Maximum"],
  normal: ["Mean", "Standard deviation"],
  skew: ["Location", "Scale", "Shape"],
  lognormal: ["Median", "P90"],
  uniform: ["Minimum", "Maximum"],
  weibull: ["Shape", "Scale"],
  exponential: ["Mean"],
  categorical: ["Result 1", "Result 2"],
  empirical: ["Observations"],
  poisson: ["Mean count"],
  binomial: ["Absence probability"],
  bernoulli: ["Failure probability", "Additional delay"],
};

export const observationLimit = 2048;
export const noteLimit = 200;
const limit = 1_000_000;
export { limit as distributionLimit };

export function distributionIssue(d: Distribution, domain?: Domain) {
  const { kind, params } = d;
  if (domain && !kindsFor[domain].includes(kind))
    return "Choose a distribution for this input.";
  if (kind === "empirical") {
    if (params.length < 1 || params.length > observationLimit)
      return "Enter 1 to 2,048 observations.";
  } else if (kind === "categorical") {
    if (params.length < 2 || params.length > 6)
      return "Use two to six named results.";
  } else if (params.length !== parameterLabels[kind].length)
    return "Check the number of parameters.";
  for (let i = 0; i < params.length; i++) {
    const n = params[i];
    if (!Number.isFinite(n)) return "Enter a number in every field.";
    if (kind === "skew" && i === 2) {
      if (Math.abs(n) > 100) return "Use a shape from −100 to 100.";
    } else if (n < 0 || n > limit) return "Use values from 0 to 1,000,000.";
  }
  const [a, b, c] = params;
  if (
    domain === "speed" &&
    kind !== "weibull" &&
    (kind === "empirical" ? params.includes(0) : a === 0)
  )
    return "Enter positive speeds.";
  switch (kind) {
    case "categorical":
      if (
        params.some((n) => n > 100) ||
        Math.abs(params.reduce((sum, n) => sum + n, 0) - 100) > 1e-8
      )
        return "Result probabilities must total 100%.";
      break;
    case "exponential":
      if (!a) return "The mean must be positive.";
      break;
    case "triangular":
      if (a >= c || a > b || b > c)
        return "Use minimum ≤ most likely ≤ maximum with a non-zero range.";
      break;
    case "uniform":
      if (a >= b) return "The maximum must exceed the minimum.";
      break;
    case "normal":
    case "skew":
      if (b <= 0) return parameterLabels[kind][1] + " must be positive.";
      break;
    case "lognormal":
      if (!a || b <= a) return "Use a positive median and a higher P90.";
      break;
    case "weibull":
      if (a < 0.1 || a > 100 || !b)
        return "Use shape 0.1 to 100 and a positive scale.";
      break;
    case "empirical":
      if (domain === "absence" && params.some((n) => n > 100))
        return "Use shift absence rates from 0 to 100%.";
      if (
        domain === "count" &&
        params.some((n) => !Number.isInteger(n) || n > 30)
      )
        return "Use whole counts from 0 to 30.";
      break;
    case "poisson":
      if (a > 30) return "Use a mean count from 0 to 30.";
      break;
    case "binomial":
    case "bernoulli":
      if (a > 100) return "Use a probability from 0 to 100%.";
      if (kind === "bernoulli" && (!Number.isInteger(b) || b < 1))
        return "Use at least one whole minute of additional delay.";
  }
}

export function validEvidence(v: unknown): v is Evidence {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const d = v as Evidence;
  return (
    Object.keys(d).every((key) => key === "origin" || key === "note") &&
    typeof d.origin === "string" &&
    Object.hasOwn(originLabels, d.origin) &&
    (d.note === undefined ||
      (typeof d.note === "string" && d.note.length <= noteLimit))
  );
}

export function validDistribution(
  v: unknown,
  domain?: Domain,
): v is Distribution {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const d = v as Distribution;
  return (
    Object.keys(d).every((k) =>
      ["kind", "params", "origin", "note"].includes(k),
    ) &&
    typeof d.kind === "string" &&
    Object.hasOwn(kindLabels, d.kind) &&
    validEvidence({ origin: d.origin, note: d.note }) &&
    Array.isArray(d.params) &&
    !distributionIssue(d, domain)
  );
}

export function defaultDistribution(
  domain: Domain,
  nominal: number,
  kind: Kind = kindsFor[domain][0],
): Distribution {
  const m = Number.isFinite(nominal)
    ? Math.max(0, Math.min(limit, nominal))
    : 0;
  const positive = Math.max(0.01, m);
  const center = domain === "speed" ? positive : m;
  const low = Math.max(
    domain === "speed" ? 0.001 : 0,
    Math.floor(center * 75) / 100,
  );
  const high = Math.min(
    limit,
    center === 0
      ? 2
      : Math.ceil(Math.max(center * 1.25, center + 0.01) * 100) / 100,
  );
  const params: Record<Kind, number[]> = {
    triangular: [low, center, high],
    normal: [center, Math.max(0.01, Math.round(center * 15) / 100)],
    skew: [center, Math.max(0.01, Math.round(center * 25) / 100), 4],
    lognormal: [
      Math.min(positive, limit - 1),
      Math.min(limit, Math.ceil(positive * 145) / 100),
    ],
    uniform: [low, high],
    weibull: [2, positive],
    exponential: [positive],
    categorical: [50, 50],
    empirical:
      domain === "absence"
        ? [0, 5, 10]
        : domain === "count"
          ? [Math.min(30, Math.round(center))]
          : [low, center, high],
    poisson: [Math.min(30, m || 1)],
    binomial: [5],
    bernoulli: [3, 30],
  };
  return { kind, origin: "assumption", params: params[kind] };
}

export function distributionLabel({ kind, params }: Distribution) {
  const [a, b] = params;
  const description =
    kind === "empirical"
      ? "n = " + params.length
      : kind === "bernoulli"
        ? a + "% · +" + b + " min"
        : kind === "binomial"
          ? a + "%"
          : params.join(" / ");
  return kindLabels[kind] + " · " + description;
}

// Keep draw keys independent of UI order, scenario, distribution parameters
// and provenance. The two sides of a comparison use the same random inputs.
export function drawDistribution(
  d: Distribution,
  seed: number,
  key: string,
): number {
  const unit = (i: number) => percentile(seed, key, i) / 100;
  const u = unit(0);
  const [a, b, c] = d.params;
  const bounded = (n: number) => Math.max(0, Math.min(limit, n));
  switch (d.kind) {
    case "exponential":
      return bounded(-a * Math.log1p(-u));
    case "categorical":
      return resultIndex(d.params, u * 100);
    case "triangular":
      return u < (b - a) / (c - a)
        ? a + Math.sqrt(u * (c - a) * (b - a))
        : c - Math.sqrt((1 - u) * (c - a) * (c - b));
    case "uniform":
      return a + (b - a) * u;
    case "weibull":
      return bounded(b * (-Math.log1p(-u)) ** (1 / a));
    case "normal":
    case "skew":
    case "lognormal": {
      // Box–Muller produces two independent standard normals. Skew-normal
      // location and scale revert to normal mean and deviation at shape 0.
      const radius = Math.sqrt(-2 * Math.log1p(-u)),
        angle = 2 * Math.PI * unit(1);
      const z = radius * Math.cos(angle);
      if (d.kind === "normal") return bounded(a + b * z);
      if (d.kind === "lognormal") {
        const sigma = (Math.log(b) - Math.log(a)) / 1.2815515655446004;
        return bounded(Math.exp(Math.log(a) + sigma * z));
      }
      const other = radius * Math.sin(angle);
      return bounded(a + (b * (z + c * Math.abs(other))) / Math.hypot(1, c));
    }
    case "empirical":
      return d.params[Math.floor(u * d.params.length)];
    case "poisson": {
      // Inverse CDF for the supported means (0–30), using one common draw.
      let p = Math.exp(-a),
        cdf = p,
        n = 0;
      while (u >= cdf && n < 30) {
        p *= a / ++n;
        if (cdf + p === cdf) break;
        cdf += p;
      }
      return n;
    }
    case "bernoulli":
      return u * 100 < a ? b : 0;
    case "binomial":
      return u * 100 < a ? 1 : 0;
  }
}

// The process owns the probabilities. Only evidence lives alongside them.
export function outcomeDistribution(block: ProcessBlock): Distribution {
  return {
    kind: "categorical",
    params: block.outcomes!.map((o) => o.probability),
    origin: block.outcomeSource?.origin ?? "assumption",
    note: block.outcomeSource?.note,
  };
}
