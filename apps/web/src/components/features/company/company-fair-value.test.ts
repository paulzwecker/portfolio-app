import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  CompanyExpectedReturnHistory,
  CorporateAction,
  ExpectedReturnHistoryPoint,
  ListingMarketData,
} from "@/lib/domain-contracts";
import {
  CORPORATE_ACTION_LIMIT,
  fairValueAt,
  fairValueModels,
} from "./company-fair-value";
import { PriceHistoryChart } from "./price-history-chart";

const listing = {
  id: "receipt",
  security_id: "security",
  venue: "NYSE",
  ticker: "TSM",
  currency: "USD",
  identity_source_ref: null,
  is_demo: false,
} satisfies ListingMarketData["listing"];
const instant = (day: string) => day + "T12:00:00Z";
const first = instant("2026-02-02"),
  second = instant("2026-02-12"),
  third = instant("2026-02-19");
function point(
  rev: number,
  effectiveAt: string,
  recordedAt: string,
  extra: Partial<ExpectedReturnHistoryPoint> = {},
): ExpectedReturnHistoryPoint {
  return {
    source_kind: "NATIVE_MODEL_REVISION",
    event_status: "DATED",
    point_id: `p-${rev}`,
    series_id: "native:one",
    effective_at: effectiveAt,
    recorded_at: recordedAt,
    model_key: "W-TSM",
    model_id: "one",
    revision_id: `r-${rev}`,
    revision_number: rev,
    model_type: "SOURCE_SCENARIO_V1",
    methodology_version: "v1",
    model_label: "USD ADR",
    model_currency: "USD",
    currency_status: "DOCUMENTED",
    valuation_listing_id: listing.id,
    valuation_listing_currency: "USD",
    valuation_ticker: "TSM",
    valuation_venue: "NYSE",
    is_current_at_cutoff: true,
    output_status: "PARTIAL",
    output_quality: "PARTIAL",
    contract_status: null,
    return_semantics: "NATIVE_METHOD_OUTPUT",
    return_methodology: null,
    return_methodology_status: "UNCLASSIFIED",
    share_price_basis_status: "CAPTURED",
    actor: "LOCAL_USER",
    source_actor: null,
    revision_source: null,
    revision_type: null,
    bear_fv: null,
    base_fv: null,
    bull_fv: null,
    bear_probability: null,
    base_probability: null,
    bull_probability: null,
    weighted_fv: `${rev * 100}.00`,
    weighted_upside: null,
    expected_cash_flow_irr: null,
    hurdle: null,
    expected_excess: null,
    forward_fundamental_cagr: null,
    market_price: {
      status: "AVAILABLE",
      listing_id: listing.id,
      ticker: "TSM",
      venue: "NYSE",
      listing_currency: "USD",
      quote: "90.0",
      quote_currency: "USD",
      model_reference_price: "90.0000000000",
      model_currency: "USD",
      effective_at: recordedAt,
      observed_at: recordedAt,
      recorded_at: recordedAt,
      provider: "Fixture quote",
      adjustment_basis: "SPLIT_ADJUSTED",
      observation_id: "reviewed-fixture-quote",
      source_ref: "captured-observation",
      reason: null,
    },
    estimate_context: { status: "NO_MAPPING", provider_id: null, periods: [] },
    source: "reviewed-synthetic-model",
    source_revision_id: null,
    rationale: null,
    evidence: null,
    ...extra,
  };
}
function history(
  ...points: ExpectedReturnHistoryPoint[]
): CompanyExpectedReturnHistory {
  return {
    company_id: "company",
    as_of: "2026-03-01",
    known_at: instant("2026-03-01"),
    status: "AVAILABLE",
    history: points,
    current_calculations: [],
  };
}
function action(effective: string, kind = "STOCK_SPLIT"): CorporateAction {
  return {
    id: "action",
    listing_id: listing.id,
    source_action_id: "event",
    provider: "fixture",
    effective_date: effective,
    observed_at: effective,
    action_type: kind,
    ratio_before: null,
    ratio_after: null,
    cash_amount: null,
    cash_currency: null,
    provider_cash_amount: null,
    provider_cash_currency: null,
    source_url: null,
    verified: false,
    notes: null,
  };
}
describe("accepted fair value for the selected listing", () => {
  it("rounds the overview headline without rounding its inspectable point", () => {
    const observations = [
      {
        id: "earlier",
        market_date: first,
        split_adjusted_close: "94",
        currency: "USD",
      },
      {
        id: "latest",
        market_date: second,
        split_adjusted_close: "95.1234",
        currency: "USD",
      },
    ] as ListingMarketData["history"];
    const market = {
      listing,
      latest: observations[1],
      analytics: {},
      freshness: "STALE",
    } as ListingMarketData;
    const render = (rows: ListingMarketData["history"]) =>
      renderToStaticMarkup(
        createElement(PriceHistoryChart, {
          market,
          observations: rows,
          compactOverview: true,
        }),
      );
    const markup = render(observations);
    expect(markup).toContain(">$95.12</dd>");
    expect(markup).toContain("Close $95.1234");
    expect(markup).toContain("Split-adjusted close");
    expect(markup).toContain("Stale close");
    expect(
      renderToStaticMarkup(
        createElement(PriceHistoryChart, {
          market,
          observations,
          compactOverview: true,
          fairValue: {
            currency: "USD",
            currentValue: "125.4321",
            changeTimes: [],
            referenceTime: Date.parse(second),
            valueAt: () => "125.4321",
          },
        }),
      ),
    ).toContain(">$125.43</dd>");
    expect(
      render([{ ...observations[1], split_adjusted_close: "0.0012" }]),
    ).toContain(">$0.0012</dd>");
  });

  it("plots the entry ceiling at the latest matching close only", () => {
    const observations = [
      {
        id: "earlier",
        market_date: first,
        split_adjusted_close: "90",
        currency: "USD",
      },
      {
        id: "latest",
        market_date: second,
        split_adjusted_close: "94",
        currency: "USD",
      },
    ] as ListingMarketData["history"];
    const market = {
      listing,
      latest: observations[1],
      analytics: {},
    } as ListingMarketData;
    const entryThreshold = {
      amount: "100",
      basis: "15% equity IRR · revision 2",
    };
    const render = (rows: ListingMarketData["history"]) =>
      renderToStaticMarkup(
        createElement(PriceHistoryChart, {
          market,
          observations: rows,
          entryThreshold,
        }),
      );
    expect(render(observations)).toContain(
      'data-series="current-entry-ceiling"',
    );
    expect(render(observations)).toContain(entryThreshold.basis);
    expect(render(observations)).toContain("Price at model hurdle");
    expect(render(observations.slice(0, 1))).not.toContain(
      'data-series="current-entry-ceiling"',
    );
  });
  it("retains a documented model value per ADR on a matching captured price basis", () => {
    const data = history(
      point(1, first, second),
      point(1, first, first, {
        model_id: "other",
        model_label: "Alternate model",
        weighted_fv: "310",
      }),
    );
    const models = fairValueModels(data, listing, []);
    expect(models.map((model) => model.modelId)).toEqual(["other", "one"]);
    const model = models[1];
    expect(fairValueAt(model, Date.parse(first))).toBeNull();
    expect(fairValueAt(model, Date.parse(second))).toMatchObject({
      weightedFairValue: "100.00",
      revisionId: "r-1",
      effectiveAt: first,
      recordedAt: second,
      source: "reviewed-synthetic-model",
    });
    expect(model.current?.weightedFairValue).toBe("100.00");
    expect(fairValueAt(model, model.cutoffAt + 1)).toBeNull();
  });
  it("withholds standalone fair values from the price overlay when a share basis cannot be reconciled", () => {
    const reviewed = point(1, first, second);
    for (const share_price_basis_status of [
      "UNAVAILABLE",
      "NOT_RETAINED",
    ] as const) {
      expect(
        fairValueModels(
          history({ ...reviewed, share_price_basis_status }),
          listing,
          [],
        ),
      ).toEqual([]);
    }
    for (const conflict of [
      { listing_id: "ordinary" },
      { observation_id: null },
      { listing_currency: "TWD" },
      { quote_currency: "TWD" },
      { model_currency: "TWD" },
      { quote: "90.00000000000000001" },
      { model_reference_price: null },
      { status: "DATA_CHECK" },
      { observed_at: third },
      { recorded_at: third },
      { effective_at: third },
      { adjustment_basis: null },
    ] as Partial<ExpectedReturnHistoryPoint["market_price"]>[]) {
      expect(
        fairValueModels(
          history({
            ...reviewed,
            market_price: { ...reviewed.market_price, ...conflict },
          }),
          listing,
          [],
        ),
      ).toEqual([]);
    }
    const restored = point(1, third, third);
    const beforeSplit = {
      ...restored,
      market_price: { ...restored.market_price, effective_at: first },
    };
    expect(
      fairValueModels(history(beforeSplit), listing, [action(second)], true),
    ).toEqual([]);
  });
  it("does not cross issuers' similar tickers, listings, currencies or imported source records", () => {
    for (const extra of [
      { valuation_listing_id: "ordinary" },
      { model_currency: "TWD" },
      { valuation_listing_currency: "TWD" },
      { currency_status: "UNKNOWN" },
      { source_kind: "IMPORTED_CURRENT_CONTRACT" },
      { weighted_fv: null },
      { event_status: "EFFECTIVE_DATE_UNKNOWN" },
    ] as Partial<ExpectedReturnHistoryPoint>[]) {
      expect(
        fairValueModels(history(point(1, first, first, extra)), listing, []),
      ).toEqual([]);
    }
  });
  it("expires a previous fair value when its accepted replacement has no comparable output", () => {
    const data = history(
      point(1, first, first, { is_current_at_cutoff: false }),
      point(2, first, second, { weighted_fv: null }),
    );
    const [model] = fairValueModels(data, listing, []);
    expect(fairValueAt(model, Date.parse(first))?.revisionNumber).toBe(1);
    expect(fairValueAt(model, Date.parse(second))).toBeNull();
    expect(model.current).toBeNull();
    expect(
      fairValueModels(
        history(point(1, first, first, { is_current_at_cutoff: false })),
        listing,
        [],
      ),
    ).toEqual([]);
  });
  it("uses the higher accepted revision even when older assumptions become effective later", () => {
    const data = history(
      point(1, third, first, { is_current_at_cutoff: false }),
      point(2, second, second),
    );
    const [model] = fairValueModels(data, listing, []);
    expect(fairValueAt(model, Date.parse(third))?.revisionNumber).toBe(2);
    expect(
      fairValueModels({ ...data, as_of: "2026-02-01" }, listing, []),
    ).toEqual([]);
    expect(
      fairValueModels(
        { ...data, known_at: instant("2026-02-01") },
        listing,
        [],
      ),
    ).toEqual([]);
  });
  it("withholds pre-split adjusted references and stops native comparisons on the split date", () => {
    const data = history(
      point(1, first, first, { is_current_at_cutoff: false }),
      point(2, third, third),
    );
    const splits = [action(second), action(second)];
    const [adjusted] = fairValueModels(data, listing, splits);
    expect(fairValueAt(adjusted, Date.parse(first))).toBeNull();
    expect(adjusted.current?.weightedFairValue).toBe("200.00");
    const [native] = fairValueModels(data, listing, splits, true);
    expect(native.shareChanges).toEqual([Date.parse("2026-02-12T00:00:00Z")]);
    expect(fairValueAt(native, Date.parse(first))?.weightedFairValue).toBe(
      "100.00",
    );
    expect(fairValueAt(native, native.shareChanges[0])).toBeNull();
    expect(fairValueAt(native, Date.parse(third))?.weightedFairValue).toBe(
      "200.00",
    );
    expect(
      fairValueModels(history(point(1, second, third)), listing, splits),
    ).toEqual([]);
  });
  it("rejects unbound/missing actions and treats capped history conservatively", () => {
    const data = history(point(1, first, first));
    expect(fairValueModels(data, listing, undefined)).toEqual([]);
    expect(
      fairValueModels(data, listing, [
        { ...action(first), listing_id: "other" },
      ]),
    ).toEqual([]);
    expect(
      fairValueModels(
        data,
        listing,
        Array.from({ length: CORPORATE_ACTION_LIMIT }, () =>
          action(second, "DIVIDEND"),
        ),
      ),
    ).toEqual([]);
    expect(
      fairValueModels(data, listing, [action(second, "DIVIDEND")])[0].current,
    ).not.toBeNull();
    expect(fairValueModels(data, listing, [action(second, "UNKNOWN")])).toEqual(
      [],
    );
  });
  it("applies a historical split discovered after the economic cutoff once it is known", () => {
    const data = {
      ...history(point(1, first, first)),
      as_of: "2026-02-15",
      known_at: third,
    };
    const split = { ...action(second), observed_at: third };
    expect(fairValueModels(data, listing, [split])).toEqual([]);
    const [native] = fairValueModels(data, listing, [split], true);
    expect(fairValueAt(native, Date.parse(first))?.weightedFairValue).toBe(
      "100.00",
    );
    expect(fairValueAt(native, Date.parse(second))).toBeNull();
    expect(
      fairValueModels({ ...data, known_at: second }, listing, [split])[0]
        .current?.weightedFairValue,
    ).toBe("100.00");
    expect(
      fairValueModels({ ...data, as_of: "2026-02-10" }, listing, [split])[0]
        .current?.weightedFairValue,
    ).toBe("100.00");
  });
});

describe("dated market references", () => {
  it("retains valuation denomination from a stale captured quote on unchanged shares", () => {
    const accepted = point(1, second, second);
    const oldQuote = {
      ...accepted.market_price,
      status: "STALE" as const,
      effective_at: first,
    };
    const data = history({ ...accepted, market_price: oldQuote });
    expect(
      fairValueModels(data, listing, [])[0].current?.weightedFairValue,
    ).toBe("100.00");
    expect(fairValueModels(data, listing, [action(first)])).toEqual([]);
  });
  it("shows a matching fresh native calculation only as one dated marker", () => {
    const accepted = point(1, first, first);
    const method = {
      id: "method",
      code: "UFCF_ENTERPRISE_IRR",
      version: 1,
      title: "UFCF",
      cash_flow_basis: "Unlevered",
      perspective: "ENTERPRISE" as const,
      entry_value_basis: "Market price",
      share_price_basis:
        "Exact valuation-listing quote, split-adjusted close, in model currency.",
      comparability_group: "UFCF",
      cross_method_policy: "SAME_METHOD_ONLY" as const,
      limitation: "",
      effective_from: first,
      recorded_at: first,
    };
    const missing = {
      ...accepted,
      model_type: "UFCF_DCF_10Y_FADE" as const,
      return_methodology: method,
      return_methodology_status: "CLASSIFIED" as const,
      share_price_basis_status: "UNAVAILABLE" as const,
      market_price: {
        ...accepted.market_price,
        status: "NO_DATA" as const,
        quote: null,
        model_reference_price: null,
        observation_id: null,
      },
    };
    const data = history(missing);
    const seen = data.known_at;
    const quote = {
      ...accepted.market_price,
      effective_at: seen,
      observed_at: seen,
      recorded_at: seen,
    };
    const calc = {
      model_id: "one",
      model_name: "ADR DCF",
      model_type: missing.model_type,
      revision_id: "r-1",
      revision_number: 1,
      methodology_version: "v1",
      effective_at: first,
      recorded_at: first,
      calculated_as_of: data.as_of + "T23:59:59.999Z",
      known_at: seen,
      accepted_output_id: "output",
      accepted_reference_price: null,
      accepted_reference_price_observation_id: null,
      accepted_reference_price_effective_at: null,
      market_price: quote,
      outputs: {
        return_methodology: method,
        status: "COMPLETE" as const,
        model_currency: "USD",
        price_observation_id: quote.observation_id,
        current_price: quote.model_reference_price,
        price_effective_at: seen,
        price_status: "FRESH" as const,
        price_unavailable_reason: null,
        irr_unavailable_reason: null,
        bear_fv: "85",
        base_fv: "100",
        bull_fv: "115",
        bear_probability: "0.25",
        base_probability: "0.5",
        bull_probability: "0.25",
        weighted_fv: "100",
        weighted_upside: "0.11",
        expected_cash_flow_irr: "0.12",
        hurdle: "0.10",
        expected_excess: "0.02",
        forward_fundamental_cagr: "0.03",
      },
    } satisfies NonNullable<
      CompanyExpectedReturnHistory["current_calculations"]
    >[number];
    const snapshot = { ...data, current_calculations: [calc] };
    const [result] = fairValueModels(snapshot, listing, []);
    expect(result.currentMarker).toEqual({
      weightedFairValue: "100",
      at: Date.parse(seen),
      quoteAt: seen,
      source: "Fixture quote",
      revisionNumber: 1,
    });
    expect(result.current).toBeNull();
    expect(fairValueAt(result, result.cutoffAt)).toBeNull();
    expect(fairValueAt(result, Date.parse(first))).toBeNull();
    expect(fairValueModels(snapshot, listing, [action(second)])).toEqual([]);
    for (const broken of [
      { ...calc, revision_id: "previous" },
      { ...calc, market_price: { ...quote, listing_id: "ordinary" } },
      {
        ...calc,
        outputs: { ...calc.outputs, weighted_fv: "100.0000000000001" },
      },
      { ...calc, outputs: { ...calc.outputs, price_observation_id: "other" } },
      { ...calc, market_price: { ...quote, status: "STALE" as const } },
      { ...calc, calculated_as_of: first },
      { ...calc, known_at: third },
    ])
      expect(
        fairValueModels(
          { ...data, current_calculations: [broken] },
          listing,
          [],
        ),
      ).toEqual([]);
    expect(
      fairValueModels(
        { ...snapshot, current_calculations: [calc, calc] },
        listing,
        [],
      ),
    ).toEqual([]);
  });
});
