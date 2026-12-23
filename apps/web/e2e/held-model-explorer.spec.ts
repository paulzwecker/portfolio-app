import { expect, test } from "@playwright/test";
import { modelExplorerFixture } from "./fixtures/model-explorer";

test("a holding opens its exact model, source evidence and a reversible assumptions preview", async ({
  page,
}, info) => {
  const data = await modelExplorerFixture(page);
  const phone = info.project.name === "mobile";
  const scheme = phone ? "light" : "dark";
  if (phone) await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: scheme });
  await page.goto("/portfolio/overview");
  await page.getByRole("link", { name: "Holdings", exact: true }).click();
  await page
    .getByRole("searchbox", { name: "Find a position" })
    .fill(data.company.name);
  if (phone) await page.getByRole("button", { name: "Full table" }).click();
  const link = page.getByRole("link", {
    name: new RegExp(data.model.model_name),
  });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === `/portfolio/company/${data.company.id}` &&
      url.searchParams.get("model") === data.model.id &&
      url.searchParams.get("listing") === data.listing.id &&
      url.searchParams.get("from") === "portfolio",
  );
  const sections = page.getByRole("navigation", {
    name: "Model workspace sections",
  });
  const scenarios = page.getByRole("group", { name: "Valuation scenarios" });
  const base = scenarios.getByRole("button", { name: /base/i });
  const bull = scenarios.getByRole("button", { name: /bull/i });
  await expect(base).toHaveAttribute("aria-pressed", "true");
  await bull.click();
  await expect(bull).toHaveAttribute("aria-pressed", "true");
  await expect(base).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(
    page
      .getByText("This record was not found.", { exact: true })
      .filter({ visible: true }),
  ).toHaveCount(0);
  if (!phone) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: info.outputPath("model-overview-desktop.png"),
      animations: "disabled",
      scale: "css",
    });
  }
  await sections.getByRole("button", { name: "Reviews", exact: true }).click();
  const review = page.getByRole("region", {
    name: "Evidence & assumption review",
  });
  await expect(
    review.getByText("Keep the assumption", { exact: true }),
  ).toBeVisible();
  await expect(
    review.locator(`a[href="${data.sourceUrl}"]`).first(),
  ).toBeVisible();
  await review.getByText("Issuer evidence", { exact: true }).click();
  await expect(review.locator("blockquote")).toContainText(
    "Recurring service revenue grew",
  );
  if (phone) {
    await review.evaluate((section) =>
      section.scrollIntoView({ block: "start" }),
    );
    await page.screenshot({
      path: info.outputPath("model-review-mobile.png"),
      animations: "disabled",
      scale: "css",
    });
  }
  await sections
    .getByRole("button", { name: "Assumptions", exact: true })
    .click();
  const projections = page.getByRole("region", {
    name: "Accepted projections",
  });
  await expect(
    projections.getByRole("img", {
      name: "Accepted free cash flow by forecast year for Bear, Base and Bull cases in USD bn",
    }),
  ).toBeVisible();
  const cases = projections.getByRole("group", {
    name: "Accepted projection scenario",
  });
  await cases.getByRole("button", { name: "Bull", exact: true }).click();
  await expect(
    cases.getByRole("button", { name: "Bull", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await projections
    .getByRole("combobox", { name: "Inspect forecast year" })
    .selectOption("10");
  if (!phone) {
    await projections.screenshot({
      path: info.outputPath("ten-year-projections.png"),
      animations: "disabled",
      scale: "css",
    });
  }
  await page
    .getByRole("button", { name: "Edit accepted assumptions", exact: true })
    .click();
  const growth = page.getByLabel("Revenue growth (%)", { exact: true });
  await growth.fill("14.5");
  await expect.poll(() => data.previews.map(Number)).toContain(0.145);
  await page
    .getByRole("button", { name: "Review revision", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Assumption changes" }),
  ).toContainText("14.5%");
  await expect(
    page.getByRole("button", { name: "Accept model revision", exact: true }),
  ).toBeDisabled();
  const impact = page.getByRole("region", {
    name: "Draft calculation preview",
  });
  await expect(impact).toContainText("$22.50");
  if (!phone) {
    await page
      .getByRole("heading", { name: "Assumption changes" })
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.screenshot({
      path: info.outputPath("model-edit-preview.png"),
      animations: "disabled",
      scale: "css",
    });
  }
  expect(data.writes).toEqual([]);
});

test("company valuation opens a source-only method and keeps operating edit controls unavailable", async ({
  page,
}, info) => {
  const data = await modelExplorerFixture(page);
  const theme = info.project.name === "mobile" ? "dark" : "light";
  await page.emulateMedia({ colorScheme: theme });
  await page.goto(
    `/company/${data.company.id}?view=overview&listing=${data.listing.id}`,
  );
  await page.getByRole("tab", { name: "Valuation", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Accepted model / listing" })
    .selectOption(`native:${data.reviewedModelId}`);
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(
    page.getByText("Reviewed equity return", { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText("12.3%", { exact: true }).first()).toBeVisible();
  const sections = page.getByRole("navigation", {
    name: "Model workspace sections",
  });
  await sections
    .getByRole("button", { name: "Assumptions", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Edit accepted assumptions" }),
  ).toHaveCount(0);
  expect(data.previews).toHaveLength(0);
  expect(data.writes).toEqual([]);
});

test("source scenario revisions require a fresh preview and evidence", async ({
  page,
}, info) => {
  const data = await modelExplorerFixture(page, true);
  const path =
    "**/api/research/canonical-financial-models/" +
    data.reviewedModelId +
    "/source-scenarios/revisions";
  const accepted = {
    weighted_fv: "101",
    bear_fv: "60",
    base_fv: "100",
    bull_fv: "144",
    expected_cash_flow_irr: "0.12",
  };
  const drivers = Object.fromEntries(
    ["BASE", "BEAR", "BULL"].flatMap((scenario) =>
      ["revenue_growth", "ebit_margin", "capex_to_revenue"].flatMap((field) =>
        [1, 2, 3, 4, 5].map((year) => [
          [scenario, field, year].join("."),
          {
            scenario,
            field,
            year,
            percent: field === "revenue_growth" ? "10" : "25",
          },
        ]),
      ),
    ),
  );
  let saved = 0;
  await page.route(path + "/preview", async (route) => {
    const cmd = route.request().postDataJSON();
    expect(cmd.base_revision_id).toBe(data.reviewedRevisionId);
    const changed = Object.keys(cmd.changes).length > 0;
    await route.fulfill({
      json: {
        model_id: data.reviewedModelId,
        base_revision_id: data.reviewedRevisionId,
        revision_number: 1,
        preview_id: "a".repeat(64),
        drivers,
        accepted,
        proposed: changed
          ? {
              ...accepted,
              base_fv: "106",
              weighted_fv: "104",
              expected_cash_flow_irr: "0.125",
            }
          : accepted,
        price: "89.5",
        price_at: "2026-10-15T16:00:00Z",
        price_status: "FRESH",
        replaces_imported_cagr: false,
      },
    });
  });
  await page.route(path, async (route) => {
    const cmd = route.request().postDataJSON();
    expect(cmd.changes).toEqual({ "BASE.revenue_growth.1": "12.5" });
    expect(cmd.preview_id).toBe("a".repeat(64));
    expect(cmd.source_url).toBe(data.sourceUrl);
    saved++;
    await route.fulfill({
      status: 201,
      json: {
        model_id: data.reviewedModelId,
        revision_id: "71819557-f2bc-41ed-af16-a9eac7c45e79",
        revision_number: 2,
      },
    });
  });
  await page.goto(
    `/portfolio/company/${data.company.id}?view=valuation&model=${data.reviewedModelId}&listing=${data.listing.id}&desk=assumptions`,
  );
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Edit accepted assumptions");
  const input = page.getByLabel("BASE Revenue growth Y1", { exact: true });
  await input.press("End");
  await input.pressSequentially(".5");
  await expect(input).toHaveValue("10.5");
  await click("Preview changes");
  const accept = page.getByRole("button", {
    name: "Accept revision",
    exact: true,
  });
  await expect(accept).toBeDisabled();
  await input.fill("12,5");
  await expect(accept).toHaveCount(0);
  await click("Preview changes");
  await expect(page.getByText("$104.00", { exact: true })).toBeVisible();
  expect(saved).toBe(0);
  await page.getByLabel("Evidence URL").fill(data.sourceUrl);
  await page
    .getByLabel("Why change these assumptions?")
    .fill("Renewals support the new growth assumption.");
  await expect(accept).toBeEnabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await accept.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: info.outputPath("source-review.png"),
    scale: "css",
  });
  await accept.click();
  await expect(page.getByText("Model revision accepted.")).toBeVisible();
  expect(saved).toBe(1);
  expect(data.writes).toEqual([]);
});
