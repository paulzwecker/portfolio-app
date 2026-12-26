// Only positive arguments are needed. Shift small values up before applying
// the Stirling expansion so that even a half-count at an edge stays accurate.
function logGamma(x: number) {
  let shift = 0;
  while (x < 8) shift -= Math.log(x++);
  const u = 1 / (x * x);
  const correction =
    (1 / 12 + u * (-1 / 360 + u * (1 / 1260 + u * (-1 / 1680 + u / 1188)))) / x;
  return (
    shift +
    (x - 0.5) * Math.log(x) -
    x +
    0.5 * Math.log(2 * Math.PI) +
    correction
  );
}

function valid(hits: number, n: number, comparisons: number) {
  return (
    Number.isSafeInteger(hits) &&
    Number.isSafeInteger(n) &&
    hits >= 0 &&
    hits <= n &&
    n > 0 &&
    Number.isSafeInteger(comparisons) &&
    comparisons >= 1
  );
}

// Invert the likelihood ratio between a Beta(½,½) mixture and Bernoulli(p).
// Ville's inequality allows repeated looks. Split 5% across the predeclared
// comparisons, which may share seeds. Trials within each stream must be iid.
function logCutoff(hits: number, n: number, comparisons: number) {
  return (
    logGamma(hits + 0.5) +
    logGamma(n - hits + 0.5) -
    logGamma(n + 1) -
    Math.log(Math.PI) -
    Math.log(20 * comparisons)
  );
}

export function probabilityBand(hits: number, n: number, comparisons = 1) {
  if (!valid(hits, n, comparisons)) return { low: 0, high: 100 };
  const cutoff = logCutoff(hits, n, comparisons);
  if (!hits) return { low: 0, high: -100 * Math.expm1(cutoff / n) };
  if (hits === n) return { low: 100 * Math.exp(cutoff / n), high: 100 };

  // The log likelihood peaks at the sample proportion. Search both sides
  // separately and round outwards, including tiny rates close to 0 or 1.
  function endpoint(outside: number) {
    let inside = hits / n;
    for (let i = 0; i < 50; i++) {
      const p = (inside + outside) / 2;
      if (hits * Math.log(p) + (n - hits) * Math.log1p(-p) < cutoff)
        outside = p;
      else inside = p;
    }
    return 100 * outside;
  }
  return { low: endpoint(0), high: endpoint(1) };
}

// Estimated total readings if the observed share persists. Fractional future
// counts avoid jumps from rounding. Test both edges at the requested precision
// directly instead of inverting a new confidence sequence for each sample size.
export function projectTrials(
  hits: number,
  n: number,
  comparisons: number,
  tolerance: number,
) {
  if (
    !valid(hits, n, comparisons) ||
    !Number.isFinite(tolerance) ||
    tolerance <= 0
  )
    return undefined;
  const p = hits / n;
  const left = p - tolerance / 100;
  const right = p + tolerance / 100;
  function enough(total: number) {
    const successes = total * p;
    const cutoff = logCutoff(successes, total, comparisons);
    const outside = (x: number) =>
      x <= 0 ||
      x >= 1 ||
      successes * Math.log(x) + (total - successes) * Math.log1p(-x) <= cutoff;
    return outside(left) && outside(right);
  }
  if (enough(n)) return n;
  let low = n,
    high = 100_000_000;
  if (n >= high || !enough(high)) return undefined;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (enough(mid)) high = mid;
    else low = mid;
  }
  return high;
}

// Student quantiles at 0.975 for df 1–10, then the Cornish–Fisher expansion
// about the normal quantile through the term in 1/df⁴.
function student95(df: number) {
  if (df <= 10)
    return [
      12.70620474, 4.30265273, 3.18244631, 2.77644511, 2.57058184, 2.44691185,
      2.36462425, 2.30600414, 2.26215716, 2.22813885,
    ][df - 1];
  return (
    1.95996398 +
    (2.37227123 + (2.82249862 + (2.55584968 + 1.58953405 / df) / df) / df) / df
  );
}

type Summary = {
  count: number;
  mean?: number;
  sd?: number;
  low?: number;
  high?: number;
};

// Welford's update keeps small changes in large readings. The mean interval
// is pointwise and approximate. It cannot certify a sequential stop.
export function runningMoments() {
  let count = 0,
    mean = 0,
    sumSquares = 0;
  return {
    add(value: number) {
      if (!Number.isFinite(value)) return;
      const delta = value - mean;
      count++;
      mean += delta / count;
      sumSquares += delta * (value - mean);
    },
    summary(): Summary {
      if (!count) return { count };
      if (count === 1) return { count, mean };
      const sd = Math.sqrt(Math.max(0, sumSquares) / (count - 1));
      // Repeated ties alone cannot justify a zero-width interval.
      if (!sd) return { count, mean, sd };
      const radius = (student95(count - 1) * sd) / Math.sqrt(count);
      return { count, mean, sd, low: mean - radius, high: mean + radius };
    },
  };
}
