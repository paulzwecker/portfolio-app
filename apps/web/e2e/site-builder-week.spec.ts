import { test, expect, type Page } from "@playwright/test";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const result = (page: Page) =>
  page.getByRole("region", { name: "Weekly results" });

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-or-leave/site-builder#werkwoche");
  await page.getByLabel("Plant model").selectOption("reference");
  await expect(result(page)).toContainText("32,000 m²");
});

test("replay and compare the same orders on the production calendar", async ({
  page,
}) => {
  const tap = (name: string) => button(page, name).click();
  await tap("Replay");
  const time = page.getByRole("slider", { name: "Time in week" });
  const first = await time.inputValue();
  await tap("Next shift");
  await expect(time).not.toHaveValue(first);
  await tap("Utilisation");
  await tap("Compare");
  await tap("Custom experiment");
  await tap("B · Production 24/7");
  await expect(result(page)).toContainText("32,000 m²");
  await tap("C · Plant 24/7");
  await expect(result(page)).toContainText("42,000 m²");
  await tap("Custom experiment");
  await expect(
    page.getByText("Which lots explain the difference?"),
  ).toBeVisible();
  await page.getByLabel("Logistics 24/7").uncheck();
  await expect(result(page)).toContainText("42,000 m²");
  await page.getByLabel("Lab 24/7").uncheck();
  await expect(result(page)).toContainText("32,000 m²");
  await page.getByLabel("Production 24/7", { exact: true }).uncheck();
  await page.getByText("Storage areas", { exact: true }).click();
  await page.getByLabel("Thawing slots", { exact: true }).fill("16");
  await page.getByLabel("Thawing slots", { exact: true }).press("Enter");
  await expect(result(page)).toContainText("64,000 m²");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("inspect lots, test a wait cause and edit a campaign", async ({
  page,
}) => {
  const tap = (name: string) => button(page, name).click();
  await tap("Replay");
  await tap("Lot tracking");
  await page.getByLabel("Select lot").selectOption("A02-1");
  await expect(page.getByLabel("Select output")).toBeVisible();
  await tap("Show in plant");
  await expect(page.getByLabel("Station on map")).toHaveValue("F2");
  await expect(page.getByRole("slider", { name: "Time in week" })).toHaveValue(
    "1635",
  );
  await tap("Lot tracking");
  await tap("Simulate improvement");
  await expect(page.getByLabel("Reduce recipe time by 10%")).toHaveValue("F2");
  await expect(button(page, "Restore initial settings")).toBeVisible();
  await tap("Restore initial settings");
  await tap("Plan");
  await tap("Orders");
  await page.getByLabel("Campaign size").selectOption("3");
  await expect(page.getByLabel("Campaign size")).toHaveValue("3");
  await tap("Add order");
  await expect(result(page)).toHaveCount(0);
  await tap("Compare simulated week");
  await expect(result(page)).toContainText("/ 11");
  await tap("Simulate");
  await tap("Replay");
  await tap("Live plant");
  await expect(
    page.getByRole("region", { name: "Plant map over time" }),
  ).toBeVisible();
});

test("a study reproduces a custom scenario without overwriting the user's plant", async ({
  page,
}) => {
  const tap = (name: string) => button(page, name).click();
  const site = () =>
    page.evaluate(() => localStorage.getItem("lean-or-leave.builder.v1"));
  const original = await site();
  await tap("Compare");
  await tap("Custom experiment");
  await page.getByText("Storage areas", { exact: true }).click();
  await page.getByLabel("Prioritise lots that fit").check();
  const computed = await result(page).innerText();
  const file = page.waitForEvent("download");
  await tap("Export experiment");
  const path = await (await file).path();
  await tap("A · Current state");
  await page.locator(".ww-tools input[type=file]").setInputFiles(path);
  await expect(page.getByLabel("Plant model")).toHaveValue("import");
  expect(await result(page).innerText()).toBe(computed);
  await tap("Compare");
  await tap("Custom experiment");
  await tap("A · Current state");
  expect(await result(page).innerText()).toBe(computed);
  await page.getByLabel("Plant model").selectOption("example");
  await page.getByLabel("Plant model").selectOption("import");
  await tap("Compare");
  await tap("Custom experiment");
  expect(await result(page).innerText()).toBe(computed);
  expect(await site()).toEqual(original);
});
