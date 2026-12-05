import type { Overview } from "@/lib/domain-contracts";
import { formatCurrency, formatPercent } from "@/lib/display";

export type SortKey = "company" | "quantity" | "price" | "value" | "weight";
export type SortDirection = "ascending" | "descending";

export type PortfolioHoldingRow = {
  reviewedReturn?: Overview["standalone_positions"][number]["reviewed_return"];
  listingId: string;
  companyId: string | null;
  companyName: string;
  securityName: string;
  ticker: string | null;
  venue: string | null;
  listingCurrency: string | null;
  quantity: string | null;
  latestPrice: string | null;
  valuationPriceBasis?: string | null;
  priceProvider?: string | null;
  priceCurrency: string | null;
  priceDate: string | null;
  priceObservedAt: string | null;
  priceFreshness: string;
  fxRate: string | null;
  fxEffectiveAt: string | null;
  valuationStatus: string;
  valuationSyncStatus: string;
  baseMarketValue: string | null;
  portfolioWeight: string | null;
  targetWeight: string | null;
  allocationGap: string | null;
  allocationStatus: string | null;
};

export function portfolioPositions(overview: Overview) {
  if ((overview.applied_transaction_count ?? 0) > 0) {
    return [
      ...overview.companies.flatMap(({ positions }) => positions),
      ...overview.standalone_positions,
    ];
  }
  return overview.snapshot?.positions ?? [];
}

/** Join observed or projected positions to the exact listing's valuation context. */
export function portfolioHoldingRows(
  overview: Overview,
): PortfolioHoldingRow[] {
  const contexts = [
    ...overview.companies.flatMap((company) =>
      company.positions.map((position) => ({
        company,
        position,
      })),
    ),
    ...overview.standalone_positions.map((position) => ({
      company: null,
      position,
    })),
  ];
  const contextByListing = new Map(
    contexts.map(({ company, position }) => [
      position.listing_id,
      { company, position },
    ]),
  );

  return portfolioPositions(overview).map((holding) => {
    const context = contextByListing.get(holding.listing_id);
    const position = context?.position;
    return {
      reviewedReturn: position?.reviewed_return,
      listingId: holding.listing_id,
      companyId: context?.company?.company.id ?? null,
      companyName: context
        ? (context.company?.company.name ?? "Standalone security")
        : "Unresolved company",
      securityName: position?.security_name ?? "Unresolved security",
      ticker: position?.ticker ?? null,
      venue: position?.venue ?? null,
      listingCurrency: position?.currency ?? null,
      quantity: holding.quantity,
      latestPrice: position?.latest_price ?? null,
      valuationPriceBasis: position?.valuation_price_basis ?? null,
      priceProvider: position?.price_provider ?? null,
      priceCurrency: position?.price_currency ?? null,
      priceDate: position?.price_date ?? null,
      priceObservedAt: position?.price_observed_at ?? null,
      priceFreshness: position?.price_freshness ?? "NO_DATA",
      fxRate: position?.fx_rate ?? null,
      fxEffectiveAt: position?.fx_effective_at ?? null,
      valuationStatus: position?.valuation_status ?? "UNAVAILABLE",
      valuationSyncStatus: position?.valuation_sync_status ?? "UNAVAILABLE",
      baseMarketValue: position?.base_market_value ?? null,
      portfolioWeight: position?.portfolio_weight ?? null,
      targetWeight: context?.company?.target_weight ?? null,
      allocationGap: context?.company?.allocation_gap ?? null,
      allocationStatus: context?.company?.allocation_status ?? null,
    };
  });
}

export function nullableNumber(value: string | null) {
  if (value === null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function holdingName(row: PortfolioHoldingRow) {
  return row.companyId ? row.companyName : row.securityName;
}

export function sortPortfolioRows(
  rows: PortfolioHoldingRow[],
  sortKey: SortKey,
  direction: SortDirection,
) {
  const multiplier = direction === "ascending" ? 1 : -1;
  return [...rows].sort((left, right) => {
    if (sortKey === "company") {
      return (
        multiplier *
        holdingName(left).localeCompare(holdingName(right), undefined, {
          sensitivity: "base",
        })
      );
    }
    const field = {
      quantity: [left.quantity, right.quantity],
      price: [left.latestPrice, right.latestPrice],
      value: [left.baseMarketValue, right.baseMarketValue],
      weight: [left.portfolioWeight, right.portfolioWeight],
    }[sortKey];
    const leftValue = nullableNumber(field[0]);
    const rightValue = nullableNumber(field[1]);
    if (leftValue === null) return rightValue === null ? 0 : 1;
    if (rightValue === null) return -1;
    return multiplier * (leftValue - rightValue);
  });
}

export function currency(value: string | null, code: string | null) {
  return formatCurrency(value, code, 2, "Unavailable");
}

export function percent(value: string | null) {
  return formatPercent(value, 2, "Unavailable");
}

export function countNote(count: number, noun: string) {
  const plural = noun === "currency" ? "currencies" : `${noun}s`;
  return `${count} ${count === 1 ? noun : plural}`;
}

export function portfolioCoverageTone(status: string) {
  if (status === "VALUED") return "positive" as const;
  if (status.startsWith("INCOMPLETE")) return "warning" as const;
  return "neutral" as const;
}
