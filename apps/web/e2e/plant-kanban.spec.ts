import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";
test("bind Kanban stock and replenishment to the existing paper location", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Plant map");
  await page.getByLabel("Fit building").selectOption("p3");
  await page
    .getByRole("button", { name: "Kanban · KBF1", exact: true })
    .click();
  const enable = page.getByLabel("Simulate Kanban replenishment");
  await expect(enable).not.toBeChecked();
  await enable.check();
  const amount = page.getByLabel("Quantity per Kanban slot");
  const travel = page.getByLabel("Loaded trip", { exact: true });
  await expect(travel).toHaveValue("75");
  await amount.fill("1200");
  await amount.press("Enter");
  await travel.fill("90");
  await travel.press("Enter");
  const rule = page.locator(".sbi-kanban");
  await expect(rule).toContainText("from Paper.");
  expect(
    await rule.evaluate(
      (node) =>
        node.scrollWidth <= node.clientWidth + 1 &&
        document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await enable.uncheck();
  await expect(amount).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(amount).toHaveValue("1200");
  await expect(travel).toHaveValue("90");
});
