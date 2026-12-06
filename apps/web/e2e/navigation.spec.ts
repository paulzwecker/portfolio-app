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
  await hero.locator("label:has(#fund-evidence)").click();
  const sources = hero.getByRole("table");
  await expect(sources).toContainText("1.15%");
  await expect(sources.getByRole("link")).toHaveCount(2);
  await hero.locator("label:has(#fund-screen)").click();
  await expect(opener).toBeVisible();
  const coverage = page.locator("#coverage");
  await coverage.getByText("Aster Vale", { exact: true }).click();
  await expect(coverage.locator("details[open]")).toContainText("14.8%");
  await coverage.locator("label:has(#cv-return-14)").click();
  await expect(
    coverage.getByText("Review entry", { exact: true }),
  ).toBeVisible();
  expect(await coverage.locator(".cv-hit").innerText()).toMatch(
    /2\s*to review/,
  );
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
  await hero.locator('a[href="#booking-plan"]').click();
  await expect(page.locator("#booking-sensitivity")).toHaveJSProperty(
    "open",
    true,
  );
  await expect(page.locator("#booking-plan")).toBeInViewport();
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
  const note = record.getByRole("link", { name: /Download the review note/ });
  await expect(note).toHaveAttribute(
    "href",
    "/landing/booking-review-note.pdf",
  );
  const pdf = await page.request.get("/landing/booking-review-note.pdf");
  expect(pdf.ok()).toBe(true);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await page.locator("#booking-sensitivity > summary").click();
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

test("the historical case attributes a documented exit and separates the mandate exercise", async ({
  page,
}) => {
  await page.goto("/#netflix-history");
  await page.locator("#netflix-history > summary").click();
  const record = page.locator("#material-case");
  await expect(record).toBeInViewport();
  await expect(record).toContainText("−0.2m");
  await expect(record).toContainText("+2.5m");
  await expect(record).toContainText("+0.5m");
  await expect(
    record.locator('a[href^="https://assets.pershingsquareholdings.com/"]'),
  ).toHaveCount(2);
  await expect(record.locator('a[href*="ex991_q122.htm"]')).toHaveAttribute(
    "href",
    /^https:\/\/www\.sec\.gov\//,
  );
  await record
    .getByText("Try the same filing under your mandate", { exact: true })
    .click();
  await expect(record.locator(".mc-a")).toBeVisible();
  await record.locator("label:has(#mc-turnaround)").click();
  await expect(record.locator(".mc-b")).toBeVisible();
  await expect(record.locator(".mc-a")).toBeHidden();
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
  await pilot
    .getByRole("button", { name: /Booking Holdings.*Load brief/ })
    .click();
  await expect(pilot.locator("#oh-change")).toHaveText("−30 bps");
  await pilot.getByRole("button", { name: "Filing library" }).click();
  await pilot.getByRole("button", { name: "Try my own holding" }).click();
  await pilot.getByLabel("Holding", { exact: true }).fill("QATEST Holding");
  await pilot.getByLabel(/In your model/).fill("1.50");
  await pilot.getByLabel(/In the filing/).fill("1.20");
  await pilot.getByLabel(/Source or reporting period/).fill("FY 2025, p. 6");
  await pilot.getByRole("button", { name: "Build my review brief" }).click();
  await expect(pilot.getByText("−30 bps", { exact: true })).toBeVisible();
  await pilot.getByText("Revise", { exact: true }).click();
  await pilot.locator("#oh-judgment-notes > summary").click();
  await pilot.getByLabel("Decision rationale").fill("QATEST recurring change");
  await pilot.getByLabel("Position implication").fill("Revisit entry limit");
  await pilot.getByLabel("Next review trigger").fill("Next annual filing");
  const downloadEvent = page.waitForEvent("download");
  await pilot.getByRole("link", { name: /Download brief/ }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("qatest-holding-review.txt");
  const contents = await readFile((await download.path()) as string, "utf8");
  expect(contents).toContain("FY 2025, p. 6");
  expect(contents).toContain("−30 bps");
  expect(contents).toContain("QATEST recurring change");
  expect(contents).toContain("Revisit entry limit");
  expect(contents).toContain("Next annual filing");
  expect(contents).toMatch(/revise/i);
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

test("ASML distinguishes its original scenario, updated outlook and later actual", async ({
  page,
}) => {
  await page.goto("/");
  const pilot = page.locator("#one-holding");
  await pilot.getByRole("button", { name: /ASML.*Load brief/ }).click();
  await expect(pilot.locator("#oh-evidence")).toContainText(
    "Prior FY 2025 scenario midpoint 55%",
  );
  await expect(pilot.locator("#oh-evidence")).toContainText(
    "Revised FY 2025 outlook midpoint 52%",
  );
  await expect(pilot.locator("#oh-change")).toHaveText("−300 bps");
  await expect(pilot.locator("#oh-excerpt")).toContainText("54–56%");
  await expect(pilot.locator("#oh-excerpt")).toContainText("51–53%");
  await expect(
    pilot.getByRole("link", { name: "Open original filing" }),
  ).toHaveAttribute("href", /asml.*q3-2024/);
  await expect(
    pilot.getByRole("link", { name: "Open prior outlook" }),
  ).toHaveAttribute("href", /sec\.gov.*d369368dex993/);
  const outcome = pilot.locator("#oh-followup-text");
  await expect(outcome).toBeHidden();
  await pilot.getByText("Check the eventual result", { exact: true }).click();
  await expect(outcome).toContainText("28 January 2026");
  await expect(outcome).toContainText("52.8%");
  await expect(outcome).toContainText("after the October 2024 model question");
  await expect(
    pilot.getByRole("link", { name: "Open FY 2025 results" }),
  ).toHaveAttribute("href", /q4-2025-financial-results$/);
});

test("Microsoft's revised brief connects the filing to the entry limit and pilot evaluation", async ({
  page,
}) => {
  await page.goto("/");
  const pilot = page.locator("#one-holding");
  await pilot.getByRole("button", { name: /Microsoft.*Load brief/ }).click();
  await expect(pilot.locator("#oh-evidence")).toContainText("22.91%");
  await expect(pilot.locator("#oh-evidence")).toContainText("34.94%");
  await expect(pilot.locator("#oh-excerpt")).toContainText("115,948");
  await expect(pilot.locator("#oh-source-link")).toHaveAttribute(
    "href",
    /^https:\/\/www\.sec\.gov\//,
  );
  await expect(
    pilot.getByRole("link", { name: "Inspect the Microsoft model replay" }),
  ).toHaveAttribute("href", "#msft-replay");
  await pilot.getByText("Revise", { exact: true }).click();
  await pilot.locator("#oh-judgment-notes > summary").click();
  const implication = await pilot
    .getByLabel("Position implication")
    .inputValue();
  expect(implication).toContain("fixed 10% hurdle");
  expect(implication).toContain("$244.92 to $239.56");
  expect(implication).toContain("wait at the hypothetical $250 price");
  const downloadEvent = page.waitForEvent("download");
  await pilot.getByRole("link", { name: /Download brief/ }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("microsoft-review.txt");
  const contents = await readFile((await download.path()) as string, "utf8");
  expect(contents).toContain("Position implication: " + implication);
  expect(contents).toContain(new URL("/#msft-replay", page.url()).href);
  expect(contents).toContain("Relevant changes the agent missed");
  expect(contents).toContain("Minutes reviewing manually");
  expect(contents).toContain("Minutes verifying the agent brief");
  expect(contents).toContain("After comparing both reviews, my decision");
  await pilot
    .getByRole("link", { name: "Inspect the Microsoft model replay" })
    .click();
  await expect(page).toHaveURL(/#msft-replay$/);
  await expect(page.locator("#msft-replay")).toBeInViewport();
});

test("the public filing replay links the native results to both executable entry limits", async ({
  page,
}) => {
  await page.goto("/#msft-replay");
  const demo = page.locator("#msft-replay");
  const data = await page.request.get("/landing/microsoft-model-replay.json");
  expect(data.ok()).toBe(true);
  expect(data.headers()["content-type"]).toContain("application/json");
  const replay = await data.json();
  expect(replay.reported.FY2026.cash_additions_to_ppe_usd_m).toBe(115948);
  expect(replay.source).toMatch(/^https:\/\/www\.sec\.gov\//);
  expect(replay.classification).toMatch(/hypothetical/);
  const oldCase = replay.cases.prior_ratio;
  const newCase = replay.cases.revised_ratio;
  for (const [label, revision] of [
    ["#msft-prior", oldCase],
    ["#msft-updated", newCase],
  ] as const) {
    await demo.locator("label:has(" + label + ")").click();
    await expect(demo).toContainText(
      "$" + revision.fixed_10_percent_hurdle.last_qualifying_cent.price_usd,
      { useInnerText: true },
    );
    expect(
      revision.fixed_10_percent_hurdle.last_qualifying_cent.meets_hurdle,
    ).toBe(true);
    expect(revision.fixed_10_percent_hurdle.next_cent.meets_hurdle).toBe(false);
  }
  expect(Number(newCase.output.expected_cash_flow_irr)).toBeLessThan(
    Number(oldCase.output.expected_cash_flow_irr),
  );
  await expect(
    demo.locator('a[href="/landing/microsoft-model-replay.json"]'),
  ).toHaveCount(1);
  const capture = demo.locator(
    'img[src="/landing/microsoft-model-preview.webp"]',
  );
  await capture.scrollIntoViewIfNeeded();
  await expect
    .poll(() => capture.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBe(1181);
});

test("visitors can inspect the real product screens", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("link", { name: "Product screens", exact: true })
    .click();
  const platform = page.locator("#platform");
  await platform.locator("#product-screen-gallery > summary").click();
  const review = platform.getByRole("tab", { name: "Model review" });
  await expect(review).toHaveAttribute("aria-selected", "true");
  const featurePanel = platform.getByRole("tabpanel");
  const visibleImage = featurePanel.getByRole("img").filter({ visible: true });
  await expect(visibleImage).toHaveAttribute("src", "/landing/tour-model.webp");
  await expect(
    featurePanel
      .getByText("$132.50", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await featurePanel.locator("label:has(#av-proposed)").click();
  await expect(visibleImage).toHaveAttribute(
    "src",
    "/landing/tour-model-detail.webp",
  );
  await expect(
    featurePanel
      .getByText("$124.00", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    featurePanel
      .getByText(/wait for a limit/i)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await review.focus();
  await review.press("ArrowRight");
  await expect(
    platform.getByRole("tab", { name: "Execution pace" }),
  ).toBeFocused();
  await expect(featurePanel).toContainText("14.8%");
  await platform.getByRole("tab", { name: "Company scoring" }).click();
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
  await expect(visibleImage).toHaveAttribute(
    "src",
    "/landing/tour-scoring-detail.webp",
  );
  await expect(
    featurePanel.getByRole("link", { name: /Enlarge/ }),
  ).toHaveAttribute("href", "/landing/tour-scoring-detail.webp");
  await featurePanel.getByRole("button", { name: "Back to scorecard" }).click();
  await expect(visibleImage).toHaveAttribute(
    "src",
    "/landing/tour-scoring.webp",
  );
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
    await page.locator("#booking-sensitivity > summary").click();
    const plan = page.locator("#booking-plan");
    await plan.getByText("20% discount", { exact: true }).click();
    await expect(
      plan.getByRole("heading", { name: /Hold at 2.50/ }),
    ).toBeVisible();
    await plan.getByText("15% discount", { exact: true }).click();
    await expect(
      plan.getByRole("heading", { name: /25 bp add/ }),
    ).toBeVisible();
    await page.locator("#product-screen-gallery > summary").click();
    const workflow = page.locator("#cap-workflow");
    await workflow.locator("label:has(#av-proposed)").click();
    await expect(
      workflow.getByText("$124.00", { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "ASML updated FY 2025 outlook" }),
    ).toHaveAttribute("href", /asml.*q3-2024/);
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
