import { test, expect } from "@playwright/test";

test("a product flow can be edited in context and reused in a new product model", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Processes").click();
  const product = page.getByLabel("Product", { exact: true });
  await product.selectOption("h1-b-g");
  await button("Resin H1 mixing").click();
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
  await button("Model this product").click();
  await expect(page.getByLabel("Product to model")).toHaveValue("h1-b-g");
  await page.getByLabel("New model name").fill("Inspect release");
  await button("Create model").click();
  await expect(
    page.getByLabel("Select a process model").locator("option:checked"),
  ).toHaveText(/Inspect release/);
  await button("Reuse").click();
  await dialog.getByLabel("Find a component").fill("Notify quality team");
  await dialog.getByRole("button", { name: "Insert copy" }).click();
  await expect(page.getByLabel("Block name")).toHaveValue(
    "Notify quality team",
  );
  await expect(page.getByLabel("Recipient", { exact: true })).toHaveValue(
    "Quality desk",
  );
  await button("Product route").click();
  await expect(product).toHaveValue("h1-b-g");
  await button("Function blocks").click();
  await expect(
    page.getByLabel("Select a process model").locator("option:checked"),
  ).toHaveText(/Inspect release/);
});
