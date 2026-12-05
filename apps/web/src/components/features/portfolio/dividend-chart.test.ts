import { expect, it } from "vitest";
import { dividendBuckets } from "./dividend-chart";

it("groups only the selected journal dates and preserves an unknown settlement", () => {
  const points = [
    { day: "2025-12-30", net_dividends: "0.29", gain: null },
    { day: "2025-12-31", net_dividends: "0.01", gain: null },
    { day: "2026-01-02", net_dividends: null, gain: null },
    { day: "2026-01-03", net_dividends: "3.00", gain: null },
    { day: "2026-04-04", net_dividends: "0.00", gain: null },
  ];
  expect(dividendBuckets(points, "All", 0, Infinity)).toEqual([
    { label: "2025", amount: 0.3 },
    { label: "2026", amount: null },
  ]);
  expect(
    dividendBuckets(points, "1Y", Date.parse("2026-01-02"), Infinity),
  ).toEqual([
    { label: "Q1 2026", amount: null },
    { label: "Q2 2026", amount: 0 },
  ]);
  expect(
    dividendBuckets(
      points,
      "Month",
      Date.parse("2026-01-03"),
      Date.parse("2026-01-31"),
    ),
  ).toEqual([{ label: "Jan 2026", amount: 3 }]);
});

it("rounds imported settlements only after summing each displayed period", () => {
  const points = [
    { day: "2025-12-30", net_dividends: "0.124" },
    { day: "2025-12-31", net_dividends: "0.124" },
    { day: "2026-01-03", net_dividends: "-0.005" },
  ];
  expect(dividendBuckets(points, "All", 0, Infinity)).toEqual([
    { label: "2025", amount: 0.25 },
    { label: "2026", amount: -0.01 },
  ]);
});
