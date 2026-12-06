import { expect, test } from "@playwright/test";

test("visitors can explore the platform before opening the workspace", async ({
  page,
}) => {
  const apiRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) {
      apiRequests.push(request.url());
    }
  });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  const tour = page.locator("#product-tour");
  const filing = tour.getByRole("button", { name: "Filing", exact: true });
  const model = tour.getByRole("button", { name: "Model", exact: true });
  const allocation = tour.getByRole("button", {
    name: "Next €500",
    exact: true,
  });
  const next = tour.getByRole("button", { name: "Next action" });
  const enlarge = tour.getByRole("link", { name: "Enlarge product screen" });

  await expect(filing).toHaveAttribute("aria-pressed", "true");
  await expect(enlarge).toHaveAttribute("href", "/landing/tour-model.webp");
  await next.click();
  await expect(model).toHaveAttribute("aria-pressed", "true");
  await expect(enlarge).toHaveAttribute(
    "href",
    "/landing/tour-model-detail.webp",
  );
  await expect(tour).toContainText("14.8%");
  await allocation.focus();
  await allocation.press("Enter");
  await expect(allocation).toHaveAttribute("aria-pressed", "true");
  await expect(filing).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "paused");
  const allocationCapture = "/landing/tour-execution.webp";
  await expect(enlarge).toHaveAttribute("href", allocationCapture);
  await enlarge.click();
  const enlarged = page.getByRole("dialog");
  await expect(enlarged).toBeVisible();
  await expect(enlarged.getByRole("img")).toHaveJSProperty(
    "src",
    new URL(allocationCapture, page.url()).href,
  );
  await expect
    .poll(() =>
      enlarged
        .getByRole("img")
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  const actualSize = enlarged.getByRole("button", { name: "Actual size" });
  await actualSize.click();
  await expect(enlarged.locator(".viewer-size")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(enlarged).toHaveCount(0);
  await expect(enlarge).toBeFocused();
  await page.getByRole("link", { name: "Platform", exact: true }).click();
  const platform = page.locator("#platform");
  const scoring = platform.getByRole("tab", { name: "Company scoring" });
  await expect(scoring).toHaveAttribute("aria-selected", "true");
  const featurePanel = platform.getByRole("tabpanel");
  await expect(featurePanel.getByRole("img")).toHaveAttribute(
    "src",
    "/landing/tour-scoring.webp",
  );
  for (const dimension of [
    "10Y Durability",
    "Compounder Quality",
    "Execution",
    "Risk",
  ]) {
    await expect(featurePanel).toContainText(dimension);
  }
  await featurePanel
    .getByRole("button", { name: "Open score history" })
    .click();
  await expect(featurePanel.getByRole("img")).toHaveAttribute(
    "src",
    "/landing/tour-scoring-detail.webp",
  );
  await expect(
    featurePanel.getByRole("link", { name: /Enlarge/ }),
  ).toHaveAttribute("href", "/landing/tour-scoring-detail.webp");
  await featurePanel.getByRole("button", { name: "Back to scorecard" }).click();
  await expect(featurePanel.getByRole("img")).toHaveAttribute(
    "src",
    "/landing/tour-scoring.webp",
  );
  await scoring.press("ArrowRight");
  await expect(
    platform.getByRole("tab", { name: "Execution pace" }),
  ).toBeFocused();
  await expect(featurePanel).toContainText("Wait for a limit");
  await expect(featurePanel).toContainText("14.8%");
  await platform.getByRole("tab", { name: "Model workflow" }).click();
  await expect(featurePanel).toContainText("18.5%");

  expect(apiRequests).toEqual([]);

  await page.getByRole("link", { name: "Open workspace" }).first().click();
  await expect(page).toHaveURL(/\/portfolio$/);
});

test("the model workflow follows the reader and compares two investors on the same evidence", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const compare = page.getByRole("link", {
    name: "Compare two investors",
    exact: true,
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Agents that know your thesis.",
  );
  await expect(page.locator("#product-tour")).toContainText(
    "Since your last contribution",
  );
  await compare.click();
  const flow = page.locator("#model-flow");
  const controls = flow.getByRole("navigation", { name: "Model workflow" });
  const first = controls.locator('a[href="#flow-models"]');
  const last = controls.locator('a[href="#flow-values"]');

  await last.focus();
  await last.press("Enter");
  await expect(last).toHaveAttribute("aria-current", "step");
  const comparison = flow.locator("#flow-values");
  await expect(comparison).toBeInViewport();
  await expect(comparison).toContainText("€115");
  await expect(comparison).toContainText("€83");
  await comparison.locator("summary").click();
  await expect(comparison.locator("details[open]")).toContainText("€95");
  await expect(comparison).toContainText("Add in stages");
  await expect(comparison).toContainText("Wait");

  // A reader may revisit the source evidence directly, without using the nav.
  const signals = flow.locator("#flow-signals");
  await signals.evaluate((stage) => stage.scrollIntoView({ block: "start" }));
  await expect(controls.locator('a[href="#flow-signals"]')).toHaveAttribute(
    "aria-current",
    "step",
  );
  await first.click();
  await expect(first).toHaveAttribute("aria-current", "step");
});

test("visitors can challenge a margin assumption and inspect the record of their decision", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) {
      requests.push(request.url());
    }
  });
  await page.goto("/");
  await page
    .getByRole("link", { name: "Review what changed", exact: true })
    .click();
  const review = page.locator("#model-review");
  await expect(review.locator(".review-disclosure")).toHaveAttribute(
    "open",
    "",
  );
  const question = review.locator("#challenge-question summary");
  await expect(question).toHaveText(
    "What if margin pressure lasts just two quarters?",
  );
  await question.focus();
  await question.press("Enter");
  await expect(review.getByText("16.5%", { exact: true })).toBeVisible();
  const requestRecovery = review.getByRole("radio", {
    name: "Request a recovery scenario",
  });
  await requestRecovery.check();
  const memory = review.locator("#challenge-memory");
  const recovery = memory.getByRole("heading", {
    name: "Recovery scenario requested.",
  });
  await expect(recovery).toBeVisible();
  await expect(memory.getByText(/Keep the accepted 20.5%/)).toBeVisible();
  await page.reload();
  await expect(requestRecovery).toBeChecked();
  const accept = review.getByRole("radio", {
    name: "Accept the year-one revision",
  });
  await accept.check();
  await expect(
    memory.getByRole("heading", { name: "18.5% accepted for year one." }),
  ).toBeVisible();
  await expect(memory.getByText(/14.8%/)).toBeVisible();
  await expect(recovery).toBeHidden();
  await memory.getByRole("link", { name: /shareholder letter/ }).click();
  await expect(review.locator("#challenge-passage")).toHaveAttribute(
    "open",
    "",
  );

  await page.locator('a[href="#case-study"]').first().click();
  const evidence = page.locator("#case-study");
  await expect(evidence).toContainText(/Booking/i);
  await evidence
    .getByText("Inspect the source figures and the next review", {
      exact: true,
    })
    .click();
  await expect(
    evidence.getByRole("link", { name: /FY2025 results/ }),
  ).toBeVisible();
  await expect(evidence.getByRole("link", { name: /EDGAR/ })).toBeVisible();
  const sources = await evidence
    .getByRole("link")
    .evaluateAll((anchors) =>
      anchors.map(
        (anchor) => new URL((anchor as HTMLAnchorElement).href).origin,
      ),
    );
  expect(new Set(sources)).toEqual(
    new Set(["https://www.bookingholdings.com", "https://www.sec.gov"]),
  );
  expect(requests).toEqual([]);
});

test("landing respects the workspace appearance and motion preferences", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("personal-universe-theme", "dark");
  });
  await page.goto("/");
  const document = page.locator("html");
  await expect(document).toHaveAttribute("data-theme", "dark");
  await expect(document).toHaveAttribute("data-motion", "paused");
  await page.getByRole("button", { name: "Play motion" }).click();
  await expect(document).toHaveAttribute("data-motion", "playing");
  await page.getByRole("button", { name: "Pause motion" }).click();
  await expect(document).toHaveAttribute("data-motion", "paused");
});

test("company finder resolves canonical companies and preserves company context", async ({
  page,
}, testInfo) => {
  const companyId = "11111111-1111-4111-8111-111111111111";
  await page.route("**/api/research/universe/market-summary**", (route) =>
    route.fulfill({
      json: [
        {
          company: {
            id: companyId,
            name: "Microsoft Corporation",
            reporting_currency: "USD",
            created_at: "2026-10-16T08:00:00Z",
            is_demo: false,
            lifecycle: "WATCHLIST",
            lifecycle_event_id: null,
          },
          market_data: [
            {
              listing: {
                id: "22222222-2222-4222-8222-222222222222",
                security_id: "33333333-3333-4333-8333-333333333333",
                ticker: "MSFT",
                venue: "NASDAQ",
                currency: "USD",
                is_demo: false,
              },
              latest: null,
              freshness: "NO_DATA",
              availability: "UNAVAILABLE",
              age_days: null,
              price_regime: null,
              analytics: {
                status: "UNAVAILABLE",
                methodology_version: "price-regime-v1",
                observation_count: 0,
                as_of: null,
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
              last_market_update: null,
              history: [],
            },
          ],
        },
      ],
    }),
  );
  await page.route(`**/api/research/companies/${companyId}`, (route) =>
    route.fulfill({ status: 404, json: { detail: "Not found" } }),
  );

  await page.goto("/portfolio");
  const search = page.getByRole("combobox", {
    name: "Search companies and listings",
  });
  await search.fill("MSF");
  await expect(
    page.getByRole("option", { name: /Microsoft Corporation/ }),
  ).toBeVisible();
  await expect(page.getByText("MSFT · NASDAQ · USD")).toBeVisible();
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/company/${companyId}$`));
  await expect(
    page.getByRole("heading", { name: "Company", exact: true, level: 1 }),
  ).toBeVisible();

  if (testInfo.project.name === "mobile") {
    await page.getByRole("button", { name: "Menu" }).click();
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Modeling" })
      .click();
  } else {
    await page
      .getByRole("banner")
      .getByRole("link", { name: "Modeling" })
      .click();
  }
  await expect(page).toHaveURL(new RegExp(`#canonical-models$`));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("the legacy Decisions route leads to Portfolio Allocation", async ({
  page,
}, testInfo) => {
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/decisions");
  await expect(page).toHaveURL(/\/portfolio#portfolio-allocation$/);
  await expect(
    page.getByRole("heading", { name: "Portfolio", exact: true, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No portfolio yet" }),
  ).toBeVisible();
  if (testInfo.project.name === "mobile") {
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(
      page.getByRole("link", { name: "Decisions", exact: true }),
    ).toHaveCount(0);
  }
});

test("mobile navigation has direct destinations and an accessible full menu", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile");
  await page.goto("/portfolio");
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
  await expect(page).toHaveURL(/\/portfolio$/);
  const quick = page.getByRole("navigation", { name: "Quick navigation" });
  await expect(quick.getByRole("link", { name: "Overview" })).toHaveCount(0);
  await expect(quick.getByRole("link", { name: "Portfolio" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await quick.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(quick.getByRole("button", { name: "Menu" })).toBeFocused();
  await quick.getByRole("button", { name: "Menu" }).click();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Portfolio", exact: true })
    .click();
  await expect(page).toHaveURL(/\/portfolio$/);
  await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});
