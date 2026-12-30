import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const plant = "/lean-lab/factory-twin/plant";
async function open(page: Page, example = false) {
  await page.goto(plant);
  if (example) {
    await button(page, "Plan").click();
    await button(page, "Load example schedule").click();
  }
  await button(page, "Simulate").click();
  await button(page, "Compare").click();
  await button(page, "Monte Carlo").click();
  const panel = page.getByRole("region", { name: "Monte Carlo", exact: true });
  await panel.getByLabel("Run mode").selectOption("fixed");
  await panel.getByLabel("Convergence method").selectOption("rate");
  return panel;
}

test("repeat a seeded week, change a target without recalculation and inspect the same draw", async ({
  page,
}) => {
  test.setTimeout(100000);
  const panel = await open(page);
  await panel.getByLabel("Trials per setting").fill("3");
  await panel.getByText("Uncertainty & seed").click();
  await panel.getByLabel("Starting seed").fill("100");
  await button(page, "Run Monte Carlo").click();
  const stats = panel.getByRole("table", { name: "Outcome distribution" });
  await expect(stats).toBeVisible({ timeout: 45000 });
  await expect(panel).toContainText("Same plan as the baseline");
  const readings = await stats.innerText();
  await panel.getByLabel("Target", { exact: true }).fill("0");
  await expect(panel).toContainText("3 of 3 met target");
  await panel.getByText("Inspect individual runs").click();
  await panel.getByLabel("Show run").selectOption("1");
  await expect(panel).toContainText("Seed 101");
  await button(page, "Edit settings").click();
  await button(page, "Run Monte Carlo").click();
  await expect(stats).toBeVisible({ timeout: 45000 });
  expect(await stats.innerText()).toBe(readings);
  await button(page, "Results").click();
  await button(page, "Compare").click();
  await expect(stats).toBeVisible();
  expect(await stats.innerText()).toBe(readings);
  await button(page, "Single run").click();
  await expect(
    page.getByRole("region", { name: "Weekly comparison" }),
  ).toContainText("64,000 m²");
});

test("compare elapsed gaps for the three week example, export, and invalidate on horizon change", async ({
  page,
}) => {
  test.setTimeout(120000);
  const panel = await open(page, true);
  await panel.getByLabel("What to test").selectOption("film");
  await panel.getByLabel("Values to test").fill("0,0");
  await expect(button(page, "Run Monte Carlo")).toBeDisabled();
  await panel.getByLabel("Values to test").fill("0,3");
  await panel.getByLabel("Trials per setting").fill("3");
  await button(page, "Run Monte Carlo").click();
  await expect(panel).toContainText("3 matched pairs", { timeout: 70000 });
  await panel.getByRole("button", { name: /^3 d/ }).click();
  await panel.getByText("Compare trade-offs · medians").click();
  const tradeoffs = panel.getByRole("table", { name: "Medians by setting" });
  await expect(tradeoffs.getByRole("row")).toHaveCount(4);
  await expect(tradeoffs.locator("tr[aria-current=true]")).toContainText("3 d");
  const outcome = panel.getByRole("combobox", { name: "Outcome" });
  const target = panel.getByLabel("Target", { exact: true });
  await outcome.selectOption("freezerPeak");
  await expect(panel).toContainText("slots");
  await target.fill("100");
  await button(page, "Edit settings").click();
  await panel.getByLabel("Values to test").fill("1,2");
  await button(page, "Back to results").click();
  await expect(outcome).toHaveValue("freezerPeak");
  await expect(target).toHaveValue("100");
  await button(page, "Single run").click();
  await button(page, "Monte Carlo").click();
  await expect(outcome).toHaveValue("freezerPeak");
  await expect(target).toHaveValue("100");
  await expect(panel.getByRole("button", { name: /^3 d/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(panel).not.toContainText(/NaN|Infinity|undefined/);
  const download = page.waitForEvent("download");
  await button(page, "Export trials CSV").click();
  expect((await download).suggestedFilename()).toBe(
    "factory-twin-monte-carlo-42.csv",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button(page, "Week 1").click();
  await expect(panel).toContainText("period changed");
  await expect(panel.getByRole("table")).toHaveCount(0);
  await button(page, "Single run").click();
  await expect(
    page.getByRole("region", { name: "Weekly comparison" }),
  ).toContainText("OTIF");
});

test("cancel a series, reject a bad seed and restart on a changed shift", async ({
  page,
}) => {
  test.setTimeout(90000);
  const panel = await open(page);
  await panel.getByLabel("Trials per setting").fill("1000");
  await button(page, "Run Monte Carlo").click();
  await expect(panel.getByRole("progressbar")).toBeVisible();
  await button(page, "Stop").click();
  await expect(panel).toContainText("Incomplete trials were discarded");
  await expect(panel.getByRole("table")).toHaveCount(0);
  await panel.getByText("Uncertainty & seed").click();
  await panel.getByLabel("Starting seed").fill("0");
  await expect(button(page, "Run Monte Carlo")).toBeDisabled();
  await button(page, "Single run").click();
  await button(page, "C · Plant 24/7").click();
  await button(page, "Monte Carlo").click();
  // Returning from another view retains the draft, including a bad seed.
  const seed = panel.getByLabel("Starting seed");
  await expect(seed).toBeVisible();
  await expect(seed).toHaveValue("0");
  await expect(button(page, "Run Monte Carlo")).toBeDisabled();
  await seed.fill("42");
  await panel.getByLabel("Trials per setting").fill("2");
  await button(page, "Run Monte Carlo").click();
  await expect(panel).toContainText("2 matched pairs", { timeout: 45000 });
  await button(page, "Set as baseline").click();
  await expect(panel).toContainText("period changed");
  await expect(panel.getByRole("table")).toHaveCount(0);
});
