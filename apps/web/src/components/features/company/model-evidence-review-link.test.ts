import { describe, expect, it } from "vitest";
import type { FinancialModel } from "@/lib/domain-contracts";
import {
  draftDcfAssumption,
  exactDcfAssumption,
} from "./dcf-assumption-preview";
import {
  assumptionFromSearch,
  evidenceReturnHref,
  evidenceReviewFromSearch,
  modelAssumptionWhatIfHref,
  modelEvidenceReviewHref,
  type DcfAssumption,
} from "./model-evidence-review-link";

const companyId = "0179c09f-7d70-4e90-8c82-bf442e6fe531";
const actualId = "e5435563-31db-4c43-b97c-23899faa603c";
const assumption: DcfAssumption = {
  modelId: "ba9f1c81-f887-4c5f-9f8c-82a868c04760",
  listingId: "99d880e0-8d75-4e90-927a-1e1dcaf8d322",
  revisionId: "29323d32-89c0-49e1-9c55-3de91bfc301c",
  scenario: "BASE",
  year: 2,
  field: "ebit_margin",
};
const query = new URLSearchParams(
  `from=portfolio&metric=ebit_margin&metricPeriod=annual&assumedModelYear1=2027&assumedModelRevision=${assumption.revisionId}`,
);
const params = (href: string) =>
  new URL(href, "https://example.test").searchParams;

describe("model review deep links", () => {
  it("preserves the exact chart input and its return context", () => {
    const href = modelAssumptionWhatIfHref(companyId, assumption, query);
    expect(assumptionFromSearch(params(href))).toEqual(assumption);
    const restored = params(evidenceReturnHref(companyId, params(href)));
    expect(restored.get("view")).toBe("financials");
    expect(restored.get("metricPeriod")).toBe("annual");
    expect(restored.get("assumedModelYear1")).toBe("2027");
    expect(restored.get("assumedModelRevision")).toBe(assumption.revisionId);
    expect(restored.get("from")).toBe("portfolio");
    expect(restored.has("assumptionRevision")).toBe(false);
    const invalid = params(href);
    invalid.set("assumptionField", "net_sales");
    expect(assumptionFromSearch(invalid)).toBeNull();
  });

  it("routes stored reported evidence only", () => {
    const cited = {
      id: actualId,
      revisionId: assumption.revisionId,
      kind: "actual",
    };
    const href = modelEvidenceReviewHref(companyId, cited, query);
    expect(href).not.toBeNull();
    expect(evidenceReviewFromSearch(params(href!))).toEqual({
      actualId,
      revisionId: assumption.revisionId,
    });
    expect(
      modelEvidenceReviewHref(companyId, { ...cited, kind: "consensus" }),
    ).toBeNull();
    expect(
      modelEvidenceReviewHref(companyId, {
        ...cited,
        id: "statement:reported",
      }),
    ).toBeNull();
  });
});

describe("single-input model preview", () => {
  const model = {
    company_id: companyId,
    id: assumption.modelId,
    valuation_listing: { id: assumption.listingId },
    current_revision_id: assumption.revisionId,
    current_revision: {
      id: assumption.revisionId,
      base: { base_revenue: "20" },
      outputs: { hurdle: "0.12" },
      scenarios: ["BEAR", "BASE", "BULL"].map((scenario) => ({
        scenario,
        years: [1, 2].map((forecast_year) => ({
          forecast_year,
          ebit_margin: "0.23",
          revenue_growth: "0.12",
        })),
      })),
    },
  } as unknown as FinancialModel;

  it("modifies only one exact scenario coordinate and preserves the hurdle", () => {
    expect(exactDcfAssumption(model, companyId, assumption)).toBe("0.23");
    const result = draftDcfAssumption(model, companyId, assumption, "0.26");
    expect(result?.baseline.required_return).toBe("0.12");
    expect(
      result?.draft.scenarios.map((row) =>
        row.years.map((year) => year.ebit_margin),
      ),
    ).toEqual([
      ["0.23", "0.23"],
      ["0.23", "0.26"],
      ["0.23", "0.23"],
    ]);
    expect(result?.draft.scenarios[1].years[1].revenue_growth).toBe("0.12");
    expect(result?.baseline.scenarios[1].years[1].ebit_margin).toBe("0.23");
  });

  it("withholds previews when company, listing, revision or year changed", () => {
    expect(draftDcfAssumption(model, actualId, assumption, "0.26")).toBeNull();
    for (const change of [
      { listingId: actualId },
      { revisionId: actualId },
      { year: 3 },
    ]) {
      expect(
        draftDcfAssumption(
          model,
          companyId,
          { ...assumption, ...change },
          "0.26",
        ),
      ).toBeNull();
    }
    expect(
      draftDcfAssumption(model, companyId, assumption, "0.230"),
    ).toBeNull();
  });
});
