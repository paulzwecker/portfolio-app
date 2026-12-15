import { expect, test } from "@playwright/test";
import { iso, portfolioFixture, portfolioId } from "./fixtures/portfolio";
import type { Mandate } from "../src/lib/strategy";

test("Strategy is explicit, versioned and available alongside allocation", async ({
  page,
}, info) => {
  const overview = portfolioFixture();
  const revisions: Mandate[] = [];
  let stale = false;
  await page.route("**/api/research/**", (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await page.route("**/api/research/portfolios", (route) =>
    route.fulfill({ json: [overview.portfolio] }),
  );
  await page.route(
    "**/api/research/portfolios/" + portfolioId + "/overview",
    (route) => route.fulfill({ json: overview }),
  );
  await page.route(
    "**/api/research/portfolios/" + portfolioId + "/strategy",
    (route) => {
      if (route.request().method() === "POST") {
        if (stale) return route.fulfill({ status: 409, json: {} });
        const { base_version, rules, reason } = route.request().postDataJSON();
        expect(base_version).toBe(revisions.length);
        revisions.unshift({
          portfolio_id: portfolioId,
          version: base_version + 1,
          recorded_at: iso,
          reason,
          rules,
        });
      }
      return route.fulfill({ json: { portfolio_id: portfolioId, revisions } });
    },
  );
  await page.goto("/portfolio/overview#portfolio-strategy");
  const panel = page.getByRole("region", { name: "Investment strategy" });
  await panel.getByText("Review growth example").click();
  expect(revisions).toHaveLength(0);
  await panel.getByLabel("Return target").fill("13.5");
  await panel.getByLabel("Reason for this version").fill("Initial mandate");
  await panel.getByText("Publish strategy v1").click();
  await expect(panel.getByRole("status")).toContainText("v1");
  await panel.getByText("Edit current strategy").click();
  await panel
    .getByLabel("Position sizing")
    .fill("Limit correlated risks across the portfolio.");
  await panel
    .getByLabel("Reason for this version")
    .fill("Include shared exposures");
  await panel.getByText("Publish strategy v2").click();
  await expect(panel.getByRole("status")).toContainText("v2");
  await page.reload();
  await expect(panel.getByText("Include shared exposures")).toBeVisible();
  await panel.getByLabel("Version history").selectOption("1");
  await expect(panel.getByText("Initial mandate")).toBeVisible();
  await expect(panel.getByText("13.5% p.a.")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: test.info().outputPath(info.project.name + ".png"),
    fullPage: true,
  });
  await page
    .getByRole("navigation", { name: "Portfolio sections" })
    .getByText("Allocation")
    .click();
  await page.getByText(/Investment strategy · v2/).click();
  await expect(
    page.getByText("Limit correlated risks across the portfolio."),
  ).toBeVisible();
  await page.getByText("Strategy & history").click();
  await panel.getByText("Edit current strategy").click();
  stale = true;
  await panel.getByLabel("Reason for this version").fill("Revisit leverage");
  await panel.getByLabel("Risk & exceptions").fill("Review debt annually");
  await panel.getByText("Publish strategy v3").click();
  await expect(panel.getByRole("alert")).toContainText("newer strategy");
  await expect(panel.getByLabel("Risk & exceptions")).toHaveValue(
    "Review debt annually",
  );
  expect(revisions).toHaveLength(2);
});
