import { describe, expect, it } from "vitest";
import type { ListingMarketData } from "@/lib/domain-contracts";
import {
  comparablePriceHistory,
  fairValueSegments,
} from "./price-fair-value-overlay";

const at = (date: string) => Date.parse(date + "T00:00:00Z");
const cutoff = { as_of: "2025-05-01", known_at: "2025-05-04T12:00:00Z" };
const listing: ListingMarketData["listing"] = {
  id: "listing",
  ticker: "TEST",
  venue: "XNAS",
  currency: "USD",
  security_id: "share",
  identity_source_ref: null,
  is_demo: true,
};
const row = {
  listing_id: listing.id,
  currency: listing.currency,
  market_date: "2025-05-01T00:00:00Z",
  recorded_at: cutoff.known_at,
  observed_at: null,
  data_quality: "PASS",
  price_kind: "DAILY_CLOSE",
  adjustment_basis:
    "Yahoo chart close (USD x 1 to canonical currency; split adjusted, dividend unadjusted); adjclose retained as Yahoo total-return-adjusted series",
} as ListingMarketData["history"][number];

describe("closing price and fair value comparison", () => {
  it("starts when known, preserves gaps and represents revisions as steps", () => {
    const values = new Map([
      [2, "85.00"],
      [4, null],
      [6, "97.50"],
    ]);
    const segments = fairValueSegments(
      {
        currency: "USD",
        changeTimes: [2, 4, 6],
        referenceTime: 6,
        currentValue: "97.50",
        valueAt: (time) =>
          [...values].reverse().find(([from]) => from <= time)?.[1] ?? null,
      },
      1,
      8,
    );
    expect(segments).toEqual([
      { from: 2, to: 4, raw: "85.00", value: 85 },
      { from: 6, to: 8, raw: "97.50", value: 97.5 },
      { from: 8, to: 8, raw: "97.50", value: 97.5 },
    ]);
  });
  it("keeps the value already known on the first displayed date", () => {
    const changes = [at("2025-01-01"), at("2025-05-15")];
    const overlay = {
      currency: "USD",
      changeTimes: changes,
      referenceTime: changes[1],
      currentValue: "90",
      valueAt: (time: number) => (time >= changes[1] ? "90" : "84"),
    };
    const [first] = fairValueSegments(
      overlay,
      at("2025-05-01"),
      at("2025-05-31"),
    );
    expect(first).toMatchObject({
      from: at("2025-05-01"),
      to: changes[1],
      value: 84,
    });
  });
  it("compares only daily closes of the same share, currency, basis, market date and knowledge window", () => {
    expect(comparablePriceHistory([row], listing, cutoff, false)).toBe(true);
    for (const difference of [
      { listing_id: "other" },
      { currency: "EUR" },
      { data_quality: "UNSPECIFIED" },
      { price_kind: "CURRENT_QUOTE" },
      { adjustment_basis: "UNKNOWN" },
      { adjustment_basis: "not split adjusted" },
      { adjustment_basis: "SPLIT_AND_DISTRIBUTION_ADJUSTED" },
      { market_date: "2025-05-02T00:00:00Z" },
      { recorded_at: "2025-05-04T12:00:01Z" },
      { observed_at: "2025-05-05T00:00:00Z" },
    ] as Partial<typeof row>[]) {
      expect(
        comparablePriceHistory(
          [{ ...row, ...difference }],
          listing,
          cutoff,
          false,
        ),
      ).toBe(false);
    }
    const native = { ...row, adjustment_basis: "UNADJUSTED_NATIVE_CLOSE" };
    expect(comparablePriceHistory([native], listing, cutoff, true)).toBe(true);
    expect(comparablePriceHistory([native], listing, cutoff, false)).toBe(
      false,
    );
    expect(comparablePriceHistory([row], listing, cutoff, true)).toBe(false);
    expect(comparablePriceHistory([row], listing, undefined, false)).toBe(
      false,
    );
  });
});
