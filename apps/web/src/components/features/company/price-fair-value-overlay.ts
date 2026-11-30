import type {
  CompanyExpectedReturnHistory,
  ListingMarketData,
} from "@/lib/domain-contracts";

export type PriceFairValueOverlay = {
  currency: string;
  changeTimes: number[];
  referenceTime: number;
  currentValue: string | null;
  currentMarker?: { at: number; weightedFairValue: string };
  valueAt: (time: number) => string | null;
};

/** Piecewise-constant accepted revisions. An unavailable interval breaks the line. */
export function fairValueSegments(
  overlay: PriceFairValueOverlay,
  start: number,
  end: number,
) {
  const times = [
    ...new Set([
      start,
      ...overlay.changeTimes.filter((time) => time > start && time < end),
      end,
    ]),
  ].sort((left, right) => left - right);
  return times.flatMap((from, index) => {
    const raw = overlay.valueAt(from);
    if (raw === null || !Number.isFinite(Number(raw))) return [];
    return [{ from, to: times[index + 1] ?? from, raw, value: Number(raw) }];
  });
}

export function comparablePriceHistory(
  prices: ListingMarketData["history"],
  listing: ListingMarketData["listing"],
  cutoff: Pick<CompanyExpectedReturnHistory, "as_of" | "known_at"> | undefined,
  native: boolean,
) {
  if (!cutoff) return false;
  const marketEnd = Date.parse(cutoff.as_of + "T23:59:59.999Z");
  const knowledgeEnd = Date.parse(cutoff.known_at);
  return prices.every((row) => {
    const basis = row.adjustment_basis.toLowerCase().replace(/[-_]+/g, " ");
    return (
      row.listing_id === listing.id &&
      row.currency === listing.currency &&
      row.price_kind === "DAILY_CLOSE" &&
      (row.data_quality === "PASS" ||
        row.data_quality === "PASS_VERIFIED_FALLBACK") &&
      (native
        ? row.adjustment_basis === "UNADJUSTED_NATIVE_CLOSE"
        : /\bsplit adjusted\b/.test(basis) &&
          !/\b(?:not|never|non) split adjusted\b|\b(?:dividend|distribution) adjusted (?:close|price)\b/.test(
            basis,
          )) &&
      Date.parse(row.market_date) <= marketEnd &&
      Date.parse(row.recorded_at) <= knowledgeEnd &&
      (row.observed_at == null || Date.parse(row.observed_at) <= knowledgeEnd)
    );
  });
}
