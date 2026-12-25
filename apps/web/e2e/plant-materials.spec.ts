import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";

test("Materials filters the catalogue and saves a receipt rule, slot size and test plan", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await openModel(page, "Materials");
  const table = page.getByRole("table", { name: "Materials" });
  if (isMobile) await button("Full table").click();
  await button("Sort by Containers per slot").click();
  await expect(
    table.getByRole("columnheader").filter({ hasText: "Containers per slot" }),
  ).toHaveAttribute("aria-sort", "descending");
  await button("Filter Containers per slot").click();
  const filter = page.getByRole("dialog", {
    name: "Filter Containers per slot",
  });
  await filter.getByRole("spinbutton", { name: "Minimum" }).fill("25");
  await filter.getByRole("button", { name: "Done" }).click();
  await expect(button("Additive · Edit")).toBeVisible();
  await expect(button("Base resin · Edit")).toHaveCount(0);
  await button("Remove Containers per slot filter").click();
  const search = page.getByRole("searchbox", { name: "Search materials" });
  await search.fill("Base resin");
  await button("Base resin · Edit").click();
  const edit = page.getByRole("dialog", { name: "Edit material" });
  await expect(edit.getByLabel("Material type")).toHaveValue("raw");
  await expect(edit.getByLabel("Containers per slot")).toHaveValue("2");
  await expect(edit.getByLabel("Delivery lead time (days)")).toHaveValue("10");
  await edit.getByLabel("Containers per slot").fill("3");
  await expect(edit.getByText("600 kg per slot")).toBeVisible();
  await edit.getByLabel("Delivery lead time (days)").fill("8");
  await edit.locator("summary").filter({ hasText: "Test plan" }).click();
  await expect(edit.getByLabel("Test trigger")).toHaveValue("receipt");
  await edit.getByLabel("Test frequency").selectOption("order");
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(button("Base resin · Edit")).toContainText(
    "After receipt · Per order",
  );
  const plan = page.locator(".sb-receipts summary");
  await button("View delivery plan in Orders →").click();
  const firstDelivery = page
    .getByRole("region", { name: "Planned deliveries" })
    .getByRole("row")
    .filter({
      has: page.getByRole("rowheader", { name: "Base resin", exact: true }),
    })
    .first();
  await expect(firstDelivery.getByRole("cell").first()).toHaveText("Day -8");
  await expect(firstDelivery.getByRole("cell").last()).toHaveText("3");
  await plan.click();
  await openModel(page, "Materials");
  await button("Base resin · Edit").click();
  await expect(edit.getByLabel("Containers per slot")).toHaveValue("3");
  await expect(edit.getByLabel("Delivery lead time (days)")).toHaveValue("8");
  await edit.getByLabel("Material type").selectOption("wip");
  await expect(edit.getByLabel("Delivery lead time (days)")).toHaveCount(0);
  await edit.getByRole("button", { name: "Close" }).click();
});
