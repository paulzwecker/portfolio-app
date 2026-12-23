import { expect, test } from "@playwright/test";

test("the planner keeps a frozen week, adjusts paired lengths and brings an awarded order forward exactly once", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const enter = async (label: string, value: string) => {
    await field(label).fill(value);
    await field(label).press("Enter");
  };
  await page.goto("/lean-lab/factory-twin/plant#campus");
  await button("Simulation").click();
  await button("Orders").click();
  const orders = page.locator(".wplan > ol > li");
  await expect(orders).toHaveCount(15);
  if (await button("Lock week").isVisible()) {
    await button("Lock week").click();
  }
  await expect(button("Add order")).toBeDisabled();
  await page.locator(".wc-pool summary").click();
  await button("Redraw").click();
  await expect(field("Seed")).toHaveValue("2608");
  await expect(button("Move into this week")).toBeDisabled();
  await expect(orders).toHaveCount(15);
  await button("Unlock week").click();
  await page.locator(".wc-campaigns summary").click();
  await field("Campaign F1").selectOption("3");
  await expect(field("Campaign F1")).toHaveValue("3");
  await button("Order A01 · Edit").click();
  await enter("Top and bottom film", "1600");
  await enter("Tape per roll", "800");
  await enter("Customer length", "4800");
  await expect(page.locator(".wc-sizing")).toContainText("Planned 4,800 m");
  await expect(page.locator(".wc-sizing")).toContainText("within tolerance");
  await button("Move into this week").click();
  await expect(orders).toHaveCount(16);
  await button("Back to open commitments").click();
  await expect(orders).toHaveCount(15);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
