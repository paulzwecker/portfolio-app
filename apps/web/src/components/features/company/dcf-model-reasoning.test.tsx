import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  FinancialModel,
  FinancialModelRevision,
} from "@/lib/domain-contracts";
import { DcfModelReasoning } from "./dcf-model-reasoning";

const scenario = {
  id: "base-case",
  revision_id: "accepted",
  scenario: "BASE",
  rationale: "Higher factory utilization supports operating leverage.",
  probability: "0.60",
  year10_ufcf_growth: "0.04",
  terminal_growth: "0.02",
  tail_ufcf_growth: null,
  years: [1, 2, 3, 4, 5].map((year) => ({
    id: `base-year-${year}`,
    scenario_id: "base-case",
    forecast_year: year,
    revenue_growth: "0.055",
    ebit_margin: "0.155",
    tax_rate: "0.21",
    da_to_revenue: "0.023",
    capex_to_revenue: "0.071",
    nwc_to_revenue: "0.171",
    discount_rate: "0.104",
  })),
} satisfies FinancialModelRevision["scenarios"][number];

const projection = {
  id: "base-year-five",
  scenario_id: "base-case",
  forecast_year: 5,
  revenue: "3.867",
  ebit: "0.599",
  nopat: "0.473",
  depreciation_amortization: "0.089",
  capex: "0.275",
  net_working_capital: "0.661",
  change_in_nwc: "0.034",
  unlevered_free_cash_flow: "0.253",
  revenue_growth: "0.055",
  discount_rate: "0.104",
  discount_factor: "0.61",
  present_value_ufcf: "0.154",
  terminal_value: null,
} satisfies FinancialModelRevision["projections"][number];

const model = {
  id: "model",
  current_revision_id: "accepted",
  model_currency: "EUR",
  current_revision: {
    id: "accepted",
    model_id: "model",
    outputs: {
      bear_fv: "17.25",
      base_fv: "27.50",
      bull_fv: "37.75",
      weighted_fv: "28.45",
    },
    base: {
      base_revenue: "2.41",
      base_ebit_margin: "0.12",
      base_tax_rate: "0.23",
      base_da_to_revenue: "0.02",
      base_capex_to_revenue: "0.07",
      base_nwc_to_revenue: "0.15",
      net_cash_debt: "-0.7",
      diluted_shares: "0.12",
    },
    scenarios: [scenario],
    projections: [
      projection,
      {
        ...projection,
        forecast_year: 10,
        scenario_id: "other-case",
        terminal_value: "987.654",
      },
    ],
  },
} as unknown as FinancialModel;

describe("DCF model reasoning", () => {
  it("shows the accepted opening scale, scenario rationale and exact What-if links", () => {
    const assumptionHref = vi.fn(
      (name, year, field) => `/test/${name}/${year}/${field}`,
    );
    const html = renderToStaticMarkup(
      <DcfModelReasoning model={model} assumptionHref={assumptionHref} />,
    );

    expect(html).toContain("€2.41bn");
    expect(html).toContain("-€700.00m");
    expect(html).toContain("120m");
    expect(html).toContain("60% scenario weight");
    expect(html).toContain("€27.50");
    expect(html).toContain("€28.45");
    expect(html).toContain(scenario.rationale);
    expect(html).toContain("€3.867bn");
    expect(html).toContain("€253.00m");
    expect(html).toContain('href="/test/BASE/1/revenue_growth"');
    expect(html).toContain('href="/test/BASE/5/discount_rate"');
    expect(html).toContain("Unavailable");
    expect(html).not.toContain("987.654");
    expect(assumptionHref).not.toHaveBeenCalledWith(
      "BASE",
      10,
      expect.anything(),
    );
  });

  it("describes the recorded cash-flow tail when the revision has one", () => {
    const explicit = {
      ...model,
      current_revision: {
        ...model.current_revision,
        scenarios: [
          {
            ...scenario,
            tail_ufcf_growth: [6, 7, 8, 9, 10].map((year) => ({
              id: `tail-${year}`,
              scenario_id: scenario.id,
              forecast_year: year,
              ufcf_growth: "0.04",
            })),
          },
        ],
      },
    };
    const html = renderToStaticMarkup(
      <DcfModelReasoning model={explicit} assumptionHref={() => null} />,
    );
    expect(html).toContain("using the recorded annual growth rates");
    expect(html).not.toContain("fading cash-flow growth");
  });

  it("withholds values and links when the revision identity differs", () => {
    const assumptionHref = vi.fn(() => "/unexpected");
    const html = renderToStaticMarkup(
      <DcfModelReasoning
        model={{ ...model, current_revision_id: "successor" }}
        assumptionHref={assumptionHref}
      />,
    );
    expect(html).toContain("selected revision’s DCF inputs are unavailable");
    expect(html).not.toContain("€2.41bn");
    expect(assumptionHref).not.toHaveBeenCalled();
  });
});
