import { expect, test } from "@playwright/test";
import { portfolioFixture, portfolioId } from "./fixtures/portfolio";

test("holding headers filter by value type and open the exact accepted model", async ({
  page,
}) => {
  const overview = portfolioFixture();
  const issuer = overview.companies[0];
  const listing = issuer.positions[0];
  listing.price_date = "2026-10-16T00:00:00Z";
  const model = {
    id: "20000000-0000-4000-8000-000000000801",
    revision_id: "20000000-0000-4000-8000-000000000802",
    name: "Fixture enterprise DCF",
    listing: `${listing.venue}:${listing.ticker}`,
    listing_id: listing.listing_id,
    model_type: "UFCF_DCF_10Y_FADE",
    currency: "EUR",
    price: "100",
    price_date: listing.price_date,
    price_status: "FRESH",
    fair_value: "135",
    return_label: "Enterprise IRR",
    modeled_return: "0.15",
    hurdle_met: null,
    review_date: null,
    metrics: {
      fair_value_upside: "0.35",
      enterprise_irr: "0.15",
      equity_irr: null,
      scenarios: ["BEAR", "BASE", "BULL"].map((scenario, i) => ({
        scenario,
        probability: i === 1 ? "0.5" : "0.25",
        year_one_revenue_growth: ["0.02", "0.1", "0.2"][i],
        terminal_growth: ["0.01", "0.02", "0.03"][i],
      })),
    },
  };
  await page.route("**/api/research/portfolios", (r) =>
    r.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(`**/api/research/portfolios/${portfolioId}/overview`, (r) =>
    r.fulfill({ json: overview }),
  );
  await page.route(`**/api/research/portfolios/${portfolioId}/decisions`, (r) =>
    r.fulfill({
      json: [
        {
          company_id: issuer.company.id,
          name: issuer.company.name,
          actual_weight: issuer.current_weight,
          target_weight: issuer.target_weight,
          gap: issuer.allocation_gap,
          reasons: [],
          positions: issuer.positions,
          models: [
            model,
            {
              ...model,
              id: "20000000-0000-4000-8000-000000000803",
              listing_id: overview.companies[1].positions[0].listing_id,
              name: "Different listing model",
            },
          ],
        },
      ],
    }),
  );
  await page.goto("/portfolio/overview#portfolio-models");
  const table = page.getByRole("table", {
    name: "Portfolio holdings and current valuation",
  });
  await expect(
    page.getByRole("link", { name: "Holdings", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  if (test.info().project.name === "mobile") {
    await page.setViewportSize({ width: 320, height: 844 });
    const tabs = page.getByRole("navigation", { name: "Portfolio sections" });
    // The section strip scrolls independently, keeping the page itself within the viewport.
    await expect(tabs).toBeInViewport({ ratio: 1 });
    await expect(
      tabs.getByRole("link", { name: "Holdings", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    const lastTab = tabs.getByRole("link").last();
    await lastTab.scrollIntoViewIfNeeded();
    // The scroll offset rounds to a CSS pixel even if the link width is fractional.
    await expect(lastTab).toBeInViewport({ ratio: 0.99 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    const value = table.getByTestId("holding-summary-value").first();
    await expect(value).toBeVisible();
    const bounds = await value.boundingBox();
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
    await expect
      .poll(() =>
        page
          .getByRole("searchbox", { name: "Find a position" })
          .evaluate((input) => input.clientWidth),
      )
      .toBeGreaterThan(160);
    await page.getByRole("button", { name: "Full table" }).click();
  }
  await expect(table.getByRole("link", { name: model.name })).toHaveAttribute(
    "href",
    `/portfolio/company/${issuer.company.id}?view=valuation&model=${model.id}&listing=${listing.listing_id}&from=portfolio#valuation-workspace`,
  );
  await expect(table.getByText("Different listing model")).toHaveCount(0);
  await expect(table.getByRole("cell", { name: "UFCF DCF" })).toHaveCount(1);

  const valueFilter = table.getByRole("button", {
    name: "Filter Value · EUR",
    exact: true,
  });
  await valueFilter.click();
  await page.keyboard.press("Escape");
  await expect(valueFilter).toBeFocused();
  await valueFilter.press("Enter");
  let dialog = page.getByRole("dialog", { name: "Filter Value · EUR" });
  await dialog.getByRole("slider", { name: "Minimum slider" }).press("End");
  await expect(dialog.getByRole("spinbutton", { name: /Minimum/ })).toHaveValue(
    "100",
  );
  await dialog.getByRole("spinbutton", { name: /Minimum/ }).fill("95");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(valueFilter).toBeFocused();
  await expect(
    page.getByRole("status").filter({ hasText: "12 of 22 matches" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Choose columns" }).click();
  dialog = page.getByRole("dialog", { name: "Visible columns" });
  for (const name of [
    "Price date",
    "Target weight",
    "Gap to target weight",
    "Upside to fair value",
    "Enterprise IRR",
    "Equity IRR",
    "Bear probability",
    "Base Year 1 revenue growth",
    "Bull terminal growth",
  ]) {
    await dialog.getByRole("checkbox", { name, exact: true }).check();
  }
  await dialog.getByRole("button", { name: "Done" }).click();
  await table
    .getByRole("button", { name: "Filter Price date", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Filter Price date" });
  await dialog.getByLabel("From").fill("2026-10-16");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "1 of 22 matches" }),
  ).toBeVisible();
  for (const value of ["5%", "+0.58 pp", "+35%", "+15%", "25%", "10%", "3%"]) {
    await expect(
      table.getByRole("cell", { name: value, exact: true }).first(),
    ).toBeVisible();
  }

  await table
    .getByRole("button", { name: "Filter Model type", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Filter Model type" });
  await dialog.getByRole("checkbox", { name: "UFCF DCF" }).check();
  await dialog.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Remove Price date filter" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "1 of 22 matches" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reset all filters" }).click();
  await table
    .getByRole("button", { name: "Filter Target weight", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Filter Target weight" });
  await dialog.getByRole("radio", { name: "Only missing" }).check();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "21 of 22 matches" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));

  await page.reload();
  await expect(
    table.getByRole("button", { name: "Filter Target weight", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "21 of 22 matches" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reset all filters" }).click();
  const search = page.getByRole("searchbox", { name: "Find a position" });
  await search.fill(listing.ticker);
  await table.getByRole("link", { name: model.name }).click();
  await expect(page).toHaveURL(/from=portfolio#valuation-workspace$/);
  await page.goBack();
  await expect(search).toHaveValue(listing.ticker);
  await expect(table.getByRole("link", { name: model.name })).toBeVisible();
});
