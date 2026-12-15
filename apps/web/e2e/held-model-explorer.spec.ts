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
