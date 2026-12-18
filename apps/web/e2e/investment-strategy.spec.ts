import { expect, test } from "@playwright/test";
import { iso, portfolioFixture, portfolioId } from "./fixtures/portfolio";
import type { Mandate } from "../src/lib/strategy";

test("Strategy is explicit, versioned and available alongside allocation", async ({
  page,
}, info) => {
  if (info.project.name === "mobile")
    await page.emulateMedia({ colorScheme: "dark" });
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
  const editor = panel.getByRole("textbox", {
    name: "Strategy document",
    exact: true,
  });
  await expect(editor).toContainText("Business quality");
  await panel.getByLabel("Required return").fill("13.5");
  await panel.getByLabel("Max position").fill("9.25");
  await panel.getByLabel("Max position").blur();
  await expect(editor).toHaveCSS(
    "background-color",
    await panel
      .locator("form")
      .evaluate((node) => getComputedStyle(node).backgroundColor),
  );
  await panel.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: test.info().outputPath("draft.png") });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await panel.getByLabel("Reason for this version").fill("Initial mandate");
  await panel.getByText("Publish strategy v1").click();
  await expect(panel.getByRole("status")).toContainText("v1");
  await panel.getByText("Edit current strategy").click();
  await expect(editor).toBeVisible();
  await editor.press("Control+End");
  await editor.press("Enter");
  await editor.press("/");
  await expect(
    page.getByText("Heading 1", { exact: true }).first(),
  ).toBeVisible();
  await editor.press("Escape");
  await editor.press("Backspace");
  await page.keyboard.insertText(
    "Limit correlated risks across the portfolio.",
  );
  await panel.getByRole("button", { name: "Markdown", exact: true }).click();
  const source = panel.getByLabel("Strategy document Markdown");
  await expect(source).toHaveValue(/Limit correlated risks/);
  await panel.getByRole("button", { name: "Preview" }).click();
  await expect(
    panel.getByRole("heading", { name: "Business quality" }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Close draft" }).click();
  await page.reload();
  await panel.getByText("Resume draft").click();
  await expect(editor).toContainText("Limit correlated risks");
  expect(revisions).toHaveLength(1);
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
  await expect(panel.getByText("9.25%")).toBeVisible();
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
  page.once("dialog", (dialog) => dialog.accept());
  await panel.getByLabel("Markdown file").setInputFiles({
    name: "notes.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("Review debt annually"),
  });
  await expect(source).toHaveValue("Review debt annually");
  await panel.getByText("Publish strategy v3").click();
  await expect(panel.getByRole("alert")).toContainText("newer strategy");
  await expect(source).toHaveValue("Review debt annually");
  expect(revisions).toHaveLength(2);
  expect(revisions[1].rules).toMatchObject({
    max_position_pct: "9.25",
    annual_return_pct: "13.5",
    horizon_years: 10,
  });
  expect(revisions[0].rules).not.toHaveProperty("screening");
  // An old portfolio's first edit brings the seven original fields into a single draft.
  page.once("dialog", (dialog) => dialog.accept());
  await panel.getByRole("button", { name: "Discard draft" }).click();
  revisions.splice(0, 2, {
    ...revisions[1],
    rules: {
      horizon_years: 8,
      annual_return_pct: "10",
      screening: "Old selection",
      quality: "Legacy quality",
      durability: "Switching",
      valuation: "Cash generation",
      pipeline: "Candidates",
      risk: "FX",
      sizing: "Legacy sizing",
    },
  });
  await page.reload();
  await panel.getByText("Edit current strategy").click();
  await expect(editor).toContainText("Old selection");
  await expect(editor).toContainText("Legacy sizing");
  await expect(panel.getByLabel("Max position")).toHaveValue("");
  await panel.getByRole("button", { name: "Markdown", exact: true }).click();
  await source.fill(
    "## My own heading\n\n|Risk|Review|\n|---|---|\n|Leverage|Quarterly|",
  );
  await panel.getByRole("button", { name: "Write", exact: true }).click();
  await expect(editor.getByRole("table")).toContainText("Leverage");
  await panel.getByRole("button", { name: "Preview" }).click();
  await expect(panel.getByRole("table")).toContainText("Quarterly");
  expect(revisions).toHaveLength(1);
});
