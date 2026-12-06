import { expect, test } from "@playwright/test";

test("visitors can use the embedded research workspace before opening their portfolio", async ({
  page,
}) => {
  const apiRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      apiRequests.push(request.url());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const shell = page.getByRole("region", {
    name: "Example Portfolio workspace",
  });
  const nav = shell.getByRole("navigation", {
    name: "Example workspace navigation",
  });
  await expect(
    shell.getByRole("heading", { name: "Earnings inbox" }),
  ).toBeVisible();
  await expect(shell.getByText("345M", { exact: true })).toBeVisible();
  await expect(
    shell.getByRole("button", { name: /(?:play|pause|skip|next action)/i }),
  ).toHaveCount(0);
  await shell.getByRole("link", { name: "Open proposal" }).click();
  await expect(nav.getByRole("link", { name: "Modeling" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    shell.getByRole("heading", { name: "Model review" }),
  ).toBeVisible();
  await expect(shell.getByText("6.5%", { exact: true })).toBeVisible();
  await nav.getByRole("link", { name: "Universe" }).click();
  await shell
    .locator("#desk-universe")
    .getByRole("link", { name: /Booking Holdings/ })
    .click();
  await expect(
    shell.getByRole("heading", { name: "Company Explorer" }),
  ).toBeVisible();
  await nav.getByRole("link", { name: "Portfolio", exact: true }).click();
  await expect(
    shell.getByRole("heading", { name: "Next contribution" }),
  ).toBeVisible();
  await nav.getByRole("link", { name: "Research", exact: true }).click();
  await expect(
    shell.getByRole("heading", { name: "Earnings inbox" }),
  ).toBeVisible();
  expect(apiRequests).toEqual([]);
  await page.getByRole("link", { name: "Open workspace" }).first().click();
  await expect(page).toHaveURL(/\/portfolio$/);
});

test("Booking's reported room nights lead to different model revisions and contribution plans", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#booking-workflow");
  const flow = page.locator("#booking-workflow");
  const steps = flow.getByRole("navigation");
  const evidence = flow.locator("#booking-evidence");
  await expect(evidence).toContainText("345M");
  await expect(evidence).toContainText("6.7%");
  await expect(
    evidence.getByRole("link", { name: /earnings release/i }),
  ).toHaveAttribute("href", /bookingholdings\.com\/.*Q3-26/);
  await steps.locator('a[href="#booking-review"]').click();
  await expect(flow.locator("#booking-review")).toBeInViewport();
  await expect(flow.locator("#booking-review")).toContainText("4.5%");
  await expect(flow.locator("#booking-review")).toContainText("6.5%");
  const decision = steps.locator('a[href="#booking-plan"]');
  await decision.focus();
  await decision.press("Enter");
  const plan = flow.locator("#booking-plan");
  const original = plan.locator('[data-bk-case="prior"]');
  const accepted = plan.locator('[data-bk-case="accept"]');
  const challenged = plan.locator('[data-bk-case="challenge"]');
  await expect(original).toBeVisible();
  await expect(original).toContainText("$127.57");
  await expect(challenged).toBeHidden();
  await plan.getByRole("radio", { name: /Accept revision/i }).check();
  await expect(original).toBeHidden();
  await expect(accepted).toBeVisible();
  await expect(accepted).toContainText("$138.78");
  await expect(accepted).toContainText("€250");
  await plan.getByRole("radio", { name: /Challenge assumption/i }).check();
  await expect(accepted).toBeHidden();
  await expect(challenged).toBeVisible();
  await expect(challenged).toContainText("$133.08");
  await expect(challenged).toContainText(/hold €500/i);
  await plan.locator("summary").click();
  await expect(plan.locator("details[open]")).toContainText("$122");
  const nav = page.getByRole("navigation", {
    name: "Example workspace navigation",
  });
  await nav.getByRole("link", { name: "Portfolio", exact: true }).click();
  await expect(page.locator("#desk-portfolio")).toContainText(
    /keep the €500 in reserve/i,
  );
  const history = page.locator("#case-study");
  await history.locator("summary").click();
  await expect(
    history.getByRole("link", { name: /FY2025 results/ }),
  ).toHaveAttribute("href", /^https:\/\/www\.bookingholdings\.com\//);
  await expect(history.getByRole("link", { name: /EDGAR/ })).toHaveAttribute(
    "href",
    /^https:\/\/www\.sec\.gov\//,
  );
});

test("visitors can inspect the real product screens", async ({ page }) => {
  await page.goto("/");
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

  const enlarge = featurePanel.getByRole("link", { name: /Enlarge/ });
  await enlarge.click();
  const enlarged = page.getByRole("dialog");
  await expect(enlarged).toBeVisible();
  await expect
    .poll(() =>
      enlarged
        .getByRole("img")
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await enlarged.getByRole("button", { name: "Actual size" }).click();
  await expect(enlarged.locator(".viewer-size")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(enlarged).toHaveCount(0);
  await expect(enlarge).toBeFocused();
});

test("landing respects workspace appearance and reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.addInitScript(() =>
    localStorage.setItem("personal-universe-theme", "dark"),
  );
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page
    .getByRole("combobox", { name: "Appearance" })
    .selectOption("light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect
    .poll(() =>
      page
        .locator("#product-tour")
        .evaluate((hero) => hero.getAnimations({ subtree: true }).length),
    )
    .toBe(0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the embedded model and Booking decisions remain readable and interactive", async ({
    page,
  }) => {
    await page.goto("/");
    const shell = page.getByRole("region", {
      name: "Example Portfolio workspace",
    });
    await shell.getByRole("link", { name: "Open proposal" }).click();
    await expect(
      shell.getByRole("heading", { name: "Model review" }),
    ).toBeVisible();
    await expect(
      shell.getByRole("heading", { name: "Earnings inbox" }),
    ).toBeHidden();
    await page.locator('#booking-workflow a[href="#booking-plan"]').click();
    const plan = page.locator("#booking-plan");
    await plan.getByRole("radio", { name: /Challenge assumption/i }).check();
    await expect(plan.locator('[data-bk-case="challenge"]')).toBeVisible();
    await plan.getByRole("radio", { name: /Accept revision/i }).check();
    await expect(plan.locator('[data-bk-case="accept"]')).toBeVisible();
    await expect(plan.locator('[data-bk-case="challenge"]')).toBeHidden();
    await plan.locator("summary").click();
    await expect(plan.locator("details[open]")).toContainText("$122");
  });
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
