import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("fund managers can inspect the reviewed model and triage portfolio coverage", async ({
  page,
}) => {
  const apiRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      apiRequests.push(request.url());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Which holdings need a decision after earnings\?/,
  );
  const hero = page.locator("#product-tour");
  const opener = hero.getByRole("link", {
    name: /Enlarge the Booking model review/,
  });
  await opener.click();
  const dialog = page.getByRole("dialog");
  const image = dialog.getByRole("img");
  await expect(image).toHaveAttribute(
    "src",
    /\/landing\/booking-proposal\.webp$/,
  );
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  const coverage = page.locator("#coverage");
  await coverage.getByText("Aster Vale", { exact: true }).click();
  await expect(coverage.locator("details[open]")).toContainText("14.8%");
  await coverage.getByText("Calder Instruments", { exact: true }).click();
  await expect(coverage.locator("details[open]")).toContainText(
    /already|original source/i,
  );
  await coverage.getByRole("link", { name: /coverage list/ }).click();
  await expect(image).toHaveAttribute(
    "src",
    /\/landing\/research-universe\.webp$/,
  );
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  expect(apiRequests).toEqual([]);
});

test("the Booking research record connects filing evidence to mandate-specific sizing", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page
    .getByRole("link", { name: "Replay the Booking review", exact: true })
    .first()
    .click();
  const record = page.locator("#booking-review");
  await expect(record).toBeInViewport();
  await expect(record).toContainText("1.50%");
  await expect(record).toContainText("1.20%");
  await expect(record).toContainText("8.7%");
  await record.getByText("Inspect the source figures", { exact: true }).click();
  await expect(
    record.getByRole("link", { name: /FY 2025 results/ }),
  ).toHaveAttribute("href", /^https:\/\/www\.bookingholdings\.com\//);
  await record
    .getByText("Inspect the revenue adjustment", { exact: true })
    .click();
  await expect(
    record.getByRole("link", { name: /reconciliation/ }),
  ).toHaveAttribute("href", /^https:\/\/www\.bookingholdings\.com\//);
  const plan = page.locator("#booking-plan");
  await expect(plan.getByText("$100.14", { exact: true })).toBeVisible();
  await expect(plan.getByRole("heading", { name: /25 bp add/ })).toBeVisible();
  await plan.getByText("Retain 1.50%", { exact: true }).click();
  await expect(plan.getByText("$100.00", { exact: true })).toBeVisible();
  await expect(plan.getByText("$85.00", { exact: true })).toBeVisible();
  await plan.getByRole("radio", { name: "15% discount" }).press("ArrowRight");
  await expect(
    plan.getByRole("heading", { name: /Hold at 2.50/ }),
  ).toBeVisible();
  await expect(plan.getByRole("heading", { name: /25 bp add/ })).toBeHidden();
  await plan.getByText("Adopt 1.20%", { exact: true }).click();
  await expect(plan.getByText("$80.11", { exact: true }).first()).toBeVisible();
  await plan
    .getByText("See the model and sizing rule", { exact: true })
    .click();
  await expect(plan.locator("details[open]")).toContainText(
    "0.30 percentage points",
  );
});

test("one-holding review produces a private, downloadable brief", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page
    .getByRole("link", { name: "Discuss a pilot", exact: true })
    .first()
    .click();
  const pilot = page.locator("#one-holding");
  const contact = pilot.getByRole("link", {
    name: "Request a one-holding review",
  });
  const email = new URL((await contact.getAttribute("href")) as string);
  expect(email.protocol).toBe("mailto:");
  expect(email.pathname).toBe("paul.zwecker@gmail.com");
  expect(email.searchParams.get("subject")).toMatch(/one-holding/i);
  const outgoing: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() !== "GET" ||
      request.url().includes("QATEST") ||
      request.url().includes("/api/")
    )
      outgoing.push(request.url());
  });
  await pilot.getByLabel("Holding", { exact: true }).fill("QATEST Holding");
  await pilot.getByLabel(/In your model/).fill("1.50");
  await pilot.getByLabel(/In the filing/).fill("1.20");
  await pilot.getByLabel(/Source or reporting period/).fill("FY 2025, p. 6");
  await pilot.getByRole("button", { name: "Build my review brief" }).click();
  await expect(pilot.getByText("−30 bps", { exact: true })).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await pilot.getByRole("link", { name: /Download brief/ }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("qatest-holding-review.txt");
  const contents = await readFile((await download.path()) as string, "utf8");
  expect(contents).toContain("FY 2025, p. 6");
  expect(contents).toContain("−30 bps");
  await pilot.getByRole("button", { name: "Edit inputs" }).click();
  await expect(pilot.getByLabel("Holding", { exact: true })).toHaveValue(
    "QATEST Holding",
  );
  await pilot.getByLabel(/In the filing/).fill("1.50");
  await pilot.getByRole("button", { name: "Build my review brief" }).click();
  await expect(pilot.getByText("0 bps", { exact: true })).toBeVisible();
  expect(outgoing).toEqual([]);
  const inbox = pilot.getByRole("link", { name: "Open the earnings inbox" });
  await expect(inbox).toHaveAttribute("href", "/research?view=earnings");
  await inbox.click();
  await expect(page).toHaveURL(/\/research\?view=earnings$/);
});

test("visitors can inspect the real product screens", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("link", { name: "Product screens", exact: true })
    .click();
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
  test("filing sources, mandate choices and the blank brief still work", async ({
    page,
  }) => {
    await page.goto("/");
    const plan = page.locator("#booking-plan");
    await plan.getByText("20% discount", { exact: true }).click();
    await expect(
      plan.getByRole("heading", { name: /Hold at 2.50/ }),
    ).toBeVisible();
    await plan.getByText("15% discount", { exact: true }).click();
    await expect(
      plan.getByRole("heading", { name: /25 bp add/ }),
    ).toBeVisible();
    const brief = page.getByRole("link", { name: /Download the blank brief/ });
    await expect(brief).toBeVisible();
    const downloaded = page.waitForEvent("download");
    await brief.click();
    expect((await downloaded).suggestedFilename()).toBe(
      "one-holding-review.txt",
    );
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
