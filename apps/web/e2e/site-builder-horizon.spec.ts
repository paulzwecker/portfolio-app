import { test, expect } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("the session baseline survives a tab switch and the annual worker compares the same orders", async ({
  page,
}) => {
  test.setTimeout(100_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#campus");
  await button("Simulate").click();
  await button("Compare").click();
  const week = page.getByRole("region", { name: "Weekly comparison" });
  await expect(week).toContainText("OEE · Slitter");
  await button("Set as baseline").click();
  await openModel(page, "Equipment editor");
  await button("Simulate").click();
  await button("Compare").click();
  await button("C · Plant 24/7").click();
  await expect(
    page.getByText("3 changed inputs", { exact: false }),
  ).toBeVisible();
  await expect(button("Update baseline")).toBeVisible();
  await expect(week).toContainText("OTIF");
  await button("Year · 52 weeks").click();
  const year = page.getByRole("region", { name: "Annual results" });
  await expect(year).toContainText("OTIF", { timeout: 80_000 });
  await expect(year).toContainText("OEE · Slitter");
  await expect(year).not.toContainText(/NaN|Infinity/);
  const slider = year.getByRole("slider", { name: "Releases per week" });
  await slider.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", /^Week 52/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button("Week").click();
  await expect(week).toBeVisible();
  expect(errors).toEqual([]);
});

test("the initial plant and the staggered campaign each compare against their actual inputs", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant");
  await button("Simulate").click();
  await button("Compare").click();
  const week = page.getByRole("region", { name: "Weekly comparison" });
  const metric = (name: string) =>
    week.getByRole("row").filter({ hasText: name }).locator("td");
  await expect(metric("Released area")).toHaveText([
    "64,000 m²",
    "64,000 m²",
    "0 m²",
  ]);
  await expect(metric("OTIF")).toHaveText(["84 %", "84 %", "0 pp"]);
  await button("Set as baseline").click();
  await button("Plan").click();
  await button("Load example schedule").click();
  await button("Simulate").click();
  await button("Compare").click();
  await expect(button("Plan · 3 weeks")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(button("Set as baseline")).toBeVisible();
  const active = page.getByRole("region", { name: "Planning horizon results" });
  await expect(
    active
      .getByRole("row")
      .filter({ hasText: "Released area" })
      .locator("td")
      .last(),
  ).toHaveText("0 m²");
  await button("C · Plant 24/7").click();
  const comparison = page.getByRole("region", { name: "Compare horizons" });
  await expect(comparison.locator("dt")).toHaveText([
    "Production 24/7",
    "Logistics 24/7",
    "Lab 24/7",
  ]);
  await expect(active.getByRole("slider")).toHaveAttribute("max", "2");
  await button("Set as baseline").click();
  await expect(comparison).toContainText(
    "Baseline and variant use the same inputs.",
  );
  await button("Use starting baseline").click();
  await expect(comparison.locator("dt")).toHaveCount(3);
});

test("returning from a custom edit keeps the chosen horizon and contrasts gains with losses", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#week");
  await button("Compare").click();
  await button("C · Plant 24/7").click();
  const summary = page.getByRole("group", { name: "Change versus baseline" });
  await expect(summary).toContainText("+8,000 m²");
  await expect(summary).toContainText("+12 pp");
  const week = page.getByRole("region", { name: "Weekly comparison" });
  await expect(
    week
      .getByRole("row")
      .filter({ hasText: "OEE · Slitter" })
      .locator("td")
      .last(),
  ).toHaveAttribute("data-effect", "lower");
  await expect(
    week
      .getByRole("row")
      .filter({ hasText: "Released area" })
      .locator("td")
      .last(),
  ).toHaveAttribute("data-effect", "higher");
  await button("Plan").click();
  await button("Load example schedule").click();
  await button("Compare").click();
  await button("Week 1").click();
  await button("Custom experiment").click();
  await page.getByLabel("Lab 24/7", { exact: true }).uncheck();
  await button("View comparison").click();
  await expect(button("Week 1")).toHaveAttribute("aria-pressed", "true");
  await expect(week).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Compare horizons" }).locator("dt"),
  ).toHaveText(["Lab 24/7"]);
});

test("separate initial demand, QA release, actual handover and the plan excluded by roll isolation", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await button("Load example schedule").click();
  await page.getByText("Flow settings", { exact: true }).click();
  await page.getByLabel("Follow machine availability").check();
  await page.getByLabel("Isolate expired rolls").check();
  await button("Compare").click();
  await button("Year · 52 weeks").click();
  await expect(
    page.getByRole("region", { name: "Compare horizons" }),
  ).toContainText("25 initial orders + backlog over 52 weeks");
  const annual = page.getByRole("region", { name: "Annual results" });
  const summary = annual.getByRole("group", { name: "Change versus baseline" });
  await expect(summary).toContainText("of 563 orders · 52 weeks", {
    timeout: 100_000,
  });
  await expect(summary).toContainText("+8,500 m²");
  await expect(summary).toContainText("+192,500 m²");
  await expect(summary).toContainText("49 → 46");
  const cells = (name: string) =>
    annual.getByRole("row").filter({ hasText: name }).locator("td");
  await expect(cells("OEE · Slitter")).toHaveText([
    "4.93 %",
    "4.96 %",
    "+0.03 pp",
  ]);
  await expect(cells("Plan excluded by isolation")).toHaveText([
    "0 m²",
    "1,138,500 m²",
    "+1,138,500 m²",
  ]);
  await expect(annual).toContainText("Actual scrap is unmeasured.");
  expect(
    await summary.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
