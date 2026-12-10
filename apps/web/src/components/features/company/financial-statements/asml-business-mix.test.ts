import { expect, it } from "vitest";
import type { ModelInputEvidence } from "@/lib/domain-contracts";
import { asmlMixPeriods } from "./asml-business-mix";

const row: ModelInputEvidence = {
  id: "logic",
  revision_id: "revision",
  metric: "asml.logic_share",
  kind: "REPORTED_ACTUAL",
  value: "62",
  unit: "%",
  fiscal_period: "Q3 2026",
  period_end: "2026-09-27",
  as_of: "2026-10-14",
  basis: "Issuer-reported share of net system sales",
  publisher: "ASML",
  source_url: "https://example.org/asml/third-quarter",
  locator: "Investor presentation, Net system sales breakdown, Logic",
};

it("takes the latest source vintage without backfilling its missing categories", () => {
  const prior = {
    ...row,
    metric: "asml.memory_share",
    value: "38",
    as_of: "2026-10-13",
    source_url: "https://example.org/asml/prior",
  };
  const [period] = asmlMixPeriods([prior, row], "endMarket");
  expect(period.slices).toEqual([
    { id: "asml.logic_share", label: "Logic", share: 62 },
  ]);
  expect(period.source).toBe(row.source_url);
});

it("keeps conflicting shares in a data-check state and ignores the wrong denominator", () => {
  const data = [
    row,
    { ...row, value: "61" },
    {
      ...row,
      metric: "asml.memory_share",
      basis: "Share of total revenue",
      value: "38",
    },
  ];
  expect(asmlMixPeriods(data, "endMarket")).toMatchObject([
    { slices: [], issues: 1 },
  ]);
});

it("distinguishes a reported zero from a blank duplicate", () => {
  const zero = { ...row, value: "0" };
  expect(asmlMixPeriods([zero], "endMarket")).toMatchObject([
    { slices: [{ share: 0 }], issues: 0 },
  ]);
  expect(
    asmlMixPeriods([zero, { ...row, value: " " }], "endMarket"),
  ).toMatchObject([{ slices: [], issues: 1 }]);
});
