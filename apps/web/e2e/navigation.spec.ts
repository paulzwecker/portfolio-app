import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("the app hub lists the four apps without mounting Portfolio navigation", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "Personal Universe",
  );
  await expect(page.getByRole("heading", { name: "Your apps" })).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Search companies and listings" }),
  ).toHaveCount(0);
  const apps = page.getByRole("main").getByRole("link");
  await expect(
    page.getByRole("main").getByRole("heading", { level: 3 }),
  ).toHaveText([
    "Portfolio Research",
    "LF Detail",
    "Lean or Leave",
    "Blattwerk",
  ]);
  await expect(apps).toHaveCount(4);
  await expect(apps.last()).toHaveAccessibleDescription(/Private workspace/);
  const artwork = page.locator("header img, main img");
  await expect(artwork).toHaveCount(5);
  await expect
    .poll(() =>
      artwork.evaluateAll((images: HTMLImageElement[]) =>
        images.every((image) => image.naturalWidth > 0),
      ),
    )
    .toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("link", { name: "Portfolio Research", exact: true })
    .click();
  await expect(page).toHaveURL(/\/portfolio\/visitor$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("app hub previews match every direct link and return focus when closed", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    /light|dark/,
  );
  const items = [
    ["Portfolio Research", "/portfolio/visitor", "Visitor view"],
    ["LF Detail", "/lf-detail", "Karlsruhe"],
    ["Lean or Leave", "/lean-or-leave", "21 shifts"],
    ["Blattwerk", "/plants", "Owner only"],
  ];
  for (const [name, href, detail] of items) {
    const trigger = page.getByRole("button", { name, exact: true });
    const direct = page.getByRole("link", { name, exact: true });
    await expect(direct).toHaveAttribute("href", href);
    await trigger.press("Enter");
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(detail);
    await expect(dialog).toHaveAccessibleDescription(/.{40}/);
    const launch = dialog.getByRole("link", { name: "Open App" });
    await expect(launch).toHaveAttribute("href", href);
    await expect(launch).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  expect(errors).toEqual([]);
});

test("app hub artwork opens the sheet and the same app is reachable from list view", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    /light|dark/,
  );
  const cover = page
    .getByRole("listitem")
    .filter({ hasText: "LF Detail" })
    .locator("img");
  const rect = await cover.boundingBox();
  if (!rect) throw new Error("Missing LF Detail cover");
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const dialog = page.getByRole("dialog", { name: "LF Detail" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Close preview" }),
  ).toBeFocused();
  if (isMobile) {
    const hero = await dialog.locator("figure").boundingBox();
    if (!hero) throw new Error("Missing preview cover");
    const x = hero.x + hero.width / 2,
      y = hero.y + 25;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 105, { steps: 5 });
    await page.mouse.up();
  } else await page.mouse.click(10, 10);
  await expect(dialog).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByTitle("List view").click();
  const button = page.getByRole("button", { name: "LF Detail", exact: true });
  await button.click();
  await expect(dialog).toBeVisible();
  expect(
    await dialog.evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0);
  await dialog.getByRole("button", { name: "Close preview" }).click();
  await expect(button).toBeFocused();
  await button.click();
  await dialog.getByRole("link", { name: "Open App" }).click();
  await expect(page).toHaveURL(/\/lf-detail$/);
});

test("the app layout switches with the keyboard and persists independently of appearance", async ({
  page,
}) => {
  await page.goto("/");
  const theme = page.getByRole("combobox", { name: "Appearance" });
  const grid = page.getByRole("radio", { name: "Grid view" });
  const list = page.getByRole("radio", { name: "List view" });
  const cards = page.getByRole("main").getByRole("link");
  const inOneColumn = () =>
    cards.evaluateAll((links) =>
      links.every(
        (link) =>
          link.getBoundingClientRect().x === links[0].getBoundingClientRect().x,
      ),
    );
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    /light|dark/,
  );
  await expect(grid).toBeChecked();
  expect(await inOneColumn()).toBe(false);
  await page.getByTitle("List view").click();
  await expect(list).toBeChecked();
  expect(await inOneColumn()).toBe(true);
  await theme.selectOption("dark");
  await page.reload();
  await expect(list).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await list.press("ArrowLeft");
  await expect(grid).toBeChecked();
  expect(await inOneColumn()).toBe(false);
  await page.reload();
  await expect(theme).toHaveValue("dark");
  await expect(grid).toBeChecked();
});

test("old bookmarks keep their workspace section and research view", async ({
  page,
}) => {
  await page.route("**/api/research/**", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/portfolio#portfolio-holdings");
  await expect(page).toHaveURL(/\/portfolio\/overview#portfolio-holdings$/);
  await page.goto("/research?view=tasks");
  await expect(page).toHaveURL(/\/portfolio\/research\?view=tasks$/);
});

test("fund managers can inspect the reviewed model and triage portfolio coverage", async ({
  page,
  isMobile,
}) => {
  const apiRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      apiRequests.push(request.url());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/portfolio");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    isMobile
      ? "Does your buy price still hold?"
      : "Which holdings need a decision after earnings?",
  );
  const hero = page.locator("#product-tour");
  const opener = hero.getByRole("link", {
    name: /Enlarge the Booking model review/,
  });
  if (isMobile) {
    await expect(opener).toBeHidden();
    await hero.locator(".fund-evidence-fold > summary").click();
  }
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
  if (isMobile) {
    await expect(coverage.locator(".cv-review")).toHaveJSProperty(
      "open",
      false,
    );
    await coverage.locator(".cv-review > summary").click();
  }
  await expect(coverage.locator(".cv-row[open]")).toContainText("Microsoft");
  await expect(
    coverage.locator('.cv-row[open] a[href="#msft-replay"]'),
  ).toBeVisible();
  const audit = page.locator("#coverage-audit");
  if (isMobile) {
    const showAudit = page.locator("#pw-audit-toggle");
    await expect(showAudit).toHaveAttribute("aria-expanded", "false");
    await showAudit.click();
    await expect(showAudit).toHaveAttribute("aria-expanded", "true");
  }
  await audit.locator("summary").click();
  await expect(audit).toContainText("130 of 132");
  await expect(audit).toContainText("44–45bn");
  await expect(audit.getByRole("link")).toHaveCount(2);
  const ruleHistory = page.locator("#asml-rule-replay");
  await ruleHistory.locator("summary").click();
  const quarterRows = ruleHistory.locator("tbody tr");
  await expect(quarterRows).toHaveCount(4);
  await expect(quarterRows.filter({ hasText: /Review/ })).toHaveCount(2);
  await expect(quarterRows.filter({ hasText: /Within range/ })).toHaveCount(2);
  await expect(quarterRows.nth(1)).toContainText("0.7 pp above");
  await expect(ruleHistory.getByRole("table").getByRole("link")).toHaveCount(8);
  await coverage.getByText("Aster Vale", { exact: true }).click();
  await expect(coverage.locator(".cv-row[open]")).toContainText("14.8%");
  await coverage.locator("label:has(#cv-return-14)").click();
  await expect(
    coverage.getByText("Review entry", { exact: true }),
  ).toBeVisible();
  expect(await coverage.locator(".cv-hit").innerText()).toMatch(
    /2\s*to review/,
  );
  await coverage.getByText("Calder Instruments", { exact: true }).click();
  await expect(coverage.locator(".cv-row[open]")).toContainText(
    /already|original source/i,
  );
  await coverage.getByRole("link", { name: /coverage list/i }).click();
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
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/portfolio");
  if (isMobile) await page.locator(".fund-evidence-fold > summary").click();
  await page
    .getByRole("link", { name: "Replay the Booking review", exact: true })
    .first()
    .click();
  const record = page.locator("#booking-review");
  await expect(record).toBeInViewport();
  await expect(record).toContainText("1.50%");
  await expect(record).toContainText("1.20%");
  await expect(record).toContainText("8.7%");
  if (isMobile) {
    const showEntries = record.locator("#pw-booking-toggle");
    await expect(showEntries).toHaveAttribute("aria-expanded", "true");
    await showEntries.click();
    await expect(record.locator("#booking-full-record")).toBeHidden();
    await showEntries.click();
    await expect(record.locator("#booking-full-record")).toBeVisible();
  }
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
  isMobile,
}) => {
  await page.goto("/portfolio#netflix-history");
  const history = page.locator("#netflix-history");
  if (isMobile) await expect(history).toHaveJSProperty("open", true);
  else await history.locator("summary").first().click();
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
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/portfolio");
  if (isMobile) await page.locator(".phone-nav-menu > summary").click();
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
  if (isMobile) await pilot.locator("#trial-more").click();
  await pilot
    .getByRole("button", { name: /Booking Holdings.*Load brief/ })
    .click();
  await expect(pilot.locator("#oh-change")).toHaveText("−30 bps");
  await pilot.getByRole("button", { name: "Filing library" }).click();
  await pilot.getByRole("button", { name: "Try my own holding" }).click();
  const manualHolding = pilot
    .locator("#oh-form")
    .getByLabel("Holding", { exact: true });
  await manualHolding.fill("QATEST Holding");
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
  await expect(manualHolding).toHaveValue("QATEST Holding");
  await pilot.getByLabel(/In the filing/).fill("1.50");
  await pilot.getByRole("button", { name: "Build my review brief" }).click();
  await expect(pilot.getByText("0 bps", { exact: true })).toBeVisible();
  expect(outgoing).toEqual([]);
  const inbox = pilot.getByRole("link", { name: "Open the earnings inbox" });
  await expect(inbox).toHaveAttribute(
    "href",
    "/portfolio/research?view=earnings",
  );
  await inbox.click();
  await expect(page).toHaveURL(/\/research\?view=earnings$/);
});

test("ASML distinguishes its original scenario, updated outlook and later actual", async ({
  page,
  isMobile,
}) => {
  await page.goto("/portfolio");
  const pilot = page.locator("#one-holding");
  if (isMobile) await pilot.locator("#trial-more").click();
  await pilot.getByRole("button", { name: /ASML.*Load brief/ }).click();
  await expect(pilot.locator("#oh-evidence")).toContainText(
    "Prior FY 2025 scenario midpoint 55%",
  );
  await expect(pilot.locator("#oh-evidence")).toContainText(
    "Revised FY 2025 outlook midpoint 52%",
  );
  await expect(pilot.locator("#oh-change")).toHaveText("−300 bps");
  if (isMobile) {
    const sourceEvidence = pilot.locator("#brief-evidence-toggle");
    await expect(pilot.locator("#oh-excerpt")).toBeHidden();
    await sourceEvidence.click();
    await expect(pilot.locator("#oh-excerpt")).toBeVisible();
  }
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
  isMobile,
}) => {
  await page.goto("/portfolio");
  const pilot = page.locator("#one-holding");
  if (isMobile) await pilot.locator("#trial-more").click();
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
  expect(contents).toContain(new URL("/#pilot-scorecard", page.url()).href);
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

test("a visitor can look up an issuer, compare one figure and recognize unavailable coverage", async ({
  page,
  isMobile,
}) => {
  await page.goto("/portfolio");
  const pilot = page.locator("#one-holding");
  const openLookup = page.getByRole("link", { name: "Check a ticker" });
  await openLookup.click();
  await expect(page).toHaveURL(/#issuer-lookup$/);
  const lookup = pilot.getByRole("button", { name: "Find filing" });
  const symbol = pilot.getByLabel("Company or ticker");
  const covered = pilot.locator("#oh-covered");
  await covered.locator("summary").click();
  await expect(
    covered.locator(".oh-covered-list").getByRole("link"),
  ).toHaveCount(21);
  await covered.locator('[data-lookup-ticker="BKNG"]').press("Enter");
  await expect(symbol).toHaveValue("BKNG");
  await expect(pilot.locator("#oh-lookup-output")).toContainText(
    "Booked room nights",
  );
  await expect(covered).toHaveJSProperty("open", false);
  await symbol.fill("not-on-file");
  await lookup.click();
  const missing = pilot.locator("#oh-lookup-missing");
  await expect(missing).toBeVisible();
  await expect(
    missing.getByRole("link", { name: "Search SEC filings" }),
  ).toHaveAttribute("href", /sec\.gov/);
  await symbol.fill("Adyen");
  await lookup.click();
  const found = pilot.locator("#oh-lookup-output");
  await found
    .getByText("See the three reporting periods", { exact: true })
    .click();
  await expect(
    found.getByRole("link", { name: /Q2.*Quarter unavailable/i }),
  ).toBeVisible();
  await symbol.fill("AMD");
  await lookup.click();
  await expect(missing).toBeHidden();
  await expect(found.locator("#oh-lookup-metric")).toContainText(
    /data center revenue/i,
  );
  await expect(found.locator("#oh-lookup-value")).toContainText("8,546");
  await expect(
    found.getByRole("link", { name: "Open issuer filing" }),
  ).toHaveAttribute("href", /^https:/);
  await found.getByLabel("Your forecast", { exact: false }).fill("8000");
  await found.getByRole("button", { name: "Compare with my model" }).click();
  await expect(pilot.locator("#oh-change")).toContainText("+546");
  await expect(pilot.locator("#oh-result-source")).toContainText(/2026/);
  if (!isMobile) {
    await expect(pilot.locator("#brief-evidence-toggle")).toBeHidden();
    await expect(
      pilot.getByRole("link", { name: "Open original filing" }),
    ).toBeVisible();
  }
  const downloading = page.waitForEvent("download");
  await pilot.getByRole("link", { name: /Download brief/ }).click();
  const contents = await readFile((await (await downloading).path())!, "utf8");
  expect(contents).toContain("8,546");
  expect(contents).toContain("8,000");
  expect(contents).toContain("+546");
  expect(contents).toMatch(/data center revenue/i);
  await openLookup.click();
  await expect(symbol).toBeVisible();
  await expect(
    isMobile ? page.locator("#phone-lookup-title") : symbol,
  ).toBeFocused();
});

test("a chosen MercadoLibre forecast flows into the source-backed sensitivity and pilot", async ({
  page,
}) => {
  await page.goto("/portfolio");
  const pilot = page.locator("#one-holding");
  await pilot.getByLabel("Company or ticker").fill("MELI");
  await pilot.getByRole("button", { name: "Find filing" }).click();
  const found = pilot.locator("#oh-lookup-output");
  await expect(found.locator("#oh-lookup-value")).toHaveText("22,818");
  await expect(found.locator("#oh-lookup-locator")).toContainText(
    /gross merchandise volume/i,
  );
  const locatorText = await found.locator("#oh-lookup-locator").innerText();
  expect(locatorText).toContain("table 126, row 7, cell 4");
  await found.getByLabel("Your forecast", { exact: false }).fill("22000");
  await found.getByLabel(/take rate/i).fill("10");
  await expect(found.locator("#oh-sensitivity-preview")).toContainText("81.8");
  await found.getByRole("button", { name: "Compare with my model" }).click();
  await expect(pilot.locator("#oh-change")).toContainText("+818");
  await expect(pilot.locator("#oh-impact-summary")).toContainText("81.8");
  await expect(pilot.locator("#oh-impact-math")).toContainText("2,281.8");
  await expect(pilot.locator("#oh-impact-math")).toContainText("2,200");
  const downloading = page.waitForEvent("download");
  await pilot.getByRole("link", { name: /Download brief/ }).click();
  const exported = await readFile((await (await downloading).path())!, "utf8");
  expect(exported).toContain("81.8");
  expect(exported).toContain("10%");
  expect(exported).toContain(locatorText);
  await expect(pilot.locator("#pilot-ticker-context")).toContainText("MELI");
  await pilot.locator("#pilot-request-options > summary").click();
  const publicTicker = pilot.locator("#pilot-ticker");
  await expect(publicTicker).toHaveValue("MELI");
  const contact = pilot.locator("#pilot-email");
  expect(
    new URL((await contact.getAttribute("href"))!).searchParams.get("body"),
  ).toContain("MELI");
  await publicTicker.fill("MSFT");
  expect(
    new URL((await contact.getAttribute("href"))!).searchParams.get("body"),
  ).toContain("MSFT");
});

test("forecast-first mode conceals the source figure and sensitivity until comparison", async ({
  page,
}) => {
  await page.goto("/portfolio");
  const pilot = page.locator("#one-holding");
  await pilot.getByLabel("Hide the reported figure until I compare").check();
  await pilot.getByLabel("Company or ticker").fill("MELI");
  await pilot.getByRole("button", { name: "Find filing" }).click();
  const found = pilot.locator("#oh-lookup-output");
  await expect(found.locator("#oh-lookup-metric")).toBeVisible();
  await expect(found.locator("#oh-lookup-value")).toBeHidden();
  await expect(found.locator("#oh-lookup-locator")).toBeHidden();
  await found.getByLabel("Your forecast", { exact: false }).fill("22000");
  await found.getByLabel(/take rate/i).fill("12");
  await expect(found.locator("#oh-sensitivity-preview")).toBeHidden();
  await found.getByRole("button", { name: "Compare with my model" }).click();
  await expect(pilot.locator("#oh-evidence")).toContainText("22,818");
  await expect(pilot.locator("#oh-impact-summary")).toContainText(
    "+98.16 USD million",
  );
  await expect(pilot.locator("#oh-brief-locator")).toContainText(
    "table 126, row 7, cell 4",
  );
});

test("the pilot invitation and next-review calendar stay under the visitor's control", async ({
  page,
  isMobile,
}) => {
  const submitted: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" || request.url().includes("QA-MANDATE"))
      submitted.push(request.url());
  });
  await page.goto("/portfolio");
  const pilot = page.locator("#one-holding");
  await pilot.locator("#pilot-request-options > summary").click();
  await pilot.locator("#pilot-ticker").fill("ASML");
  await pilot.locator("#pilot-times").fill("QA-MANDATE Tue & Thu");
  const link = pilot.locator("#pilot-email");
  const call = new URL((await link.getAttribute("href"))!);
  expect(call.protocol).toBe("mailto:");
  expect(call.pathname).toBe("paul.zwecker@gmail.com");
  expect(call.searchParams.get("body")).toContain("QA-MANDATE Tue & Thu");
  await pilot.getByRole("radio", { name: "By email" }).check();
  await expect(pilot.locator("#pilot-times")).toBeHidden();
  const written = new URL((await link.getAttribute("href"))!);
  await expect(page.locator("#pricing-email")).toHaveAttribute(
    "href",
    written.href,
  );
  expect(written.searchParams.get("body")).toContain("Public ticker: ASML");
  expect(written.searchParams.get("body")).toMatch(/by email/i);
  expect(written.searchParams.get("body")).not.toContain("QA-MANDATE");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    }),
  );
  await pilot.getByRole("button", { name: "Copy email request" }).click();
  await expect(pilot.getByLabel("Email request to copy")).toHaveValue(
    /To: paul.zwecker@gmail\.com[\s\S]*Public ticker: ASML/,
  );
  if (isMobile) await pilot.locator("#trial-more").click();
  await pilot.getByRole("button", { name: /ASML.*Load brief/ }).click();
  await expect(pilot.locator("#pilot-ticker")).toHaveValue("ASML");
  await expect(pilot.locator("#pilot-ticker-context")).toContainText("ASML");
  await pilot.getByText("Retain", { exact: true }).click();
  await pilot.locator("#oh-judgment-notes > summary").click();
  const nextTrigger =
    "EUV shipment timing, costs; check\nQ2 including " + "€".repeat(30);
  await pilot.getByLabel("Next review trigger").fill(nextTrigger);
  await pilot.locator("#pilot-calendar > summary").click();
  await pilot.locator("#pilot-review-day").fill("2030-01-30");
  const downloading = page.waitForEvent("download");
  await pilot.locator("#pilot-save-date").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.ics$/);
  const calendar = await readFile((await download.path())!, "utf8");
  expect(
    calendar.split("\r\n").every((line) => Buffer.byteLength(line) <= 75),
  ).toBe(true);
  const event = calendar.replace(/\r\n[ \t]/g, "");
  expect(event).toContain("BEGIN:VCALENDAR");
  expect(event).toContain("DTSTART;VALUE=DATE:20300130");
  expect(event).toContain("ASML");
  expect(event).toMatch(/retain/i);
  expect(event).toContain(
    "EUV shipment timing\\, costs\\; check\\nQ2 including " + "€".repeat(30),
  );
  const confirmation = pilot.locator("#pilot-calendar-status");
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText("ASML");
  await expect(confirmation).toContainText("2030");
  const calendarAgain = pilot.locator("#pilot-calendar-file");
  await expect(calendarAgain).toBeVisible();
  await expect(calendarAgain).toHaveAttribute(
    "download",
    download.suggestedFilename(),
  );
  const retrying = page.waitForEvent("download");
  await calendarAgain.click();
  const retried = await retrying;
  expect(await readFile((await retried.path())!, "utf8")).toBe(calendar);
  await pilot.locator("#pilot-review-day").fill("2030-01-31");
  await expect(calendarAgain).toBeHidden();

  expect(submitted).toEqual([]);
});

test("a one-holding pilot preserves its baseline and exports the buyer's measured result", async ({
  page,
  isMobile,
}) => {
  const unexpectedRequests: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" || request.url().includes("pilot-marker")) {
      unexpectedRequests.push(request.url());
    }
  });
  await page.goto("/portfolio");
  if (isMobile) await page.locator("#trial-more").click();
  await page.getByRole("button", { name: /ASML.*Load brief/ }).click();
  const scorecard = page.locator("#pilot-scorecard");
  if (isMobile) await page.locator("#pilot-request-options > summary").click();
  await page
    .getByRole("link", { name: "Compare it with your own review" })
    .click();
  await expect(scorecard).toHaveJSProperty("open", true);
  await scorecard.locator("#score-holding").fill("ASML");
  const rule =
    "pilot-marker: inspect gross margin outside the prior guidance range";
  await scorecard.locator("#score-rule").fill(rule);
  await scorecard
    .locator("#score-release")
    .fill("Next quarterly earnings release");
  await scorecard.getByRole("button", { name: "Save pilot baseline" }).click();
  await expect(scorecard.locator("#score-rule")).not.toBeEditable();
  await expect(scorecard.locator("#score-download")).toBeVisible();
  await page.reload();
  await expect(scorecard).toHaveJSProperty("open", true);
  await expect(scorecard.locator("#score-rule")).toHaveValue(rule);
  await expect(scorecard.locator("#score-rule")).not.toBeEditable();
  await scorecard.locator("#score-manual").fill("45");
  await scorecard.locator("#score-verify").fill("20");
  await scorecard.locator("#score-caught").fill("2");
  await scorecard.locator("#score-missed").fill("1");
  await scorecard.locator("#score-evidence").selectOption("verified");
  await scorecard.locator("#score-decision").selectOption("finish");
  await scorecard.getByRole("button", { name: "Save pilot result" }).click();
  await expect(scorecard.locator("#score-time")).toContainText(
    /25 minutes saved/i,
  );
  const downloadEvent = page.waitForEvent("download");
  await scorecard.locator("#score-download").click();
  const downloaded = await downloadEvent;
  const contents = await readFile((await downloaded.path()) as string, "utf8");
  expect(contents).toContain(rule);
  expect(contents).toMatch(/25 minutes saved/i);
  expect(contents).toMatch(/missed[^\n]*1/i);
  expect(contents).toContain("Unnecessary alerts: Not recorded");
  expect(contents).toMatch(/finish/i);
  for (const count of ["0", "1"]) {
    await scorecard.locator("#score-unnecessary").fill(count);
    const exportUrl = (await scorecard
      .locator("#score-download")
      .getAttribute("href"))!;
    expect(decodeURIComponent(exportUrl.split(",")[1])).toContain(
      "Unnecessary alerts: " + count + "\n",
    );
  }
  const paidOptions = scorecard.getByRole("link", {
    name: "See paid coverage",
  });
  await expect(paidOptions).toBeHidden();
  await scorecard.locator("#score-decision").selectOption("continue");
  await expect(paidOptions).toBeHidden();
  await scorecard.getByRole("button", { name: "Save pilot result" }).click();
  await expect(paidOptions).toHaveAttribute("href", "#pricing");
  await page.reload();
  await expect(scorecard).toHaveJSProperty("open", true);
  await expect(scorecard.locator("#score-unnecessary")).toHaveValue("1");
  await paidOptions.click();
  await expect(page).toHaveURL(/#pricing$/);
  const pricingInquiry = new URL(
    (await page
      .getByRole("link", { name: "Discuss private coverage" })
      .getAttribute("href"))!,
  );
  expect(pricingInquiry.searchParams.get("body")).not.toContain("pilot-marker");
  await scorecard.locator("#score-manual").fill("46");
  await expect(paidOptions).toBeHidden();
  await scorecard.locator("#score-reset").click();
  await expect(scorecard.locator("#score-rule")).toBeEditable();
  await page.reload();
  await scorecard.locator("summary").click();
  await expect(scorecard.locator("#score-rule")).toHaveValue("");
  expect(unexpectedRequests).toEqual([]);
});

test("the scorecard remains downloadable when local storage is unavailable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "portfolio.one-release-scorecard.v1")
        throw new Error("storage unavailable");
      write.call(this, key, value);
    };
  });
  await page.goto("/portfolio");
  const scorecard = page.locator("#pilot-scorecard");
  await scorecard.locator("summary").click();
  await scorecard.locator("#score-holding").fill("ASML");
  await scorecard.locator("#score-rule").fill("Check the Q1 margin range");
  await scorecard.locator("#score-release").fill("Q1 release");
  await scorecard.getByRole("button", { name: "Save pilot baseline" }).click();
  await expect(
    scorecard
      .getByRole("status")
      .filter({ hasText: /storage is unavailable/i }),
  ).toBeVisible();
  await expect(scorecard.locator("#score-download")).toHaveAttribute(
    "download",
    "asml-pilot-scorecard.txt",
  );
  await scorecard.locator("#score-manual").fill("15");
  await scorecard.locator("#score-verify").fill("22");
  await expect(scorecard.locator("#score-time")).toContainText(
    /7 minutes more/,
  );
  await scorecard.locator("#score-manual").fill("22");
  await expect(scorecard.locator("#score-time")).toContainText(/same time/);
});

test("the public filing replay links the native results to both executable entry limits", async ({
  page,
}) => {
  await page.goto("/portfolio#msft-replay");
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
    const limit = Number(
      revision.fixed_10_percent_hurdle.last_qualifying_cent.price_usd,
    );
    await expect(
      demo.getByText(
        242 <= limit
          ? "Your planned $242 bid clears the hurdle."
          : "Your planned $242 bid now misses the hurdle.",
        { exact: true },
      ),
    ).toBeVisible();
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

test("visitors can inspect the real product screens", async ({
  page,
  isMobile,
}) => {
  await page.goto("/portfolio");
  if (isMobile) await page.locator(".phone-nav-menu > summary").click();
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
  await page.goto("/portfolio");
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

test.describe("phone landing page", () => {
  test.skip(({ isMobile }) => !isMobile, "Exercises the touch layout.");

  test("the opening screen shows how one valuation leads to two position decisions", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/portfolio");
    const hero = page.locator("#product-tour");
    const decisions = hero.locator(".fund-sizing-bridge");
    const evidence = hero.locator(".fund-evidence-fold");
    await expect(evidence).toHaveJSProperty("open", false);
    await expect(hero.locator(".fund-inspector")).toBeHidden();
    await expect(page.locator("#booking-full-record")).toBeHidden();
    await expect(
      hero.getByRole("link", { name: "Check a ticker" }),
    ).toBeInViewport();
    await expect(decisions).toBeInViewport({ ratio: 1 });
    await expect(decisions).toContainText("Example position weight at $83", {
      useInnerText: true,
    });
    await expect(decisions).toContainText(/15%[\s\S]*raise to 2\.75%/i, {
      useInnerText: true,
    });
    await expect(decisions).toContainText(/20%[\s\S]*hold at 2\.50%/i, {
      useInnerText: true,
    });

    await page.setViewportSize({ width: 320, height: 568 });
    await expect(
      decisions.getByText("Raise to 2.75%", { exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await expect(
      decisions.getByText("Hold at 2.50%", { exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 390, height: 844 });
    const menu = page.locator(".phone-nav-menu > summary");
    await menu.press("Enter");
    await expect(
      page
        .locator(".phone-nav-menu")
        .getByRole("link", { name: "Product screens" }),
    ).toBeVisible();
    await menu.press("Escape");
    await expect(menu).toBeFocused();
    await expect(page.locator(".phone-nav-menu")).toHaveJSProperty(
      "open",
      false,
    );
    await page
      .locator(".masthead")
      .getByRole("link", { name: "Pricing" })
      .click();
    await expect(page).toHaveURL(/#pricing$/);
    await expect(page.locator("#pricing")).toBeInViewport();

    for (const width of [320, 430, 767]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(menu).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }
    await page.setViewportSize({ width: 768, height: 844 });
    await expect(menu).toBeHidden();
    await expect(hero.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      "Which holdings need a decision after earnings?",
    );
  });

  test("a ticker tap opens a sourced filing and a sample forecast without typing", async ({
    page,
  }) => {
    await page.goto("/portfolio");
    await page.getByRole("link", { name: "Check a ticker" }).tap();
    await expect(page.locator("#phone-lookup-title")).toBeFocused();
    const lookup = page.locator("#issuer-lookup");
    await lookup
      .locator('.phone-ticker-picks a[data-lookup-ticker="BKNG"]')
      .tap();
    await expect(lookup.locator("#oh-lookup-metric")).toHaveText(
      "Booked room nights",
    );
    await expect(lookup.locator("#oh-lookup-unit")).toHaveText(
      "million room nights",
    );
    await expect(lookup.locator("#oh-lookup-url")).toHaveAttribute(
      "href",
      /^https:\/\/www\.sec\.gov\//,
    );
    await lookup.locator("#oh-flat-forecast").tap();
    await expect(lookup.locator("#trial-record")).toBeVisible();
    await expect(lookup.locator("#trial-forecast")).toHaveText("325");
    await expect(lookup.locator("#trial-actual")).toHaveText("345");
    await expect(lookup.locator("#oh-change")).toBeVisible();
    await expect(lookup.locator("#oh-impact-summary")).toContainText(
      "+400 USD million",
    );
    const sources = lookup.getByRole("button", { name: /filing & sources/i });
    const original = lookup.locator("#oh-source-link");
    const prior = lookup.locator("#oh-prior-link");
    await expect(sources).toHaveAttribute("aria-expanded", "false");
    await expect(original).toBeHidden();
    await expect(prior).toBeHidden();
    await sources.press("Enter");
    await expect(sources).toHaveAttribute("aria-expanded", "true");
    for (const filing of [original, prior]) {
      await expect(filing).toBeVisible();
      await expect(filing).toHaveAttribute(
        "href",
        /^https:\/\/www\.sec\.gov\//,
      );
    }
    await sources.tap();
    await expect(original).toBeHidden();
    const calculation = lookup.locator("#oh-toggle-math");
    await expect(calculation).toHaveAttribute("aria-expanded", "false");
    await calculation.tap();
    await expect(calculation).toHaveAttribute("aria-expanded", "true");
    await expect(lookup.locator("#oh-impact-math")).toBeVisible();
    await expect(
      lookup.getByRole("link", { name: /Download brief/ }),
    ).toBeVisible();
    const sizingExample = lookup.locator("#oh-price-example");
    await expect(sizingExample).toHaveAttribute("href", "#booking-plan");
    await sizingExample.tap();
    await expect(page).toHaveURL(/#booking-plan$/);
    await expect(page.locator("#booking-sensitivity")).toHaveJSProperty(
      "open",
      true,
    );
    await expect(page.locator("#booking-plan")).toBeInViewport();
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("pilot and monthly founding offers are accessible without an account or scripts", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/portfolio#pricing");
    const pricing = page.locator("#pricing");
    await expect(
      pricing.getByRole("heading", { name: "Founding prices" }),
    ).toBeVisible();
    await expect(pricing).toContainText(/next scheduled release/);
    await expect(pricing.locator(".pricing-intro")).toContainText(
      "within two business days of publication",
    );
    await expect(pricing).toContainText(/free pilot.*no card/i);
    const privatePlan = pricing
      .locator(".pricing-plan")
      .filter({ hasText: "Private investor" });
    const fundPlan = pricing
      .locator(".pricing-plan")
      .filter({ hasText: "Equity fund" });
    await expect(privatePlan).toContainText(/€69\s*\/ month/);
    await expect(privatePlan).toContainText("Up to 8 companies");
    await expect(fundPlan).toContainText(/€349\s*\/ month/);
    await expect(fundPlan).toContainText("Up to 20 companies");
    for (const [plan, agreedPrice] of [
      [privatePlan, "€69 per month for up to 8 agreed companies"],
      [fundPlan, "€349 per month for up to 20 agreed companies"],
    ] as const) {
      const email = new URL(
        (await plan.getByRole("link").getAttribute("href"))!,
      );
      expect(email.protocol).toBe("mailto:");
      expect(email.pathname).toBe("paul.zwecker@gmail.com");
      expect(email.searchParams.get("body")).toContain(agreedPrice);
    }
    await expect(pricing).toContainText("choose whether to continue");
    const tickerLink = pricing.getByRole("link", {
      name: isMobile ? "Try a ticker" : "Look up a ticker",
    });
    await expect(tickerLink).toHaveAttribute("href", "#issuer-lookup");
    const request = new URL(
      (await pricing
        .getByRole("link", { name: "Request the free pilot" })
        .getAttribute("href"))!,
    );
    expect(request.protocol).toBe("mailto:");
    expect(request.pathname).toBe("paul.zwecker@gmail.com");
    expect(request.searchParams.get("body")).toMatch(
      /free one-holding pilot through its next scheduled release/i,
    );
    await tickerLink.click();
    await expect(page).toHaveURL(/#issuer-lookup$/);
    if (isMobile) {
      const sample = page
        .getByRole("group", { name: "Example tickers" })
        .getByRole("link", { name: "BKNG" });
      await expect(sample).toBeVisible();
      await expect(sample).toHaveAttribute(
        "href",
        /^https:\/\/www\.sec\.gov\//,
      );
    }
    const catalog = page.locator("#oh-covered");
    await catalog.locator("summary").click();
    await expect(
      catalog.locator(".oh-covered-list").getByRole("link"),
    ).toHaveCount(21);
    await expect(
      catalog.locator('[data-lookup-ticker="BKNG"]'),
    ).toHaveAttribute("href", /^https:\/\/www\.sec\.gov\//);
    const scorecard = page.locator("#pilot-scorecard");
    await scorecard.locator("summary").click();
    const blank = scorecard.getByRole("link", {
      name: "Download the blank scorecard",
    });
    const downloadEvent = page.waitForEvent("download");
    await blank.click();
    const template = await downloadEvent;
    expect(template.suggestedFilename()).toBe("one-release-scorecard.txt");
    const text = await readFile((await template.path()) as string, "utf8");
    expect(text).toContain("Before the release");
    expect(text).toContain("Material changes missed");
    expect(text).toContain("Unnecessary alerts (optional):");
    expect(text).toContain("Decision about paid coverage");
  });
  test("filing sources, mandate choices and the blank brief still work", async ({
    page,
    isMobile,
  }) => {
    await page.goto(isMobile ? "/portfolio#asml-rule-replay" : "/portfolio");
    const quarterly = page.locator("#asml-rule-replay");
    await quarterly.locator("summary").click();
    await expect(quarterly.getByRole("table").getByRole("row")).toHaveCount(5);
    await expect(
      quarterly.getByRole("link", { name: /Q3 result of 51.6 percent/ }),
    ).toHaveAttribute("href", /q3-2025-financial-results/);
    if (isMobile) {
      const hero = page.locator("#product-tour");
      await expect(hero.locator(".fund-inspector")).toBeHidden();
      await hero.locator(".fund-evidence-fold > summary").click();
      await hero.locator("label:has(#fund-evidence)").click();
      await expect(hero.getByRole("table").getByRole("link")).toHaveCount(2);
      await page.goto("/portfolio#booking-plan");
      await expect(page.locator("#booking-sensitivity")).toHaveJSProperty(
        "open",
        true,
      );
    } else await page.locator("#booking-sensitivity > summary").click();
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

  await page.goto("/portfolio/overview");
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
  await expect(page).toHaveURL(/\/portfolio\/overview#portfolio-allocation$/);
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
  await page.goto("/portfolio/overview");
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
  await expect(page).toHaveURL(/\/portfolio\/overview$/);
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
  await expect(page).toHaveURL(/\/portfolio\/overview$/);
  await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});

test("app hub shares fixed public links without forwarding the current URL", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      value: async (data: ShareData) => {
        sessionStorage.setItem("shared", JSON.stringify(data));
      },
    });
  });
  await page.goto("/?from=private#plants");
  const apps = [
    ["Portfolio Research", "/portfolio/visitor"],
    ["LF Detail", "/lf-detail"],
    ["Lean or Leave", "/lean-or-leave"],
    ["Blattwerk", "/?app=blattwerk"],
  ];
  for (const [name, path] of apps) {
    await page.getByRole("button", { name, exact: true }).click();
    const dialog = page.getByRole("dialog", { name });
    const button = dialog.getByRole("button", { name: "Share " + name });
    await expect(button).toBeInViewport();
    await button.click();
    expect(
      await page.evaluate(() => JSON.parse(sessionStorage.getItem("shared")!)),
    ).toEqual({
      title: name,
      url: "https://portfolio-research-omega.vercel.app" + path,
    });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});

test("app hub shares the Blattwerk introduction without opening the calendar", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          if (sessionStorage.getItem("copied"))
            throw new Error("Permission denied");
          sessionStorage.setItem("copied", value);
        },
      },
    });
  });
  const calendarRequests: string[] = [];
  page.on("request", (r) => {
    if (/^\/(?:api\/)?plants(?:\/|$)/.test(new URL(r.url()).pathname))
      calendarRequests.push(r.url());
  });
  await page.goto("/?app=blattwerk");
  const dialog = page.getByRole("dialog", { name: "Blattwerk" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Open App" })).toHaveAttribute(
    "href",
    "/plants",
  );
  const share = dialog.getByRole("button", { name: "Share Blattwerk" });
  const publicUrl =
    "https://portfolio-research-omega.vercel.app/?app=blattwerk";
  await share.click();
  await expect(dialog.getByRole("status")).toHaveText("Link copied");
  expect(await page.evaluate(() => sessionStorage.getItem("copied"))).toBe(
    publicUrl,
  );
  await share.click();
  await expect(dialog.getByLabel("Copy public link")).toHaveValue(publicUrl);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await expect(page).toHaveTitle(/Personal Universe/);
  expect(calendarRequests).toEqual([]);
});
