import { expect, test } from "@playwright/test";
import { portfolioFixture, portfolioId, iso } from "./fixtures/portfolio";
import { portfolioPerformanceFixture } from "./fixtures/performance";
import path from "node:path";

test("Target warnings follow positive positions regardless of lifecycle", async ({
  page,
}) => {
  const overview = portfolioFixture();
  const endpoint = `**/api/research/portfolios/${portfolioId}`;
  overview.holdings_freshness = "FRESH";
  const revision = overview.target_revision!;
  revision.allocations = [];
  for (const [i, row] of overview.companies.entries()) {
    const weight = i < 15 ? "0.05" : i === 15 ? "0" : null;
    row.target_weight = weight;
    row.allocation_gap =
      weight === null
        ? null
        : String(Number(weight) - Number(row.current_weight));
    if (weight !== null)
      revision.allocations.push({ company_id: row.company.id, weight });
  }
  revision.invested_weight = "0.75";
  revision.strategic_cash_weight = "0.25";
  await page.route("**/api/research/**", (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(endpoint + "/overview", (route) =>
    route.fulfill({ json: overview }),
  );
  await page.route(endpoint + "/assumption-reviews", (route) =>
    route.fulfill({ json: { portfolio_id: portfolioId, items: [] } }),
  );
  const toggle = page.getByRole("button", { name: "Valuation details" });
  const warning = page.getByText(/^No target is inferred for/);
  for (const lifecycle of ["PORTFOLIO", null] as const) {
    for (const row of overview.companies) row.company.lifecycle = lifecycle;
    await page.goto("/portfolio/overview");
    await expect(toggle).toHaveText("5 companies need a target");
    await toggle.click();
    await expect(warning).toHaveText(
      "No target is inferred for Fixture issuer 17, Fixture issuer 18, Fixture issuer 19, Fixture issuer 20, Fixture issuer 21.",
    );
    await expect(page.getByText(/No portfolio-specific valuation/)).toHaveCount(
      0,
    );
  }
  // The snapshot still includes the sold position. The projected holdings do not.
  overview.applied_transaction_count = 1;
  const sold = overview.companies[20];
  sold.company.lifecycle = "PORTFOLIO";
  sold.positions = [];
  await page.reload();
  await expect(toggle).toHaveText("4 companies need a target");
  await toggle.click();
  await expect(warning).not.toContainText("Fixture issuer 21");
});

test("Dashboard refreshes portfolio data after one prices and FX request", async ({
  page,
}) => {
  const overview = portfolioFixture();
  const endpoint = `**/api/research/portfolios/${portfolioId}`;
  let posts = 0;
  let complete = false;
  const job = {
    id: "22222222-2222-4222-8222-222222222222",
    job_name: "MARKET_AND_FX",
    scope_kind: "ACTIVE_UNIVERSE",
    company_id: null,
    company_name: null,
    lifecycle: null,
    requested_by: "LOCAL_USER",
    status: "QUEUED",
    requested_at: iso,
    started_at: null,
    finished_at: null,
    next_attempt_at: null,
    attempt_count: 0,
    retry_of_id: null,
    affected_domains: ["MARKET_DATA", "FX"],
    scope_detail: { selection_basis: "HELD_CLOSE", portfolio_id: portfolioId },
    result: { steps: [] },
    error_code: null,
    error_message: null,
    retry_available: false,
    deduplicated: false,
    cooldown_until: iso,
    attempts: [],
  };
  await page.route("**/api/research/**", (route) =>
    route.fulfill({ status: 404, json: { detail: "Fixture has no data." } }),
  );
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(`${endpoint}/overview`, (route) =>
    route.fulfill({
      json: complete ? { ...overview, base_market_value: "4321" } : overview,
    }),
  );
  await page.route(`${endpoint}/market-refresh`, (route) => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual({});
      posts += 1;
      return route.fulfill({ status: 202, json: job });
    }
    return route.fulfill({
      json: {
        portfolio_id: portfolioId,
        available: true,
        can_resume: false,
        latest: complete
          ? { ...job, status: "SUCCEEDED", finished_at: iso }
          : posts
            ? job
            : null,
      },
    });
  });

  await page.goto("/portfolio/overview");
  const refresh = page.getByRole("button", { name: "Refresh prices & FX" });
  await expect(refresh).toBeEnabled();
  await refresh.click();
  await expect(page.getByText("Refresh queued.")).toBeVisible();
  await expect(refresh).toBeDisabled();
  complete = true;
  await expect(page.getByText("Refresh complete.")).toBeVisible();
  await expect(page.getByText("€4,321.00", { exact: true })).toBeVisible();
  expect(posts).toBe(1);
});

test("Portfolio presents 22 exact positions, cash and missing states on desktop and mobile", async ({
  page,
}, testInfo) => {
  const overview = portfolioFixture();
  const writeRequests: string[] = [];
  page.on("request", (request) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) {
      writeRequests.push(
        `${request.method()} ${new URL(request.url()).pathname}`,
      );
    }
  });

  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(
    `**/api/research/portfolios/${portfolioId}/overview`,
    (route) => route.fulfill({ json: overview }),
  );
  await page.route(
    `**/api/research/portfolios/${portfolioId}/gain-history`,
    (route) =>
      route.fulfill({
        json: {
          portfolio_id: portfolioId,
          open_positions: 1,
          closed_positions: 1,
          excluded: [],
          provisional: ["TEST"],
          points: [
            { day: "2025-09-20", gain: "-12.50", gain_drawdown: "-12.50" },
            { day: "2026-01-01", gain: "-2.50", gain_drawdown: "-2.50" },
            { day: "2026-01-02", gain: null, gain_drawdown: null },
            {
              day: "2026-01-03",
              gain: "5.00",
              gain_drawdown: "0",
              return_on_purchases: "0.0025",
              covered_cumulative_return: "0.11",
              covered_drawdown: "-0.03",
              covered_market_value: "1035",
            },
          ],
          account_points: [
            {
              day: "2026-01-01",
              portfolio_value: "1200",
              net_gain: "200",
              cumulative_return: "0.20",
              drawdown: "0",
            },
            {
              day: "2026-01-02",
              portfolio_value: "1080",
              net_gain: "80",
              cumulative_return: "0.08",
              drawdown: "-0.10",
            },
            {
              day: "2026-01-03",
              portfolio_value: "1140",
              net_gain: "140",
              cumulative_return: "0.14",
              drawdown: "-0.05",
            },
          ],
        },
      }),
  );
  for (const path of [
    "universe/ranking-summary",
    "universe/execution-pace-summary",
    "universe/score-summary",
    "universe/estimate-momentum-summary",
    "universe/model-output-summary",
  ]) {
    await page.route(`**/api/research/${path}`, (route) =>
      route.fulfill({ json: [] }),
    );
  }
  await page.route("**/api/research/attention**", (route) =>
    route.fulfill({
      json: {
        as_of: iso,
        lookback_days: 30,
        total: 0,
        events: [],
      },
    }),
  );

  await page.goto("/portfolio/overview");
  await expect(
    page.getByRole("heading", { name: "Portfolio at a glance" }),
  ).toBeVisible();
  if (process.env.DESIGN_REVIEW_SCREENSHOTS) {
    await page.screenshot({
      path: path.join(
        process.env.DESIGN_REVIEW_SCREENSHOTS,
        `portfolio-${testInfo.project.name}.png`,
      ),
    });
  }
  await expect(
    page
      .getByText(
        /Holdings need confirmation|Holdings snapshot|Latest selected price/,
      )
      .filter({ visible: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Valuation details" }).click();
  await expect(
    page.getByText("Holdings snapshot is 6 days old."),
  ).toBeVisible();
  await expect(
    page.getByText("EUR cash", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText("USD cash", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText("1 USD = 0.92 EUR").first()).toBeVisible();
  await expect(
    page.getByText("No currency conversion required.").first(),
  ).toBeVisible();
  await expect(
    page.getByText("Strategic targets need investor review"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Sector · unavailable/ }),
  ).toHaveCount(0);
  const sections = page.getByRole("navigation", { name: "Portfolio sections" });
  expect(
    await sections
      .getByRole("link")
      .evaluateAll(
        (links) =>
          new Set(links.map((link) => link.getBoundingClientRect().top)).size,
      ),
  ).toBe(1);
  await expect(
    sections.getByRole("link", { name: "Overview", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "Portfolio performance" }),
  ).toBeVisible();
  const chart = page.getByRole("figure", { name: "Portfolio performance" });
  await chart.getByText("Other performance views", { exact: true }).click();
  await chart.getByRole("button", { name: "Account €", exact: true }).click();
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /€140\.00/,
  );
  await chart.getByRole("button", { name: "Return", exact: true }).click();
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /14%/,
  );
  await chart
    .getByRole("button", { name: "Securities %", exact: true })
    .click();
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /11%/,
  );
  await chart
    .getByRole("button", { name: "Gain on purchases %", exact: true })
    .click();
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /0\.25%/,
  );
  await expect(
    chart.getByText("One observed date in this period."),
  ).toHaveCount(0);
  await chart.getByRole("button", { name: "Month", exact: true }).click();
  await expect(
    chart.getByText(/Last observation .*outside this period/),
  ).toBeVisible();
  await expect(chart.getByRole("slider")).toHaveCount(0);
  await chart.getByRole("button", { name: "Show all history" }).click();
  await chart.getByRole("button", { name: "Value", exact: true }).click();
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /€1,140\.00/,
  );
  await chart
    .getByRole("button", { name: "Securities €", exact: true })
    .click();
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /€1,035\.00/,
  );
  await chart.getByRole("button", { name: "Drawdown", exact: true }).click();
  await expect(
    chart.getByRole("button", { name: "Account %", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    chart.getByLabel("Performance indicators").locator("dd").first(),
  ).toHaveText("Account -10%");
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /-5%/,
  );
  await chart
    .getByRole("button", { name: "Securities %", exact: true })
    .click();
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /-3%/,
  );
  await chart
    .getByRole("button", { name: "Security gains €", exact: true })
    .click();
  await expect(
    chart.getByLabel("Performance indicators").locator("dd").first(),
  ).toHaveText("Account -€12.50");
  await expect(
    sections.getByRole("link", { name: "Performance", exact: true }),
  ).toHaveCount(0);
  await page.goto("/portfolio/overview#portfolio-performance");
  await expect(chart).toBeInViewport();
  await chart.getByRole("button", { name: "Gain / loss", exact: true }).click();
  const slider = page.getByRole("slider", {
    name: "Inspect a performance date",
  });
  await expect(slider).toHaveAttribute("aria-valuemax", "3");
  await page.getByRole("button", { name: "YTD", exact: true }).click();
  await expect(slider).toHaveAttribute("aria-valuemax", "2");
  await expect(
    page.getByRole("button", { name: "YTD", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await slider.focus();
  await slider.press("ArrowLeft");
  await expect(
    page.getByRole("tooltip").getByText("Mark unavailable", { exact: true }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Holdings", exact: true }).click();
  await expect(page.getByText("22 listing positions")).toBeVisible();
  if (process.env.DESIGN_REVIEW_SCREENSHOTS) {
    await page.screenshot({
      path: path.join(
        process.env.DESIGN_REVIEW_SCREENSHOTS,
        `holdings-${testInfo.project.name}.png`,
      ),
    });
  }
  await expect(
    page.getByText("SPYY · XETRA · EUR").filter({ visible: true }).first(),
  ).toBeVisible();
  const listingDetails = page.getByLabel("Position details for SPYY XETRA");
  await expect(
    page
      .getByText("Listing 20000000-0000-4000-8000-000000000022")
      .filter({ visible: true }),
  ).toHaveCount(0);
  await listingDetails.click();
  await expect(
    page
      .getByText("Listing 20000000-0000-4000-8000-000000000022")
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  const pages = page.getByRole("navigation", { name: "holdings pages" });
  await expect(pages.getByText("1–12 of 22")).toBeVisible();
  await pages.getByRole("button", { name: "Next holdings" }).click();
  await expect(pages.getByText("13–22 of 22")).toBeVisible();
  const fxDisclosure = page
    .getByLabel("Position details for T02 NASDAQ")
    .filter({ visible: true });
  await fxDisclosure.click();
  const fxDetails = page.locator(
    `[id="${await fxDisclosure.getAttribute("aria-controls")}"]`,
  );
  await expect(fxDetails.getByText("1 USD = 0.92 EUR")).toBeVisible();
  await expect(
    fxDetails.getByText("FX effective and quote observation times differ."),
  ).toBeVisible();
  if (process.env.DESIGN_REVIEW_SCREENSHOTS) {
    await fxDetails.screenshot({
      path: path.join(
        process.env.DESIGN_REVIEW_SCREENSHOTS,
        `fx-details-${testInfo.project.name}.png`,
      ),
    });
  }
  await page
    .getByRole("button", { name: "Sort by Holding", exact: true })
    .click();
  await expect(page.getByText("Fixture issuer 01").first()).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Find a position" });
  await search.fill("SPYY");
  await expect(
    page.getByRole("status").filter({ hasText: "1 of 22 matches" }),
  ).toBeVisible();
  await expect(
    page.getByText("SPYY · XETRA · EUR").filter({ visible: true }).first(),
  ).toBeVisible();
  await search.fill("no-such-listing");
  await expect(
    page.getByRole("status").filter({ hasText: "0 of 22 matches" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(pages.getByText("1–12 of 22")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    sections.getByRole("link", { name: "Holdings", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    page
      .getByRole("table", { name: "Portfolio holdings and current valuation" })
      .getByRole("rowheader"),
  ).toHaveCount(12);
  await sections.getByRole("link", { name: "Allocation", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Weights and company scores" }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    sections.getByRole("link", { name: "Holdings", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 320, height: 720 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("link", { name: "Confirm holdings" }).click();
  await expect(page.getByLabel("Cash balance in USD")).toHaveValue("100");
  await expect(
    page.getByRole("button", { name: "Append confirmed snapshot" }),
  ).toBeDisabled();
  expect(writeRequests).toEqual([]);
});

test("The combined Overview distinguishes dated estimates from account history", async ({
  page,
}) => {
  const overview = portfolioFixture();
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(
    `**/api/research/portfolios/${portfolioId}/overview`,
    (route) => route.fulfill({ json: overview }),
  );
  const empty = {
    portfolio_value: null,
    net_gain: null,
    cumulative_return: null,
    drawdown: null,
  };
  await page.route(
    `**/api/research/portfolios/${portfolioId}/gain-history`,
    (route) =>
      route.fulfill({
        json: {
          portfolio_id: portfolioId,
          open_positions: 1,
          closed_positions: 0,
          provisional: [],
          excluded: [],
          points: [],
          account_points: [
            { ...empty, day: "2026-10-10", portfolio_value: "1000" },
            {
              ...empty,
              day: "2026-10-15",
              confirmed_holdings_value: "1030",
              holdings_confirmed_day: "2026-10-10",
              estimated_portfolio_value: "1030",
              estimated_net_gain: "30",
              estimated_cumulative_return: "0.03",
              estimated_drawdown: "0",
              estimated_since: "2026-10-10",
            },
            {
              ...empty,
              day: "2026-10-16",
              estimated_portfolio_value: "1230",
              estimated_net_gain: "30",
              estimated_cumulative_return: "0.03",
              estimated_drawdown: "0",
              estimated_since: "2026-10-10",
            },
            { ...empty, day: "2026-10-17" },
          ],
        },
      }),
  );
  await page.goto("/portfolio/overview");
  await expect(page).toHaveURL((url) => url.pathname === "/portfolio/overview");
  const chart = page.getByRole("figure", { name: "Portfolio performance" });
  await expect(chart).toHaveCount(1);
  await chart.getByText("Other performance views", { exact: true }).click();
  await chart.getByRole("button", { name: "Value", exact: true }).click();
  await expect(
    chart.getByRole("button", { name: "Estimated account €", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /€1,230\.00/,
  );
  await chart.getByRole("button", { name: "Account €", exact: true }).click();
  await expect(
    chart.getByText("As of Oct 10, 2026", { exact: true }),
  ).toBeVisible();
  await chart.getByRole("button", { name: "Repriced holdings €" }).click();
  await expect(
    chart.getByText("As of Oct 15, 2026 · Holdings confirmed Oct 10, 2026"),
  ).toBeVisible();
  await expect(
    chart.getByText("One observed date in this period."),
  ).toHaveCount(0);
  await chart.getByRole("button", { name: "Return", exact: true }).click();
  await expect(
    chart.getByText("As of Oct 16, 2026 · Estimate since Oct 10, 2026"),
  ).toBeVisible();
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /3%/,
  );
  await chart.getByRole("button", { name: "Account %", exact: true }).click();
  await expect(
    chart.getByLabel("Performance indicators").locator("dd").first(),
  ).toHaveText("Account Unavailable");
  await expect(chart.getByText(/^As of/)).toHaveCount(0);
  await expect(
    chart.getByRole("link", { name: "Review holdings and cash activity" }),
  ).toHaveAttribute("href", `/portfolio/ledger?portfolio=${portfolioId}`);
});

test("Securities history identifies transaction coverage and can open the prior publication", async ({
  page,
}) => {
  const overview = portfolioFixture();
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(
    `**/api/research/portfolios/${portfolioId}/overview`,
    (route) => route.fulfill({ json: overview }),
  );
  await page.route(
    `**/api/research/portfolios/${portfolioId}/gain-history*`,
    (route) => {
      const published =
        new URL(route.request().url()).searchParams.get("securities_basis") ===
        "published";
      return route.fulfill({
        json: {
          portfolio_id: portfolioId,
          securities_source: published ? "PUBLISHED" : "TRANSACTIONS",
          has_published_securities: true,
          quantity_differences: published ? [] : ["TEST"],
          open_positions: 1,
          closed_positions: published ? 2 : 1,
          provisional: [],
          excluded: [],
          account_points: [
            {
              day: "2026-10-10",
              portfolio_value: "150",
              net_gain: null,
              cumulative_return: null,
              drawdown: null,
            },
            {
              day: "2026-10-11",
              portfolio_value: null,
              estimated_portfolio_value: "153",
              estimated_since: "2026-10-10",
              net_gain: null,
              cumulative_return: null,
              drawdown: null,
            },
          ],
          points: [
            {
              day: "2026-10-09",
              gain: null,
              covered_market_value: "95",
              net_dividends: "0",
            },
            {
              day: "2026-10-10",
              gain: published ? "4.00" : "9.00",
              net_dividends: published ? null : "2.75",
              covered_cumulative_return: "0.12",
              covered_drawdown: "-0.04",
              covered_market_value: "120",
            },
          ],
        },
      });
    },
  );
  await page.goto("/portfolio/overview");
  const chart = page.getByRole("figure", { name: "Portfolio performance" });
  await expect(
    chart.getByText("From recorded transactions · 1 open · 1 exited"),
  ).toBeVisible();
  await expect(
    chart.getByText(
      "Check recorded quantities against confirmed holdings for TEST.",
    ),
  ).toBeVisible();
  const modes = chart.getByRole("group", { name: "Performance metric" });
  await expect(modes.getByRole("button")).toHaveCount(5);
  await expect(chart.getByRole("button", { name: "Account €" })).toHaveCount(0);
  await modes.getByRole("button", { name: "Return", exact: true }).click();
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /12%/,
  );
  await expect(chart.getByText(/Cumulative since Oct 10, 2026/)).toBeVisible();
  await modes.getByRole("button", { name: "Value", exact: true }).click();
  await expect(
    chart.getByText("Estimated account value including cash · EUR", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(chart.getByText(/Securities excluding cash.*120/)).toBeVisible();
  const valuation = chart.getByRole("slider");
  await valuation.focus();
  await valuation.press("Home");
  await expect(valuation).toHaveAttribute(
    "aria-valuetext",
    /securities €95.00, account including cash Mark unavailable/,
  );
  await valuation.press("ArrowRight");
  await expect(valuation).toHaveAttribute(
    "aria-valuetext",
    /securities €120.00, account including cash €150.00/,
  );
  await valuation.press("ArrowRight");
  await expect(valuation).toHaveAttribute(
    "aria-valuetext",
    /estimated account including cash €153.00/,
  );
  await modes.getByRole("button", { name: "Drawdown", exact: true }).click();
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /-4%/,
  );
  await modes.getByRole("button", { name: "Dividends", exact: true }).click();
  for (const [period, label] of [
    ["All", "2026"],
    ["1Y", "Q4 2026"],
    ["YTD", "Oct 2026"],
  ]) {
    await chart.getByRole("button", { name: period, exact: true }).click();
    const bar = chart.getByRole("listitem").filter({ hasText: label });
    await expect(bar).toContainText("€2.75");
  }
  await modes.getByRole("button", { name: "Gain / loss", exact: true }).click();
  await chart.getByRole("button", { name: "View published history" }).click();
  await expect(
    chart.getByText("From published securities history"),
  ).toBeVisible();
  await chart
    .getByRole("button", { name: "Use recorded transactions" })
    .click();
  await expect(
    chart.getByText("From recorded transactions · 1 open · 1 exited"),
  ).toBeVisible();
});

test("period KPIs and all five portfolio charts compare the same account and SPYY", async ({
  page,
}) => {
  const overview = {
    ...portfolioFixture(),
    valuation_as_of: "2026-10-15T20:00:00Z",
  };
  const performance = portfolioPerformanceFixture();
  const period_kpis = performance.period_kpis.map((period) =>
    period.period === "Week"
      ? { ...period, actual: { ...period.actual, annualized_irr: null } }
      : period,
  );
  await page.route("**/api/research/portfolios", (r) =>
    r.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(`**/api/research/portfolios/${portfolioId}/overview`, (r) =>
    r.fulfill({ json: overview }),
  );
  await page.route(
    `**/api/research/portfolios/${portfolioId}/gain-history`,
    (r) => r.fulfill({ json: { ...performance, period_kpis } }),
  );
  await page.goto("/portfolio/overview");
  const chart = page.getByRole("figure", { name: "Portfolio performance" });
  const indicators = chart.getByLabel("Performance indicators", {
    exact: true,
  });
  const modes = chart.getByRole("group", { name: "Performance metric" });
  const periods = chart.getByRole("group", {
    name: "Performance chart period",
  });
  const viewport = page.viewportSize()!;
  const compact = viewport.width < 640;
  await expect(periods.getByRole("button")).toHaveCount(9);
  for (const width of compact
    ? [320, 360, 412, viewport.width]
    : [viewport.width]) {
    if (compact) await page.setViewportSize({ ...viewport, width });
    expect(
      await periods.evaluate((group) => {
        const buttons = Array.from(group.querySelectorAll("button"));
        return (
          group.scrollWidth <= group.clientWidth &&
          group.getBoundingClientRect().right <= window.innerWidth &&
          buttons.every(
            (button) =>
              button.offsetTop === buttons[0].offsetTop &&
              button.scrollWidth <= button.clientWidth,
          )
        );
      }),
      `Periods fit on one line at ${width}px`,
    ).toBe(true);
  }
  const compare = chart.getByRole("button", {
    name: "Compare with SPYY shadow portfolio",
  });
  const slider = chart.getByRole("slider");
  const figures = indicators
    .locator("dd")
    .filter({ hasText: /^(Account|SPYY) / });
  const removedNotes = chart.getByText(
    /calendar days have a value|what this chart includes|Parqet (?:activity|export) through/i,
  );
  await expect(indicators.locator("dt")).toHaveText([
    "Account value including cash · EUR",
    "Time-weighted return",
    "Annualized IRR",
    "Maximum drawdown",
    "Total dividends",
  ]);
  await expect(figures).toHaveText([
    "Account €12,100.00",
    "Account 21%",
    "Account 21% p.a.",
    "Account -10%",
    "Account €24.75",
  ]);
  if (test.info().project.name === "mobile") {
    const rail = await indicators.evaluate((element) => ({
      overflow: element.scrollWidth > element.clientWidth,
      pageOverflow:
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
      singleRow:
        new Set(
          Array.from(
            element.children,
            (card) => card.getBoundingClientRect().top,
          ),
        ).size === 1,
    }));
    expect(rail).toEqual({
      overflow: true,
      pageOverflow: false,
      singleRow: true,
    });
    await indicators.press("End");
    await expect
      .poll(() => indicators.evaluate((element) => element.scrollLeft))
      .toBeGreaterThan(0);
    await indicators.press("Home");
    await expect
      .poll(() => indicators.evaluate((element) => element.scrollLeft))
      .toBe(0);
  }
  const order = await chart
    .locator(
      "figcaption, [aria-label='Performance indicators'], [aria-label='Performance metric'], [role='slider']",
    )
    .evaluateAll((nodes) =>
      nodes.map(
        (node) => node.getAttribute("aria-label") ?? node.tagName.toLowerCase(),
      ),
    );
  expect(order).toEqual([
    "figcaption",
    "Performance indicators",
    "Performance metric",
    "Inspect a performance date",
  ]);
  await expect(
    modes.getByRole("button", { name: "Value", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(slider).toHaveAttribute(
    "aria-valuetext",
    /net contributed capital €10,000.00.*account including cash €12,100.00.*cash balance €450.00/,
  );
  await slider.press("ArrowLeft");
  await expect(slider).toHaveAttribute(
    "aria-valuetext",
    /account including cash Mark unavailable/,
  );
  await compare.click();
  await expect(figures).toHaveText([
    "Account €12,100.00",
    "SPYY €11,960.00",
    "Account 21%",
    "SPYY 19.6%",
    "Account 21% p.a.",
    "SPYY 19.6% p.a.",
    "Account -10%",
    "SPYY -6%",
    "Account €24.75",
    "SPYY €0.00",
  ]);
  await expect(periods.getByRole("button")).toHaveText(
    [
      compact ? "1W" : "Week",
      compact ? "1M" : "Month",
      "MTD",
      "YTD",
      "1Y",
      "2Y",
      "3Y",
      "5Y",
      "All",
    ],
    { useInnerText: true },
  );
  await periods.getByRole("button", { name: "Week", exact: true }).click();
  await expect(figures).toHaveText([
    "Account €12,100.00",
    "SPYY €11,960.00",
    "Account 10%",
    "SPYY 4%",
    "Account Needs 1 year",
    "Account -3.2%",
    "SPYY -0.33%",
    "Account €2.00",
    "SPYY €0.00",
  ]);
  for (const [tab, value] of [
    [
      "Value",
      /SPYY shadow portfolio €11,960.00.*net contributed capital €10,000.00.*account value €12,100.00/,
    ],
    [
      "Gain / loss",
      /SPYY shadow portfolio €1,960.00.*account gain \/ loss €2,100.00/,
    ],
    ["Return", /SPYY shadow portfolio 4%.*account return 10%/],
    ["Drawdown", /SPYY shadow portfolio -0.33%.*account drawdown -3.2%/],
  ] as const) {
    await modes.getByRole("button", { name: tab, exact: true }).click();
    await expect(compare).toHaveAttribute("aria-pressed", "true");
    await expect(slider).toHaveAttribute("aria-valuetext", value);
    await expect(removedNotes).toHaveCount(0);
    if (tab === "Gain / loss") {
      await expect(indicators.locator("dt").first()).toHaveText(
        "Net portfolio gain / loss · EUR",
      );
      await expect(figures.first()).toHaveText("Account €2,100.00");
      await expect(chart.getByText(/€2,100\.00/)).toHaveCount(1);
    }
    if (tab === "Drawdown") {
      await expect(indicators.locator("dt").first()).toHaveText(
        "Maximum drawdown",
      );
      await expect(figures.first()).toHaveText("Account -3.2%");
      await expect(indicators.locator("dt")).toHaveCount(4);
      await slider.press("Home");
      await slider.press("ArrowRight");
      // October 3 is below a September peak but at a new weekly high.
      await expect(slider).toHaveAttribute(
        "aria-valuetext",
        /Oct 3, 2026.*SPYY shadow portfolio 0%.*account drawdown 0%/,
      );
    }
    if (tab === "Return") {
      await expect(indicators.locator("dt").first()).toHaveText(
        "Time-weighted return",
      );
      await expect(figures.first()).toHaveText("Account 10%");
      await expect(indicators.locator("dt")).toHaveCount(4);
      await slider.press("Home");
      await expect(slider).toHaveAttribute(
        "aria-valuetext",
        /Oct 2, 2026.*SPYY shadow portfolio 0%.*account return 0%/,
      );
      await slider.press("End");
      await chart.getByText("SPYY cash adjustments", { exact: true }).click();
      await expect(
        chart.getByText("€30.00 unfilled", { exact: true }),
      ).toBeVisible();
      await expect(
        chart.getByText("€18.00 sold", { exact: true }),
      ).toBeVisible();
    }
  }
  await modes.getByRole("button", { name: "Return", exact: true }).click();
  const tabs = page.getByRole("navigation", { name: "Portfolio sections" });
  await page.evaluate(() => window.scrollTo({ top: 200, behavior: "instant" }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(200);
  await tabs
    .getByRole("link", { name: "Holdings", exact: true })
    .evaluate((link) => {
      if (!(link instanceof HTMLAnchorElement))
        throw new Error("Missing Holdings link");
      link.click();
    });
  await tabs.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(compare).toHaveAttribute("aria-pressed", "true");
  await expect(
    periods.getByRole("button", { name: "Week", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    modes.getByRole("button", { name: "Return", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(200);
  await modes.getByRole("button", { name: "Dividends", exact: true }).click();
  await expect(indicators.locator("dt").first()).toHaveText("Total dividends");
  await expect(figures.first()).toHaveText("Account €2.00");
  const buckets = chart.getByRole("list", { name: "Net dividends by period" });
  await expect(buckets.getByRole("listitem")).toHaveCount(1);
  await expect(buckets).toContainText("Oct 2026");
  await expect(buckets).toContainText("Actual account €2.00");
  await expect(buckets).toContainText("SPYY €0.00");
  await periods.getByRole("button", { name: "All", exact: true }).click();
  await expect(buckets.getByRole("listitem")).toHaveCount(2);
  await expect(buckets.getByRole("listitem").last()).toContainText(
    "Actual account €12.50",
  );
  await expect(buckets.locator("..").locator("svg line")).toHaveCount(1);
  await compare.click();
  await expect(buckets).not.toContainText("SPYY");
  await expect(figures).toHaveCount(4);
  await expect(removedNotes).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
