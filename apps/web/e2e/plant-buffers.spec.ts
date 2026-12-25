import { test, expect } from "@playwright/test";

test("follow actual stock, repeat the campaign and return to the frozen plan", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await button("Load example schedule").click();
  const stock = page.getByRole("region", { name: "Physical freezer stock" });
  await expect(stock).toBeVisible();
  await expect(stock).toContainText("Peak 112 slots");
  await expect(page.getByLabel("Visible week")).toHaveValue("2");
  await stock.getByRole("button", { name: /^Peak / }).click();
  await expect(stock).toContainText("Physical stock · 120 slots");
  await expect(
    page.getByText("Film lead before tape · Full run"),
  ).toBeVisible();
  await expect(page.getByLabel("Opening slots")).toHaveValue("0");
  expect(
    await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          ".ww,.pp,.pp-card,.pp-toolbar,.pp-history",
        ),
      ].every((e) => e.scrollWidth <= e.clientWidth + 1),
    ),
  ).toBe(true);
  await page.getByLabel("Visible week").selectOption("1");
  await stock.getByRole("button", { name: "Wed" }).click();
  await expect(page.getByLabel("Stock time")).toHaveValue("2880");
  await page.getByLabel("Planning horizon").selectOption("4");
  await page.getByLabel("Follow-up demand").selectOption("repeat");
  await expect(page.getByText(/repeat for 2 weekly releases/)).toBeVisible();
  await page.getByLabel("Visible week").selectOption("3");
  await expect(stock).toBeVisible();
  await button("Leave experiment").click();
  await page
    .getByRole("button", { name: "Discard experiment", exact: true })
    .click();
  await expect(button("Load example schedule")).toBeVisible();
  await expect(page.getByLabel("Planning horizon")).toHaveValue("1");
});

test("start a three-week campaign from the production week", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#week");
  await page
    .getByRole("button", { name: "Load example schedule", exact: true })
    .click();
  await expect(page.getByLabel("Visible week")).toHaveValue("2");
  await expect(
    page.getByRole("region", { name: "Physical freezer stock" }),
  ).toBeVisible();
});
