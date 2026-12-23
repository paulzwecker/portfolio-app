import { expect, test, type Page } from "@playwright/test";
import type {
  MarketRefreshRun,
  RecurringOperationsStatus,
} from "../src/lib/domain-contracts";
import { contractBase, contractScenarios } from "./fixtures/accepted-model";
import { portfolioFixture, portfolioId, iso } from "./fixtures/portfolio";

function operationsFixture(): RecurringOperationsStatus {
  const run = (
    domain: MarketRefreshRun["domain"],
    number: number,
  ): MarketRefreshRun => ({
    run_id: `30000000-0000-4000-8000-${String(number).padStart(12, "0")}`,
    domain,
    status: domain === "FX" ? "FAILED" : "COMPLETE",
    last_attempt_at: iso,
    finished_at: iso,
    last_successful_at: domain === "FX" ? null : iso,
    attempt_count: 1,
    max_attempts: 3,
    retry_state: domain === "FX" ? "COOLDOWN" : "NONE",
    retry_eligible_at: domain === "FX" ? "2026-10-16T12:15:00Z" : null,
    failure_code: domain === "FX" ? "NO_FX_RESPONSES" : null,
    failure_message:
      domain === "FX"
        ? "No provider response could be normalized for this domain."
        : null,
    request_scope: {
      scope: "listings",
      crosswalk_sha256: "a".repeat(64),
      required_fx_pairs: [["USD", "EUR"]],
    },
    report: {
      domain_report: {
        required_fx_pairs: ["USD/EUR"],
        provider_fetch_failures: [{ code: "NETWORK_ERROR", retryable: true }],
      },
    },
    attempts: [
      {
        attempt_number: 1,
        status: domain === "FX" ? "FAILED" : "SUCCEEDED",
        started_at: iso,
        finished_at: iso,
        retryable: domain === "FX",
        failure_code: domain === "FX" ? "NETWORK_ERROR" : null,
        failure_message:
          domain === "FX" ? "Provider network request failed." : null,
      },
    ],
  });
  return {
    enabled: false,
    manual_operations_enabled: false,
    workbook_sync_enabled: false,
    portfolio_workbook_source_configured: false,
    portfolio_workbook_credentials_available: false,
    worker_state: "DISABLED",
    worker_started_at: null,
    worker_last_seen_at: null,
    sec_user_agent_configured: false,
    google_sheets_configured: false,
    google_sheets_credentials_available: false,
    google_sheets_poll_seconds: 0,
    fmp_consensus_ingestion_enabled: false,
    jobs: [],
    market_data: {
      state: "PARTIAL",
      last_attempt_at: iso,
      last_successful_update: iso,
      market_run_id: "30000000-0000-4000-8000-000000000001",
      fx_run_id: "30000000-0000-4000-8000-000000000002",
      message: "No provider response could be normalized for this domain.",
      runs: [run("MARKET_DATA", 1), run("FX", 2), run("CORPORATE_ACTIONS", 3)],
    },
  };
}

test("Market history scope can be reviewed without starting work", async ({
  page,
}, testInfo) => {
  const { writes } = await installRoutes(page, operationsFixture());
  let requests = 0;
  await page.route("**/api/research/market-data/bootstrap-scope*", (route) => {
    requests += 1;
    return route.fulfill({
      json: {
        status: "READY",
        checked_at: iso,
        provider_id: "YAHOO_FINANCE",
        provider_schema_version: "yahoo-chart-v8",
        crosswalk_sha256: "a".repeat(64),
        target_environment: "development",
        date_window: { start: "2024-02-01", end: "2024-11-30" },
        listing_scope: "held and active listings",
        holdings_snapshot: {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          portfolio_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          completeness: "PARTIAL",
          effective_at: iso,
          recorded_at: iso,
        },
        company_scope: null,
        canonical_import_readiness: null,
        listing_priority_counts: {
          HELD: 3,
          PORTFOLIO: 0,
          WATCHLIST: 0,
          OTHER: 0,
        },
        selected_listing_count: 3,
        listing_review: Array.from({ length: 3 }, (_, index) => ({
          listing_id: `11111111-1111-4111-8111-${String(index + 1).padStart(12, "0")}`,
          security_id: `22222222-2222-4222-8222-${String(index + 1).padStart(12, "0")}`,
          company_id: null,
          company_name: null,
          ticker: `SYN${index + 1}`,
          venue: "NASDAQ",
          currency: "USD",
          security_type: "ETF",
          priority: "HELD",
          held_quantity:
            index === 0 ? "0.0000000000" : index === 1 ? null : "2.5000000000",
          mapping_verified: true,
          provider_symbol: `SYN${index + 1}`,
        })),
        omitted_listing_count: 0,
        verified_listing_mapping_count: 3,
        unresolved_listings: [],
        portfolio_base_currency: "EUR",
        required_fx_pairs: ["GBP/EUR", "USD/EUR"],
        allowlisted_fx_pairs: ["GBP/EUR", "USD/EUR"],
        unmapped_fx_pairs: [],
        provider_requests_planned: 5,
        database_writes: 0,
        provider_requests: 0,
        lifecycle_counts: { PORTFOLIO: 0, WATCHLIST: 0 },
      },
    });
  });
  await page.goto("/operations");
  await page
    .getByRole("button", { name: "Historical imports", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Review historical data scope" }),
  ).toBeVisible();
  expect(requests).toBe(0);
  await page.getByLabel("Start date").fill("2024-02-01");
  await page.getByLabel("End date").fill("2024-11-30");
  await page.getByRole("button", { name: "Review scope" }).click();
  await expect(
    page.getByText("Mappings available; holdings need review"),
  ).toBeVisible();
  await expect(
    page.getByText("The holdings snapshot is incomplete or unavailable", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Required FX: GBP/EUR, USD/EUR", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("This review does not verify the database target", {
      exact: false,
    }),
  ).toBeVisible();
  await page.getByText("Review 3 selected listings").click();
  await expect(
    page.getByText("SYN1 · NASDAQ · USD").filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Verified: SYN1", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page
      .getByText("HELD · quantity 0.0000000000", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page
      .getByText("HELD · quantity unknown", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page
      .getByLabel("Canonical IDs for SYN1 on NASDAQ")
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText("mapping SHA-256:", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("heading", { name: "Review historical data scope" })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: testInfo.outputPath("scope-review.png"),
    scale: "css",
  });
  await page
    .getByText("The holdings snapshot is incomplete or unavailable", {
      exact: false,
    })
    .scrollIntoViewIfNeeded();
  await page.screenshot({
    path: testInfo.outputPath("scope-review-detail.png"),
    scale: "css",
  });
  await page.getByLabel("Start date").fill("2024-02-02");
  await expect(
    page.getByText("Mappings available; holdings need review"),
  ).toHaveCount(0);
  expect(requests).toBe(1);
  expect(writes).toEqual([]);
});

test("Market scope review remains available when worker status fails", async ({
  page,
}) => {
  await installRoutes(page, operationsFixture());
  await page.route("**/api/research/recurring-operations/status", (route) =>
    route.fulfill({ status: 503, json: { detail: "Unavailable" } }),
  );
  await page.goto("/operations");
  await expect(
    page.getByRole("heading", { name: "Review historical data scope" }),
  ).toBeVisible();
  await expect(page.getByLabel("Start date")).toBeVisible();
});

async function installRoutes(
  page: Page,
  operations: RecurringOperationsStatus,
) {
  const writes: string[] = [];
  const overview = portfolioFixture();
  overview.base_market_value = null;
  overview.valuation_status = "INCOMPLETE_FX_COVERAGE";
  overview.valuation_gaps = [
    ...[
      "NASDAQ:T02",
      "NASDAQ:T04",
      "NASDAQ:T06",
      "NASDAQ:T08",
      "NASDAQ:T10",
    ].map((identity) => ({ identity, reason: "FX_UNAVAILABLE" })),
    { identity: "cash:USD", reason: "FX_UNAVAILABLE" },
  ];
  overview.fx_data_through = null;
  for (const company of overview.companies) {
    company.current_weight = null;
    company.allocation_gap = null;
    for (const position of company.positions) {
      position.portfolio_weight = null;
      if (position.currency === "USD") {
        position.base_market_value = null;
        position.fx_rate = null;
        position.fx_effective_at = null;
        position.valuation_status = "FX_UNAVAILABLE";
        company.current_market_value = null;
        company.allocation_status = "FX_UNAVAILABLE";
      }
    }
  }
  for (const position of overview.standalone_positions)
    position.portfolio_weight = null;
  for (const cash of overview.cash_valuations) {
    cash.portfolio_weight = null;
    if (cash.currency === "USD") {
      cash.base_market_value = null;
      cash.fx_rate = null;
      cash.fx_effective_at = null;
      cash.valuation_status = "FX_UNAVAILABLE";
    }
  }
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        status: "ok",
        database: "connected",
        schema: "current",
        checked_at: iso,
      },
    }),
  );
  await page.route("**/api/research/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/research/", "");
    if (request.method() !== "GET") {
      writes.push(`${request.method()} ${path}`);
      return route.fulfill({
        status: 409,
        json: { detail: "Read-only browser fixture" },
      });
    }
    if (path === "portfolios")
      return route.fulfill({ json: [overview.portfolio] });
    if (path === `portfolios/${portfolioId}/overview`)
      return route.fulfill({ json: overview });
    if (path === "recurring-operations/status")
      return route.fulfill({ json: operations });
    if (path.startsWith("google-sheets"))
      return route.fulfill({
        status: 503,
        json: { detail: "Integration unavailable in this fixture" },
      });
    if (path === "attention")
      return route.fulfill({
        json: { as_of: iso, lookback_days: 30, total: 0, events: [] },
      });
    return route.fulfill({ json: [] });
  });
  return { overview, writes };
}

test("Portfolio data investigation reaches Operations without writes", async ({
  page,
}, testInfo) => {
  const operations = operationsFixture();
  const { overview, writes } = await installRoutes(page, operations);
  await page.goto("/portfolio/overview");
  await expect(
    page.getByRole("heading", { name: "Portfolio at a glance" }),
  ).toBeVisible();
  await expect(
    page.getByText("Portfolio total incomplete fx coverage"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Valuation details" }).click();
  await expect(
    page.getByText("Latest selected price", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Latest selected dates do not establish complete or current coverage for every position.",
    ),
  ).toBeVisible();
  await page.getByText("Show remaining 2 valuation inputs").click();
  await expect(
    page
      .getByRole("region", { name: "Portfolio at a glance" })
      .getByText("cash:USD", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Portfolio sections" })
    .getByRole("link", { name: "Holdings", exact: true })
    .click();
  await page.getByRole("searchbox", { name: "Find a position" }).fill("T02");
  const position = page.getByLabel("Position details for T02 NASDAQ");
  await position.click();
  const holding = page.locator(
    `[id="${await position.getAttribute("aria-controls")}"]`,
  );
  await expect(
    holding.getByRole("link", {
      name: "Review global price and FX status, from T02 NASDAQ",
    }),
  ).toHaveAttribute("href", "/portfolio/operations#market-data-refresh");
  await page.screenshot({
    path: testInfo.outputPath("portfolio-data-after.png"),
    scale: "css",
  });
  await holding
    .getByRole("link", {
      name: "Review global price and FX status, from T02 NASDAQ",
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "Data and integration status" }),
  ).toBeVisible();
  const panel = page.getByRole("region", {
    name: "Market data refresh",
    exact: true,
  });
  await expect(panel).toBeFocused();
  await expect(panel).toBeInViewport({ ratio: 0.25 });
  await expect(
    panel.getByText("Waiting for the retry cooldown.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Market prices and FX", exact: true }),
  ).toBeDisabled();
  await page.screenshot({
    path: testInfo.outputPath("operations-data-after.png"),
    scale: "css",
  });
  const inspect = panel.getByRole("button", { name: "Inspect FX refresh" });
  await inspect.click();
  const drawer = page.getByRole("dialog", { name: "FX refresh details" });
  await expect(drawer).toBeVisible();
  const bounds = (await drawer.boundingBox())!;
  expect(Math.round(bounds.x + bounds.width)).toBe(page.viewportSize()!.width);
  expect(bounds.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await expect(drawer.getByText("Attempt 1", { exact: true })).toBeVisible();
  await expect(
    drawer.getByText("Frozen request scope", { exact: true }),
  ).toBeVisible();
  await expect(drawer.locator("pre").first()).toContainText("a".repeat(64));
  await drawer
    .getByRole("heading", { name: "Recorded diagnostic report" })
    .scrollIntoViewIfNeeded();
  await expect(drawer.locator("pre").last()).toContainText("NETWORK_ERROR");
  await page.screenshot({
    path: testInfo.outputPath("fx-evidence-after.png"),
    scale: "css",
  });
  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();
  await expect(inspect).toBeFocused();
  const fx = operations.market_data.runs![1];
  operations.market_data.state = "AVAILABLE";
  operations.market_data.message = null;
  fx.status = "COMPLETE";
  fx.retry_state = "NONE";
  fx.retry_eligible_at = null;
  fx.attempt_count = 2;
  fx.failure_code = null;
  fx.failure_message = null;
  fx.attempts.push({
    ...fx.attempts[0],
    attempt_number: 2,
    status: "SUCCEEDED",
    retryable: false,
    failure_code: null,
    failure_message: null,
  });
  Object.assign(overview, portfolioFixture());
  await page
    .getByRole("button", { name: "Refresh status", exact: true })
    .click();
  await expect(panel.getByText("AVAILABLE", { exact: true })).toBeVisible();
  await expect(
    panel.getByText("Attempts 2 of 3", { exact: false }),
  ).toBeVisible();
  await inspect.click();
  await expect(drawer.getByText("Attempt 2", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Attempt 1", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.goto("/portfolio/overview");
  await expect(
    page.getByText("€2,262.00", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Holdings", exact: true }).click();
  await expect(page.getByText("22 listing positions")).toBeVisible();
  const filter = page.getByRole("searchbox", { name: "Find a position" });
  await expect(filter).toHaveValue("T02");
  await filter.clear();
  await expect(
    page.getByText("SPYY · XETRA · EUR").filter({ visible: true }).first(),
  ).toBeVisible();
  expect(writes).toEqual([]);
});

test("Historical bootstrap schedule evidence is reviewable without writes", async ({
  page,
}, testInfo) => {
  const { writes } = await installRoutes(page, operationsFixture());
  await page.route(
    "**/api/research/market-data/historical-bootstrap*",
    (route) =>
      route.fulfill({
        json: {
          run_id: "11111111-1111-4111-8111-111111111111",
          run_status: "COMPLETE",
          prepared_at: "2026-11-08T20:00:00Z",
          requested_start: "2025-01-01",
          requested_end: "2026-12-31",
          checked_at: "2026-11-09T00:00:00Z",
          listing_count: 31,
          fx_checkpoint_count: 1,
          offset:
            new URL(route.request().url()).searchParams.get("offset") === "30"
              ? 30
              : 0,
          omitted_listing_count:
            new URL(route.request().url()).searchParams.get("offset") === "30"
              ? 0
              : 1,
          listings:
            new URL(route.request().url()).searchParams.get("offset") === "30"
              ? [
                  {
                    checkpoint_id: "22222222-2222-4222-8222-222222222222",
                    subject_key: "NYSE:LAST",
                    checkpoint_status: "UNAVAILABLE",
                    reason: "CHECKPOINT_UNAVAILABLE",
                    scheduled_session_review: null,
                    checkpoint_diagnostics: {
                      failure_kind: "NO_PROVIDER_DATA",
                      raw_response_count: 1,
                      normalized_daily_rows: 0,
                      provider_failure_count: 0,
                      normalization_rejection_count: 1,
                      normalization_warning_count: null,
                      retryable: false,
                    },
                  },
                ]
              : [
                  {
                    checkpoint_id: "22222222-2222-4222-8222-222222222222",
                    subject_key: "NYSE:SYNTH",
                    checkpoint_status: "COMPLETE",
                    reason: "AVAILABLE",
                    scheduled_session_review: {
                      venue: "NYSE",
                      schedule_id: "synthetic",
                      source_url:
                        "https://www.nyse.com/publicdocs/nyse/ICE_NYSE_2026_Yearly_Trading_Calendar.pdf",
                      source_sha256: "a".repeat(64),
                      schedule_fingerprint: "b".repeat(64),
                      source_as_of: null,
                      source_observed_at: "2026-11-08T18:37:45Z",
                      start_date: "2026-07-02",
                      end_date: "2026-07-07",
                      full_selected_span_covered: true,
                      scheduled_count: 3,
                      absent_scheduled_dates: ["2026-07-06"],
                      selected_unscheduled_dates: [],
                    },
                    requested_window_review: {
                      venue: "NYSE",
                      schedule_id: "synthetic",
                      source_url:
                        "https://www.nyse.com/publicdocs/nyse/ICE_NYSE_2026_Yearly_Trading_Calendar.pdf",
                      source_sha256: "a".repeat(64),
                      schedule_fingerprint: "b".repeat(64),
                      source_as_of: null,
                      source_observed_at: "2026-11-08T18:37:45Z",
                      start_date: "2026-07-01",
                      end_date: "2026-07-10",
                      full_selected_span_covered: true,
                      scheduled_count: 7,
                      absent_scheduled_dates: [
                        "2026-07-01",
                        "2026-07-06",
                        "2026-07-08",
                      ],
                      selected_unscheduled_dates: [],
                    },
                  },
                  ...Array.from({ length: 29 }, (_, i) => ({
                    checkpoint_id: "22222222-2222-4222-8222-222222222222",
                    subject_key: `NYSE:TEST${i}`,
                    checkpoint_status: "PENDING",
                    reason: "CHECKPOINT_NOT_COMPLETE",
                    scheduled_session_review: null,
                  })),
                ],
        },
      }),
  );
  await page.route(
    "**/api/research/market-data/historical-bootstrap/*/checkpoints/*/reconciliation",
    (route) =>
      route.fulfill({
        json: {
          run_id: "11111111-1111-4111-8111-111111111111",
          checkpoint_id: "22222222-2222-4222-8222-222222222222",
          checked_at: "2026-11-09T00:00:00Z",
          status: "MISMATCH",
          issue_codes: ["SOURCE_PAYLOAD_HASH_MISMATCH"],
        },
      }),
  );
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.goto("/operations");
    await page
      .getByRole("button", { name: "Historical imports", exact: true })
      .click();
    const panel = page
      .locator("div")
      .filter({
        has: page.getByText("Historical bootstrap review", { exact: true }),
      })
      .filter({ hasText: "Run:" })
      .last();
    await expect(panel).toContainText("FX sessions remain unassessed");
    await panel.getByRole("button", { name: /NYSE:SYNTH/ }).click();
    await panel.getByRole("button", { name: "Check stored batch" }).click();
    await expect(
      panel.getByText("SOURCE_PAYLOAD_HASH_MISMATCH", { exact: false }),
    ).toBeVisible();
    await expect(panel).toContainText("not confirmed missing trades");
    await expect(
      panel.getByText("Requested-window schedule review", { exact: true }),
    ).toBeVisible();
    await expect(
      panel.getByText("3 scheduled dates without eligible closes", {
        exact: false,
      }),
    ).toBeVisible();
    await expect(
      panel.getByText("Dates outside this window remain unassessed.", {
        exact: false,
      }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toContainText("1 additional listings follow this page");
    await expect(
      page.getByRole("link", { name: "Skip to content" }),
    ).not.toBeInViewport();
    await panel
      .getByText("Historical bootstrap review", { exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testInfo.outputPath(`historical-batch-review-${width}.png`),
      scale: "css",
    });
    await panel.getByRole("button", { name: "Next listings" }).click();
    await expect(panel).toContainText("NYSE:LAST");
    await expect(panel).toContainText("Showing 31–31 of 31");
    await panel.getByRole("button", { name: /NYSE:LAST/ }).click();
    await expect(
      panel.getByText("Provider reported no observations."),
    ).toBeVisible();
    await expect(
      panel.getByText("Normalization warnings: Not recorded", { exact: false }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await panel.getByRole("button", { name: "Previous listings" }).click();
    await expect(panel).toContainText("NYSE:SYNTH");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(writes).toEqual([]);
});

test("Provider quality warnings are reviewable without writes", async ({
  page,
}) => {
  const operations = operationsFixture();
  const fx = operations.market_data.runs?.find((run) => run.domain === "FX");
  if (!fx) throw new Error("FX fixture missing");
  fx.status = "PARTIAL";
  fx.failure_code = "PARTIAL_COVERAGE";
  fx.failure_message = "1 provider, identity, or quality checks remain for FX.";
  fx.retry_state = "REVIEW_REQUIRED";
  fx.retry_eligible_at = null;
  fx.attempts[0].status = "PARTIAL";
  fx.attempts[0].retryable = false;
  fx.attempts[0].failure_code = "PARTIAL_COVERAGE";
  fx.attempts[0].failure_message = fx.failure_message;
  operations.market_data.message = fx.failure_message;
  fx.report = {
    domain_report: {
      normalization_warnings: [{ code: "FX_ROWS_WITHOUT_CLOSE" }],
    },
  };
  const { writes } = await installRoutes(page, operations);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.goto("/operations#market-data-refresh");
    await page.getByRole("button", { name: "Inspect FX refresh" }).click();
    const drawer = page.getByRole("dialog", { name: "FX refresh details" });
    const warning = drawer.getByRole("region", {
      name: "Provider quality warnings",
    });
    await expect(warning).toContainText(
      "Some returned FX rows lacked a usable timestamp or positive close",
    );
    await expect(warning).toContainText(
      "do not establish expected-session coverage",
    );
    await expect(
      drawer.getByText("A fresh scope check or operator review is required."),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.keyboard.press("Escape");
  }
  expect(writes).toEqual([]);
});

test("Preflight blockers expose their scope and preserve last data success", async ({
  page,
}, testInfo) => {
  const operations = operationsFixture();
  const blocked = operations.market_data.runs![0];
  blocked.status = "BLOCKED";
  blocked.retry_state = "REVIEW_REQUIRED";
  blocked.failure_code = "MARKET_SCOPE_BUDGET_EXCEEDED";
  blocked.last_successful_at = null;
  blocked.attempts[0].status = "BLOCKED";
  blocked.attempts[0].failure_code = "MARKET_SCOPE_BUDGET_EXCEEDED";
  blocked.request_scope = { scope: "cloud_market_preflight" };
  blocked.report = {
    phase: "PREFLIGHT",
    subject_count: 31,
    maximum_subjects: 30,
  };
  operations.market_data.runs = [blocked];
  operations.market_data.message =
    "Cloud market preflight blocked (MARKET_SCOPE_BUDGET_EXCEEDED). Inspect the recorded scope diagnostics.";
  const { writes } = await installRoutes(page, operations);
  await page.goto("/operations#market-data-refresh");
  const panel = page.getByRole("region", {
    name: "Market data refresh",
    exact: true,
  });
  await expect(panel).toBeInViewport({ ratio: 0.25 });
  await expect(panel.getByText("Scope check", { exact: false })).toBeVisible();
  await expect(
    panel.getByText("MARKET_SCOPE_BUDGET_EXCEEDED", { exact: true }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Inspect Prices refresh" }).click();
  const drawer = page.getByRole("dialog", { name: "Prices refresh details" });
  await expect(drawer).toBeVisible();
  await expect(drawer.locator("pre").last()).toContainText(
    '"maximum_subjects": 30',
  );
  await page.screenshot({
    path: testInfo.outputPath("preflight-evidence-after.png"),
    scale: "css",
  });
  await page.keyboard.press("Escape");
  expect(writes).toEqual([]);
});

for (const state of ["STALE", "REFRESHING", "UNAVAILABLE"] as const) {
  test(`Market ${state.toLowerCase()} state stays explicit`, async ({
    page,
  }) => {
    const operations = operationsFixture();
    operations.market_data.state = state;
    operations.market_data.runs = [];
    if (state === "UNAVAILABLE")
      operations.market_data.last_successful_update = null;
    const { writes } = await installRoutes(page, operations);
    await page.goto("/operations#market-data-refresh");
    const panel = page.getByRole("region", {
      name: "Market data refresh",
      exact: true,
    });
    await expect(panel.getByText(state, { exact: true })).toBeVisible();
    await expect(
      panel.getByText("Detailed refresh runs are unavailable."),
    ).toBeVisible();
    if (state === "UNAVAILABLE") {
      await expect(
        panel.getByText("No successful update recorded"),
      ).toBeVisible();
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(writes).toEqual([]);
  });
}

for (const [state, description] of [
  ["EXHAUSTED", "Attempt limit reached. Operator review required."],
  ["ELIGIBLE", "Eligible for the next authorized cloud cycle."],
] as const) {
  test(`Market ${state.toLowerCase()} retries remain read-only`, async ({
    page,
  }) => {
    const operations = operationsFixture();
    const fx = operations.market_data.runs![1];
    fx.retry_state = state;
    if (state === "EXHAUSTED") {
      fx.attempt_count = 3;
      fx.retry_eligible_at = null;
    }
    const { writes } = await installRoutes(page, operations);
    await page.goto("/operations#market-data-refresh");
    const panel = page.getByRole("region", {
      name: "Market data refresh",
      exact: true,
    });
    await expect(panel.getByText(description, { exact: false })).toBeVisible();
    expect(writes).toEqual([]);
  });
}

test("Operations separates run evidence, coverage and manual requests", async ({
  page,
}) => {
  const operations = operationsFixture();
  operations.observed_at = iso;
  operations.manual_operations_enabled = true;
  operations.recent_runs = [
    {
      pipeline: "FX",
      id: operations.market_data.fx_run_id!,
      started_at: iso,
      finished_at: iso,
      status: "FAILED",
      failure_code: "NO_FX_RESPONSES",
      failure_message: "No verified rate.",
    },
  ];
  const { writes } = await installRoutes(page, operations);
  await page.goto("/operations");
  const timeline = page.getByRole("region", { name: "Pipeline activity" });
  await timeline
    .getByRole("button", { name: /Exchange rates · 2026-10-16 UTC/ })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Exchange rates" }),
  ).toContainText("No verified rate.");
  await page.keyboard.press("Escape");
  await expect(page.locator("details")).toHaveCount(0);
  expect(writes).toEqual([]);
  await timeline.getByRole("button", { name: /Refresh Stock prices/ }).click();
  await expect(
    page.getByText("Read-only browser fixture", { exact: true }),
  ).toBeVisible();
  expect(writes).toEqual(["POST operations/job-requests"]);
  await page
    .getByRole("navigation", { name: "Operations views" })
    .getByRole("button", { name: "Holdings" })
    .click();
  await expect(
    page.getByText("T01", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("Holdings explain recorded and missing evidence without scheduling a job", async ({
  page,
}) => {
  const { overview, writes } = await installRoutes(page, operationsFixture());
  await page.route(
    "**/api/research/portfolios/*/operations-coverage",
    (route) =>
      route.fulfill({
        json: {
          portfolio_id: portfolioId,
          snapshot_id: overview.snapshot!.id,
          export_through: "2026-10-10",
          rows: overview.companies.flatMap((c) =>
            c.positions.map((p) => ({
              listing_id: p.listing_id,
              company_id: c.company.id,
              sec_mapped: false,
              last_booking: null,
              daily_close: {
                source: "Daily feed",
                as_of: "2026-10-14",
                recorded_at: iso,
              },
              financials: {
                source: "Issuer report",
                as_of: "2026-06-30",
                recorded_at: iso,
              },
              kpis: null,
              guidance: null,
              consensus: null,
              research: null,
              models: [],
            })),
          ),
        },
      }),
  );
  await page.goto("/operations");
  await page
    .getByRole("navigation", { name: "Operations views" })
    .getByRole("button", { name: "Holdings" })
    .click();
  const first = page.getByRole("button", {
    name: "T01 · Financials · 2026-06-30",
  });
  await expect(first).toHaveCount(1);
  await expect(
    page
      .getByText("Close · 2026-10-14 Daily feed")
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await first.click();
  const drawer = page.getByRole("dialog", { name: "Financials" });
  await expect(drawer).toContainText("Issuer report");
  await expect(drawer).toContainText("No SEC mapping");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "T01 · Guidance · Missing" }).click();
  await expect(page.getByRole("dialog", { name: "Guidance" })).toContainText(
    "No qualifying record",
  );
  await page.keyboard.press("Escape");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(writes).toEqual([]);
});

test("Operations groups schedules, model agents and workbook delivery", async ({
  page,
}, testInfo) => {
  const data = operationsFixture();
  data.observed_at = iso;
  data.jobs = [
    {
      job_name: "SHEETS_DISCOVERY",
      cadence_seconds: 3600,
      status: "NOT_RUN",
      last_attempt_at: null,
      last_successful_at: null,
      next_attempt_at: null,
      failure_code: null,
      failure_message: null,
      result: {},
    },
  ];
  const { writes } = await installRoutes(page, data);
  await page.route(
    "**/api/research/portfolios/*/earnings-inbox/drafts",
    (route) => route.fulfill({ json: [] }),
  );
  await page.route(
    "**/api/research/portfolios/*/agents/execution-review",
    (route) =>
      route.fulfill({
        json: {
          portfolio_id: portfolioId,
          enabled: true,
          state: "NOT_RUN",
          expected_session: "2026-10-16",
          current: null,
          result: null,
          history: [],
        },
      }),
  );
  await page.route(
    "**/api/research/portfolios/*/execution-challenges",
    (route) =>
      route.fulfill({
        json: { items: [], enabled: false, acceptance_enabled: false },
      }),
  );
  await page.route("**/api/research/operations/job-requests*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/operations");
  const nav = page.getByRole("navigation", { name: "Operations views" });
  await expect(nav.getByRole("button")).toHaveCount(4);
  const capture = async (name: string) => {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(name + ".png") });
  };
  await expect(
    page.getByRole("button", { name: /^SEC filings NO DATA/ }),
  ).toBeVisible();
  await expect(page.getByText("Sheet proposals")).toHaveCount(0);
  await expect(
    page.getByText("Manual · Issuer outlook").filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Render · Mon–Fri 22:40 UTC").filter({ visible: true }),
  ).toHaveCount(2);
  await capture("pipelines");
  await page.getByRole("button", { name: "View guidance by holding" }).click();
  await expect(nav.getByRole("button", { name: "Holdings" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await nav.getByRole("button", { name: "Agents" }).click();
  await expect(
    page.getByText("0 pending drafts").filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Sheet proposals NOT RUN/ }),
  ).toBeVisible();
  await expect(page.getByText("Stock prices")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Workbook inboxes" }),
  ).toBeVisible();
  await capture("agents");
  await nav.getByRole("button", { name: "Holdings" }).click();
  await expect(
    page.getByText("T01", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await capture("holdings");
  await nav.getByRole("button", { name: "Service Connection" }).click();
  await expect(
    page.getByRole("region", { name: "Service connection" }),
  ).toBeVisible();
  expect(writes).toEqual([]);
});

test("Booking replay stays separate from live publication", async ({
  page,
}) => {
  const { overview, writes } = await installRoutes(page, operationsFixture());
  const company = overview.companies[0];
  const listing = company.positions[0].listing_id;
  const issuer = company.company.id;
  const revision = "10000000-0000-4000-8000-000000000022";
  const draftId = "10000000-0000-4000-8000-000000000033";
  const source = "https://www.sec.gov/Archives/test";
  const impact = {
    accepted: "0.08",
    replacement: "0.1",
    revision_id: revision,
    currency: "USD",
    price_id: null,
    price_date: null,
    price_status: "STALE",
    return_label: "Enterprise IRR",
    before: {
      bear: "70",
      base: "100",
      bull: "130",
      weighted: "100",
      irr: null,
    },
    after: { bear: "70", base: "110", bull: "130", weighted: "105", irr: null },
  };
  await page.route(
    "**/api/research/portfolios/*/earnings-inbox/drafts",
    (route) =>
      route.fulfill({
        json: [
          {
            id: draftId,
            listing: "NASDAQ:BKNG",
            revision: 2,
            source_url: source,
            accession: "0001075531-26-000099",
            assessment: {},
            replacement: "0.1",
            conclusion: "CHANGE",
            amendment: true,
          },
        ],
      }),
  );
  await page.route(
    "**/api/research/portfolios/*/earnings-inbox/drafts/*/preview",
    (route) => {
      expect(route.request().postDataJSON()).toEqual({
        snapshot_id: overview.snapshot!.id,
      });
      return route.fulfill({
        json: {
          draft_id: draftId,
          digest: "a".repeat(64),
          uncertainty: "Check annual guidance.",
          items: [
            {
              listing: "NASDAQ:BKNG",
              revision: 2,
              conclusion: "CHANGE",
              driver: "revenue_growth",
              accepted_value: "8%",
              comparable_period: "Annual",
              rationale: "Comparable annual figures",
              source,
              passage: "Synthetic annual outlook.",
            },
          ],
          revision_ids: [],
          impact,
        },
      });
    },
  );
  await page.route(
    "**/api/research/portfolios/*/earnings-inbox/sensitivity/*",
    (route) => {
      expect(route.request().postDataJSON()).toEqual({
        snapshot_id: overview.snapshot!.id,
        revision_id: revision,
        growth_percent: "10.0",
      });
      return route.fulfill({ json: impact });
    },
  );
  const replay = {
    company_id: issuer,
    report_id: "0001075531-26-000045",
    state: "REVIEW",
    low_tenths: 30,
    high_tenths: 50,
    actual_tenths: 67,
    gap_tenths: 17,
    correction_ids: [] as string[],
  };
  await page.route("**/api/research/portfolios/*/earnings-inbox", (route) =>
    route.fulfill({
      json: {
        portfolio_id: portfolioId,
        snapshot_id: overview.snapshot!.id,
        effective_at: iso,
        listing_count: 1,
        modeled_count: 1,
        booking_replay: replay,
        rows: [
          {
            company_id: issuer,
            listing_id: listing,
            company: "Booking Holdings",
            current_revision_id: revision,
            assessment_id: "recorded",
            historical_booking_review: true,
            listing: "NASDAQ:BKNG",
            revision_number: 2,
            title: "Quarterly filing",
            url: "https://www.sec.gov/Archives/edgar/data/1075531/000107553126000045/0001075531-26-000045-index.html",
            outcome: "INSUFFICIENT_EVIDENCE",
            reviewed_revision_id: revision,
            reopen_trigger: "Check annual results and the revenue bridge.",
            reopen_on: "2027-03-01",
            period: "2026-09-30",
            published_at: "2026-11-03",
            rationale: null,
            passage: null,
            comparison: "Room nights exceeded guidance by 1.7 pp.",
            proposal_id: null,
            decision_note: null,
            reviewed_at: null,
            price_status: null,
            irr_before: null,
            irr_after: null,
            impact_bps: null,
            crosses_hurdle: false,
          },
        ],
      },
    }),
  );
  await page.goto(
    `/research?view=earnings&portfolio=${portfolioId}&listing=${listing}#earnings-inbox`,
  );
  const card = page.getByRole("region", { name: "Booking historical replay" });
  await expect(card).toContainText("+1.7 pp");
  await expect(card.getByRole("link", { name: "Q2 outlook" })).toHaveAttribute(
    "href",
    /q2-26bkngearningsrelease/,
  );
  await expect(card.getByRole("button")).toHaveCount(0);
  const recorded = page.getByRole("region", { name: "Recorded review" });
  await expect(recorded).toContainText("INSUFFICIENT EVIDENCE");
  await recorded.getByRole("link", { name: "Open assessment" }).click();
  await expect(page).toHaveURL(/#assessment-recorded$/);
  const assessment = page.locator("#assessment-recorded");
  await expect(assessment).toContainText(
    "Room nights exceeded guidance by 1.7 pp.",
  );
  await expect(
    assessment.getByRole("link", { name: "Quarterly filing" }),
  ).toHaveAttribute("href", /0001075531-26-000045-index.html$/);
  await expect(assessment).toContainText(
    "Review again · Check annual results and the revenue bridge. · 2027-03-01",
  );
  const scenario = page.getByRole("region", {
    name: "Current model sensitivity",
  });
  await scenario.getByRole("textbox").fill("10,0");
  await scenario.getByRole("button", { name: "Calculate" }).click();
  await expect(scenario).toContainText("$105");
  await expect(scenario).toContainText("No comparable return");
  await scenario.getByRole("textbox").fill("9");
  await expect(scenario).not.toContainText("$105");
  await page.getByRole("button", { name: /BKNG.*Correction/ }).click();
  const dialog = page.getByRole("dialog", { name: /BKNG.*Correction/ });
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog).toContainText("Check annual guidance.");
  await expect(dialog).toContainText("8% → 10%");
  await expect(dialog).toContainText("$105");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.keyboard.press("Escape");
  await expect(page.locator("#earnings-inbox details")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Publish earnings assessments" })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Publish earnings assessments" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  Object.assign(replay, {
    state: "CORRECTION",
    actual_tenths: null,
    gap_tenths: null,
    correction_ids: ["corrected-filing"],
  });
  await page.reload();
  await expect(card).toContainText("Correction detected");
  await expect(recorded).toHaveCount(0);
  await expect(card).not.toContainText("+1.7 pp");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(writes).toEqual([]);
});

async function openWorkspace(
  page: Page,
  issuer?: "ASML" | "ADYEN",
  auto = false,
) {
  const { overview, writes } = await installRoutes(page, operationsFixture());
  const listing = overview.companies[0].positions[0].listing_id;
  const assessment = "10000000-0000-4000-8000-000000000033";
  const revision = overview.snapshot!.id;
  let retention: Record<string, unknown> | null = null;
  let linked: Record<string, unknown> | null = null;
  const suggestion = {
    fiscal_year: 2026,
    period_end: "2026-06-30",
    source_url: "https://example.org/annual",
    locator: "Annual outlook",
    comparable_revenue: false,
  };
  const passage = issuer
    ? "Operating volumes increased during the quarter."
    : "Booked nights rose during the quarter.";
  const periodEnd = issuer === "ASML" ? "2025-09-28" : "2025-09-30";
  const periodEvidence = issuer && {
    period_end: periodEnd,
    omitted_metrics: 0,
    observations: (issuer === "ASML"
      ? ["asml.installed_base_sales"]
      : ["processed_volume", "net_revenue"]
    ).flatMap((metric, i) =>
      [
        "REPORTED_ACTUAL",
        issuer === "ASML" ? "MANAGEMENT_GUIDANCE" : "ANALYST_CONSENSUS",
      ].map((kind, j) => ({
        id: `10000000-0000-4000-8000-0000000000${i}${j}`,
        revision_id: revision,
        metric,
        kind,
        period_end: periodEnd,
        fiscal_period: "Q3 2025",
        as_of: j === 1 ? "2025-07-14" : "2025-10-14",
        retrieved_at: "2025-11-05T00:00:00Z",
        value: j === 0 ? "12.5" : "12",
        unit: metric === "processed_volume" ? "EUR billion" : "EUR million",
        basis: "Issuer definition",
        publisher: "Synthetic source",
        source_url: "https://example.org/evidence",
        locator: "Results",
      })),
    ),
  };
  await page.route(
    "**/api/research/portfolios/*/earnings-inbox/drafts",
    (route) => route.fulfill({ json: [] }),
  );
  await page.route("**/api/research/portfolios/*/earnings-inbox", (route) =>
    route.fulfill({
      json: {
        portfolio_id: portfolioId,
        snapshot_id: revision,
        effective_at: iso,
        listing_count: 1,
        modeled_count: 1,
        rows: [
          {
            company_id: overview.companies[0].company.id,
            listing_id: listing,
            company: issuer ?? "Booking Holdings",
            listing: issuer ? `AMS:${issuer}` : "NASDAQ:BKNG",
            revision_number: 2,
            current_revision_id: revision,
            model_id: revision,
            assessment_id: assessment,
            retention,
            reopen_trigger: "Original research follow-up",
            release_check_available: !issuer,
            assumption_review_available: issuer ? true : undefined,
            title: "Q3 release",
            url: issuer
              ? "https://example.org/report"
              : "https://www.sec.gov/Archives/test",
            outcome: issuer ? "RETAIN" : "INSUFFICIENT_EVIDENCE",
            period: issuer ? "Q3 2025" : "Q3",
            published_at:
              issuer === "ADYEN" ? null : issuer ? "2025-10-14" : "2026-11-03",
            passage,
            rationale: issuer
              ? "Quarterly volumes alone do not change the forecast."
              : null,
            comparison: issuer
              ? "Annual growth requires a separate bridge."
              : null,
            proposal_id: null,
            decision_note: null,
            reviewed_at: null,
            price_status: null,
            irr_before: null,
            irr_after: null,
            impact_bps: null,
            crosses_hurdle: false,
          },
        ],
      },
    }),
  );
  const accepted: Record<string, string> = {};
  const drivers = {
    revenue_growth: ["0.08", "0.082", "0.079", "0.074", "0.069"],
    ebit_margin: ["0.31", "0.312", "0.317", "0.32", "0.32"],
    tax_rate: ["0.22"],
    capex_to_revenue: ["0.024"],
    da_to_revenue: ["0.02"],
    nwc_to_revenue: ["-0.01"],
    discount_rate: ["0.10"],
  };
  for (const scenario of ["BASE", "BEAR", "BULL"])
    for (const [d, values] of Object.entries(drivers))
      for (let i = 1; i <= 5; i++)
        accepted[scenario + "." + d + "." + i] = values[i - 1] ?? values[0];
  const before = {
    bear: "70",
    base: "100",
    bull: "130",
    weighted: "100",
    irr: null,
  };
  const impact = {
    revision_id: revision,
    price_id: null,
    price_date: null,
    price_status: "STALE",
    return_label: "Enterprise IRR",
    currency: issuer ? "EUR" : "USD",
    before,
    after: { ...before },
  };
  const key = "BASE.revenue_growth.1";
  const actions: string[] = [];
  const history: unknown[] = [];
  const draft: Record<string, string> = {};
  await page.route(
    "**/api/research/portfolios/*/earnings-inbox/workspaces/*",
    (route) => {
      const req = route.request();
      if (req.method() === "POST") {
        const cmd = req.postDataJSON();
        expect(cmd.version).toBe(history.length);
        actions.push(cmd.action);
        if (cmd.action === "link_year") {
          expect(cmd.year_one_recorded_at).toBe(linked?.recorded_at ?? null);
          expect(cmd.year_one).toEqual({
            ...suggestion,
            comparable_revenue: !!linked || issuer === "ADYEN",
          });
          linked = { ...cmd.year_one, recorded_at: iso };
        }
        if (cmd.action === "retain") {
          if (linked) expect(cmd.year_one_recorded_at).toBe(iso);
          if (auto) {
            expect(cmd.year_one).toEqual(suggestion);
            linked = { ...cmd.year_one, recorded_at: iso };
          }
          expect(cmd.revision_id).toBe(revision);
          expect(draft).toEqual({});
          retention = {
            version: cmd.version + 1,
            revision_id: revision,
            recorded_at: iso,
            reasoning: cmd.note.reasoning,
            next_check: cmd.note.next_check,
          };
        }
        if (cmd.action === "undo") {
          delete draft[key];
          impact.after.weighted = "100";
        }
        if (cmd.action === "redo") {
          draft[key] = "0.095";
          impact.after.weighted = "105";
        }
        if (cmd.action === "suggest") {
          expect(cmd.focus).toEqual([key]);
          draft[key] = "0.095";
          impact.after.weighted = "105";
        }
        if (cmd.action === "edit") {
          expect(cmd.changes[key]).toBe("0.09");
          Object.assign(draft, cmd.changes);
        }
        history.push({
          version: history.length + 1,
          revision_id: revision,
          revision_number: 2,
          created_at: "2026-11-18T12:00:00Z",
          view:
            cmd.message === "Show bull margins"
              ? { driver: "ebit_margin", scenario: "BULL" }
              : null,
          action: cmd.action,
          year_one: linked,
          message: cmd.message,
          focus: cmd.focus ?? [],
          note:
            cmd.action === "edit" || cmd.action === "link_year"
              ? null
              : (cmd.note ?? {
                  reasoning: "Compare adjacent quarters",
                  counterargument: "Demand",
                  falsifier: "Stable volumes",
                  next_check: "Q4 results",
                }),
          quote: cmd.action === "suggest" ? passage : null,
          previous: { [key]: "0.08" },
          changes: { ...draft },
          draft: { ...draft },
          impact,
          proposal_id: cmd.action === "propose" ? assessment : null,
        });
      }
      return route.fulfill({
        json: {
          portfolio_id: portfolioId,
          assessment_id: assessment,
          revision_id: revision,
          revision_number: 2,
          accepted,
          draft,
          impact,
          context: {
            period_evidence: periodEvidence,
            year_one: issuer
              ? {
                  confirmed: linked,
                  matched: auto && !linked ? suggestion : null,
                  suggestion: auto || linked ? null : suggestion,
                  conflict: false,
                }
              : undefined,
            year_one_revenue: linked?.comparable_revenue
              ? {
                  expected: "1000000",
                  currency: "EUR",
                  actual: "1100000",
                  actual_minus_expected: "100000",
                  published_at: iso,
                  source: "https://example.org/result",
                }
              : undefined,
            brief: {
              id: assessment,
              company_id: overview.companies[0].company.id,
              security_id: listing,
              stream_key: `model-brief:${revision}:${revision}`,
              revision_number: 1,
              contract_version: "1.0.0",
              external_revision_id: "case-1",
              supersedes_revision_id: null,
              author_id: "fixture",
              source_id: "workbook-review",
              source_reference: "test",
              observed_at: iso,
              recorded_at: iso,
              status: "PUBLISHED",
              thesis_statement: "Direct demand reduces distribution costs.",
              confidence: "MEDIUM",
              rationale: "Returning customers book without paid referrals.",
              uncertainty: "Revisit if repeat bookings decline.",
              content_fingerprint: "b".repeat(64),
              claims: [
                {
                  id: revision,
                  claim_key: "distribution",
                  claim_type: "GROWTH_DRIVER",
                  status: "ACTIVE",
                  confidence: "MEDIUM",
                  uncertainty: null,
                  statement:
                    "Distribution economics\nHigher direct traffic lowers acquisition spend.",
                  evidence: [
                    {
                      id: assessment,
                      relationship: "CONTRADICTS",
                      source_document_id: null,
                      source_document_title: null,
                      source_document_type: null,
                      source_document_url: null,
                      reported_fundamental_observation_id: null,
                      reported_fundamental: null,
                      source_name: "Distribution report",
                      source_url: "https://example.org/distribution",
                      external_identifier: null,
                      published_at: null,
                      excerpt: "Paid traffic increased.",
                      note: "Channel detail, p. 12",
                    },
                  ],
                },
              ],
            },
            case_inputs: {
              BASE: {
                probability: "0.5",
                year10_ufcf_growth: "0.045",
                terminal_growth: "0.025",
              },
            },
            driver: "revenue_growth",
            rationale: "Scale supports operating leverage as room nights grow.",
            scenarios: {
              BASE: "Steady demand",
              BEAR: "Slower travel",
              BULL: "Higher conversion",
            },
            conditions: ["Watch cancellation rates"],
            annual: ["0.112", "0.097", "0.104", "0.09"].map(
              (revenue_growth, i) => ({
                period_end: 2022 + i + "-12-31",
                ratios: { revenue_growth },
              }),
            ),
          },
          can_undo: key in draft,
          can_redo: actions.at(-1) === "undo",
          agent_available: true,
          blocked: false,
          history,
        },
      });
    },
  );
  await page.goto("/research?view=earnings&portfolio=" + portfolioId);
  if (issuer) {
    await expect(
      page.getByRole("button", { name: "Check for new releases" }),
    ).toBeDisabled();
    await expect(
      page.getByText("Research suggests keeping the assumption"),
    ).toBeVisible();
    await expect(page.getByLabel("Investor decision")).toHaveCount(0);
  }
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Discuss assumptions");
  return { overview, writes, actions, click, assessment, revision, listing };
}

for (const ticker of ["ASML", "ADYEN"] as const) {
  test(`${ticker} reviews published evidence without enabling a US release check`, async ({
    page,
  }) => {
    const { click, actions } = await openWorkspace(page, ticker);
    const area = page.getByRole("region", { name: "Model workspace" });
    await expect(area.getByText("Weighted fair value · EUR")).toBeVisible();
    await expect(
      area.getByText(/Annual growth requires a separate bridge/),
    ).toBeVisible();
    await expect(area.getByRole("link", { name: /Q3 2025/ })).toHaveAttribute(
      "href",
      "https://example.org/report",
    );
    await area.getByText(/Period evidence ·/).click();
    await expect(area.getByText(/For context only/)).toBeVisible();
    await expect(area.getByText(/Retrieved/).first()).toBeVisible();
    await expect(
      area.getByRole("link", { name: /Synthetic source/ }).first(),
    ).toHaveAttribute("href", "https://example.org/evidence");
    await expect(area.getByText("12.5 EUR million")).toBeVisible();
    if (ticker === "ADYEN") {
      await expect(area.getByText("12.5 EUR billion")).toBeVisible();
      await expect(area.getByText(/Release date unavailable/)).toBeVisible();
      await click("Test the revenue bridge");
      await expect(area.getByLabel("Question")).toHaveValue(
        /constant-currency/,
      );
    } else {
      await click("Check the sales mix");
      await expect(area.getByLabel("Question")).toHaveValue(/installed-base/);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    expect(actions).toEqual([]);
  });
}

test("A matched fiscal year is saved with the unchanged review", async ({
  page,
}) => {
  const { click, actions } = await openWorkspace(page, "ASML", true);
  await expect(
    page.getByRole("button", { name: /Year 1.*FY2026.*Matched/ }),
  ).toBeVisible();
  await click("Confirm review");
  await expect(page.getByText(/Saving also records/)).toBeVisible();
  await click("Confirm & save");
  await expect(
    page.getByRole("button", { name: /Year 1.*FY2026.*Ends/ }),
  ).toBeVisible();
  expect(actions).toEqual(["retain"]);
});

test("ASML can verify annual revenue later without moving the fiscal year", async ({
  page,
}) => {
  const { click, actions } = await openWorkspace(page, "ASML");
  await page.getByRole("button", { name: /Link fiscal year/ }).click();
  await click("Confirm Y1");
  const open = page.getByRole("button", { name: /Year 1.*FY2026/ });
  await open.click();
  const dialog = page.getByRole("dialog", { name: /Year 1 · Model/ });
  await expect(dialog.getByLabel("Fiscal year end")).toHaveCount(0);
  await expect(
    dialog.getByRole("button", { name: "Verify revenue" }),
  ).toBeDisabled();
  await dialog.getByLabel(/same revenue definition/).check();
  await click("Verify revenue");
  await open.click();
  await expect(dialog).toContainText("Reported minus forecast");
  await click("Close");
  expect(actions).toEqual(["link_year", "link_year"]);
});

test("Adyen can link a separate fiscal year and confirm without a proposal", async ({
  page,
}, info) => {
  const { click, actions } = await openWorkspace(page, "ADYEN");
  const link = page.getByRole("button", { name: /Link fiscal year/ });
  await link.click();
  const modal = page.getByRole("dialog", { name: /Year 1 · Model/ });
  await expect(modal).toContainText("Q3 2025");
  await expect(modal.getByLabel("Fiscal year", { exact: true })).toHaveValue(
    "2026",
  );
  await expect(modal.getByLabel("Fiscal year end")).toHaveValue("2026-06-30");
  await expect(modal.getByLabel(/same revenue definition/)).not.toBeChecked();
  await page.screenshot({
    path: info.outputPath("link-fiscal-year.png"),
    scale: "css",
    animations: "disabled",
  });
  await click("Cancel");
  expect(actions).toEqual([]);
  await link.click();
  await modal.getByLabel(/same revenue definition/).check();
  await click("Confirm Y1");
  await page.getByRole("button", { name: /Year 1.*FY2026/ }).click();
  await expect(modal).toContainText("Reported minus forecast");
  await expect(
    modal.getByRole("link", { name: /Reported result/ }),
  ).toHaveAttribute("href", "https://example.org/result");
  await expect(modal.getByRole("button", { name: "Confirm Y1" })).toHaveCount(
    0,
  );
  expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await click("Close");
  if (info.project.name === "mobile") await click("Assumptions");
  await expect(
    page.getByText("Y1 · FY2026", { exact: true }).first(),
  ).toBeVisible();
  await click("Confirm review");
  const confirm = page.getByRole("dialog", {
    name: "Keep current assumptions?",
  });
  await expect(
    confirm.getByLabel("Reason for keeping the assumptions"),
  ).toHaveValue(/Quarterly volumes/);
  await expect(confirm.getByRole("textbox")).toHaveCount(2);
  await page.screenshot({
    path: info.outputPath("confirm-review.png"),
    scale: "css",
    animations: "disabled",
  });
  await click("Confirm & save");
  await expect(page.getByText("Review saved", { exact: true })).toBeVisible();
  expect(actions).toEqual(["link_year", "retain"]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("Booking retention survives reopening and keeps the original release", async ({
  page,
}) => {
  const { click, actions, writes } = await openWorkspace(page);
  await click("Challenge seasonality");
  await click("Ask agent");
  await expect(
    page.getByText("Compare adjacent quarters", { exact: false }).first(),
  ).toBeVisible();
  await click("Confirm review");
  const confirm = page.getByRole("dialog", {
    name: "Keep current assumptions?",
  });
  await expect(
    confirm.getByLabel("Reason for keeping the assumptions"),
  ).toHaveValue(/Compare adjacent quarters/);
  await confirm.getByLabel("Next check").fill("Reconcile full-year revenue");
  await click("Confirm & save");
  await expect(
    page.getByText("Unchanged assumptions recorded · v2"),
  ).toBeVisible();
  await click("← Back");
  const decision = page.getByRole("region", { name: "Investor decision" });
  await expect(decision).toContainText("Reconcile full-year revenue");
  await page.reload();
  await expect(decision).toContainText("Assumptions unchanged");
  await expect(decision).toContainText("Investor · r2 · v2");
  await expect(decision).toContainText("Compare adjacent quarters");
  await expect(decision).toContainText("Reconcile full-year revenue");
  await expect(page.getByText("INSUFFICIENT EVIDENCE")).toBeVisible();
  await expect(page.getByText(/Original research follow-up/)).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await click("Discuss assumptions");
  await expect(
    page.getByText("Unchanged assumptions recorded · v2"),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /Q3 ·/ })).toHaveAttribute(
    "href",
    "https://www.sec.gov/Archives/test",
  );
  expect(actions).toEqual(["ask", "retain"]);
  expect(writes).toEqual([]);
});

async function prepareWorkspaceProposal(page: Page) {
  const { overview, writes, actions, click, assessment, revision, listing } =
    await openWorkspace(page);
  const mobile = (page.viewportSize()?.width ?? 1200) < 1024;
  if (mobile) await click("Assumptions");
  await click("BASE · Sales growth · Y1");
  await click("Discuss selection (1)");
  await click("Challenge seasonality");
  await click("Adjust selected (1)");
  await expect(
    page.getByText("Compare adjacent quarters", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText(/\$100.*\$105/).first()).toBeVisible();
  if (mobile) await click("Assumptions");
  await click("Edit");
  await page.getByLabel("Draft percent").fill("9");
  await click("Save");
  await expect(page.getByText(/Draft v2/)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await click("BEAR");
  await expect(page.getByText(/BEAR · Sales growth · Y1 · 8%/)).toBeVisible();
  await click("BASE");
  await click("Cell history");
  await expect(page.getByText(/v1 · r2/)).toBeVisible();
  await click("Review 1 change");
  expect(actions).toEqual(["suggest", "edit"]);
  await click("Review draft");
  await click("Create proposal");
  await expect(
    page.getByRole("button", { name: "Open decision" }),
  ).toBeVisible();
  expect(actions).toEqual(["suggest", "edit", "propose"]);
  expect(writes).toEqual([]);
  return {
    assessment,
    revision,
    companyId: overview.companies[0].company.id,
    listing,
    click,
  };
}

for (const outcome of ["ACCEPTED", "REJECTED", "CONFLICT"] as const) {
  test(
    "collaborative model discussion limits edits and separates review · " +
      outcome,
    async ({ page }, testInfo) => {
      const { assessment, revision, companyId, listing, click } =
        await prepareWorkspaceProposal(page);
      const nextRevision = "10000000-0000-4000-8000-000000000034";
      const detail = {
        id: assessment,
        producer_id: "investor-workspace",
        proposal: {
          contract_type: "FinancialModelRevisionProposalV1",
          contract_version: "1.0.0",
          model_id: revision,
          company_id: companyId,
          valuation_listing_id: listing,
          model_currency: "USD",
          methodology_version: "ufcf-dcf-fade-v1",
          base_revision_id: revision,
          base_revision_number: 2,
          external_revision_id: [portfolioId, assessment, 3].join("/"),
          authored_at: iso,
          effective_at: iso,
          source_reference: "https://www.sec.gov/Archives/test",
          rationale: "Compare adjacent quarters",
          supporting_evidence: [
            {
              evidence_type: "RESEARCH_REVISION",
              relationship: "SUPPORTS",
              reference_id: assessment,
              note: "Q3 review",
            },
          ],
          method: {
            methodology: "UFCF_DCF_10Y_FADE",
            inputs: { base: contractBase, scenarios: contractScenarios },
          },
        },
        content_fingerprint: "a".repeat(64),
        issue: null,
        submitted_at: iso,
        status: "PENDING",
        reviewed_at: null,
        accepted_revision_id: null,
        reviewer_id: null,
        decision_note: null,
      };
      const preview = {
        proposal_id: assessment,
        status: "READY",
        reason: null,
        current_revision_id: revision,
        current_revision_number: 2,
        input_changes: [
          {
            field: "scenarios[1].years[0].revenue_growth",
            before: "0.08",
            after: "0.09",
          },
        ],
        current_inputs: {},
        proposed_inputs: {},
        current_outputs: { weighted_fv: "100" },
        proposed_outputs: { weighted_fv: "105" },
        preview_fingerprint: "b".repeat(64),
        previewed_at: iso,
      };
      let allocationReads = 0;
      let fresh = true;
      let decisionCount = 0;
      const note = "Calendar effect reviewed.";
      const finalProposal = {
        ...detail,
        status: outcome,
        reviewer_id: outcome === "CONFLICT" ? null : "investor",
        reviewed_at: outcome === "CONFLICT" ? null : iso,
        decision_note: outcome === "CONFLICT" ? null : note,
        accepted_revision_id: outcome === "ACCEPTED" ? nextRevision : null,
      };
      await page.route(
        "**/api/research/model-revision-proposals/**",
        (route) => {
          const req = route.request();
          if (req.url().endsWith("/allocation")) {
            expect(req.method()).toBe("GET");
            expect(outcome).toBe("ACCEPTED");
            expect(decisionCount).toBe(1);
            allocationReads++;

            return route.fulfill({
              json: {
                proposal_id: assessment,
                portfolio_id: portfolioId,
                accepted_revision_id: nextRevision,
                company_id: companyId,
                valuation_listing_id: listing,
                checked_at: iso,
                market_session: "2026-10-15",
                current_weight: fresh ? "0.04" : null,
                target_weight: "0.05",
                gap: fresh ? "0.01" : null,
                pace: fresh ? "NORMAL_BUILD" : null,
                reason: fresh
                  ? "Below the accepted target."
                  : "Waiting for verified closing prices and required FX.",
              },
            });
          }
          if (req.method() === "GET")
            return route.fulfill({
              json: decisionCount
                ? { ...finalProposal, reviewed_preview: preview }
                : detail,
            });
          if (req.url().endsWith("/preview"))
            return route.fulfill({ json: preview });
          const reject = outcome === "REJECTED";
          expect(req.url()).toContain(
            assessment + (reject ? "/reject" : "/accept"),
          );
          expect(req.postDataJSON()).toEqual({
            decision_note: note,
            ...(reject
              ? {}
              : { preview_fingerprint: preview.preview_fingerprint }),
          });
          decisionCount++;
          return route.fulfill({
            json: {
              status: outcome,
              proposal: finalProposal,
              accepted_revision_id: finalProposal.accepted_revision_id,
              preview:
                outcome === "CONFLICT"
                  ? {
                      ...preview,
                      status: "CONFLICT",
                      reason: "The accepted model advanced.",
                      current_revision_number: 3,
                      current_revision_id: nextRevision,
                      preview_fingerprint: null,
                    }
                  : null,
            },
          });
        },
      );
      await click("Open decision");
      await page.getByLabel("Review decision note").fill(note);
      const accept = page.getByRole("button", {
        name: "Accept revision",
        exact: true,
      });
      await expect(accept).toBeDisabled();
      await click("Preview changes");
      await expect(accept).toBeEnabled();
      await expect(
        page
          .getByRole("region", { name: "Decision comparison" })
          .getByText("BASE · Y1 · revenue growth")
          .filter({ visible: true }),
      ).toBeVisible();
      await click("Accept revision");
      await click("Refresh preview");
      await expect(
        page.getByRole("button", { name: "Confirm acceptance" }),
      ).toHaveCount(0);
      await click(
        outcome === "REJECTED" ? "Reject proposal" : "Accept revision",
      );
      expect(decisionCount).toBe(0);
      await click(
        outcome === "REJECTED" ? "Confirm rejection" : "Confirm acceptance",
      );
      if (outcome === "CONFLICT") {
        await expect(
          page
            .getByRole("alert")
            .filter({ hasText: "The accepted model advanced." }),
        ).toBeVisible();
        await expect(accept).toBeDisabled();
      } else {
        await expect(
          page.getByText(
            outcome === "ACCEPTED"
              ? /Acceptance recorded/
              : /Rejection recorded/,
          ),
        ).toBeVisible();
        await expect(accept).toHaveCount(0);
        await expect(page.getByText("Reviewer note: " + note)).toBeVisible();
      }
      expect(decisionCount).toBe(1);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath("decision.png"),
        fullPage: true,
      });
      const allocation = page.getByRole("region", { name: "Allocation check" });
      if (outcome === "ACCEPTED") {
        await expect(allocation).toContainText("Build at normal pace");
        await expect(allocation).toContainText("+1 pp");
        await expect(allocation.getByRole("link")).toHaveAttribute(
          "href",
          "/portfolio/overview?portfolio=" +
            portfolioId +
            "#decision-execution",
        );
        await allocation.screenshot({
          path: testInfo.outputPath("allocation.png"),
        });
        fresh = false;
        await click("Check again");
        await expect(allocation).toContainText(
          "Waiting for verified closing prices",
        );
        await expect(allocation).not.toContainText("Build at normal pace");
        await expect(allocation).not.toContainText("+1 pp");
        expect(decisionCount).toBe(1);
      } else {
        await expect(allocation).toHaveCount(0);
        expect(allocationReads).toBe(0);
      }
      await click("← Back to workspace");
      await expect(
        page.getByRole("button", { name: "Open decision" }),
      ).toBeVisible();
    },
  );
}

test("Research hub links to the shared workspace, history and scoped calendars", async ({
  page,
}, info) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const { click, overview, writes, assessment, revision, listing } =
    await openWorkspace(page);
  const rationale =
    "Is the increase in room nights sustainable? Check the timing of summer travel before raising the annual growth assumption.\n" +
    "Higher volumes could reflect earlier bookings instead of incremental demand. Compare cancellation rates and the mix of destinations across quarters. " +
    "Check the full year before revising the base case.";
  const companies = [
    ["Booking Holdings", "BKNG", "revenue_growth", "0.08", "03"],
    ["Microsoft", "MSFT", "capex_to_revenue", "0.21", "07"],
    ["Amazon", "AMZN", "ebit_margin", "0.112", "12"],
    ["Mastercard", "MA", "revenue_growth", "0.124", "17"],
    ["Alphabet", "GOOGL", "ebit_margin", "0.32", "24"],
  ];
  const items = companies.map(([company, ticker, driver, value], i) => ({
    driver,
    value,
    recorded_at: "2026-11-" + (18 - i * 2) + "T09:00:00Z",
    replacement: i === 0 ? "0.095" : null,
    draft: {},
    version: i === 0 ? 2 : i === 1 ? 1 : 0,
    updated_at: i < 2 ? iso : null,
    report: {
      company_id: overview.companies[0].company.id,
      listing_id: listing,
      company,
      listing: (i === 3 ? "NYSE:" : "NASDAQ:") + ticker,
      revision_number: 2,
      current_revision_id: revision,
      reviewed_revision_id: revision,
      model_id: revision,
      assessment_id:
        i === 0 ? assessment : assessment.slice(0, -1) + String(i + 4),
      release_check_available: true,
      title: "Q3 2026 earnings release",
      url: "https://example.org/results",
      outcome: "INSUFFICIENT_EVIDENCE",
      period: "Q3 2026",
      published_at: "2026-11-03",
      passage:
        "Room nights grew 11% year over year, with stronger demand across European destinations.",
      rationale,
      comparison: null,
      proposal_id: null,
      decision_note: null,
      reviewed_at: null,
      price_status: null,
      irr_before: null,
      irr_after: null,
      impact_bps: null,
      crosses_hurdle: false,
    },
  }));
  await page.route("**/api/research/portfolios/*/assumption-reviews", (r) =>
    r.fulfill({ json: { portfolio_id: portfolioId, items } }),
  );
  const step = {
    version: 1,
    recorded_at: iso,
    revision: 2,
    action: "ask",
    message: "Could seasonality explain the increase?",
    quote: null,
    note: {
      reasoning: "Compare consecutive quarters before revising annual growth.",
      counterargument: "Demand may be structural.",
      falsifier: "Check cancellation rates.",
      next_check: "Read the full-year release.",
    },
    previous: {},
    changes: {},
    proposal_id: null,
    decision: null,
    decision_note: null,
    decided_at: null,
  };
  await page.route("**/api/research/portfolios/*/assumption-history", (r) =>
    r.fulfill({
      json: {
        portfolio_id: portfolioId,
        threads: [
          {
            ...items[0].report,
            source: "Q3 results",
            driver: "revenue_growth",
            steps: [
              step,
              {
                ...step,
                version: 2,
                action: "edit",
                message: "",
                note: null,
                previous: { "BASE.revenue_growth.1": "0.085" },
                changes: { "BASE.revenue_growth.1": "0.09" },
              },
            ],
          },
        ],
      },
    }),
  );
  await page.route("**/api/research/**/earnings-calendar/*", (r) => {
    const month = r.request().url().split("/").at(-1)!;
    return r.fulfill({
      json: {
        month,
        portfolio_id: r.request().url().includes("/universe/")
          ? null
          : portfolioId,
        events: companies.map(([company, ticker, , , day], i) => ({
          company,
          company_id: items[i].report.company_id,
          ticker,
          listing_id: listing,
          day: month + "-" + day,
          period_end: "2026-09-30",
          title: i >= 3 ? "Expected results" : "Quarterly earnings release",
          form: i >= 3 ? "Results" : "10-Q",
          url: "https://example.org/results",
          expected: i >= 3,
          captured_at: i === 0 ? "2026-09-14T09:00:00Z" : null,
          assumptions: [
            { field: "revenue_growth", value: "0.085", unit: "ratio" },
            { field: "ebit_margin", value: "0.31", unit: "ratio" },
            { field: "capex_to_revenue", value: "0.024", unit: "ratio" },
          ],
          actuals:
            i >= 3
              ? []
              : [
                  {
                    metric: "REVENUE",
                    period: "Q3",
                    value: "8400000000",
                    unit: "USD",
                  },
                  {
                    metric: "OPERATING_INCOME",
                    period: "Q3",
                    value: "2800000000",
                    unit: "USD",
                  },
                ],
        })),
      },
    });
  });
  const mobile = info.project.name === "mobile";
  await page.goto("/portfolio/overview?portfolio=" + portfolioId);
  const counter = page.getByRole("link", { name: "Agent Proposals · 5" });
  await expect(counter).toBeVisible();
  const widget = page.getByRole("region", { name: "Agent proposals" });
  if (mobile) {
    await expect(widget).toHaveCount(0);
  } else {
    await expect(widget.getByRole("link", { name: /BKNG/ })).toHaveAttribute(
      "href",
      "/portfolio/research?view=queue&portfolio=" +
        portfolioId +
        "&assessment=" +
        assessment,
    );
  }
  await counter.click();
  await expect(
    page.getByRole("navigation", { name: "Research views" }).getByRole("link"),
  ).toHaveText([
    "Agent Proposals",
    "Candidate Pipeline",
    "Change Feed",
    "Publications",
  ]);
  const review = page.getByRole("link", { name: "Review Booking Holdings" });
  await expect(review).toBeVisible();
  await page.addStyleTag({ content: "nextjs-portal{display:none}" });
  await page.screenshot({
    path: info.outputPath("research.png"),
    animations: "disabled",
  });
  await click("Preview Booking Holdings");
  await expect(page.getByText("8% → 9.5%")).toBeVisible();
  if (mobile) await page.evaluate(() => window.scrollTo(0, 350));
  await page.screenshot({
    path: info.outputPath("preview.png"),
    scale: "css",

    animations: "disabled",
  });
  await click("Preview Booking Holdings");
  await expect(page.getByText("8% → 9.5%")).toHaveCount(0);
  if (info.project.name === "desktop") {
    await click("Sort by Added");
    await expect(
      page
        .getByRole("table", { name: "Open assumptions" })
        .getByRole("row")
        .nth(1),
    ).toContainText("Alphabet");
    await click("Sort by Added");
  }
  await page.getByLabel("Filter proposals").fill("BKNG");
  await expect(page.getByLabel("Preview Microsoft")).toHaveCount(0);
  await page.getByLabel("Filter proposals").fill("");
  await review.click();
  await expect(page.getByRole("button", { name: "Ask agent" })).toBeVisible();
  if (mobile) {
    const text = page.getByText(
      "Check the full year before revising the base case.",
    );
    await expect(text).toHaveText(rationale);
    expect(
      await text.evaluate((node) => {
        const transcript = node.parentElement!.parentElement!;
        return (
          transcript.scrollHeight <= transcript.clientHeight + 1 &&
          node.scrollWidth <= node.clientWidth
        );
      }),
    ).toBe(true);
  }
  await click(mobile ? "Thesis" : "Reasoning");
  await expect(page.getByText("Watch cancellation rates")).toBeVisible();
  await expect(
    page.getByText("Revisit if repeat bookings decline."),
  ).toBeVisible();
  await expect(page.getByText("Paid traffic increased.")).toBeVisible();
  await expect(page.getByText(/Terminal growth 2.5%/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Distribution report" }),
  ).toHaveAttribute("href", "https://example.org/distribution");
  const investmentCase = page.getByRole("region", {
    name: "Investment case",
    exact: true,
  });
  await investmentCase.getByRole("button", { name: "Edit & discuss" }).click();
  const paper = page.getByRole("dialog", {
    name: "Investment paper workspace",
  });
  await expect(paper.locator(".paper-prose")).toContainText(
    "Direct demand reduces distribution costs.",
  );
  await expect(
    paper
      .getByRole("navigation", { name: "Paper outline" })
      .getByRole("button", { name: "Growth driver", exact: true }),
  ).toBeVisible();
  if (mobile)
    await paper
      .getByRole("button", { name: "Discussion", exact: true })
      .click();
  await expect(paper.getByLabel("Message document agent")).toBeVisible();
  await expect(
    paper.getByRole("button", { name: "Compare models" }),
  ).toBeVisible();
  await paper.getByRole("button", { name: "Close draft" }).click();
  await expect(
    investmentCase.getByRole("button", { name: "Edit & discuss" }),
  ).toBeFocused();
  await click("Discuss ↗");
  await expect(page.getByLabel("Question")).toHaveValue(
    /Distribution economics/,
  );
  await page.getByLabel("Question").fill("");
  await click(mobile ? "Assumptions" : "Reasoning");
  await click("EBIT margin");
  await expect(page.getByText(/BASE · EBIT margin · Y1 · 31%/)).toBeVisible();
  await click("BASE · Sales growth · Y1");
  await click("Discuss selection (1)");
  await page
    .getByLabel("Question")
    .fill("What if volume holds? Raise growth for the first year.");
  await click("Adjust selected (1)");
  await expect(page.getByText(/Draft v1/)).toBeVisible();
  if (mobile) {
    await page.screenshot({
      path: info.outputPath("chat.png"),
      scale: "css",
      animations: "disabled",
    });
    await click("Assumptions");
  }
  await expect(page.getByLabel("2024 · Reported 10.4%")).toBeVisible();
  await expect(page.getByLabel("Y1 · Accepted 8% · Draft 9.5%")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const viewport = page.viewportSize()!;
  if (mobile) {
    await expect(
      page.getByRole("button", { name: "BASE · Sales growth · Y5" }),
    ).toBeInViewport({ ratio: 0.98 });
    // Capture the complete narrow layout without the fixed dock covering rows.
    await page.setViewportSize({ ...viewport, height: 1100 });
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.screenshot({
    path: info.outputPath("workspace.png"),
    scale: "css",
    animations: "disabled",
  });
  if (mobile) await page.setViewportSize(viewport);
  else {
    await click("Reasoning");
    await page.screenshot({
      path: info.outputPath("reasoning.png"),
      animations: "disabled",
    });
    await click("Reasoning");
  }
  await click("Undo");
  await expect(page.getByText(/Draft v2/)).toBeVisible();
  await click("Redo");
  await expect(page.getByText(/Draft v3/)).toBeVisible();
  if (mobile) await click("Discussion");
  else {
    const bar = page.getByRole("separator", { name: "Discussion width" });
    await bar.press("ArrowRight");
    await expect(bar).toHaveAttribute("aria-valuenow", "37");
    const box = (await bar.boundingBox())!;
    await page.mouse.move(box.x + 8, box.y + 24);
    await page.mouse.down();
    await page.mouse.move(box.x + 75, box.y + 24, { steps: 5 });
    await page.mouse.up();
    await expect(bar).not.toHaveAttribute("aria-valuenow", "37");
  }
  await page.getByLabel("Question").fill("Show bull margins");
  await click("Ask agent");
  await expect(page.getByText(/Draft v4/)).toBeVisible();
  if (mobile) await click("Assumptions");
  await expect(page.getByText(/BULL · EBIT margin · Y1 · 31%/)).toBeVisible();
  await click("← Back");
  await page.getByRole("link", { name: "Change Feed" }).click();
  await expect(
    page.getByText("Could seasonality explain the increase?"),
  ).toBeVisible();
  await expect(page.getByText(/8.5% → 9%/)).toBeVisible();
  await page.screenshot({
    path: info.outputPath("history.png"),
    animations: "disabled",
  });
  await page.getByRole("link", { name: "Earnings calendar" }).click();
  await expect(page.getByText(/Holdings · 5 events/)).toBeVisible();
  await page.getByRole("button", { name: /Mastercard Results/ }).click();
  const panel = page.getByRole("complementary", { name: "Filing details" });
  await expect(panel).not.toContainText("Reported");
  await page.goto("/universe?view=calendar");
  const entry = page.getByRole("button", { name: /Booking Holdings 10-Q/ });
  if (info.project.name === "mobile") await entry.tap();
  else await entry.hover();
  await expect(panel).toContainText("Pre-release");
  await expect(panel).toContainText("8.4B USD");
  await page.getByRole("button", { name: /Microsoft 10-Q/ }).focus();
  await expect(panel).toContainText("No pre-release snapshot");
  await entry.focus();
  await page.addStyleTag({ content: "nextjs-portal{display:none}" });
  await page.screenshot({
    path: info.outputPath("calendar.png"),
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(panel).toBeVisible();
  expect(writes).toEqual([]);
});
