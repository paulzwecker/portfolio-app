import { describe, expect, it } from "vitest";
import {
  assumptionAmount,
  isModelNarrative,
  sourceLink,
} from "./model-narrative";
describe("accepted narrative inputs", () => {
  it("distinguishes percent, fractional ratios and reported driver units", () => {
    expect(assumptionAmount("0.080000000001", "ratio")).toBe("8.0000000001%");
    expect(assumptionAmount("-0.0150", "fraction")).toBe("-1.5%");
    expect(assumptionAmount("0.0500", "%")).toBe("0.05%");
    expect(assumptionAmount("3.210", "million USD")).toBe("3.21 million USD");
    expect(assumptionAmount("0", "ratio")).toBe("0%");
  });
  it("rejects foreign condition streams and untrusted evidence links", () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const condition = {
      stream_key: `model-narrative:${id}:renewals`,
      thesis_revision_id: id,
      claim_key: "renewals",
      model_revision_id: id,
      field: "revenue_growth",
      label: "Revenue growth",
      scenario: "BASE",
      forecast_year: 1,
      unit: "ratio",
      bound_value: "0.1",
      current_value: null,
      numeric_status: "UNAVAILABLE",
    };
    const workspace = {
      company_id: id,
      model_id: id,
      listing_id: id,
      revision_id: id,
      security_id: id,
      assumptions: [],
      conditions: [condition],
    };
    expect(isModelNarrative(workspace)).toBe(true);
    expect(
      isModelNarrative({ ...workspace, revision_id: null, conditions: [] }),
    ).toBe(true);
    expect(isModelNarrative({ ...workspace, security_id: null })).toBe(false);
    expect(
      isModelNarrative({
        ...workspace,
        conditions: [{ ...condition, stream_key: "other" }],
      }),
    ).toBe(false);
    expect(sourceLink("https://example.org/report")).toBe(
      "https://example.org/report",
    );
    expect(sourceLink("https://user:pass@example.org")).toBeNull();
    expect(sourceLink("javascript:alert(1)")).toBeNull();
  });
});
