import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("only the fifth physical receipt goes to the lab and the plan cannot see it", async ({
  page,
}) => {
  test.setTimeout(80000);
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
  await page.getByLabel("Product", { exact: true }).selectOption("h1-a-c");
  await page.getByLabel("Search components").fill("Material flow");
  await page
    .getByRole("button", { name: /^Add Material flow/ })
    .first()
    .click();
  const link = page.getByRole("form", { name: "Inventory link" });
  await expect(link).toBeVisible();
  await link.getByLabel("Stock material").selectOption("base");
  await link.getByLabel("Stock location").selectOption("stock");
  const connections = link.getByRole("checkbox", {
    name: "Apply suggested connections",
  });
  await expect(connections).not.toBeChecked();
  await expect(link).toContainText(
    "Order scheduled → Material flow › Order planned",
  );
  await expect(link).toContainText(
    "Order released → Material flow › Material supply › Call off reservation",
  );
  await expect(link).toContainText("Mixer and material ready");
  await connections.check();
  await link.getByText("Stock and lead time").click();
  await link.getByLabel("Opening stock").fill("0");
  await link.getByText("Supplier inspection").click();
  await link.getByLabel("Add inspection decision").check();
  await link.getByLabel("Inspect every Nth delivery").fill("5");
  await click("Add supplier");
  await link.getByLabel("Supplier name").fill("Test supplier");
  await link.getByLabel("Qualified for this material").check();
  await link.getByLabel("Receipts before this run").fill("3");
  await link.getByText(/Open purchases/).click();
  for (const n of [1, 2]) {
    await click("Add open purchase");
    await link
      .getByLabel("Purchase ID")
      .last()
      .fill("PO-" + n);
    await link.getByLabel("Quantity (kg)").last().fill("10000");
    await link.getByLabel("Arrival (h)").last().fill(String(n));
  }
  await click("Use for deliveries");
  await expect(link.getByRole("alert")).toHaveCount(0);
  await expect(link.getByLabel("Stock material")).toBeDisabled();
  await click("Plan");
  await click("Orders");
  await page.locator("summary").filter({ hasText: "Delivery plan" }).click();
  await click("Inventory lots");
  await page
    .getByLabel("Filter planned deliveries by material")
    .selectOption("base");
  const lots = page.getByRole("region", { name: "Inventory lots" });
  await expect(lots.getByRole("article")).toHaveCount(2);
  await expect(lots).not.toContainText(/Inspection due|Outside sample/);
  await click("Simulation results");
  await expect(lots).toContainText("Receipt 4 · Outside sample");
  await expect(lots).toContainText("Receipt 5 · Inspection due");
  const fifth = lots.getByRole("article").filter({ hasText: "Receipt 5" });
  await fifth
    .locator("summary")
    .filter({ hasText: "Incoming inspection" })
    .click();
  await expect(fifth.getByText(/Take sample/)).toBeVisible();
  await expect(
    lots.getByRole("article").filter({ hasText: "Receipt 4" }),
  ).not.toContainText("Take sample");
});
