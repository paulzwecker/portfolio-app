// Synthetic accepted operating DCF shared by portfolio and company browser journeys.
export const id = "11111111-1111-4111-8111-111111111111";
export const ufcfReturnMethodology = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  code: "UFCF_ENTERPRISE_IRR",
  version: 1,
  title: "Probability-weighted enterprise UFCF IRR",
  cash_flow_basis: "Probability-weighted annual unlevered free cash flow.",
  perspective: "ENTERPRISE",
  entry_value_basis:
    "Implied enterprise cost from exact listing price and net cash.",
  share_price_basis: "Exact valuation listing split-adjusted close.",
  comparability_group: "ENTERPRISE_UFCF",
  cross_method_policy: "SAME_METHOD_ONLY",
  limitation: "Not shareholder-distribution IRR.",
  effective_from: "2026-10-09T00:00:00Z",
  recorded_at: "2026-10-09T00:00:00Z",
};
export const contractModelId = "99999999-9999-4999-8999-999999999999";
export const contractRevisionId = "22222222-2222-4222-8222-222222222222";
export const contractListing = {
  id: "77777777-7777-4777-8777-777777777777",
  security_id: "88888888-8888-4888-8888-888888888888",
  venue: "NASDAQ",
  ticker: "EXM",
  currency: "USD",
  is_demo: true,
};
export const contractBase = {
  base_revenue: "100",
  base_ebit_margin: "0.2",
  base_tax_rate: "0.25",
  base_da_to_revenue: "0.03",
  base_capex_to_revenue: "0.02",
  base_nwc_to_revenue: "0.04",
  net_cash_debt: "-5",
  diluted_shares: "10",
};
export const scenarioNames = ["BEAR", "BASE", "BULL"] as const;
export const contractScenarioIds = [
  "33333333-3333-4333-8333-333333333331",
  "33333333-3333-4333-8333-333333333332",
  "33333333-3333-4333-8333-333333333333",
];
export const contractScenarios = scenarioNames.map(
  (scenario, scenarioIndex) => ({
    scenario,
    probability: scenario === "BASE" ? "0.6" : "0.2",
    terminal_growth: "0.025",
    year10_ufcf_growth: "0.04",
    rationale: `${scenario} case assumptions`,
    years: Array.from({ length: 5 }, (_, index) => ({
      forecast_year: index + 1,
      revenue_growth: scenario === "BASE" ? "0.1" : "0.08",
      ebit_margin: "0.2",
      tax_rate: "0.25",
      da_to_revenue: "0.03",
      capex_to_revenue: "0.02",
      nwc_to_revenue: "0.04",
      discount_rate: "0.09",
    })),
    id: contractScenarioIds[scenarioIndex],
  }),
);
export const contractOutputs = {
  id: "44444444-4444-4444-8444-444444444444",
  revision_id: contractRevisionId,
  return_methodology: ufcfReturnMethodology,
  status: "PARTIAL",
  model_currency: "USD",
  price_observation_id: null,
  current_price: null,
  price_effective_at: null,
  price_status: "NO_DATA",
  price_unavailable_reason: "No comparable quote is available.",
  irr_unavailable_reason: "No comparable quote is available.",
  bear_fv: "15",
  base_fv: "20",
  bull_fv: "30",
  bear_probability: "0.2",
  base_probability: "0.6",
  bull_probability: "0.2",
  weighted_fv: "21",
  weighted_upside: null,
  expected_cash_flow_irr: null,
  hurdle: "0.09",
  expected_excess: null,
  forward_fundamental_cagr: null,
};
export const contractProjections = contractScenarioIds.flatMap((scenario_id) =>
  Array.from({ length: 10 }, (_, index) => {
    const forecast_year = index + 1;
    const detailed = forecast_year <= 5;
    return {
      id: `55555555-5555-4555-8555-55555555555${index % 10}`,
      scenario_id,
      forecast_year,
      revenue: detailed ? "100" : null,
      ebit: detailed ? "20" : null,
      nopat: detailed ? "15" : null,
      depreciation_amortization: detailed ? "3" : null,
      capex: detailed ? "2" : null,
      net_working_capital: detailed ? "4" : null,
      change_in_nwc: detailed ? "1" : null,
      unlevered_free_cash_flow: "15",
      revenue_growth: "0.1",
      discount_rate: "0.09",
      discount_factor: "0.65",
      present_value_ufcf: "10",
      terminal_value: forecast_year === 10 ? "100" : null,
    };
  }),
);
export const contractRevision = {
  id: contractRevisionId,
  model_id: contractModelId,
  revision_number: 1,
  base_revision_id: null,
  methodology_version: "ufcf-dcf-fade-v1",
  source_revision_id: null,
  actor: "SYSTEM",
  source: "browser fixture",
  rationale: "Initial reviewed scenario assumptions.",
  effective_at: "2026-10-05T00:00:00Z",
  recorded_at: "2026-10-05T00:00:00Z",
  outputs: contractOutputs,
  base: contractBase,
  scenarios: contractScenarios.map((scenario) => ({
    id: scenario.id,
    revision_id: contractRevisionId,
    scenario: scenario.scenario,
    probability: scenario.probability,
    terminal_growth: scenario.terminal_growth,
    year10_ufcf_growth: scenario.year10_ufcf_growth,
    rationale: scenario.rationale,
    years: scenario.years.map((year, index) => ({
      ...year,
      id: `66666666-6666-4666-8666-66666666666${index}`,
      scenario_id: scenario.id,
    })),
  })),
  projections: contractProjections,
};
export const contractModel = {
  id: contractModelId,
  company_id: id,
  model_type: "UFCF_DCF_10Y_FADE",
  model_name: "Example operating DCF",
  valuation_listing: contractListing,
  model_currency: "USD",
  source_model_key: null,
  created_at: "2026-10-05T00:00:00Z",
  current_revision_id: contractRevisionId,
  current_revision: contractRevision,
  history: [contractRevision],
};
