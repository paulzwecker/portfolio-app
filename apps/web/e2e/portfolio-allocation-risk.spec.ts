import path from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import type {
  PortfolioRisk,
  RiskPoint,
  RiskWindow,
} from "../src/lib/portfolio-risk";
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
  overview.companies.forEach((row, i) => {
    row.company.name = names[i];
    row.current_weight = String(current[i]);
    row.target_weight = String(target[i]);
    row.allocation_gap = (target[i] - current[i]).toFixed(4);
    row.positions[0].ticker = tickers[i];
    row.positions[0].portfolio_weight = row.current_weight;
  });
  const fund = overview.standalone_positions[0];
  fund.portfolio_weight = "0.15";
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

async function setup(page: Page) {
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
      [base + "/agents/shared-exposures"]: {
        agent: "SHARED_EXPOSURES",
        subject_id: overview.portfolio.id,
        disposition: null,
        latest: null,
        previous: null,
        history: [],
      },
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

test("Allocation combines signed target gaps, cash and separate company scores", async ({
  page,
}, info) => {
  const { requests } = await setup(page);
  await page.goto("/portfolio#portfolio-allocation");
  await expect(
    page.getByRole("heading", { name: "Cash allocation" }),
  ).toBeVisible();
  await expect(
    page.getByText("Gap to target", { exact: false }).getByText("+2 pp"),
  ).toBeVisible();
  const matrix = page.getByRole("region", {
    name: "Weights and company scores",
  });
  await expect(
    matrix.getByText("Higher structural risk score", { exact: false }),
  ).toBeVisible();
  if (info.project.name === "mobile") {
    await matrix.getByText("Company scores", { exact: true }).first().click();
  }
  await preview(page, info, "portfolio-allocation");
  await matrix.getByLabel("Sort by").selectOption("RISK");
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
  expect(
    requests.some(
      (request) => request.includes("/risk?") || request.startsWith("POST"),
    ),
  ).toBe(false);
});

test("Risk compares the account, exact benchmark and selected listings with explicit coverage", async ({
  page,
}, info) => {
  const { requests } = await setup(page);
  await page.goto("/portfolio#portfolio-risk");
  await expect(
    page.getByRole("heading", { name: "Concentration", exact: true }),
  ).toBeVisible();
  const plot = page.getByRole("figure", { name: "Risk–return scatter" });
  await expect(plot.getByRole("button")).toHaveCount(5);
  await expect(
    plot.getByRole("button", { name: "Inspect SPYY benchmark", exact: true }),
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
  await expect(details.getByText(/25 \/ 26 weeks/)).toBeVisible();
  expect(requests.some((request) => request.endsWith("/risk?window=6M"))).toBe(
    true,
  );
  expect(requests.every((request) => request.startsWith("GET "))).toBe(true);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});
