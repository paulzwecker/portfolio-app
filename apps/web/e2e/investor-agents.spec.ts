import { expect, test, type Page } from "@playwright/test";
import { modelExplorerFixture } from "./fixtures/model-explorer";
import { portfolioFixture } from "./fixtures/portfolio";

const stamp = "2026-10-16T14:00:00Z";
const runId = "a9b4360d-f19a-43fd-9e90-daa6347560e5";
const citationUrl = "https://example.org/investor-fixtures/earnings";

type Agent = "MARKET_EXPECTATIONS" | "SHARED_EXPOSURES";

async function mockRuns<Result extends object>(
  page: Page,
  path: string,
  agent: Agent,
  subject: string,
  result: Result,
) {
  const writes: unknown[] = [];
  let finish!: () => void;
  const proceed = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const summary = {
    id: runId,
    trigger: "MANUAL",
    completed_at: stamp,
    input_fingerprint: "1".repeat(64),
  };
  const completed = { ...summary, result };
  const changedSummary = {
    ...summary,
    id: "93105b53-d857-4677-981c-16fdfdeaf177",
    trigger: "INPUT_CHANGE",
    completed_at: "2026-10-19T14:00:00Z",
    input_fingerprint: "2".repeat(64),
  };
  let changedResult: Result | null = null;
  let recorded = false;
  function envelope(disposition: "CREATED" | null) {
    return {
      agent,
      subject_id: subject,
      disposition,
      latest: changedResult
        ? { ...changedSummary, result: changedResult }
        : recorded
          ? completed
          : null,
      previous: changedResult ? completed : null,
      history: changedResult
        ? [changedSummary, summary]
        : recorded
          ? [summary]
          : [],
    };
  }
  await page.route(`**/api/research/${path}`, async (route) => {
    if (route.request().method() === "POST") {
      writes.push(route.request().postDataJSON());
      await proceed;
      recorded = true;
    }
    await route.fulfill({
      json: envelope(route.request().method() === "POST" ? "CREATED" : null),
    });
  });
  return {
    writes,
    finish,
    inputChange: (update: (previous: Result) => Result) => {
      changedResult = update(result);
    },
  };
}

test("an investor opens a holding, starts one price analysis and inspects the implication and source", async ({
  page,
}) => {
  const data = await modelExplorerFixture(page);
  const { model, company, listing } = data;
  const marketPrice = {
    status: "AVAILABLE",
    listing_id: listing.id,
    ticker: listing.ticker,
    venue: listing.venue,
    listing_currency: "USD",
    quote: "19.50",
    quote_currency: "USD",
    model_reference_price: "19.50",
    model_currency: "USD",
    effective_at: stamp,
    observed_at: stamp,
    recorded_at: stamp,
    provider: "Synthetic exchange",
    adjustment_basis: "Split-adjusted",
    observation_id: runId,
    source_ref: null,
    reason: null,
  };
  const runs = await mockRuns(
    page,
    `financial-models/${model.id}/agents/market-expectations`,
    "MARKET_EXPECTATIONS",
    model.id,
    {
      company_id: company.id,
      model_id: model.id,
      listing_id: listing.id,
      revision_id: model.current_revision_id,
      model_name: model.model_name,
      model_type: model.model_type,
      currency: "USD",
      methodology: "UFCF_DCF_10Y_FADE",
      return_basis: "ENTERPRISE",
      required_return: "0.15",
      market_price: marketPrice,
      accepted_return: "0.112",
      status: "AVAILABLE",
      reason: null,
      drivers: [
        {
          field: "revenue_growth",
          label: "Revenue growth",
          years: 1,
          status: "SOLVED",
          accepted: "0.20",
          required: "0.239",
          lower: "-0.8",
          upper: "1.0",
          reason: null,
        },
      ],
      evidence: [
        {
          id: runId,
          revision_id: "01111111-1234-41ab-8123-000000000001",
          metric: "revenue_growth",
          kind: "MANAGEMENT_GUIDANCE",
          period_end: "2027-12-31",
          fiscal_period: "FY 2027",
          as_of: "2026-10-15",
          value: "0.21",
          unit: "ratio",
          basis: "reported",
          publisher: "Northline investor relations",
          retrieved_at: stamp,
          comparison:
            "Context only. The observation predates the accepted revision.",
          difference_from_required: null,
          source_url: citationUrl,
          locator: "Growth outlook table",
        },
      ],
    },
  );
  await page.goto(
    `/company/${company.id}?view=valuation&listing=${listing.id}&model=${model.id}`,
  );
  await page
    .getByRole("navigation", { name: "Model workspace sections" })
    .getByRole("button", { name: "What’s priced in?", exact: true })
    .click();
  const analyze = page.getByRole("button", {
    name: "Analyze current price",
    exact: true,
  });
  await expect(analyze).toBeEnabled();
  expect(runs.writes).toEqual([]);
  await analyze.click();
  await expect.poll(() => runs.writes.length).toBe(1);
  await expect(
    page.getByRole("button", { name: "Analyzing…", exact: true }),
  ).toBeDisabled();
  runs.finish();
  await expect(page.getByText(/23[.,]9\s*%/).first()).toBeVisible();
  await page.getByText(/^Evidence for this model/).click();
  const source = page.getByRole("link", {
    name: "Northline investor relations",
    exact: true,
  });
  await expect(source).toHaveAttribute("href", citationUrl);
  await expect(
    page.getByText(/Context only\. The observation predates/),
  ).toBeVisible();
  expect(runs.writes).toEqual([{}]);
  runs.inputChange((previous) => ({
    ...previous,
    drivers: previous.drivers.map((row) => ({ ...row, required: "0.28" })),
    market_price: { ...previous.market_price, quote: "21.00" },
  }));
  await page.reload();
  await expect(page.getByText(/^Last run .*Inputs changed/)).toBeVisible();
  await expect(page.getByText(/^Implied 28%$/)).toBeVisible();
  await page.getByText("Calculation details", { exact: true }).click();
  await expect(page.getByText(/^Previously implied 23[.,]9%/)).toBeVisible();
  expect(runs.writes).toEqual([{}]);
  expect(data.writes).toEqual([]);
});

test("Portfolio Review runs a portfolio-scoped exposure review and opens its saved analysis in Risk", async ({
  page,
}) => {
  const overview = portfolioFixture();
  const id = overview.portfolio.id;
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(`**/api/research/portfolios/${id}/overview`, (route) =>
    route.fulfill({ json: overview }),
  );
  const holdings = overview.companies.slice(0, 2).map((holding, index) => ({
    company_id: holding.company.id,
    name: holding.company.name,
    basis: "ISSUER_STATEMENT",
    tickers: [holding.positions[0].ticker],
    weight: index ? "0.04" : "0.09",
    evidence: [
      {
        kind: "ISSUER_DISCLOSURE",
        title: "Synthetic quarterly filing",
        excerpt:
          "Equipment orders depend on the availability of AI infrastructure funding.",
        locator: "Management discussion, p. 6",
        url: citationUrl,
        published_on: "2026-10-10",
        model_id: null,
        model_revision_id: null,
        claim_key: null,
        relationship: "CONTEXT",
      },
    ],
  }));
  const runs = await mockRuns(
    page,
    `portfolios/${id}/agents/shared-exposures`,
    "SHARED_EXPOSURES",
    id,
    {
      portfolio_id: id,
      snapshot_id: overview.snapshot!.id,
      holdings_as_of: stamp,
      valuation_as_of: stamp,
      holdings_freshness: "FRESH",
      status: "PARTIAL",
      holding_count: 22,
      reviewed_count: 2,
      standalone_count: 1,
      themes: [
        {
          key: "ai-infrastructure",
          label: "AI infrastructure demand",
          company_count: 2,
          portfolio_weight: "0.13",
          holdings,
        },
      ],
      coverage: holdings.map((h) => ({
        company_id: h.company_id,
        name: h.name,
        status: "MATCHED",
        reason: "A source describes this dependency.",
        review_leads: [],
      })),
      limitations: ["Certain holdings have no comparable disclosure."],
    },
  );
  await page.goto("/portfolio/overview#portfolio-decision-context");
  await page.getByText("Run a check", { exact: true }).click();
  await page.getByText("Review portfolio exposures", { exact: true }).click();
  const review = page.getByRole("button", {
    name: "Review portfolio exposure",
    exact: true,
  });
  await expect(review).toBeEnabled();
  expect(runs.writes).toEqual([]);
  await review.click();
  await expect.poll(() => runs.writes.length).toBe(1);
  await expect(
    page.getByRole("button", { name: "Analyzing…", exact: true }),
  ).toBeDisabled();
  runs.finish();
  const details = page.getByRole("link", {
    name: "View shared exposures in Risk",
  });
  await expect(details).toHaveAttribute(
    "href",
    `/portfolio/overview?portfolio=${id}#portfolio-risk`,
  );
  await details.click();
  await expect(
    page.getByRole("heading", { name: "Shared exposures", exact: true }),
  ).toBeVisible();
  const theme = page
    .getByText("AI infrastructure demand", { exact: true })
    .first();
  await expect(theme).toBeVisible();
  await expect(page.getByText(/13(?:[.,]0+)?\s*%/).first()).toBeVisible();
  const panel = page.getByRole("region", {
    name: "Shared exposures",
    exact: true,
  });
  await expect(panel.getByText("Partial", { exact: true })).toBeVisible();
  await theme.click();
  const filing = panel
    .getByRole("link", { name: "Synthetic quarterly filing", exact: true })
    .first();
  await expect(filing).toBeVisible();
  await expect(filing).toHaveAttribute("href", citationUrl);
  await page.reload();
  await expect(theme).toBeVisible();
  expect(runs.writes).toEqual([{}]);
});
