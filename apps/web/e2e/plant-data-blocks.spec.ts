import { test, expect, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function add(page: Page, name: string) {
  await page.getByLabel("Search components").fill(name);
  await page
    .getByRole("button", { name: new RegExp("^Add " + name + " ·") })
    .first()
    .click();
}

test("a material coverage check reads stock and demand, and compares inputs in connection order", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
  await page.getByLabel("Product", { exact: true }).selectOption("h1-a-c");
  const click = (name: string) => button(page, name).click();
  await add(page, "Check material coverage");
  await click("Open group · Check material coverage");
  await click("Read inventory");
  await expect(
    page.getByRole("combobox", { name: "Read from", exact: true }),
  ).toHaveValue("inventory");
  await expect(
    page.getByRole("combobox", { name: "Material", exact: true }),
  ).toHaveValue("base");
  await expect(page.getByLabel("Duration (min)", { exact: true })).toHaveCount(
    0,
  );
  await expect(button(page, "States")).toHaveCount(0);
  await click("Close selection");
  await click("Material available?");
  const comparison = page.getByRole("combobox", {
    name: "Comparison",
    exact: true,
  });
  await expect(comparison).toHaveValue("gte");
  await expect(
    page.getByText("Read inventory ≥ Read material demand", { exact: true }),
  ).toBeVisible();
  await click("Swap inputs");
  await expect(
    page.getByText("Read material demand ≥ Read inventory", { exact: true }),
  ).toBeVisible();
  await click("Swap inputs");
  await click("Close selection");
  await click("Test group");
  const trial = page.getByRole("dialog", { name: "Test group", exact: true });
  await expect(trial).toContainText("Complete · 0 min");
  await expect(trial).toContainText(/kg ≥ .*kg · (Yes|No)/);
  const first = (await trial.innerText()).includes("Stock covers demand");
  await click("Close group test");
  await click("Material available?");
  await comparison.selectOption("lt");
  await click("Close selection");
  await click("Test group");
  await expect(trial).toContainText(
    first ? "Report shortfall" : "Stock covers demand",
  );
  await expect(trial).not.toContainText(
    first ? "Stock covers demand" : "Report shortfall",
  );
});

test("a new data read and a fixed threshold route a blank process", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await click("New product");
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Read and compare");
  await click("Create product");
  await add(page, "Read elapsed time");
  await click("Close selection");
  await add(page, "Compare");
  await page.getByLabel("Compare with").selectOption("limit");
  await page
    .getByRole("combobox", { name: "Comparison", exact: true })
    .selectOption("lt");
  await page.getByLabel("Comparison value").fill("0.5");
  await page.getByLabel("Comparison value").press("Tab");
  await page
    .getByLabel("Connect input 1")
    .selectOption({ label: "Read elapsed time" });
  await expect(
    page.getByText("Read elapsed time < 0.5", { exact: true }),
  ).toBeVisible();
  await click("Close selection");
  for (const [outcome, name] of [
    ["Yes", "Fast path"],
    ["No", "Slow path"],
  ]) {
    await add(page, "Activity");
    await page.getByLabel("Block name").fill(name);
    await page.getByLabel("Block name").press("Tab");
    await click("Close selection");
    await click("Connect from Compare · " + outcome);
    await click(name);
    await click("Close selection");
  }
  await expect(page.locator(".ve-validation")).toHaveCount(0);
  await click("Test this process");
  await expect(
    page.locator(".ps-lanes button").filter({ hasText: "Fast path" }),
  ).toHaveAttribute("data-state", "done");
  await expect(
    page.locator(".ps-lanes button").filter({ hasText: "Slow path" }),
  ).toHaveAttribute("data-state", "skipped");
});
