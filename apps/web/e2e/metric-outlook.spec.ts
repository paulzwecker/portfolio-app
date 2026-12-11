import { expect, test, type Page, type Locator } from "@playwright/test";
import { contractModel, contractScenarioIds } from "./fixtures/accepted-model";

async function setupFinancials(
  page: Page,
  issuer: "asml" | "adyen" | "example" = "example",
) {
  const companyId = "c0000000-0000-4000-8000-000000000000";
  const ticker = issuer === "asml" ? "ASML" : "ADYEN";
  const detail = {
    company: {
      id: companyId,
      name:
        issuer === "asml"
          ? "ASML Holding"
          : issuer === "adyen"
            ? "Adyen"
            : "Example Payments",
      reporting_currency: "EUR",
      created_at: "2025-01-01T00:00:00Z",
      is_demo: true,
      lifecycle: null,
      lifecycle_event_id: null,
    },
    securities: [],
    listings:
      issuer !== "example"
        ? [
            {
              id: "c0000000-0000-4000-8000-000000000003",
              security_id: "c0000000-0000-4000-8000-000000000002",
              ticker,
              venue: "AMS",
              currency: "EUR",
              is_demo: true,
            },
          ]
        : [],
    lifecycle_history: [],
    portfolio: null,
    portfolio_context: null,
    holding_snapshot: null,
    positions: [],
    target_weight: null,
    target_revision_id: null,
  };
  const common = {
    revision_id:
      issuer === "asml"
        ? contractModel.current_revision_id
        : "c0000000-0000-4000-8000-000000000001",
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
      issuer === "asml" &&
      url.pathname.endsWith(`/companies/${companyId}/financial-models`)
    )
      return route.fulfill({
        json: [
          {
            ...contractModel,
            company_id: companyId,
            model_currency: "EUR",
            source_model_key: "P-ASML",
            valuation_listing: detail.listings[0],
            current_revision: {
              ...contractModel.current_revision,
              outputs: {
                ...contractModel.current_revision.outputs,
                model_currency: "EUR",
              },
              projections: contractModel.current_revision.projections.map(
                (point) => ({
                  ...point,
                  revenue:
                    point.revenue === null
                      ? null
                      : String(
                          32 +
                            3 * contractScenarioIds.indexOf(point.scenario_id) +
                            point.forecast_year,
                        ),
                }),
              ),
            },
          },
        ],
      });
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
  const { companyId, failQuarterly, rows, common } =
    await setupFinancials(page);
  rows.push({
    ...common,
    id: "provider-revenue-usd",
    metric: "provider_revenue",
    kind: "ANALYST_CONSENSUS",
    value: "4200",
    unit: "USD million",
    fiscal_period: "FY2026",
    period_end: "2026-12-31",
    basis: "Provider-defined consolidated revenue",
    publisher: "Provider A",
  });
  await page.goto(
    `/company/${companyId}?view=financials&metric=net_revenue&metricPeriod=quarterly`,
  );
  const financials = page.getByRole("tabpanel", { name: "Financials" });
  const comparison = financials.getByRole("region", {
    name: "Fiscal-period comparisons",
  });
  await expect(
    comparison.getByRole("button", { name: /^Q3 2025, Reported .*84/ }),
  ).toBeVisible();
  await expect(
    comparison.getByRole("button", { name: /^Q3 2025, Consensus .*80/ }),
  ).toBeVisible();
  await expect(financials.getByRole("alert")).toHaveCount(0);
  await comparison.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("reported-and-consensus.png"),
    animations: "disabled",
  });
  await comparison.getByRole("button", { name: "Inspect sources" }).click();
  const sources = page.getByRole("dialog", { name: /Q3 2025 sources/ });
  await expect(
    sources.getByText(/original collection cutoff unknown/),
  ).toBeVisible();
  await expect(
    sources.getByRole("link", { name: "Source from Results publication" }),
  ).toHaveAttribute("href", "https://example.org/results");
  await sources.getByRole("button", { name: "Close details" }).click();

  const selector = financials.getByRole("combobox", {
    name: "Metric",
    exact: true,
  });
  await selector.selectOption({ label: "Operating margin" });
  await expect(
    comparison.getByRole("rowheader", { name: "Consensus" }),
  ).toHaveCount(0);
  await expect(
    comparison.getByRole("button", { name: /^Q3 2025, Guidance .*10/ }),
  ).toBeVisible();

  failQuarterly(true);
  await page.reload();
  const alert = financials.getByRole("alert");
  await expect(alert).toBeVisible();
  failQuarterly(false);
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(alert).toHaveCount(0);
  await expect(
    comparison.getByRole("rowheader", { name: "Consensus" }),
  ).toHaveCount(0);
  await selector.selectOption({ label: "Provider revenue" });
  await expect(
    comparison.getByRole("columnheader", { name: "USD bn", exact: true }),
  ).toBeVisible();
  await expect(
    comparison.getByRole("button", { name: /^FY2026, Consensus .*4.2 USD bn/ }),
  ).toBeVisible();
});

async function setupAnnualAsmlSales(page: Page) {
  const { companyId, rows, common } = await setupFinancials(page, "asml");
  const reported = {
    ...common,
    metric: "revenue",
    publisher: "ASML",
    basis: "Consolidated net sales, US GAAP",
    as_of: "2026-02-01",
    id: "fy25-net-sales",
    kind: "REPORTED_ACTUAL",
    fiscal_period: "FY2025",
    period_end: "2025-12-31",
    value: "32700",
  };
  const future = {
    ...reported,
    fiscal_period: "FY2026",
    period_end: "2026-12-31",
  };
  rows.push(
    {
      ...reported,
      id: "fy24-net-sales",
      fiscal_period: "FY2024",
      period_end: "2024-12-31",
      as_of: "2025-02-01",
      value: "28000",
    },
    reported,
    {
      ...reported,
      id: "q4-net-sales",
      fiscal_period: "Q4 2025",
      value: "9800",
    },
    {
      ...future,
      kind: "ANALYST_CONSENSUS",
      publisher: "Provider A",
      basis: "Consolidated sales consensus",
      id: "fy26-consensus",
      value: "37000",
    },
    {
      ...future,
      kind: "MANAGEMENT_GUIDANCE",
      basis: "Consolidated sales guidance",
      id: "fy26-guidance",
      value: "38000",
    },
  );
  return companyId;
}

test("ASML Overview links the selected sales period to Financials", async ({
  page,
}) => {
  const companyId = await setupAnnualAsmlSales(page);
  await page.goto(`/company/${companyId}?from=portfolio`);
  const overview = page.getByRole("tabpanel", { name: "Overview" });
  const chart = overview.getByRole("figure", { name: "Net sales outlook" });
  const legend = chart.getByRole("list", { name: "Chart legend" });
  const link = overview.getByRole("link", { name: "Explore Financials" });
  await expect(chart).toBeVisible();
  await expect(legend).toContainText("Reported");
  await expect(legend).toContainText("Management guidance");
  await expect(legend).toContainText("Analyst consensus");
  await expect(legend).toContainText("Model · Bear");
  await expect(legend).toContainText("Model · Base");
  await expect(legend).toContainText("Model · Bull");
  await expect(overview.getByText(/Model Year 1 assumed FY2026/)).toBeVisible();
  await expect(overview.getByRole("table")).toHaveCount(0);
  const cursor = chart.getByRole("slider");
  await expect(cursor).toHaveAttribute("aria-valuetext", /^FY2025/);
  await cursor.press("ArrowRight");
  await expect(cursor).toHaveAttribute(
    "aria-valuetext",
    /FY2026.*Model · Bear.*Model · Base.*Model · Bull/,
  );
  const selected = chart.getByRole("group", {
    name: "Selected fiscal period values",
  });
  await expect(selected).toBeVisible();
  await expect(selected).toContainText("Model · Bull");
  await expect(link).toHaveAttribute("href", /metricDate=2026-12-31/);
  await link.click();
  await expect(page).toHaveURL(/view=financials/);
  const params = new URL(page.url()).searchParams;
  expect(Object.fromEntries(params)).toMatchObject({
    view: "financials",
    metric: "revenue",
    metricPeriod: "annual",
    metricDate: "2026-12-31",
    listing: "c0000000-0000-4000-8000-000000000003",
    from: "portfolio",
  });
  const financials = page.getByRole("tabpanel", { name: "Financials" });
  await expect(
    financials.getByRole("figure", { name: "Net sales" }).getByRole("slider"),
  ).toHaveAttribute("aria-valuetext", /^FY2026/);
});

test("ASML shows the three accepted scenarios with annual sales evidence", async ({
  page,
}, info) => {
  const companyId = await setupAnnualAsmlSales(page);
  await page.goto(`/company/${companyId}?view=financials`);
  const financials = page.getByRole("tabpanel", { name: "Financials" });
  const comparison = financials.getByRole("region", {
    name: "Fiscal-period comparisons",
  });
  const chart = comparison.getByRole("figure", { name: "Net sales" });
  const legend = chart.getByRole("list", { name: "Chart legend" });
  const anchor = financials.getByRole("combobox", {
    name: "Model Year 1",
    exact: true,
  });
  await expect(anchor).toHaveValue("2026");
  await expect(anchor.locator("option:checked")).toHaveText("FY2026");
  await expect(legend.getByText("Reported", { exact: true })).toBeVisible();
  await expect(legend.getByText("Management guidance")).toBeVisible();
  await expect(legend.getByText("Analyst consensus")).toBeVisible();
  await expect(
    financials.getByRole("button", { name: "Model years", exact: true }),
  ).toHaveCount(0);
  await expect(
    financials.getByRole("button", { name: "Compare accepted model" }),
  ).toHaveCount(0);

  const modelRow = comparison.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: "Model", exact: true }),
  });
  for (const [scenario, value] of [
    ["Bear", 33],
    ["Base", 36],
    ["Bull", 39],
  ] as const) {
    await expect(legend.getByText(`Model · ${scenario}`)).toBeVisible();
    await expect(
      modelRow.getByRole("button", {
        name: new RegExp(`FY2026, Model · ${scenario} ${value} EUR bn`),
      }),
    ).toBeVisible();
  }
  await financials
    .getByRole("region", { name: "Financial performance" })
    .screenshot({
      path: info.outputPath("asml-financials.png"),
      animations: "disabled",
    });
  const cursor = chart.getByRole("slider");
  await cursor.press("ArrowRight");
  await expect(cursor).toHaveAttribute(
    "aria-valuetext",
    /FY2026.*Model · Bear.*Model · Base.*Model · Bull/,
  );
  await modelRow
    .getByRole("button", { name: /FY2026, Model · Bull 39 EUR bn/ })
    .click();
  const dialog = page.getByRole("dialog", { name: /FY2026 sources/ });
  await expect(
    dialog.getByText(/Revision 1 · BULL · model year 1/),
  ).toBeVisible();
  const href = await dialog
    .getByRole("row", { name: /Revision 1 · BULL · model year 1/ })
    .getByRole("link", { name: "Test this assumption" })
    .getAttribute("href");
  expect(
    Object.fromEntries(new URL(href ?? "", page.url()).searchParams),
  ).toMatchObject({
    listing: "c0000000-0000-4000-8000-000000000003",
    model: contractModel.id,
    assumptionRevision: contractModel.current_revision_id,
    assumptionScenario: "BULL",
    assumptionYear: "1",
    assumptionField: "revenue_growth",
  });
  await dialog.getByRole("button", { name: "Close details" }).click();

  await financials
    .getByRole("combobox", { name: "Periods", exact: true })
    .selectOption("quarterly");
  await expect(chart).toBeVisible();
  await expect(
    comparison.getByRole("columnheader", { name: "Q4 2025" }),
  ).toBeVisible();
  await expect(modelRow).toHaveCount(0);
  await expect(anchor).toHaveCount(0);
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
  const direct = `/company/${companyId}?view=financials&metric=operating_margin&metricPeriod=quarterly&evidenceRevision=${common.revision_id}#consensus-estimates`;
  await page.goto(direct);
  const financials = page.getByRole("tabpanel", { name: "Financials" });
  const selector = financials.getByRole("combobox", {
    name: "Metric",
    exact: true,
  });
  await expect(selector.locator("option:checked")).toHaveText(
    "Operating margin",
  );
  await expect(
    financials.getByRole("figure", { name: "Operating margin" }),
  ).toBeVisible();
  await selector.selectOption({ label: "Net revenue" });
  await expect(page).toHaveURL(/metric=net_revenue.*evidenceRevision=/);
  const openSources = financials.getByRole("button", {
    name: "Inspect sources",
  });
  const sources = page.getByRole("dialog", { name: /Q3 2025 sources/ });
  await openSources.click();
  await expect(
    sources.getByRole("cell", { name: "84 EUR million", exact: true }),
  ).toBeVisible();
  await expect(
    sources.getByRole("cell", { name: "900 EUR million", exact: true }),
  ).toHaveCount(0);
  await sources.getByRole("button", { name: "Close details" }).click();
  await page.goBack();
  await expect(selector.locator("option:checked")).toHaveText(
    "Operating margin",
  );
  await page.goForward();
  await expect(selector).toHaveValue("net_revenue");
  await page.getByRole("button", { name: "Show company-wide history" }).click();
  await expect(page).not.toHaveURL(/evidenceRevision=/);
  await openSources.click();
  await expect(
    sources.getByRole("cell", { name: "900 EUR million", exact: true }),
  ).toBeVisible();
  await sources.getByRole("button", { name: "Close details" }).click();
  await page.goBack();
  await openSources.click();
  await expect(
    sources.getByRole("cell", { name: "900 EUR million", exact: true }),
  ).toHaveCount(0);
  await sources.getByRole("button", { name: "Close details" }).click();
  await page.goto(direct.replace(common.revision_id, alternate));
  await expect(page.getByText("Requested metric unavailable")).toBeVisible();
  await expect(
    financials.getByRole("figure", { name: "Net revenue" }),
  ).toHaveCount(0);
  await selector.selectOption("net_revenue");
  await openSources.click();
  await expect(
    sources.getByRole("cell", { name: "900 EUR million", exact: true }),
  ).toBeVisible();
  await expect(
    sources.getByRole("cell", { name: "84 EUR million", exact: true }),
  ).toHaveCount(0);
});

test("Financials keeps older outlooks and each provider visible by target period", async ({
  page,
}) => {
  const { companyId, rows, common } = await setupFinancials(page);
  const annual = {
    ...common,
    metric: "revenue",
    fiscal_period: "FY2026",
    period_end: "2026-12-31",
    unit: "EUR billion",
  };
  rows.push(
    {
      ...annual,
      id: "january-low",
      kind: "MANAGEMENT_GUIDANCE",
      as_of: "2026-01-28",
      value: "34",
      publisher: "ASML",
      basis: "Consolidated total net sales guidance, low end",
    },
    {
      ...annual,
      id: "october-low",
      kind: "MANAGEMENT_GUIDANCE",
      as_of: "2026-10-14",
      value: "44",
      publisher: "ASML",
      basis: "Consolidated total net sales guidance, low end",
    },
    ...["Provider A", "Provider B"].map((publisher) => ({
      ...annual,
      id: publisher,
      kind: "ANALYST_CONSENSUS",
      as_of: "2026-12-01",
      value: "44.1",
      publisher,
      basis: "Consolidated sales consensus",
    })),
    {
      ...annual,
      id: "next-year",
      fiscal_period: "FY2027",
      period_end: "2027-12-31",
      kind: "ANALYST_CONSENSUS",
      as_of: "2026-12-01",
      value: "57.3",
      publisher: "Provider A",
      basis: "Consolidated sales consensus",
    },
  );
  await page.goto(
    `/company/${companyId}?view=financials&metric=revenue&metricPeriod=annual#consensus-estimates`,
  );
  const comparisons = page.getByRole("region", {
    name: "Fiscal-period comparisons",
  });
  await comparisons
    .getByRole("button", { name: "FY2026", exact: true })
    .click();
  const revisions = page.getByRole("dialog", { name: /FY2026 sources/ });
  for (const value of ["34 EUR billion", "44 EUR billion"]) {
    await expect(
      revisions.getByRole("cell", { name: value, exact: true }),
    ).toBeVisible();
  }
  for (const publisher of ["Provider A", "Provider B"]) {
    await expect(
      revisions.getByRole("link", { name: `Source from ${publisher}` }),
    ).toBeVisible();
  }
  await revisions.getByRole("button", { name: "Close details" }).click();
  await comparisons
    .getByRole("button", { name: "FY2027", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: /FY2027 sources/ })
      .getByRole("cell", { name: "57.3 EUR billion", exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("dialog", { name: /FY2027 sources/ })
      .getByRole("cell", { name: "34 EUR billion", exact: true }),
  ).toHaveCount(0);
});

test("Adyen uses the shared Financials and Business mix with its own metrics", async ({
  page,
}, info) => {
  const { companyId, rows, common } = await setupFinancials(page, "adyen");
  const halfYear = {
    ...common,
    fiscal_period: "H1 2026",
    period_end: "2026-06-30",
    as_of: "2026-08-13",
    kind: "REPORTED_ACTUAL",
    unit: "EUR thousand",
    publisher: "Adyen",
    source_url: "https://example.org/adyen/h1-2026",
    locator: "Half-year financial highlights",
  };
  const geographicBasis =
    "Adyen non-IFRS net revenue, merchant-requested billing location; denominator is total consolidated net revenue";
  const pillarBasis =
    "Adyen non-IFRS net revenue by commercial pillar; denominator is total consolidated net revenue";
  rows.splice(
    0,
    rows.length,
    {
      ...halfYear,
      id: "net-revenue",
      metric: "net_revenue",
      value: "1302922",
      basis: "Adyen non-IFRS net revenue, consolidated; includes net interest",
    },
    {
      ...halfYear,
      id: "net-revenue-prior",
      metric: "net_revenue",
      value: "1093498",
      fiscal_period: "H1 2025",
      period_end: "2025-06-30",
      basis: "Adyen non-IFRS net revenue, consolidated; includes net interest",
    },
    {
      ...halfYear,
      id: "operating-income",
      metric: "operating_income",
      value: "564342",
      basis: "Consolidated EU-IFRS operating income",
    },
    {
      ...halfYear,
      id: "processed-volume",
      metric: "processed_volume",
      value: "803.9",
      unit: "EUR billion",
      basis: "Total processed payments volume",
    },
    {
      ...halfYear,
      id: "take-rate",
      metric: "take_rate",
      value: "16.2",
      unit: "basis points",
      basis: "Adyen reported take rate on total processed payment volume",
    },
    {
      ...halfYear,
      id: "provider-revenue",
      metric: "provider_revenue",
      fiscal_period: "FY2027",
      period_end: "2027-12-31",
      as_of: "2026-11-23",
      kind: "ANALYST_CONSENSUS",
      publisher: "Analyst provider",
      value: "3.51",
      unit: "EUR billion",
      basis: "Provider-defined consolidated revenue",
      source_url: "https://example.org/adyen/consensus",
      locator: "Annual analyst consensus table",
    },
    ...[
      ["geography_total", "1302922", geographicBasis],
      ["emea", "722528", geographicBasis],
      ["north_america", "358127", geographicBasis],
      ["apac", "136943", geographicBasis],
      ["latam", "85324", geographicBasis],
      ["digital", "719677", pillarBasis],
      ["unified_commerce", "417704", pillarBasis],
      ["platforms", "165541", pillarBasis],
    ].map(([component, value, basis]) => ({
      ...halfYear,
      id: component,
      metric: `adyen.${component}_net_revenue`,
      value,
      basis,
      locator: "Note 1.2, net revenue disclosures",
    })),
  );
  await page.goto(`/company/${companyId}?view=financials&metric=net_revenue`);
  const financials = page.getByRole("tabpanel", { name: "Financials" });
  const comparison = financials.getByRole("region", {
    name: "Fiscal-period comparisons",
  });
  const metric = financials.getByRole("combobox", {
    name: "Metric",
    exact: true,
  });
  const periods = financials.getByRole("combobox", {
    name: "Periods",
    exact: true,
  });
  await expect(
    financials.getByRole("region", { name: "Financial performance" }),
  ).toBeVisible();
  await expect(metric.locator("option:checked")).toHaveText("Net revenue");
  await expect(periods.locator("option:checked")).toHaveText("Half-year");
  await expect(
    comparison.getByRole("columnheader", { name: "H1 2026" }),
  ).toBeVisible();
  await expect(
    comparison.getByRole("columnheader", { name: "H1 2025" }),
  ).toBeVisible();
  await expect(
    comparison.getByRole("rowheader", { name: "Reported" }),
  ).toBeVisible();
  await expect(
    comparison.getByRole("rowheader", { name: "Consensus" }),
  ).toHaveCount(0);
  await financials
    .getByRole("region", { name: "Financial performance" })
    .screenshot({
      path: info.outputPath("adyen-financials.png"),
      animations: "disabled",
    });
  await comparison.getByRole("button", { name: "Inspect sources" }).click();
  const source = page.getByRole("dialog", { name: /H1 2026 sources/ });
  await expect(source.getByText(/non-IFRS net revenue/)).toBeVisible();
  await expect(
    source.getByRole("link", { name: "Source from Adyen" }),
  ).toHaveAttribute("href", halfYear.source_url);
  await source.getByRole("button", { name: "Close details" }).click();

  await metric.selectOption({ label: "Provider revenue" });
  await expect(periods.locator("option:checked")).toHaveText("Annual");
  await expect(
    comparison.getByRole("columnheader", { name: "FY2027" }),
  ).toBeVisible();
  await expect(
    comparison.getByRole("rowheader", { name: "Consensus" }),
  ).toBeVisible();
  await expect(
    comparison.getByRole("rowheader", { name: "Reported" }),
  ).toHaveCount(0);

  await metric.selectOption({ label: "Operating income" });
  await expect(periods.locator("option:checked")).toHaveText("Half-year");
  await expect(
    comparison.getByRole("button", { name: /^H1 2026, Reported/ }),
  ).toBeVisible();
  await financials
    .getByRole("button", { name: "Operating KPIs", exact: true })
    .click();
  for (const label of ["Processed volume", "Take rate"]) {
    await metric.selectOption({ label });
    await expect(
      comparison.getByRole("figure", { name: label, exact: true }),
    ).toBeVisible();
  }
  await expect(
    metric.getByRole("option", { name: /Lithography|Installed base/i }),
  ).toHaveCount(0);
  await financials.getByRole("link", { name: "Business mix" }).click();
  const mix = page.getByRole("tabpanel", { name: "Business mix" });
  const breakdown = mix.getByRole("combobox", { name: "Breakdown" });
  await breakdown.selectOption("revenue");
  const geography = mix.getByRole("table", {
    name: /Revenue geography composition and values/,
  });
  await expect(
    geography.getByRole("row", { name: /North America/ }),
  ).toBeVisible();
  await expect(
    geography.getByRole("row", { name: /Taiwan|Mainland China/ }),
  ).toHaveCount(0);
  await breakdown.selectOption("commercialPillars");
  const pillars = mix.getByRole("table", {
    name: /Commercial pillars composition and values/,
  });
  await expect(
    pillars.getByRole("row", { name: /Unified Commerce/ }),
  ).toBeVisible();
  await expect(mix.getByRole("link", { name: /Adyen/ })).toHaveAttribute(
    "href",
    halfYear.source_url,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await mix.screenshot({
    path: info.outputPath("adyen-business-mix.png"),
    animations: "disabled",
  });
});

test("ASML separates conflicting fiscal end dates and restores the observed period", async ({
  page,
}) => {
  const { companyId, rows, common } = await setupFinancials(page, "asml");
  rows.splice(
    0,
    rows.length,
    {
      ...common,
      id: "c0000000-0000-4000-8000-000000000022",
      metric: "revenue",
      fiscal_period: "Q3 2026",
      period_end: "2026-09-27",
      kind: "REPORTED_ACTUAL",
      publisher: "ASML",
      basis: "Consolidated net sales, US GAAP",
      value: "11700",
      as_of: "2026-10-14",
    },
    {
      ...common,
      id: "different-q3-end",
      metric: "revenue",
      fiscal_period: "Q3 2026",
      period_end: "2026-09-30",
      kind: "ANALYST_CONSENSUS",
      publisher: "Provider A",
      basis: "Consolidated sales consensus",
      value: "11500",
      as_of: "2026-08-03",
    },
  );
  await page.goto(
    `/company/${companyId}?view=financials&metric=revenue&metricPeriod=quarterly&metricDate=2026-09-30`,
  );
  const comparison = page.getByRole("region", {
    name: "Fiscal-period comparisons",
  });
  const chart = comparison.getByRole("figure", { name: "Net sales" });
  await expect(chart.getByRole("slider")).toHaveAttribute(
    "aria-valuetext",
    /^Q3 2026 · 2026-09-30,/,
  );
  await expect(chart.getByText("Forecast", { exact: true })).toHaveCount(0);
  await expect(
    chart.getByText("Q3 ’26 · 09-27", { exact: true }),
  ).toBeVisible();
  await expect(
    chart.getByText("Q3 ’26 · 09-30", { exact: true }),
  ).toBeVisible();
  const actual = comparison.getByRole("button", {
    name: "Q3 2026 2026-09-27",
    exact: true,
  });
  await actual.click();
  const drawer = page.getByRole("dialog", {
    name: /Q3 2026 · 2026-09-27 sources/,
  });
  await expect(
    drawer.getByRole("link", { name: "Review evidence against model" }),
  ).toHaveAttribute("href", /metricDate=2026-09-27/);
});

test("ASML combines financial results, outlooks and operating KPIs without losing source or review links", async ({
  page,
  isMobile,
}) => {
  const { companyId, rows, common } = await setupFinancials(page, "asml");
  async function activate(control: Locator) {
    if (!isMobile) return control.click();
    await control.evaluate((element) =>
      element.scrollIntoView({ block: "center", inline: "center" }),
    );
    const box = await control.boundingBox();
    if (!box) throw new Error("Missing touch target");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  }

  const quarterly = {
    ...common,
    metric: "revenue",
    fiscal_period: "Q3 2026",
    period_end: "2026-09-27",
    as_of: "2026-10-14",
    kind: "REPORTED_ACTUAL",
    basis: "Consolidated net sales, US GAAP",
    publisher: "ASML",
    source_url: "https://example.org/asml/q3",
    locator: "Q3 release, consolidated results table",
  };
  const annual = {
    ...quarterly,
    fiscal_period: "FY2026",
    period_end: "2026-12-31",
    as_of: "2026-12-01",
    kind: "ANALYST_CONSENSUS",
    basis: "Consolidated sales consensus",
    publisher: "Provider A",
    unit: "EUR billion",
    source_url: "https://example.org/consensus/asml",
    locator: "Annual sales consensus, FY2026",
  };
  rows.splice(
    0,
    rows.length,
    { ...quarterly, id: "q3-sales", value: "11700" },
    ...["2024-09-29", "2024-12-31"].map((period_end, index) => ({
      ...quarterly,
      id: `2024-q${index + 3}-sales`,
      fiscal_period: `Q${index + 3} 2024`,
      period_end,
      as_of: "2025-01-29",
      value: "7300",
    })),
    ...["2025-03-30", "2025-06-29", "2025-09-28", "2025-12-31"].map(
      (period_end, index) => ({
        ...quarterly,
        id: `2025-q${index + 1}-sales`,
        fiscal_period: `Q${index + 1} 2025`,
        period_end,
        as_of: "2026-01-28",
        value: "8000",
      }),
    ),
    {
      ...quarterly,
      id: "q2-sales",
      fiscal_period: "Q2 2026",
      period_end: "2026-06-28",
      as_of: "2026-07-15",
      value: "8700",
    },
    {
      ...quarterly,
      id: "q3-outlook",
      kind: "MANAGEMENT_GUIDANCE",
      basis: "Consolidated total net sales guidance, low end",
      value: "10100",
      as_of: "2026-07-15",
    },
    {
      ...quarterly,
      id: "q4-outlook",
      fiscal_period: "Q4 2026",
      period_end: "2026-12-31",
      kind: "MANAGEMENT_GUIDANCE",
      basis: "Consolidated total net sales guidance, low end",
      value: "14000",
    },
    {
      ...quarterly,
      id: "q4-outlook-second-release",
      fiscal_period: "Q4 2026",
      period_end: "2026-12-31",
      kind: "MANAGEMENT_GUIDANCE",
      basis: "Consolidated total net sales guidance, high end",
      source_url: "https://example.org/asml/other-source",
      value: "16000",
    },
    { ...quarterly, id: "q3-profit", metric: "gross_profit", value: "5640" },
    {
      ...quarterly,
      id: "q3-margin",
      metric: "gross_margin",
      value: "51.2",
      unit: "%",
    },
    {
      ...quarterly,
      id: "q3-installed",
      metric: "asml.installed_base_sales",
      value: "2500",
    },
    {
      ...quarterly,
      id: "q3-units",
      metric: "asml.new_systems",
      value: "72",
      unit: "systems",
    },
    {
      ...quarterly,
      id: "q3-kpi",
      metric: "asml.net_system_sales",
      value: "8900",
    },
    {
      ...quarterly,
      id: "q2-mix-logic",
      fiscal_period: "Q2 2026",
      period_end: "2026-06-28",
      as_of: "2026-07-15",
      metric: "asml.logic_share",
      value: "54",
      unit: "%",
      basis: "Issuer-reported share of net system sales",
      source_url: "https://example.org/asml/q2-2026",
    },
    {
      ...quarterly,
      id: "q3-mix-logic",
      metric: "asml.logic_share",
      value: "62",
      unit: "%",
      basis: "Issuer-reported share of net system sales",
    },
    {
      ...quarterly,
      id: "q3-mix-memory",
      metric: "asml.memory_share",
      value: "38",
      unit: "%",
      basis: "Issuer-reported share of net system sales",
    },
    {
      ...quarterly,
      id: "fy25-actual",
      fiscal_period: "FY2025",
      period_end: "2025-12-31",
      as_of: "2026-01-28",
      value: "32700",
    },
    ...["19500", "21200", "27600", "28300"].map((value, index) => {
      const year = 2021 + index;
      return {
        ...quarterly,
        id: `fy${year}-actual`,
        fiscal_period: `FY${year}`,
        period_end: `${year}-12-31`,
        as_of: `${year + 1}-02-01`,
        value,
      };
    }),
    { ...annual, id: "fy26-consensus", value: "44.1" },
    {
      ...annual,
      id: "fy26-earlier",
      as_of: "2026-09-01",
      value: "40.2",
    },
    {
      ...annual,
      id: "fy26-second-provider",
      publisher: "Provider B",
      value: "44.5",
    },
    ...[
      { bound: "low", value: "42" },
      { bound: "high", value: "45" },
    ].map(({ bound, value }) => ({
      ...annual,
      id: `fy26-guidance-${bound}`,
      kind: "MANAGEMENT_GUIDANCE",
      publisher: "ASML",
      as_of: "2026-10-14",
      basis: `Consolidated net sales guidance, ${bound} end`,
      source_url: "https://example.org/asml/q3",
      locator: "FY2026 full-year guidance",
      value,
    })),
    {
      ...annual,
      id: "fy26-analyst",
      kind: "ANALYST_ESTIMATE",
      publisher: "Analyst C",
      basis: "Consolidated net sales estimate",
      locator: "FY2026 analyst estimate",
      value: "43.7",
    },
    {
      ...annual,
      id: "fy27-consensus",
      fiscal_period: "FY2027",
      period_end: "2027-12-31",
      value: "47.8",
    },
  );
  await page.goto(
    `/company/${companyId}?view=financials&metricPeriod=quarterly`,
  );
  const financials = page.getByRole("tabpanel", { name: "Financials" });
  const noOverflow = () =>
    expect
      .poll(() =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      )
      .toBe(true);

  await expect(financials).toBeVisible();
  await expect(page.getByRole("tab", { name: "Operating KPIs" })).toHaveCount(
    0,
  );
  const salesChart = financials.getByRole("figure", { name: "Net sales" });
  const periods = financials.getByRole("region", {
    name: "Fiscal-period comparisons",
  });
  const cursor = salesChart.getByRole("slider");
  await expect(
    salesChart.getByRole("list", { name: "Chart legend" }),
  ).toContainText("Management guidance");
  await expect(salesChart.getByText("Forecast", { exact: true })).toBeVisible();
  await expect(
    periods.getByRole("columnheader", { name: "EUR bn", exact: true }),
  ).toBeVisible();
  await expect(
    periods.getByRole("button", { name: /^Q3 2026, Reported .*11.7 EUR bn/ }),
  ).toBeVisible();
  await expect(
    periods.getByRole("button", { name: /^Q4 2026, Guidance .*14 EUR bn/ }),
  ).toBeVisible();
  await expect(
    periods.getByRole("button", { name: /^Q4 2026, Guidance .*16 EUR bn/ }),
  ).toBeVisible();
  await expect(
    periods.getByRole("button", { name: /^Q4 2026, Guidance .*range/ }),
  ).toHaveCount(0);
  await expect(cursor).toHaveAttribute("aria-valuetext", /^Q3 2026/);
  if (isMobile) {
    await expect(
      periods.getByRole("columnheader", { name: "Q3 2026" }),
    ).toBeVisible();
    await expect(
      periods.getByRole("columnheader", { name: "Q4 2026" }),
    ).toBeVisible();
    const tableFits = await periods.getByRole("table").evaluate((table) => {
      const { left, right } = table.getBoundingClientRect();
      return (
        [...table.querySelectorAll("th[scope=col]")].every((cell) => {
          const bounds = cell.getBoundingClientRect();
          return bounds.left >= left - 1 && bounds.right <= right + 1;
        }) && table.scrollWidth <= table.clientWidth + 1
      );
    });
    expect(tableFits).toBe(true);
    await salesChart.evaluate((figure) =>
      figure.scrollIntoView({ block: "start" }),
    );
    const mark = await cursor.locator("circle").last().boundingBox();
    if (!mark) throw new Error("Missing forecast point");
    await page.touchscreen.tap(
      mark.x + mark.width / 2,
      mark.y + mark.height / 2,
    );
    await expect(cursor).toHaveAttribute("aria-valuetext", /^Q4 2026/);
    await expect(
      periods.getByRole("button", { name: "Q4 2026", exact: true }),
    ).toHaveAttribute("aria-current", "true");
  } else {
    await expect(
      periods.getByRole("columnheader", { name: "Q1 2026", exact: true }),
    ).toHaveCount(0);
    await expect(
      periods.getByRole("columnheader", { name: "Q2 2026", exact: true }),
    ).toBeVisible();
    await expect(
      salesChart.locator('svg path[stroke="var(--chart-1)"]'),
    ).toHaveCount(2);
  }
  const oldest = periods.getByRole("button", { name: "Q3 2024", exact: true });
  await expect(oldest).toHaveCount(0);
  await activate(
    periods.getByRole("button", { name: "Earlier fiscal periods" }),
  );
  await cursor.press("Home");
  await expect(oldest).toHaveAttribute("aria-current", "true");
  await oldest.press("Enter");
  await expect(
    page.getByRole("dialog", { name: /Q3 2024 sources/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(oldest).toBeFocused();
  await activate(periods.getByRole("button", { name: "Later fiscal periods" }));
  const q3 = periods.getByRole("button", { name: "Q3 2026", exact: true });
  await activate(q3);
  await expect(
    page.getByRole("dialog", { name: /Q3 2026 sources/ }),
  ).toBeVisible();
  await activate(page.getByRole("button", { name: "Close details" }));
  await expect(cursor).toHaveAttribute("aria-valuetext", /^Q3 2026/);
  await noOverflow();

  const metric = financials.getByRole("combobox", { name: "Metric" });
  await metric.selectOption("gross_profit");
  await expect(
    financials.getByRole("figure", { name: "Gross profit" }),
  ).toContainText(/5,?640 EUR million/);
  await activate(
    financials.getByRole("button", { name: "Operating KPIs", exact: true }),
  );
  await metric.selectOption("asml.net_system_sales");
  await expect(page).toHaveURL(/metric=asml\.net_system_sales/);
  await expect(metric).toHaveValue("asml.net_system_sales");
  await expect(
    financials.getByRole("figure", { name: "Net system sales" }),
  ).toContainText(/8,?900 EUR million/);

  await activate(
    financials.getByRole("button", { name: "Results", exact: true }),
  );
  await expect(metric).toHaveValue("revenue");
  const cadence = financials.getByRole("combobox", { name: "Periods" });
  await cadence.selectOption("annual");
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("metric") === "revenue" &&
      url.searchParams.get("metricPeriod") === "annual",
  );
  await page.goBack();
  await expect(cadence).toHaveValue("quarterly");
  await page.goForward();
  await expect(cadence).toHaveValue("annual");
  await expect(
    financials.getByRole("button", { name: "Estimates & actuals" }),
  ).toHaveCount(0);
  const legend = salesChart.getByRole("list", { name: "Chart legend" });
  for (const series of [
    "Reported",
    "Management guidance",
    "Analyst consensus",
    "Analyst estimate",
  ]) {
    await expect(legend.getByText(series, { exact: true })).toHaveCount(1);
  }
  for (const label of ["Reported", "Guidance", "Consensus", "Estimates"]) {
    await expect(
      periods.getByRole("rowheader", { name: label, exact: true }),
    ).toBeVisible();
  }
  await expect(
    periods.getByRole("columnheader", { name: "FY2026" }),
  ).toBeVisible();
  if (!isMobile) {
    await expect
      .poll(() =>
        periods.evaluate((node) => {
          const columns = [
            ...node.querySelectorAll<HTMLElement>("[data-fiscal-column-date]"),
          ];
          return (
            columns.length > 1 &&
            columns.every((column) => {
              const grid = node.querySelector(
                `[data-fiscal-grid-date="${column.dataset.fiscalColumnDate}"]`,
              );
              const box = column.getBoundingClientRect();
              return (
                grid &&
                Math.abs(
                  grid.getBoundingClientRect().left -
                    (box.left + box.width / 2),
                ) < 2
              );
            })
          );
        }),
      )
      .toBe(true);
  }
  await expect(
    salesChart
      .getByRole("list", { name: "Chart legend" })
      .getByText("Analyst consensus", { exact: true }),
  ).toHaveCount(1);
  const fiscalTable = periods.getByRole("table");
  await expect(
    fiscalTable.getByRole("button", {
      name: /FY2026, Consensus · Provider A 44.1/,
    }),
  ).toBeVisible();
  await expect(
    fiscalTable.getByRole("button", {
      name: /FY2026, Consensus · Provider B 44.5/,
    }),
  ).toBeVisible();
  await expect(
    periods.getByRole("button", {
      name: /FY2026, Guidance · ASML range 42–45 EUR bn/,
    }),
  ).toBeVisible();
  const providerFilter = periods.getByRole("combobox", {
    name: "Consensus provider",
  });
  await providerFilter.selectOption("Provider B");
  await expect(
    fiscalTable.getByText("Provider A", { exact: true }),
  ).toHaveCount(0);
  await providerFilter.selectOption("");
  await activate(
    periods.getByRole("button", {
      name: /FY2026, Consensus · Provider A 44.1 EUR bn/,
    }),
  );
  const history = page
    .getByRole("dialog", { name: /FY2026 sources/ })
    .getByRole("table", { name: "Original figures and sources" });
  await expect(
    history.getByRole("cell", { name: "40.2 EUR billion" }),
  ).toBeVisible();
  await expect(
    history.getByText("Annual sales consensus, FY2026").first(),
  ).toBeVisible();
  await expect(
    history.getByRole("link", { name: "Source from Provider A" }).first(),
  ).toHaveAttribute("href", "https://example.org/consensus/asml");
  await activate(page.getByRole("button", { name: "Close details" }));
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
  await noOverflow();

  await expect(financials.locator("summary")).toHaveCount(0);
  await activate(financials.getByRole("link", { name: "Business mix" }));
  const businessMix = page.getByRole("tabpanel", { name: "Business mix" });
  await expect(
    businessMix.getByRole("heading", { name: "Annual revenue geography" }),
  ).toBeVisible();
  const annualMix = businessMix.getByRole("table", {
    name: /Annual revenue geography composition and values/,
  });
  await activate(annualMix.getByRole("button", { name: "FY2023" }));
  await expect(
    annualMix.getByRole("button", { name: "FY2023" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(annualMix.getByRole("row", { name: /Taiwan/ })).toContainText(
    "8,074.6",
  );
  await expect(
    businessMix.getByText("Total net sales by customer facility · IFRS"),
  ).toBeVisible();

  await businessMix.getByLabel("Breakdown").selectOption("endMarket");
  const quarterlyMix = businessMix.getByRole("table", {
    name: /End market composition and values/,
  });
  await expect(
    quarterlyMix.getByRole("link", { name: /Logic historical trend/ }),
  ).toHaveAttribute("href", /metric=asml.logic_share&metricPeriod=quarterly/);
  const logic = quarterlyMix.getByRole("row", { name: /Logic/ });
  await expect(logic).toContainText("54%");
  await expect(logic).toContainText("62%");
  await expect(
    quarterlyMix.getByRole("row", { name: /Uncovered share/ }),
  ).toContainText("46%");
  await expect(
    quarterlyMix.getByRole("row", { name: /Memory/ }).getByText("Unavailable"),
  ).toHaveCount(1);
  await activate(quarterlyMix.getByRole("button", { name: "Q2 2026" }));
  await expect(
    businessMix.getByRole("link", { name: /ASML presentation/ }),
  ).toHaveAttribute("href", "https://example.org/asml/q2-2026");
  await noOverflow();
  await page.goBack();
  await expect(financials).toBeVisible();
  await activate(financials.getByRole("button", { name: "Statement tables" }));
  await expect(
    financials.getByRole("heading", { name: "Annual revenue geography" }),
  ).toHaveCount(0);
  await financials.getByLabel("App knowledge cutoff").fill("2026-01-01");
  await expect(salesChart).toBeVisible();
  await expect(financials.getByRole("figure")).toHaveCount(1);
  await activate(financials.getByRole("button", { name: "Latest known" }));
  await expect(cadence).toHaveValue("annual");
  await financials
    .getByRole("button", { name: "Filings", exact: true })
    .click();
  await expect(
    financials.getByRole("region", { name: "Filings", exact: true }),
  ).toBeVisible();
  await expect(
    financials.getByRole("region", { name: "Statement tables" }),
  ).toHaveCount(0);
  await expect(salesChart).toBeVisible();

  await page.goto(
    `/company/${companyId}?view=operating&observation=saved-proposal#observation-proposals`,
  );
  await expect(financials).toBeVisible();
  await expect(
    financials.getByRole("button", { name: "Driver review" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    financials.getByRole("heading", { name: "Operating data proposals" }),
  ).toBeVisible();
  await expect(page).toHaveURL(
    /observation=saved-proposal#observation-proposals$/,
  );
});
