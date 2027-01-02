// Keep the low-order bits lost when adding packs and carriers (Neumaier
// summation). Previewing a trip must not change the delivered total.
export class DemandTotal {
  static readonly zero = new DemandTotal(0, 0);

  private constructor(
    private readonly sum: number,
    private readonly correction: number,
  ) {}

  plus(amount: number | DemandTotal) {
    const n = typeof amount === "number" ? amount : amount.sum;
    const prior = typeof amount === "number" ? 0 : amount.correction;
    const next = this.sum + n;
    const lost = this.sum >= n ? this.sum - next + n : n - next + this.sum;
    return new DemandTotal(next, this.correction + prior + lost);
  }

  get value() {
    return this.sum + this.correction;
  }
}

// Decimal packs can sum just below their target in binary arithmetic.
// Use the precision of the material totals, including for very small packs.
export function demandReached(supplied: number, target: number) {
  return (
    supplied >= target ||
    Number(supplied.toPrecision(14)) >= Number(target.toPrecision(14))
  );
}
