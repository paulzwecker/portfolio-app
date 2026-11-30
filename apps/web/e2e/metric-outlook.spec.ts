import { expect, test, type Page } from "@playwright/test";

async function setupFinancials(page: Page) {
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
    {
      ...common,
      id: "third",
      metric: "operating_margin",
      kind: "MANAGEMENT_GUIDANCE",
      unit: "%",
      value: "10",
      basis: "Group guidance",
      publisher: "Issuer",
    },
  ];
  let failQuarterly = false;
  await page.route("**/api/research/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith(`/companies/${companyId}`))
      return route.fulfill({ json: detail });
    if (url.pathname.endsWith("/model-input-evidence"))
      return route.fulfill({ json: rows });
    if (
      url.pathname.endsWith("/financial-statements") &&
      url.searchParams.get("period_type") === "QUARTERLY" &&
      failQuarterly
    )
      return route.fulfill({ status: 503, json: {} });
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
  return {
    companyId,
    rows,
    common,
    failQuarterly: (failed: boolean) => {
      failQuarterly = failed;
    },
  };
}

test("Financials compares reported figures with cited consensus for the same fiscal period", async ({
  page,
}, info) => {
  const { companyId, failQuarterly } = await setupFinancials(page);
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
  await expect(
    page.getByText(
      "Only historical pre-results consensus is plotted for Net revenue. No forward analyst estimate is shown.",
    ),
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

  const selector = page.getByRole("combobox", { name: "Metric history" });
  const gap = page.getByText(
    "Operating margin has no analyst estimate on file for these periods.",
  );
  await selector.selectOption("operating_margin");
  await expect(gap).toBeVisible();
  await expect(
    page
      .getByRole("figure", { name: "Operating margin · Quarterly" })
      .getByText("10 %", { exact: true }),
  ).toBeVisible();
  await selector.selectOption("net_revenue");
  await expect(gap).toHaveCount(0);

  failQuarterly(true);
  await page.reload();
  await selector.selectOption("operating_margin");
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "Could not verify quarterly statements" });
  await expect(alert).toBeVisible();
  await expect(gap).toHaveCount(0);
  failQuarterly(false);
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(gap).toBeVisible();
});

test("Financials keeps the linked model revision across metric selection and browser history", async ({
  page,
}) => {
  const { companyId, rows, common } = await setupFinancials(page);
  const alternate = "c0000000-0000-4000-8000-000000000022";
  rows.push({
    ...rows[0],
    id: "alternate",
    revision_id: alternate,
    value: "900",
    publisher: "Alternate model source",
  });
  const direct = `/company/${companyId}?view=financials&metric=operating_margin&evidenceRevision=${common.revision_id}#consensus-estimates`;
  await page.goto(direct);
  const selector = page.getByRole("combobox", { name: "Metric history" });
  await expect(selector).toHaveValue("operating_margin");
  await expect(
    page.getByRole("figure", { name: "Operating margin · Quarterly" }),
  ).toBeVisible();
  await selector.selectOption("net_revenue");
  await expect(page).toHaveURL(/metric=net_revenue.*evidenceRevision=/);
  await expect(
    page.getByRole("img", { name: "Reported actual · 84 EUR million" }),
  ).toBeVisible();
  await expect(page.getByText("900 EUR million", { exact: true })).toHaveCount(
    0,
  );
  await page.goBack();
  await expect(selector).toHaveValue("operating_margin");
  await page.goForward();
  await expect(selector).toHaveValue("net_revenue");
  await page.getByRole("button", { name: "Show company-wide history" }).click();
  await expect(page).not.toHaveURL(/evidenceRevision=/);
  await expect(
    page.getByRole("figure", { name: "Net revenue · Quarterly" }),
  ).toHaveCount(2);
  await page.goBack();
  await expect(
    page.getByRole("figure", { name: "Net revenue · Quarterly" }),
  ).toHaveCount(1);
  await page.goto(direct.replace(common.revision_id, alternate));
  await expect(
    page.getByText(
      "No current evidence matches this metric and model revision.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("figure", { name: "Net revenue · Quarterly" }),
  ).toHaveCount(0);
  await selector.selectOption("net_revenue");
  await expect(
    page
      .getByRole("figure", { name: "Net revenue · Quarterly" })
      .getByText("900 EUR million", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("84 EUR million", { exact: true })).toHaveCount(
    0,
  );
});
