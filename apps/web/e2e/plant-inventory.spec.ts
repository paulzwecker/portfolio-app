import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("Comet reserves one confirmed delivery, then traces it to the mixer", async ({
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
  await link.getByLabel("Inbound delay").fill("2");
  await link.getByText(/Open purchases/).click();
  await click("Add open purchase");
  await link.getByLabel("Purchase ID").fill("PO-19");
  await link.getByLabel("Quantity (kg)").fill("10000");
  await link.getByLabel("Arrival (h)").fill("1");
  await click("Use for deliveries");
  await expect(link.getByRole("alert")).toHaveCount(0);
  await expect(link.getByLabel("Stock material")).toBeDisabled();
  await expect(link.getByLabel("Purchase ID")).toHaveValue("PO-19");
  await expect(connections).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  // This trace requires a released receipt. A generated block ID affects the
  // seeded inspection result, so the default probabilities may quarantine it.
  await click("Close selection");
  await click("Open group · Receiving");
  await click("Laboratory test");
  for (const [i, chance] of ["100", "0", "0"].entries()) {
    const field = page.getByLabel("Chance " + (i + 1) + " (%)", {
      exact: true,
    });
    await field.fill(chance);
    await field.press("Tab");
  }
  await expect(page.getByText("100% of 100%")).toBeVisible();
  await click("Close selection");
  await click("Plan");
  await click("Orders");
  await page.locator("summary").filter({ hasText: "Delivery plan" }).click();
  await click("Inventory lots");
  await page
    .getByLabel("Filter planned deliveries by material")
    .selectOption("base");
  const lots = page.getByRole("region", { name: "Inventory lots" });
  await expect(lots.getByRole("article")).toHaveCount(1);
  await expect(lots).toContainText("Confirmed order PO-19");
  await expect(lots).not.toContainText("released");
  await click("Simulation results");
  await expect(lots).toContainText("released");
  await expect(lots).toContainText("A01-1-mix");
  await click("Simulate");
  await click("Replay");
  await click("Lot tracking");
  await page.getByLabel("Select lot").selectOption("A01-1");
  const trace = page.getByRole("region", { name: "Material supply" });
  await expect(trace).toContainText("PO-19");
  await expect(trace).toContainText("Mon 09:00");
  await expect(trace).toContainText("Issued");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("linked Receiving uses the plant store and guards purchases on a material change", async ({
  page,
}) => {
  test.setTimeout(80000);
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await click("Product flow");
  await page.getByRole("button", { name: /^Add Receiving · Linked/ }).click();
  const material = page.getByRole("combobox", {
    name: "Material",
    exact: true,
  });
  await material.selectOption("base");
  await page.getByLabel("Storage / destination").selectOption("stock");
  const link = page.getByRole("form", { name: "Inventory link" });
  await expect(link).toBeVisible();
  await click("Use for deliveries");
  await expect(page.getByText("Linked inventory")).toBeVisible();
  await click("Remove this use");
  const removal = page.getByRole("dialog", { name: "Review group removal" });
  await expect(removal).toContainText("Disconnect");
  await expect(
    removal.getByRole("button", { name: "Remove linked instance" }),
  ).toBeDisabled();
  await removal.getByRole("button", { name: "Cancel" }).click();
  await material.selectOption("paper");
  await expect(
    page.getByRole("alert").filter({ hasText: "assigned to another material" }),
  ).toBeVisible();
  await material.selectOption("base");
  await expect(page.getByText("Linked inventory")).toBeVisible();
  await click("Plan");
  await click("Orders");
  await page.locator("summary").filter({ hasText: "Delivery plan" }).click();
  await click("Inventory lots");
  await page
    .getByLabel("Filter planned deliveries by material")
    .selectOption("base");
  const lots = page.getByRole("region", { name: "Inventory lots" });
  await expect(lots).not.toContainText("released");
  await click("Simulation results");
  await expect(lots).toContainText("released");
  await expect(lots).toContainText("A01-1-mix");
});

test("Receiving opens the product flow and disconnecting restores the default", async ({
  page,
}) => {
  test.setTimeout(80000);
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await click("Product flow");
  await click("Open plant workflow · Receiving");
  await click("Add material flow to product");
  const link = page.getByRole("form", { name: "Inventory link" });
  await expect(link).toBeVisible();
  await link.getByLabel("Stock material").selectOption("base");
  await link.getByLabel("Stock location").selectOption("stock");
  await click("Use for deliveries");
  await expect(link.getByLabel("Stock material")).toBeDisabled();
  await click("Close selection");
  await click("Level properties");
  await expect(page.getByText("Group interfaces · 0")).toBeVisible();
  await click("Disconnect inventory");
  await expect(link.getByLabel("Stock material")).toBeEnabled();
  await expect(link.getByText("Use for deliveries")).toBeEnabled();
});

test("a loose Goods receipt remains an independent, editable step", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
  await page.getByLabel("Search components").fill("Goods receipt");
  await page
    .getByRole("button", { name: /^Add Goods receipt/ })
    .first()
    .click();
  await expect(page.getByText("Build material flow")).toHaveCount(0);
  await expect(
    page.getByText("Library → Starter processes → Material flow"),
  ).toBeVisible();
  await page.getByLabel("Block name").fill("My receipt");
  await page.getByLabel("Block name").press("Tab");
  await page.getByRole("button", { name: "Close selection" }).click();
  await expect(
    page.getByRole("button", { name: "My receipt", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open group · Material flow" }),
  ).toHaveCount(0);
});
