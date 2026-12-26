import { openModel } from "./plant-navigation";
import { test, expect, type Page } from "@playwright/test";

const click = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
const product = (page: Page) => page.getByLabel("Product", { exact: true });

async function create(page: Page, name: string) {
  await click(page, "New product");
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill(name);
  await click(page, "Create product");
  await page.getByRole("button", { name: /^Add Receiving · Linked/ }).click();
  await expect(
    page.getByRole("button", { name: "Edit shared process" }),
  ).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
});

test("one reviewed edit updates two products while a detached copy keeps its own timing", async ({
  page,
}) => {
  test.setTimeout(80000);
  await create(page, "Detached");
  page.once("dialog", (d) => d.accept());
  await click(page, "Detach this use");
  await create(page, "First");
  const destination = page.getByLabel("Storage / destination");
  await destination.selectOption({ index: 2 });
  const stored = await destination.inputValue();
  await create(page, "Second");
  await expect(destination).toHaveValue("");
  const affected = page.locator(".sc-affected");
  await expect(affected).toContainText("First, Second");
  await expect(affected).not.toContainText("Detached");
  await click(page, "Edit shared process");
  const edit = page.getByRole("dialog", { name: "Edit shared process" });
  await expect(edit).toContainText("First, Second");
  await expect(edit).not.toContainText("Detached");
  await click(page, "Release stock");
  await click(page, "Transitions");
  await edit.getByText("Edit transition", { exact: true }).first().click();
  await click(page, "Insert block between");
  await page
    .getByPlaceholder("e.g. Load oven")
    .fill("Confirm delivery documents");
  await click(page, "Insert");
  await page.getByLabel("Duration (min)").fill("20");
  await page.getByLabel("Duration (min)").press("Tab");
  await click(page, "Apply to all");
  await expect(edit).toHaveCount(0);
  await click(page, "Close selection");
  await expect(
    page.getByRole("button", {
      name: "Confirm delivery documents",
      exact: true,
    }),
  ).toBeVisible();
  await product(page).selectOption({ label: "First" });
  await click(page, "Open group · Receiving");
  await expect(
    page.getByRole("button", {
      name: "Confirm delivery documents",
      exact: true,
    }),
  ).toBeVisible();
  await click(page, "Linked process settings");
  await expect(destination).toHaveValue(stored);
  await click(page, "Edit shared process");
  await click(page, "Confirm delivery documents");
  await expect(page.getByLabel("Duration (min)")).toHaveValue("20");
  await page.getByLabel("Block name").fill("Discard me");
  await click(page, "Cancel");
  await click(page, "Close selection");
  await expect(
    page.getByRole("button", {
      name: "Confirm delivery documents",
      exact: true,
    }),
  ).toBeVisible();
  await product(page).selectOption({ label: "Detached" });
  await click(page, "Open group · Receiving");
  await expect(
    page.getByRole("button", { name: "Release stock", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Confirm delivery documents",
      exact: true,
    }),
  ).toHaveCount(0);
});

test("open one group within another, keeping other stages collapsed and the model untouched", async ({
  page,
}) => {
  await click(page, "Expand group · Resin production");
  await click(page, "Expand group · Preparation");
  await expect(
    page.getByRole("button", {
      name: "Open group · Film production",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open group · Preheating", exact: true }),
  ).toBeVisible();
  await click(page, "Collapse group · Preparation");
  await expect(
    page.getByRole("button", { name: "Open group · Preheating", exact: true }),
  ).toHaveCount(0);
  await click(page, "Collapse group · Resin production");
  await expect(
    page.getByRole("button", { name: "Undo", exact: true }),
  ).toBeDisabled();
});
