import { describe, expect, it } from "vitest";
import { formatRatioValue } from "@/components/features/company/company-valuation-workspace";

describe("Company valuation workspace presentation", () => {
  it("keeps valuation percentages readable while preserving missing state", () => {
    expect(formatRatioValue("0.127970006925")).toBe("12.8%");
    expect(formatRatioValue("0")).toBe("0%");
    expect(formatRatioValue(null)).toBe("Unavailable");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import type { CompanyAgentContext } from "@/lib/domain-contracts";
import { modelDescriptors, sourceDrivers } from "./company-valuation-models";
import {
  sectionFromLink,
  ValuationSummary,
} from "./company-valuation-workspace";

const source = {
  profile: "P-MORN" as const,
  ordinary_per_receipt: "1",
  source_currency_per_usd: "1",
  cells: { AA212: "0.14" },
  component_cells: {},
};
const baseModel = {
  model_id: "source",
  model_name: "Reviewed marks",
  model_type: "SOURCE_SCENARIO_V1",
  valuation_listing_id: "listing",
  model_currency: "USD",
  source_scenario: source,
  accepted_revision: {
    id: "revision",
    model_id: "source",
    revision_number: 2,
    effective_at: "2026-09-02T12:00:00Z",
    recorded_at: "2026-09-03T12:00:00Z",
    outputs: {
      status: "PARTIAL",
      model_currency: "USD",
      weighted_fv: "62",
      expected_cash_flow_irr: null,
    },
  },
};
const context = {
  native_models: [baseModel],
  listings: [{ id: "listing", ticker: "MOCK", venue: "NYSE", currency: "USD" }],
} as unknown as CompanyAgentContext;
const repriced = {
  model_id: "source",
  revision_id: "revision",
  model_type: "SOURCE_SCENARIO_V1",
  calculated_as_of: "2026-11-30T10:00:00Z",
  market_price: { listing_id: "listing" },
  outputs: {
    status: "PARTIAL",
    model_currency: "USD",
    weighted_fv: "62",
    weighted_upside: "0.24",
    current_price: "50",
    expected_cash_flow_irr: null,
  },
};
describe("selected valuation model", () => {
  it("shows fixed marks and their dated review separately from current-quote upside", () => {
    const [model] = modelDescriptors([], [], [repriced], undefined, context);
    expect(model.method).toBe("SOURCE_SCENARIO_V1");
    expect(model.currentOutput?.weightedUpside).toBe("0.24");
    expect(model.output?.weightedFv).toBe("62");
    const html = renderToStaticMarkup(<ValuationSummary descriptor={model} />);
    expect(html).toContain("Reviewed equity return");
    expect(html).toContain("September 2, 2026 review");
    expect(html).toContain("14%");
    expect(html).toContain("24%");
    expect(html).not.toContain("Expected shareholder IRR");
  });
  it("withholds a current calculation from another model, revision, currency or listing", () => {
    for (const change of [
      { model_id: "other" },
      { revision_id: "prior" },
      { model_type: "UFCF_DCF_10Y_FADE" },
      { market_price: { listing_id: "ordinary" } },
      { outputs: { ...repriced.outputs, model_currency: "TWD" } },
    ]) {
      const [model] = modelDescriptors(
        [],
        [],
        [{ ...repriced, ...change }],
        undefined,
        context,
      );
      expect(model.currentOutput).toBeNull();
      expect(model.output?.weightedFv).toBe("62");
    }
  });
  it("rejects mismatched native revision ownership", () => {
    const inconsistent = {
      ...context,
      native_models: [
        {
          ...baseModel,
          accepted_revision: {
            ...baseModel.accepted_revision,
            model_id: "other",
          },
        },
      ],
    } as unknown as CompanyAgentContext;
    expect(modelDescriptors([], [], [], undefined, inconsistent)).toEqual([]);
  });
  it("reads source-specific, scenario-specific operating drivers and preserves missing inputs", () => {
    const extra = {
      component_cells: { C30: ".08", C35: ".26" },
      cells: {
        J16: ".1",
        J17: ".22",
        B362: ".13",
        B364: ".09",
        B33: ".18",
        B36: ".48",
      },
      ordinary_per_receipt: "1",
      source_currency_per_usd: "1",
    };
    for (const [profile, growth, margin] of [
      ["P-AMD", ".1", ".22"],
      ["P-SPGI", ".1", ".22"],
      ["P-MELI", ".13", ".09"],
      ["W-TSM", ".18", ".48"],
    ] as const) {
      const drivers = sourceDrivers({ ...extra, profile }, "BASE");
      expect(drivers.slice(0, 2).map((item) => item.value)).toEqual([
        growth,
        margin,
      ]);
      expect(sourceDrivers({ ...extra, profile }, "BEAR")).toEqual([]);
      if (profile === "P-SPGI")
        expect(drivers.slice(2).map((item) => item.value)).toEqual([
          ".08",
          ".26",
        ]);
    }
    expect(sourceDrivers(source, "BULL")).toEqual([]);
  });
  it("resolves review and legacy model anchors to their original operations", () => {
    expect(sectionFromLink("model-proposals-title", "")).toBe("reviews");
    expect(sectionFromLink("", "linked")).toBe("reviews");
    expect(sectionFromLink("model-output-history", "")).toBe("history");
    expect(sectionFromLink("canonical-models", "")).toBe("assumptions");
    expect(sectionFromLink("", "")).toBe("overview");
  });
});

it("plots the dated price captured by the same revision, even after the listing trades on a different share basis", () => {
  const day = "2026-09-02T12:00:00Z";
  const withPrice = {
    ...baseModel,
    accepted_revision: {
      ...baseModel.accepted_revision,
      outputs: {
        ...baseModel.accepted_revision.outputs,
        current_price: "80",
        price_observation_id: "accepted-observation",
        price_effective_at: day,
      },
    },
  };
  const sourceContext = {
    ...context,
    native_models: [withPrice],
  } as unknown as CompanyAgentContext;
  const point = {
    source_kind: "NATIVE_MODEL_REVISION",
    is_current_at_cutoff: true,
    model_id: "source",
    revision_id: "revision",
    valuation_listing_id: "listing",
    share_price_basis_status: "CAPTURED",
    currency_status: "DOCUMENTED",
    model_currency: "USD",
    market_price: {
      status: "AVAILABLE",
      listing_id: "listing",
      listing_currency: "USD",
      quote_currency: "USD",
      model_currency: "USD",
      observation_id: "accepted-observation",
      quote: "80.00",
      model_reference_price: "80.0",
      effective_at: day,
      observed_at: day,
      recorded_at: day,
    },
  } as unknown as NonNullable<Parameters<typeof modelDescriptors>[5]>[number];
  const updated = {
    ...repriced,
    outputs: { ...repriced.outputs, current_price: "40" },
  };
  const read = (historical: (typeof point)[]) =>
    modelDescriptors(
      [],
      [],
      [updated],
      undefined,
      sourceContext,
      historical,
    )[0];
  expect(read([point]).acceptedReference).toEqual({
    value: "80",
    marketAt: day,
  });
  expect(read([point]).currentOutput?.currentPrice).toBe("40");
  expect(read([]).acceptedReference).toBeUndefined();
  expect(
    read([
      {
        ...point,
        market_price: { ...point.market_price, observation_id: "later" },
      },
    ]).acceptedReference,
  ).toBeUndefined();
  expect(
    read([
      {
        ...point,
        market_price: {
          ...point.market_price,
          recorded_at: "2026-11-30T00:00:00Z",
        },
      },
    ]).acceptedReference,
  ).toBeUndefined();
});
