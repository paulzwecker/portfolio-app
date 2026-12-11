import { describe, expect, it } from "vitest";
import type {
  FinancialModel,
  ModelInputEvidence,
} from "@/lib/domain-contracts";
import { companyMetricData } from "./company-metric-data";
import {
  acceptedDcfModel,
  modelMetricSupported,
  modelProgression,
} from "./model-progression";
import {
  appendFiscalModelSeries,
  fiscalModelReference,
  observedFiscalCalendar,
} from "./use-fiscal-model-overlay";

const model = {
  id: "asml-model",
  company_id: "asml",
  model_currency: "EUR",
  model_type: "UFCF_DCF_10Y_FADE",
  source_model_key: "P-ASML",
  valuation_listing: {
    id: "listing",
    ticker: "ASML",
    venue: "AMS",
    currency: "EUR",
  },
  current_revision_id: "accepted",
  current_revision: {
    id: "accepted",
    model_id: "asml-model",
    revision_number: 1,
    effective_at: "2026-12-01T10:00:00Z",
    scenarios: [
      {
        id: "base",
        revision_id: "accepted",
        scenario: "BASE",
        years: [
          {
            scenario_id: "base",
            forecast_year: 1,
            revenue_growth: "0.107",
            ebit_margin: "0.3125",
          },
        ],
      },
      {
        id: "bear",
        revision_id: "accepted",
        scenario: "BEAR",
        years: [],
      },
      {
        id: "bull",
        revision_id: "accepted",
        scenario: "BULL",
        years: [],
      },
    ],
    projections: [
      {
        scenario_id: "bear",
        forecast_year: 1,
        revenue: "35",
        unlevered_free_cash_flow: "4",
      },
      {
        scenario_id: "base",
        forecast_year: 1,
        revenue: "44.1",
        ebit: "13.78125",
        unlevered_free_cash_flow: "10.1",
      },
      {
        scenario_id: "base",
        forecast_year: 2,
        revenue: "49.6",
        ebit: "14.1",
        unlevered_free_cash_flow: "10.2",
      },
      {
        scenario_id: "bull",
        forecast_year: 1,
        revenue: "51.2",
      },
      {
        scenario_id: "base",
        forecast_year: 6,
        revenue: null,
        ebit: null,
        unlevered_free_cash_flow: "11.7",
      },
    ],
  },
} as unknown as FinancialModel;

const actual: ModelInputEvidence = {
  id: "issuer-revenue-fy2025",
  revision_id: "accepted",
  metric: "revenue",
  kind: "REPORTED_ACTUAL",
  period_end: "2025-12-31",
  fiscal_period: "FY2025",
  publisher: "ASML",
  as_of: "2026-01-28",
  value: "32",
  unit: "EUR billion",
  basis: "Consolidated US GAAP total net sales",
  source_url: "https://example.com/result",
  locator: "Reported figures",
};

describe("accepted model projection", () => {
  it("binds a unique current revision to its exact same-currency listing", () => {
    expect(acceptedDcfModel([model], { companyId: "asml" })).toBe(model);
    for (const scope of [
      { companyId: "other" },
      { companyId: "asml", listingId: "different-listing" },
      { companyId: "asml", revisionId: "previous-revision" },
      { companyId: "asml", modelId: "different-model" },
    ])
      expect(acceptedDcfModel([model], scope)).toBeUndefined();
    expect(
      acceptedDcfModel([{ ...model, model_currency: "USD" }], {
        companyId: "asml",
      }),
    ).toBeUndefined();
    expect(
      acceptedDcfModel([model, model], { companyId: "asml" }),
    ).toBeUndefined();
  });

  it("keeps cases, units and model-year tail semantics intact", () => {
    expect(modelProgression(model, "revenue", "BASE")).toMatchObject({
      basis: "DCF revenue",
      unit: "EUR bn",
      points: [
        { year: 1, value: "44.1" },
        { year: 2, value: "49.6" },
      ],
    });
    expect(modelProgression(model, "revenue", "BEAR")?.points).toEqual([
      { year: 1, value: "35" },
    ]);
    expect(modelProgression(model, "ebit_margin", "BASE")).toMatchObject({
      unit: "%",
      points: [{ year: 1, value: "31.25" }],
    });
    expect(
      modelProgression(model, "free_cash_flow", "BASE")?.points.at(-1),
    ).toEqual({
      year: 6,
      value: "11.7",
    });
    expect(modelMetricSupported("gross_margin")).toBe(false);
  });

  it("keeps the forecast calendar fixed when a newer annual result arrives", () => {
    const later = {
      ...actual,
      id: "issuer-revenue-fy2026",
      as_of: "2027-01-27",
      period_end: "2026-12-31",
      fiscal_period: "FY2026",
    };
    expect(fiscalModelReference([later, actual], model)).toEqual({
      year: 2025,
      month: 12,
    });
    expect(fiscalModelReference([later], model)).toBeNull();
    expect(
      fiscalModelReference([{ ...actual, revision_id: "old" }], model),
    ).toBeNull();
  });

  it("adds three distinct annual case lines at the same fiscal alignment", () => {
    const data = companyMetricData("revenue", "annual", [actual]);
    const reference = { year: 2025, month: 12 };
    expect(observedFiscalCalendar(data, "revenue", "annual")).toEqual(
      reference,
    );
    expect(observedFiscalCalendar(data, "revenue", "quarterly")).toBeNull();
    expect(
      observedFiscalCalendar(
        companyMetricData("revenue", "annual", [
          { ...actual, period_end: "2025-12-28" },
        ]),
        "revenue",
        "annual",
      ),
    ).toBeNull();
    const href = ({ scenario, year }: { scenario: string; year: number }) =>
      `/company/asml?scenario=${scenario}&year=${year}`;
    expect(
      appendFiscalModelSeries(data, model, "revenue", reference, 2024, href),
    ).toBe(data);
    const aligned = appendFiscalModelSeries(
      data,
      model,
      "revenue",
      reference,
      2026,
      href,
    );
    expect(aligned.series[0]).toBe(data.series[0]);
    expect(
      aligned.series.slice(1).map((line) => [line.label, line.points[0].value]),
    ).toEqual([
      ["Model · Bear", "35000"],
      ["Model · Base", "44100"],
      ["Model · Bull", "51200"],
    ]);
    expect(aligned.series[2]).toMatchObject({
      kind: "model",
      modelScenario: "BASE",
      points: [
        { periodLabel: "FY2026", periodEnd: "2026-12-31", value: "44100" },
        { periodLabel: "FY2027", periodEnd: "2027-12-31", value: "49600" },
      ],
    });
    expect(
      aligned.observations.find((row) => row.modelScenario === "BULL"),
    ).toMatchObject({
      basis: "DCF revenue · assumed Year 1 = FY2026",
      modelHref: "/company/asml?scenario=BULL&year=1",
      revisionId: "accepted",
      unit: "EUR bn",
    });
  });

  it("uses another issuer's native currency and observed fiscal close", () => {
    const usdModel: FinancialModel = {
      ...model,
      company_id: "other",
      model_currency: "USD",
      source_model_key: null,
      valuation_listing: {
        ...model.valuation_listing,
        ticker: "OTHER",
        venue: "NASDAQ",
        currency: "USD",
      },
    };
    const usdActual: ModelInputEvidence = {
      ...actual,
      publisher: "Other issuer",
      unit: "USD billion",
      period_end: "2025-06-30",
    };
    const data = companyMetricData("revenue", "annual", [usdActual]);
    const reference = { year: 2025, month: 6 };
    expect(fiscalModelReference([usdActual], usdModel)).toEqual(reference);
    expect(
      appendFiscalModelSeries(
        data,
        model,
        "revenue",
        reference,
        2026,
        () => undefined,
      ),
    ).toBe(data);
    const aligned = appendFiscalModelSeries(
      data,
      usdModel,
      "revenue",
      reference,
      2026,
      () => undefined,
    );
    expect(aligned.series[2].points[0]).toMatchObject({
      periodEnd: "2026-06-30",
      periodLabel: "FY2026",
      value: "44100",
    });
  });

  it("keeps issuer-defined and provider-defined revenue separate from the DCF", () => {
    for (const [metric, basis] of [
      ["net_revenue", "Adyen non-IFRS metric, consolidated"],
      ["provider_revenue", "Provider-defined consolidated revenue"],
    ]) {
      const evidence = [{ ...actual, metric, basis, publisher: "Adyen" }];
      const data = companyMetricData(metric, "annual", evidence);
      expect(observedFiscalCalendar(data, metric, "annual")).toBeNull();
      expect(fiscalModelReference(evidence, model)).toBeNull();
    }
  });
});
