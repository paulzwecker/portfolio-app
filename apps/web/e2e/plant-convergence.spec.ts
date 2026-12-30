import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function open(page: Page) {
  await page.goto("/lean-lab/factory-twin/plant");
  for (const step of ["Simulate", "Compare", "Monte Carlo"])
    await button(page, step).click();
  return page.getByRole("region", { name: "Monte Carlo", exact: true });
}

async function csv(page: Page) {
  const download = page.waitForEvent("download");
  await button(page, "Export trials CSV").click();
  const path = await (await download).path();
  return readFile(path!, "utf8");
}

test("keep live results from two workers and extend the same seeds in serial", async ({
  page,
}) => {
  test.setTimeout(150000);
  const panel = await open(page);
  await panel.getByLabel("Run mode").selectOption("fixed");
  await panel.getByLabel("Convergence method").selectOption("rate");
  await panel.getByLabel("What to test").selectOption("crewBonus");
  await panel.getByLabel("Values to test").fill("1");
  await panel.getByLabel("Trials per setting").fill("50000");
  await panel.getByLabel("Parallel workers").selectOption("2");
  await button(page, "Run Monte Carlo").click();

  const live = panel.getByRole("region", { name: "Live convergence" });
  await expect(panel.getByRole("progressbar")).toHaveAttribute("max", "50000");
  await expect(panel).toContainText("2 workers");
  await expect(live).toContainText(/95% band [\d.]+ – [\d.]+%/, {
    timeout: 45000,
  });
  await live.getByLabel("Statistic").selectOption("mean");
  await expect(live).toContainText("Approx. 95% interval");
  await expect(live).toContainText(/\d+ valid readings/);
  const finish = button(page, "Finish & keep results");
  await expect(finish).toBeEnabled({ timeout: 45000 });
  await finish.click();
  await expect(panel).toContainText("Finished early by request");
  await expect(live).toHaveCount(0);

  const first = await csv(page);
  const count = first.trimEnd().split("\n").length - 1;
  expect(count).toBeGreaterThanOrEqual(2);
  expect(count).toBeLessThan(50000);
  const histogram = panel.getByRole("figure", { name: "Outcome frequencies" });
  await expect(histogram.getByRole("img")).toHaveCount(2);
  await histogram.getByLabel("Paired change").check();
  await expect(histogram.getByRole("img")).toHaveAccessibleName(
    /Paired change · pp/,
  );
  await expect(histogram.getByRole("button", { pressed: true })).toHaveCount(1);
  const summary = panel.getByRole("table", { name: "Outcome distribution" });
  await expect(summary.getByRole("rowheader", { name: "P95" })).toBeVisible();

  await panel.getByText("Explore trade-offs · scatter plot").click();
  await panel.getByLabel("Vertical measure").selectOption("area");
  await expect(
    panel.getByRole("img", {
      name: "OTIF · all orders versus Released area · " + count + " trials",
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  await panel.getByLabel("Parallel workers").selectOption("1");
  await panel.getByLabel("Additional trials per setting").fill("2");
  await button(page, "Add trials").click();
  await expect(panel).toContainText("Run complete", { timeout: 45000 });
  const extended = await csv(page);
  expect(extended.slice(0, first.length)).toBe(first);
  const lines = extended.trimEnd().split("\n");
  expect(lines).toHaveLength(count + 3);
  const seed = lines[0].split(",").indexOf("seed");
  expect(lines.slice(1).map((line) => Number(line.split(",")[seed]))).toEqual(
    Array.from({ length: count + 2 }, (_, i) => 42 + i),
  );
  await button(page, "Edit settings").click();
  await expect(panel.getByLabel("Trials per setting")).toHaveValue(
    String(count + 2),
  );
});

test("auto-stop at the first qualifying checkpoint for an always met target", async ({
  page,
}) => {
  test.setTimeout(150000);
  const panel = await open(page);
  await panel.getByLabel("Run mode").selectOption("fixed");
  await panel.getByLabel("Convergence method").selectOption("rate");
  await panel.getByLabel("Trials per setting").fill("1000");
  await panel.getByLabel("Convergence threshold").fill("0");
  await panel.getByLabel("Precision in percentage points").fill("25");
  await panel.getByLabel(/Stop early when every hit rate/).check();
  await button(page, "Run Monte Carlo").click();
  await expect(panel).toContainText("Precision checkpoint reached", {
    timeout: 110000,
  });
  const final = panel.getByRole("region", { name: "Convergence analysis" });
  await expect(final).toContainText("30 of 30 hits");
  await expect(final).toContainText("Precision reached");
  await expect(panel).toContainText("30 trials per setting · Seed 42");
  await expect(panel).toContainText("Original limit 1000");
  await panel.getByLabel("Target", { exact: true }).fill("100");
  await expect(final).toContainText("30 of 30 hits");
});

test("inspect distribution stability for a short run without a target", async ({
  page,
}) => {
  const panel = await open(page);
  await panel.getByLabel("Run mode").selectOption("fixed");
  await panel.getByLabel("Convergence method").selectOption("distribution");
  await expect(panel.getByLabel("Convergence threshold")).toHaveCount(0);
  await expect(panel.getByLabel("Precision in percentage points")).toHaveValue(
    "8",
  );
  await panel.getByLabel("Trials per setting").fill("3");
  await button(page, "Run Monte Carlo").click();
  const report = panel.getByRole("region", { name: "Convergence analysis" });
  await expect(report).toContainText("More samples needed", { timeout: 45000 });
  await expect(report).toContainText("3 / 3");
  await expect(report).toContainText("First check at 50 trials");
  await expect(
    report
      .getByRole("table", { name: "Distributions at the latest check" })
      .getByRole("row"),
  ).toHaveCount(4);
  await expect(
    report.getByRole("rowheader", { name: "Paired change · pp" }),
  ).toBeVisible();
  await button(page, "Edit settings").click();
  await expect(panel.getByLabel("Convergence method")).toHaveValue(
    "distribution",
  );
});

test("sample until convergence, pause and resume without a trial target", async ({
  page,
}) => {
  test.setTimeout(300000);
  const panel = await open(page);
  // Use the three run-wide distributions, without waiting for rare process
  // branches. The assistant preview separately covers the live Lab inputs.
  await panel.getByText("Uncertainty & seed").click();
  await panel
    .getByLabel("Resample built-in process ranges and outcomes")
    .uncheck();
  await expect(panel.getByLabel("Run mode")).toHaveValue("automatic");
  await expect(panel.getByLabel("Trials per setting")).toHaveCount(0);
  await expect(panel.getByLabel("Convergence threshold")).toHaveCount(0);
  const tolerance = panel.getByLabel("Precision in percentage points");
  await expect(tolerance).toHaveValue("8");
  await tolerance.fill("0.01");
  await expect(button(page, "Run Monte Carlo")).toBeDisabled();
  await tolerance.fill("25");
  await panel.getByLabel("Input tolerance in percentage points").fill("20");
  await panel.getByLabel("Run mode").selectOption("fixed");
  await panel.getByLabel("Run mode").selectOption("automatic");
  await expect(
    panel.getByLabel("Input tolerance in percentage points"),
  ).toHaveValue("20");
  await expect(tolerance).toHaveValue("25");
  await panel.getByLabel("Parallel workers").selectOption("2");
  await button(page, "Run Monte Carlo").click();
  const checks = panel.getByRole("group", { name: "Convergence criteria" });
  await expect(checks).toContainText("Input distributions covered");
  await expect(panel.getByRole("progressbar")).toHaveCount(0);
  await expect(panel.locator(".mc-running")).not.toContainText(" left");
  const pause = button(page, "Pause & keep results");
  await expect(pause).toBeEnabled({ timeout: 45000 });
  await pause.click();
  await expect(panel).toContainText("Paused before convergence");
  await expect(panel.getByLabel("Additional trials per setting")).toHaveCount(
    0,
  );
  const first = await csv(page);
  await button(page, "Resume until convergence").click();
  await expect(panel).toContainText("Convergence reached", { timeout: 220000 });
  await expect(checks).toContainText("Stable outcome checks");
  await expect(checks).toContainText("3 / 3");
  await expect(button(page, "Resume until convergence")).toHaveCount(0);
  await expect(panel).not.toContainText("Original limit");
  const final = await csv(page);
  expect(final.startsWith(first)).toBe(true);
  expect(final.trimEnd().split("\n").length - 1).toBeGreaterThanOrEqual(200);
  expect(
    await checks.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
  await button(page, "Edit settings").click();
  await expect(panel.getByLabel("Run mode")).toHaveValue("automatic");
  await expect(tolerance).toHaveValue("25");
  await expect(
    panel.getByLabel("Input tolerance in percentage points"),
  ).toHaveValue("20");
});
