import type {
  VisitorComparison,
  VisitorSummary,
  VisitorDirectory,
  VisitorPortfolio,
} from "@/lib/visitor-portfolio";
import type { PortfolioHoldingRow } from "../portfolio-data";
import { identifyHolding } from "./links";
import {
  allocationKind,
  allocationLabels,
  type AllocationReviewRow,
} from "../allocation-review";

// The publication uses percentage points. The existing display components take fractions.
export function fraction(percent: string | null) {
  return percent === null ? null : String(Number(percent) / 100);
}

export function allocationRows(summary: VisitorSummary): AllocationReviewRow[] {
  return [...summary.allocations, summary.cash].map((r, index) => {
    const weights = {
      actual: fraction(r.weight),
      target: fraction(r.target),
      gap: fraction(r.gap),
    };
    const kind = allocationKind(weights);
    return {
      ...weights,
      kind,
      label: allocationLabels[kind],
      name: r.name,
      id: "published-" + index,
      held: true,
      listingId: null,
    };
  });
}

export function holdingRows(
  view: VisitorPortfolio,
  directory?: VisitorDirectory,
  comparison?: VisitorComparison,
): PortfolioHoldingRow[] {
  return view.holdings.map((holding, index) => {
    const match = identifyHolding(directory, holding);
    const { issuer, listing } = match ?? {};
    const quote =
      listing &&
      comparison?.quotes.find(
        (q) => q.listing === listing.key && q.currency === listing.currency,
      );
    return {
      listingId: listing?.key ?? "holding-" + index,
      companyId: issuer?.key ?? null,
      companyName: issuer?.name ?? holding.name,
      securityName: holding.name,
      ticker: holding.ticker,
      venue: listing?.venue ?? null,
      listingCurrency: listing?.currency ?? null,
      quantity: null,
      latestPrice: quote?.close ?? null,
      priceCurrency: listing?.currency ?? null,
      priceDate: quote?.day ?? null,
      priceObservedAt: null,
      priceFreshness: quote ? "RECORDED" : "UNAVAILABLE",
      fxRate: null,
      fxEffectiveAt: null,
      valuationStatus:
        holding.weight_percent === null ? "UNAVAILABLE" : "VALUED",
      valuationSyncStatus: "UNAVAILABLE",
      baseMarketValue: null,
      portfolioWeight: fraction(holding.weight_percent),
      targetWeight: null,
      allocationGap: null,
      allocationStatus: null,
    };
  });
}
