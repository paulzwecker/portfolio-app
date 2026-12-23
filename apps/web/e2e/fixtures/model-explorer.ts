import type { Page } from "@playwright/test";
import {
  contractModel,
  contractRevision,
  contractListing,
} from "./accepted-model";
import { portfolioFixture } from "./portfolio";
import { sensitivityFixture } from "./dcf-sensitivity.mjs";

const day = "2026-10-15";
const time = day + "T16:00:00Z";
const sourceUrl = "https://example.org/northline/quarterly-results";
const reviewedModelId = "71819557-f2bc-41ed-af16-a9eac7c45e78";
const reviewedRevisionId = "2e8e6034-9850-4c45-a56e-1971d170e074";

export async function modelExplorerFixture(page: Page, operating = false) {
  const portfolio = portfolioFixture();
  const held = portfolio.companies[1];
  held.company.name = "Northline Instruments";
  const position = held.positions[0];
  position.ticker = "NLI";
  position.security_name = "Northline Instruments common stock";
  const listing = {
    ...contractListing,
    id: position.listing_id,
    security_id: position.security_id,
    ticker: position.ticker,
  };
  const security = {
    id: position.security_id,
    company_id: held.company.id,
    name: position.security_name,
    security_type: "COMMON_STOCK",
    share_class: null,
    underlying_security_id: null,
    is_demo: true,
  };
  const revision = {
    ...contractRevision,
    effective_at: time,
    recorded_at: time,
    source: "Northline annual results",
    rationale: "Service revenue and renewal demand support the base case.",
    outputs: {
      ...contractRevision.outputs,
      status: "COMPLETE",
      price_status: "FRESH",
      price_observation_id: "e516c644-d85f-4de0-994e-870bb5721897",
      price_effective_at: time,
      current_price: "19.5",
      price_unavailable_reason: null,
      irr_unavailable_reason: null,
      weighted_upside: "0.076923",
      expected_cash_flow_irr: "0.118",
      expected_excess: "0.028",
      forward_fundamental_cagr: "0.067",
    },
    projections: contractRevision.projections.map((point) => {
      const scenario = contractRevision.scenarios.find(
        (s) => s.id === point.scenario_id,
      )!;
      const growth = { BEAR: 0.04, BASE: 0.1, BULL: 0.14 }[scenario.scenario];
      return {
        ...point,
        revenue:
          point.revenue === null
            ? null
            : (100 * (1 + growth) ** point.forecast_year).toFixed(2),
        unlevered_free_cash_flow: (
          15 *
          (1 + growth) ** point.forecast_year
        ).toFixed(2),
      };
    }),
  };
  const model = {
    ...contractModel,
    company_id: held.company.id,
    valuation_listing: listing,
    model_name: "Operating cash flow",
    current_revision: revision,
    history: [revision],
  };
  const sourceRevision = {
    ...contractRevision,
    model_id: reviewedModelId,
    id: reviewedRevisionId,
    methodology_version: "source-scenario-v1",
    source: "Reviewed valuation note",
    outputs: {
      ...contractRevision.outputs,
      revision_id: reviewedRevisionId,
      expected_cash_flow_irr: null,
    },
  };
  const source = {
    model_id: reviewedModelId,
    model_name: "Reviewed equity scenarios",
    model_type: "SOURCE_SCENARIO_V1",
    valuation_listing_id: listing.id,
    model_currency: "USD",
    accepted_revision: sourceRevision,
    driver_projections: [],
    drivers_truncated: false,
    revision_history_href: "/example/reviewed-equity",
    source_scenario: {
      profile: operating ? "P-AMD" : "P-MORN",
      cells: operating
        ? { J16: "0.1", J17: "0.25", J19: "0.04" }
        : { AA212: "0.1234" },
      component_cells: {},
      ordinary_per_receipt: "1",
      source_currency_per_usd: "1",
      conversion_date: null,
      conversion_source: null,
    },
  };
  const coverage = {
    status: "NO_DATA",
    reason: null,
    latest_recorded_at: null,
    truncated: false,
  };
  const context = {
    contract_type: "CompanyAgentContextV1",
    contract_version: "1.0.0",
    company: held.company,
    securities: [security],
    listings: [listing],
    metric_definitions: [],
    metric_observations: [],
    guidance_observations: [],
    consensus_periods: [],
    native_models: [source],
    metrics_status: coverage,
    guidance_status: coverage,
    consensus_status: coverage,
    native_models_status: { ...coverage, status: "AVAILABLE" },
    consensus_continuity_status: "NO_MAPPING",
    consensus_provider_id: null,
  };
  const issuerPassage =
    "Recurring service revenue grew as more customers renewed multiyear contracts.";
  const quote = {
    id: revision.outputs.price_observation_id,
    listing_id: listing.id,
    market_date: time,
    recorded_at: time,
    observed_at: time,
    provider: "Example market data",
    provider_symbol: listing.ticker,
    currency: "USD",
    adjustment_basis: "SPLIT_ADJUSTED",
    data_quality: "PASS",
    source_ref: "https://example.org/northline/close",
    provider_close: "19.50",
    split_adjusted_close: "19.50",
    total_return_close: null,
    volume: null,
  };
  const market = {
    listing,
    latest: quote,
    history: [quote],
    freshness: "FRESH",
    availability: "AVAILABLE",
    age_days: 0,
    price_regime: null,
    last_market_update: time,
    analytics: {
      status: "PARTIAL",
      methodology_version: "split-adjusted-price-history-v1",
      observation_count: 1,
      as_of: time,
      daily_return: null,
      dma_20: null,
      dma_50: null,
      dma_200: null,
      high_52w: null,
      drawdown_52w: null,
      price_return_1m: null,
      price_return_3m: null,
      price_return_6m: null,
      realized_vol_20d: null,
      trend_state: null,
      correction_state: null,
    },
  };
  const release = {
    id: "bf03d75a-92bc-438b-9c7b-b94869fb7622",
    company_id: held.company.id,
    security_id: null,
    stream_key: "earnings-model-review",
    revision_number: 1,
    contract_version: "1.2.0",
    external_revision_id: "synthetic-q3-review",
    supersedes_revision_id: null,
    author_id: "Research desk",
    source_id: "Northline investor relations",
    source_reference: sourceUrl,
    observed_at: time,
    recorded_at: time,
    status: "PUBLISHED",
    rationale:
      "The latest service renewals support the accepted first-year growth rate.",
    uncertainty: null,
    content_fingerprint: "a".repeat(64),
    forecasts: [],
    trigger_references: [],
    assessments: [
      {
        id: "677c53e5-3dc7-4cd9-a82e-b4017d344fe4",
        assessment_type: "BUSINESS_OUTLOOK",
        status: "AVAILABLE",
        status_reason: null,
        narrative: "Renewals support the base case.",
        confidence: "MEDIUM",
        uncertainty: null,
      },
    ],
    evidence: [
      {
        id: "b335048a-1d6c-4d25-922f-6d7f7529bc8c",
        source_document_id: null,
        source_document_title: null,
        source_name: "Northline Q3 update",
        external_identifier: null,
        source_url: sourceUrl,
        published_at: day,
        excerpt: issuerPassage,
        note: null,
      },
    ],
    earnings_review: {
      listing_id: listing.id,
      base_revision_id: model.current_revision_id,
      period_end: "2026-09-30",
      period: "Q3 2026",
      driver: "revenue_growth",
      conclusion: "RETAIN",
      comparable_period: "Year 1 base revenue growth",
      accepted_base_year_one: "0.1",
    },
  };
  const decisions = [
    {
      company_id: held.company.id,
      name: held.company.name,
      actual_weight: held.current_weight,
      target_weight: held.target_weight,
      gap: held.allocation_gap,
      reasons: [],
      positions: held.positions,
      models: [
        {
          id: model.id,
          revision_id: model.current_revision_id,
          name: model.model_name,
          listing: `${listing.venue}:${listing.ticker}`,
          currency: "USD",
          price: null,
          price_date: null,
          price_status: "NO_DATA",
          fair_value: "21",
          return_label: "Enterprise IRR",
          modeled_return: null,
          hurdle_met: null,
          review_date: day,
        },
      ],
    },
  ];
  const previews: string[] = [];
  const writes: string[] = [];
  const companies = `companies/${held.company.id}`;
  const read: Record<string, unknown> = {
    portfolios: [portfolio.portfolio],
    [`portfolios/${portfolio.portfolio.id}/overview`]: portfolio,
    [`portfolios/${portfolio.portfolio.id}/decisions`]: decisions,
    [companies]: {
      company: held.company,
      securities: [security],
      listings: [listing],
      lifecycle_history: [],
      positions: [],
      portfolio: null,
      portfolio_context: null,
      holding_snapshot: null,
      target_weight: null,
      target_revision_id: null,
    },
    [companies + "/market-data"]: [market],
    [companies + "/financial-models"]: [model],
    [companies + "/canonical-financial-models"]: [],
    [companies + "/agent-context"]: context,
    [companies + "/expected-return-history"]: {
      company_id: held.company.id,
      as_of: day,
      known_at: time,
      status: "NO_HISTORY",
      history: [],
      current_calculations: [],
    },
    [companies + "/model-outputs/current"]: {
      company_id: held.company.id,
      status: "NO_MODEL",
      history_count: 0,
      models: [],
    },
    [companies + "/research"]: {
      company_id: held.company.id,
      as_of: null,
      known_at: null,
      streams: [
        {
          stream_key: release.stream_key,
          current_revision: release,
          history: [release],
        },
      ],
    },
    [companies + "/model-input-evidence"]: [
      {
        id: "740f8c23-907c-49de-810e-cca2d2158562",
        revision_id: model.current_revision_id,
        metric: "service_revenue",
        kind: "REPORTED_ACTUAL",
        value: "24.2",
        unit: "USD million",
        basis: "Reported continuing operations",
        fiscal_period: "Q3 2026",
        period_end: "2026-09-30",
        as_of: day,
        source_url: sourceUrl,
        locator: "Service revenue table",
        publisher: "Northline investor relations",
      },
    ],
    [companies + "/model-migration-status"]: {
      company_id: held.company.id,
      inventory_available: true,
      models: [],
    },
    [`financial-models/${model.id}/sensitivity`]: sensitivityFixture(),
    "model-revision-proposals": [],
  };
  await page.route("**/api/research/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/research/", "");
    if (
      request.method() === "POST" &&
      path === `financial-models/${model.id}/revisions/preview`
    ) {
      const posted = request.postDataJSON();
      const growth = posted.scenarios.find(
        (item: { scenario: string }) => item.scenario === "BASE",
      ).years[0].revenue_growth;
      previews.push(growth);
      const { outputs, projections, scenarios } = model.current_revision;
      const changed = Number(growth) === 0.145;
      const proposed = changed
        ? {
            ...outputs,
            base_fv: "22.5",
            weighted_fv: "22.5",
            weighted_upside: "0.153846",
            expected_cash_flow_irr: "0.124",
            expected_excess: "0.034",
          }
        : outputs;
      return route.fulfill({
        json: {
          model_id: model.id,
          base_revision_id: model.current_revision_id,
          current_revision_id: model.current_revision_id,
          current_revision_number: 1,
          model_currency: model.model_currency,
          ...(posted.required_return === undefined
            ? {}
            : {
                entry_price: {
                  required_return: posted.required_return,
                  weighted_entry_price: changed ? "22.5" : "21",
                  unavailable_reason: null,
                },
              }),
          outputs: proposed,
          projections: projections.map((point) => {
            const scenario = scenarios.find(
              (s) => s.id === point.scenario_id,
            )!.scenario;
            if (!changed || scenario !== "BASE") return { ...point, scenario };
            // Synthetic scenario response for this one edited Year 1 input.
            const factor = 1.145 / 1.1;
            return {
              ...point,
              scenario,
              revenue:
                point.revenue === null
                  ? null
                  : (Number(point.revenue) * factor).toFixed(2),
              unlevered_free_cash_flow: (
                Number(point.unlevered_free_cash_flow) * factor
              ).toFixed(2),
            };
          }),
        },
      });
    }
    if (request.method() !== "GET") {
      writes.push(request.method() + " " + path);
      return route.fulfill({
        status: 405,
        json: { detail: "Fixture permits read-only previews." },
      });
    }
    return path in read
      ? route.fulfill({ json: read[path] })
      : route.fulfill({
          status: 404,
          json: { detail: "No optional fixture for this read." },
        });
  });
  return {
    model,
    listing,
    company: held.company,
    previews,
    writes,
    sourceUrl,
    reviewedModelId,
    reviewedRevisionId,
  };
}
