import { expect, test } from "@playwright/test";

test("Financials compares reported figures with cited consensus for the same fiscal period", async ({
  page,
}, info) => {
  const companyId = "c0000000-0000-4000-8000-000000000000";
  const detail = {
    company: {
      id: companyId,
      name: "Example Payments",
      reporting_currency: "EUR",
      created_at: "2025-01-01T00:00:00Z",
      is_demo: true,
      lifecycle: null,
      lifecycle_event_id: null,
    },
    securities: [],
    listings: [],
    lifecycle_history: [],
    portfolio: null,
    portfolio_context: null,
    holding_snapshot: null,
    positions: [],
    target_weight: null,
    target_revision_id: null,
  };
  const common = {
    revision_id: "c0000000-0000-4000-8000-000000000001",
    metric: "net_revenue",
    unit: "EUR million",
    fiscal_period: "Q3 2025",
    period_end: "2025-09-30",
    as_of: "2025-10-30",
    source_url: "https://example.org/results",
    locator: "Quarterly results table",
  };
  const rows = [
    {
      ...common,
      id: "first",
      kind: "REPORTED_ACTUAL",
      value: "84",
      basis: "Group reported currency",
      publisher: "Issuer",
    },
    {
      ...common,
      id: "second",
      kind: "ANALYST_CONSENSUS",
      value: "80",
      basis:
        "Historical pre-results comparator cited at publication; original collection cutoff unknown",
      publisher: "Results publication",
    },
  ];
  await page.route("**/api/research/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith(`/companies/${companyId}`))
      return route.fulfill({ json: detail });
    if (url.pathname.endsWith("/model-input-evidence"))
      return route.fulfill({ json: rows });
    if (url.pathname.endsWith("/financial-statements"))
      return route.fulfill({
        json: {
          company_id: companyId,
          period_type: url.searchParams.get("period_type"),
          as_of: null,
          known_at: null,
          latest_observed_at: null,
          periods: [],
          rows: [],
          reported_periods: [],
          consensus: {
            company_id: companyId,
            continuity_status: "NO_MAPPING",
            selected_provider_id: null,
            as_of: null,
            known_at: null,
            providers: [],
          },
          research: {
            company_id: companyId,
            as_of: null,
            known_at: null,
            streams: [],
          },
          limitations: [],
        },
      });
    return route.fulfill({ json: [] });
  });
  await page.goto(`/company/${companyId}?view=financials`);
  const nav = page.getByRole("navigation", { name: "Financial information" });
  await expect(
    nav.getByRole("button", { name: "Estimates & actuals" }),
  ).toHaveAttribute("aria-pressed", "true");
  const comparison = page.getByRole("figure", {
    name: "Net revenue · Quarterly",
  });
  await expect(
    comparison.getByRole("img", { name: "Reported actual · 84 EUR million" }),
  ).toBeVisible();
  await expect(
    comparison.getByRole("img", { name: "Analyst consensus · 80 EUR million" }),
  ).toBeVisible();
  await expect(comparison.getByText("Q3 2025", { exact: false })).toBeVisible();
  await expect(
    page
      .getByText(/original collection cutoff unknown/)
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    comparison.getByText(/Results publication · Cited/),
  ).toBeVisible();
  await expect(
    page.getByRole("tabpanel", { name: "Financials" }).getByRole("alert"),
  ).toHaveCount(0);
  await comparison.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("reported-and-consensus.png"),
    animations: "disabled",
  });
  await page.getByText("Figures and sources (2)", { exact: true }).click();
  await expect(page.getByRole("link", { name: "Open source" })).toHaveCount(2);
  await expect(
    page.getByRole("link", { name: "Open source" }).first(),
  ).toHaveAttribute("href", "https://example.org/results");
});
