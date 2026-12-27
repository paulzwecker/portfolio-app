import { openModel } from "./plant-navigation";
import { test, expect } from "@playwright/test";

test("a product flow can be edited in context and reused in a new product model", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await openModel(page, "Processes");
  const product = page.getByLabel("Product", { exact: true });
  await product.selectOption("h1-b-g");
  const inspector = page.getByRole("complementary", {
    name: "Operation properties",
  });
  await expect(inspector).toHaveCount(0);
  await page
    .getByLabel("Operations", { exact: true })
    .selectOption({ label: "Resin H1 mixing" });
  await expect(
    inspector.getByRole("button", { name: "Operation", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await button("Delivery routes").click();
  await expect(button("Delivery routes")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(button("Bill of materials")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await button("Flows").click();
  await button("Information flow").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Label", { exact: true }).fill("Notify quality team");
  await dialog.getByLabel("Role as Destination").fill("Quality desk");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.locator(".sbp-handoffs").getByText("Notify quality team"),
  ).toBeVisible();
  const back = button("Back to flowchart");
  if (await back.isVisible()) await back.click();
  await expect(button("Flow map")).toHaveCount(0);
  await expect(product).toHaveValue("h1-b-g");
  await page.getByLabel("Station in focus").selectOption("asset:M1");
  await expect(
    page.getByRole("button", { name: /Edit flow · Notify quality team/ }),
  ).toBeVisible();
  await button("Whole process").click();
  await page
    .getByLabel("Operations", { exact: true })
    .selectOption({ label: "Preheating" });
  await expect(page.getByText(/for all products/)).toBeVisible();
  await button("Back to process").click();
  await expect(product).toHaveValue("h1-b-g");
  await button("Process variants").click();
  await expect(page.getByLabel("Product to model")).toHaveValue("h1-b-g");
  await page.getByLabel("New model name").fill("Inspect release");
  await button("Create model").click();
  await button("Process variants").click();
  await expect(
    page.getByLabel("Select a process model").locator("option:checked"),
  ).toHaveText(/Inspect release/);
  await button("Close variants").click();
  await page.getByLabel("Search components").fill("Notify quality team");
  await page.getByRole("button", { name: /^Add Notify quality team/ }).click();
  await expect(page.getByLabel("Block name")).toHaveValue(
    "Notify quality team",
  );
  await expect(page.getByLabel("Recipient", { exact: true })).toHaveValue(
    "Quality desk",
  );
  await button("Close selection").click();
  await expect(product).toHaveValue("h1-b-g");
  await button("Process variants").click();
  await expect(
    page.getByLabel("Select a process model").locator("option:checked"),
  ).toHaveText(/Inspect release/);

  await button("Close variants").click();
  await button("Test this process").click();
  await expect(
    page.getByLabel("Process model", { exact: true }).locator("option:checked"),
  ).toHaveText(/Inspect release/);
  await expect(page.getByText("Scenario inputs")).toHaveCount(0);
  await openModel(page, "Processes");
  await expect(product).toHaveValue("h1-b-g");
});
