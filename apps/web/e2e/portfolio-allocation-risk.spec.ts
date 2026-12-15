import path from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import type {
  PortfolioRisk,
  RiskPoint,
  RiskWindow,
} from "../src/lib/portfolio-risk";
import type {
  PortfolioRiskAssessments,
  RiskAssessmentRevision,
} from "../src/lib/domain-contracts";
import type {
  AnalysisHistory,
  ExposureAnalysis,
} from "../src/lib/investor-agents";
import { portfolioFixture } from "./fixtures/portfolio";

const iso = "2026-12-04T22:00:00Z";
const since = "2025-12-12";
const uid = (n: number) =>
  `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function fixture() {
  const overview = portfolioFixture();
  overview.companies = overview.companies.slice(0, 6);
  const names = [
    "Northline Instruments",
    "Evergreen Commerce",
    "Atlas Automation",
    "Orbit Software",
    "Sable Health",
    "Cove Energy",
  ];
  const tickers = ["NLI", "EVRG", "ATLS", "ORBT", "SABL", "COVE"];
  const current = [0.17, 0.155, 0.14, 0.12, 0.09, 0.075];
  const target = [0.2, 0.15, 0.17, 0.12, 0.12, 0.12];
  const total = 1420;
  overview.base_market_value = String(total);
  overview.companies.forEach((row, i) => {
    row.company.name = names[i];
    row.current_weight = String(current[i]);
    row.target_weight = String(target[i]);
    row.allocation_gap = (target[i] - current[i]).toFixed(4);
    row.positions[0].ticker = tickers[i];
    row.positions[0].portfolio_weight = row.current_weight;
    row.current_market_value = (total * current[i]).toFixed(2);
    row.positions[0].base_market_value = row.current_market_value;
  });
  const fund = overview.standalone_positions[0];
  fund.portfolio_weight = "0.15";
  fund.base_market_value = "213";
  for (const cash of overview.cash_valuations) {
    cash.portfolio_weight = String(Number(cash.base_market_value) / total);
  }
  overview.snapshot!.positions = [
    ...overview.companies.flatMap(({ positions }) => positions),
    fund,
  ].map(({ listing_id, quantity }) => ({ listing_id, quantity }));
  overview.target_revision!.allocations = overview.companies.map((row) => ({
    company_id: row.company.id,
    weight: row.target_weight!,
  }));
  overview.target_revision!.invested_weight = "0.88";
  overview.target_revision!.strategic_cash_weight = "0.12";
  overview.current_cash_weight = "0.10";
  overview.cash_allocation_gap = "0.02";
  overview.valuation_as_of = iso;
  overview.holdings_freshness = "FRESH";
  return overview;
}

function scoreData(overview: ReturnType<typeof fixture>) {
  return overview.companies.map(({ company }, index) => ({
    company,
    scores: ["DURABILITY_10Y", "COMPOUNDER_QUALITY", "EXECUTION", "RISK"].map(
      (dimension, i) => ({
        definition: {
          id: uid(i + 1),
          dimension,
          version: 1,
          minimum_score: "1",
          maximum_score: "5",
          directionality:
            dimension === "RISK" ? "HIGHER_IS_RISK" : "HIGHER_IS_BETTER",
          units: "points",
          methodology: "Synthetic score for UI review",
          effective_from: iso,
          status: "ACTIVE",
          recorded_at: iso,
        },
        assessment:
          index === 5 && i === 3
            ? null
            : {
                id: uid(100 + index * 10 + i),
                company_id: company.id,
                score_definition_id: uid(i + 1),
                score: String([4, 3, 5, 2, 3][(index + i) % 5]),
                status: "ASSESSED",
                effective_at: iso,
                actor: "IMPORT",
                recorded_at: iso,
                source: null,
                rationale: "Synthetic assessment",
                superseded_assessment_id: null,
              },
      }),
    ),
  }));
}

function riskData(
  overview: ReturnType<typeof fixture>,
  window: RiskWindow,
): PortfolioRisk {
  const expected = { "6M": 26, "1Y": 52, "3Y": 156 }[window];
  const base: RiskPoint = {
    label: "Portfolio",
    listing_id: null,
    ticker: null,
    venue: null,
    annual_return: "0.168",
    annual_volatility: "0.192",
    sharpe: "0.82",
    beta: "1.08",
    annual_alpha: "0.024",
    observations: expected - 1,
    first_week: since,
    last_week: "2026-12-04",
  };
  const values = [
    ["0.272", "0.301"],
    ["0.195", "0.237"],
    ["0.312", "0.389"],
    ["0.086", "0.274"],
    ["-0.034", "0.291"],
  ];
  return {
    portfolio_id: overview.portfolio.id,
    window,
    through: "2026-12-04",
    expected_weeks: expected,
    minimum_weeks: Math.ceil(expected * 0.8),
    risk_free_source_url:
      "https://data.ecb.europa.eu/data/datasets/EST/EST.B.EU000A2QQF08.CI",
    risk_free_weeks: expected,
    portfolio: base,
    benchmark: {
      ...base,
      label: "SPYY benchmark",
      ticker: "SPYY",
      venue: "ETR",
      listing_id: overview.standalone_positions[0].listing_id,
      annual_return: "0.134",
      annual_volatility: "0.152",
      sharpe: "0.76",
      beta: "1",
      annual_alpha: "0",
    },
    holdings: overview.companies.map(({ company, positions }, index) => ({
      ...base,
      label: company.name,
      listing_id: positions[0].listing_id,
      ticker: positions[0].ticker,
      venue: positions[0].venue,
      observations: values[index] ? expected - 1 : 8,
      annual_return: values[index]?.[0] ?? null,
      annual_volatility: values[index]?.[1] ?? null,
      sharpe: values[index] ? "0.52" : null,
      beta: values[index] ? "1.21" : null,
      annual_alpha: values[index] ? "0.008" : null,
    })),
    concentration: {
      as_of: iso,
      top_five_weight: "0.735",
      positions: [
        ...overview.companies.slice(0, 2).map((row) => ({
          name: row.company.name,
          weight: row.current_weight!,
          company_id: row.company.id,
          listing_id: null,
        })),
        {
          name: "SPDR MSCI ACWI UCITS ETF",
          weight: "0.15",
          company_id: null,
          listing_id: overview.standalone_positions[0].listing_id,
        },
        ...overview.companies.slice(2, 4).map((row) => ({
          name: row.company.name,
          weight: row.current_weight!,
          company_id: row.company.id,
          listing_id: null,
        })),
      ],
    },
    issues: [],
  };
}

const eventSource = "https://example.com/fixture/export-controls";

function savedRisks(
  overview: ReturnType<typeof fixture>,
): PortfolioRiskAssessments {
  const [issuer] = overview.companies;
  const revision: RiskAssessmentRevision = {
    id: uid(500),
    portfolio_id: overview.portfolio.id,
    stream_key: "fixture-risk-review",
    revision_number: 1,
    contract_version: "1.0.0",
    external_revision_id: "fixture-risk-review-1",
    supersedes_revision_id: null,
    author_id: "fixture-author",
    source_id: "fixture-source",
    source_reference: "Synthetic review",
    authored_at: iso,
    published_at: iso,
    recorded_at: iso,
    reviewer: "fixture-reviewer",
    reviewer_note: "Synthetic acceptance",
    accepted_at: iso,
    baseline_status_at_accept: "CURRENT",
    baseline_stale_acknowledged: false,
    portfolio_state_contract_version: "1.0.0",
    portfolio_state_fingerprint: "sha256:" + "a".repeat(64),
    holdings_snapshot_id: overview.snapshot!.id,
    target_revision_id: overview.target_revision!.id,
    valuation_as_of: iso,
    coverage_status: "PARTIAL",
    coverage_note: "Two example issuers checked.",
    summary: "Synthetic event review",
    rationale: "Based on the synthetic filing evidence.",
    content_fingerprint: "b".repeat(64),
    findings: [
      {
        id: uid(501),
        finding_key: "issuer-export-controls",
        scope: "COMPANY",
        company_id: issuer.company.id,
        company_name: issuer.company.name,
        category: "REGULATORY",
        title: "Export controls could delay equipment shipments",
        description:
          "The company disclosed that some orders require export licenses.",
        severity: "HIGH",
        confidence: "MEDIUM",
        status: "ACTIVE",
        change_direction: "NEW",
        rationale: "Licensing scope remains under review.",
        evidence: [
          {
            id: uid(502),
            source_document_id: null,
            source_document_title: null,
            source_document_url: null,
            reported_fundamental_observation_id: null,
            thesis_revision_id: null,
            thesis_claim_id: null,
            source_name: "Synthetic issuer filing",
            external_identifier: "fixture-export-controls",
            source_url: eventSource,
            published_at: "2026-12-04",
            excerpt: null,
            note: null,
          },
        ],
      },
    ],
  };
  revision.findings.push(
    {
      ...revision.findings[0],
      id: uid(503),
      status: "RESOLVED",
      title: "Resolved export controls",
    },
    {
      ...revision.findings[0],
      id: uid(504),
      company_id: uid(505),
      title: "Export controls at an exited issuer",
    },
  );
  return {
    portfolio_id: overview.portfolio.id,
    current: [revision],
    history: [],
  };
}

function savedThemes(
  overview: ReturnType<typeof fixture>,
  includeEventEvidence: boolean,
): AnalysisHistory<ExposureAnalysis> {
  const holdings = overview.companies
    .slice(0, 2)
    .map(({ company, current_weight, positions }) => ({
      company_id: company.id,
      name: company.name,
      weight: current_weight,
      tickers: [positions[0].ticker],
      basis: "ISSUER_STATEMENT" as const,
      evidence: [
        {
          kind: "ISSUER_DISCLOSURE" as const,
          title: "Synthetic issuer filing",
          excerpt:
            "Equipment and purchases may require licenses under the export rules.",
          url: eventSource,
          locator: "Regulation, p. 6",
          published_on: "2026-12-04",
          model_id: null,
          model_revision_id: null,
          claim_key: null,
          relationship: "CONTEXT" as const,
        },
      ],
    }));
  return {
    agent: "SHARED_EXPOSURES",
    subject_id: overview.portfolio.id,
    disposition: null,
    latest: includeEventEvidence
      ? {
          id: uid(510),
          completed_at: iso,
          trigger: "MANUAL",
          input_fingerprint: "c".repeat(64),
          result: {
            portfolio_id: overview.portfolio.id,
            snapshot_id: overview.snapshot!.id,
            holdings_as_of: iso,
            valuation_as_of: iso,
            holdings_freshness: "FRESH",
            status: "PARTIAL",
            holding_count: 7,
            reviewed_count: 2,
            standalone_count: 1,
            limitations: ["Only two synthetic holdings have issuer evidence."],
            coverage: [],
            themes: [
              {
                key: "export-controls",
                label: "Export controls",
                company_count: holdings.length,
                portfolio_weight: "0.325",
                holdings,
              },
            ],
          },
        }
      : null,
    previous: null,
    history: [],
  };
}

async function setup(page: Page, includeEventEvidence = false) {
  const overview = fixture();
  const base = `/api/research/portfolios/${overview.portfolio.id}`;
  const requests: string[] = [];
  await page.route("**/api/research/**", (route) => {
    const url = new URL(route.request().url());
    requests.push(`${route.request().method()} ${url.pathname}${url.search}`);
    if (url.pathname === base + "/risk")
      return route.fulfill({
        json: riskData(
          overview,
          (url.searchParams.get("window") ?? "1Y") as RiskWindow,
        ),
      });
    const responses: Record<string, unknown> = {
      "/api/research/portfolios": [overview.portfolio],
      "/api/research/universe": overview.companies.map(
        ({ company }) => company,
      ),
      "/api/research/universe/score-summary": scoreData(overview),
      [base + "/overview"]: overview,
      [base + "/risk-assessments"]: savedRisks(overview),
      [base + "/agents/shared-exposures"]: savedThemes(
        overview,
        includeEventEvidence,
      ),
    };
    return Object.hasOwn(responses, url.pathname)
      ? route.fulfill({ json: responses[url.pathname] })
      : route.fulfill({ status: 404, json: {} });
  });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.addInitScript(() =>
    localStorage.setItem("personal-universe-theme", "dark"),
  );
  return { overview, requests };
}

async function preview(page: Page, info: TestInfo, file: string) {
  const target = process.env.DESIGN_REVIEW_SCREENSHOTS;
  if (!target) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: path.join(target, `${file}-${info.project.name}.png`),
    fullPage: true,
    scale: "css",
    animations: "disabled",
    style:
      "nextjs-portal { display: none !important } .skip-link { visibility: hidden !important } body { position: relative } .mobile-dock { position: absolute !important }",
  });
}

test("Allocation filters company weights and scores and combines securities and cash", async ({
  page,
}, info) => {
  const { requests } = await setup(page);
  await page.goto("/portfolio/overview#portfolio-allocation");
  const standalone = page.getByRole("region", {
    name: "Standalone securities and cash",
    exact: true,
  });
  await standalone.getByText("Total cash", { exact: true }).click();
  for (const text of [
    "EUR cash",
    "USD cash",
    "Total cash",
    "Gap to cash target · +2 pp",
    "10% · 12% target",
    "€92.00",
  ]) {
    await expect(
      standalone.getByText(text, { exact: true }).filter({ visible: true }),
    ).toBeVisible();
  }
  for (const text of [
    "Largest strategic gaps",
    "Cash allocation",
    "Cash by currency",
    "Allocation and decision provenance",
  ]) {
    await expect(page.getByText(text, { exact: true })).toHaveCount(0);
  }
  const matrix = page.getByRole("region", {
    name: "Weights and company scores",
  });
  const table = matrix.getByRole("table", {
    name: "Company weights and scores",
  });
  await expect(
    matrix.getByText("Higher structural risk score", { exact: false }),
  ).toBeVisible();
  const companies = table.getByRole("rowheader");
  await expect(companies.first()).toContainText("Northline Instruments");
  await preview(page, info, "portfolio-allocation-table");
  await table.getByRole("button", { name: "Sort by Current weight" }).click();
  await expect(companies.first()).toContainText("Cove Energy");
  await expect(
    table.getByRole("columnheader", { name: /Current weight/ }),
  ).toHaveAttribute("aria-sort", "ascending");
  await table.getByRole("button", { name: "Filter Structural risk" }).click();
  let filter = page.getByRole("dialog", { name: "Filter Structural risk" });
  await expect(
    filter.getByRole("slider", { name: "Minimum slider" }),
  ).toBeVisible();
  await filter.getByRole("spinbutton", { name: "Minimum" }).fill("4");
  await filter.getByRole("button", { name: "Done" }).click();
  await expect(companies).toHaveCount(2);
  await expect(companies.first()).toContainText("Sable Health");
  await table.getByRole("button", { name: "Filter Current weight" }).click();
  filter = page.getByRole("dialog", { name: "Filter Current weight" });
  await filter.getByRole("spinbutton", { name: /Minimum/ }).fill("10");
  await filter.getByRole("button", { name: "Done" }).click();
  await expect(companies).toHaveCount(1);
  await expect(companies.first()).toContainText("Atlas Automation");
  await matrix.getByRole("button", { name: "Reset all filters" }).click();
  await table.getByRole("button", { name: "Filter Structural risk" }).click();
  filter = page.getByRole("dialog", { name: "Filter Structural risk" });
  await filter.getByRole("radio", { name: "Only missing" }).check();
  await filter.getByRole("button", { name: "Done" }).click();
  await expect(companies).toHaveCount(1);
  await expect(companies.first()).toContainText("Cove Energy");
  await matrix
    .getByRole("button", { name: "Remove Structural risk filter" })
    .click();
  await matrix.getByLabel("Find a company").fill("NLI");
  await expect(
    matrix.getByRole("button", {
      name: "Inspect Northline Instruments decision context",
    }),
  ).toBeVisible();
  await expect(
    matrix.getByRole("button", {
      name: "Inspect Evergreen Commerce decision context",
    }),
  ).toHaveCount(0);
  const allocation = page.getByRole("navigation", { name: "Allocation views" });
  await allocation.getByRole("link", { name: "Opportunities" }).click();
  await allocation.getByRole("link", { name: "Weights & scores" }).click();
  await expect(matrix.getByLabel("Find a company")).toHaveValue("NLI");
  expect(
    requests.some(
      (request) => request.includes("/risk?") || request.startsWith("POST"),
    ),
  ).toBe(false);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});

test("Risk finds saved event evidence and keeps unresolved exposure explicit", async ({
  page,
}, info) => {
  const { requests } = await setup(page, true);
  await page.goto("/portfolio/overview#portfolio-risk");
  const panel = page.getByRole("region", { name: "Event exposure" });
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel("Saved evidence topics")).toBeVisible();
  const readsBeforeSearch = requests.filter((request) =>
    request.endsWith("/risk-assessments"),
  ).length;
  await panel
    .getByRole("searchbox", { name: "Event or keyword" })
    .fill("export control");
  await panel.getByRole("button", { name: "Search evidence" }).click();
  await expect(
    panel.getByRole("status").filter({ hasText: "2 matches" }),
  ).toBeVisible();
  await expect(
    panel.getByText("Export controls could delay equipment shipments"),
  ).toBeVisible();
  await expect(panel.getByText("Current weight 17%")).toBeVisible();
  await expect(panel.getByText("32.5% recorded theme weight")).toBeVisible();
  await expect(
    panel.getByRole("link", { name: "Synthetic issuer filing" }),
  ).toHaveAttribute("href", eventSource);
  await expect(panel.getByText("Resolved export controls")).toHaveCount(0);
  await expect(
    panel.getByText("Export controls at an exited issuer"),
  ).toHaveCount(0);
  await preview(page, info, "portfolio-event-exposure");
  await panel
    .getByRole("link", { name: "Inspect holdings and evidence" })
    .click();
  await expect(page).toHaveURL(/#shared-exposures$/);
  await expect(
    page.getByRole("region", { name: "Shared exposures", exact: true }),
  ).toBeVisible();
  await panel
    .getByRole("searchbox", { name: "Event or keyword" })
    .fill("earthquake");
  await panel.getByRole("button", { name: "Search evidence" }).click();
  await expect(
    panel.getByText(/No matching evidence.*Exposure is unknown/),
  ).toBeVisible();
  expect(
    requests.filter((request) => request.endsWith("/risk-assessments")),
  ).toHaveLength(readsBeforeSearch);
  expect(requests.every((request) => request.startsWith("GET "))).toBe(true);
  expect(
    requests.some(
      (request) =>
        request.includes("earthquake") || request.includes("export%20controls"),
    ),
  ).toBe(false);
});

test("Risk compares the account, exact benchmark and selected listings with explicit coverage", async ({
  page,
}, info) => {
  const { requests } = await setup(page);
  await page.goto("/portfolio/overview#portfolio-risk");
  await expect(
    page.getByRole("heading", { name: "Concentration", exact: true }),
  ).toBeVisible();
  const plot = page.getByRole("figure", { name: "Risk–return scatter" });
  await expect(plot.getByRole("button")).toHaveCount(5);
  await expect(
    plot.getByRole("button", { name: "Inspect SPYY fund", exact: true }),
  ).toBeVisible();
  await preview(page, info, "portfolio-risk");
  await page.getByText("Holdings to compare", { exact: false }).click();
  await page.getByLabel("Find a holding").fill("ORBT");
  await page.getByRole("checkbox", { name: /Orbit Software/ }).check();
  await expect(plot.getByRole("button")).toHaveCount(6);
  await page
    .getByRole("button", { name: /Show details for Orbit Software/ })
    .click();
  const details = page.getByRole("region", { name: "Selected risk series" });
  await expect(
    details.getByText("Orbit Software · ORBT · NASDAQ"),
  ).toBeVisible();
  await expect(
    details.getByText("Annualized alpha", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Find a holding").fill("COVE");
  await page.getByRole("checkbox", { name: /Cove Energy/ }).check();
  await expect(plot.getByRole("button")).toHaveCount(6);
  await page
    .getByRole("button", { name: /Show details for Cove Energy/ })
    .click();
  await expect(details.getByText(/8 \/ 52 weeks/)).toBeVisible();
  await expect(details.getByText(/too few eligible weeks/)).toBeVisible();
  await page
    .getByRole("group", { name: "Risk period" })
    .getByRole("button", { name: "6M" })
    .click();
  await expect(details.getByText(/8 \/ 26 weeks/)).toBeVisible();
  await expect(page.getByLabel("Comparison coverage")).toContainText(
    "25 / 26 shared weeks",
  );
  expect(requests.some((request) => request.endsWith("/risk?window=6M"))).toBe(
    true,
  );
  expect(requests.every((request) => request.startsWith("GET "))).toBe(true);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});
