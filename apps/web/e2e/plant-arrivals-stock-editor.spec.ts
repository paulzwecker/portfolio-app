import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("a shared inspection and a local storage destination affect the intended cargo", async ({
  page,
}) => {
  test.setTimeout(80000);
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
  await click("New product");
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Warehouse quality");
  await click("Create product");
  await page
    .getByRole("button", { name: /^Add Truck arrivals · Example/ })
    .click();
  await page
    .getByRole("button", { name: "Open group · Gate to dock", exact: true })
    .first()
    .click();
  await click("Linked process settings");
  await click("Edit shared process");
  const editor = page.getByRole("dialog", { name: "Edit shared process" });
  await click("Store received carriers");
  const action = editor.getByRole("combobox", { name: "Stock action" });
  await expect(action).toHaveValue("store");
  await expect(
    editor.getByRole("combobox", { name: "Source manifest" }),
  ).toHaveValue("unload");
  const destination = editor.getByRole("combobox", {
    name: "Storage destination",
  });
  await expect(destination.locator("option:checked")).toHaveText(
    /Receiving store/,
  );
  await editor.getByText("Local resources", { exact: true }).click();
  await click("New storage destination");
  const name = editor.getByLabel("Resource name", { exact: true }).last();
  await name.fill("Quarantine aisle");
  await name.press("Tab");
  const capacity = editor.getByLabel("Capacity", { exact: true }).last();
  await capacity.fill("5");
  await capacity.press("Tab");
  await expect(destination.locator("option:checked")).toHaveText(
    /Quarantine aisle/,
  );
  await click("Close selection");
  await click("Inspect incoming material");
  await expect(action).toHaveValue("inspect");
  const chance = editor.getByLabel("Release chance (%)");
  await chance.fill("0");
  await chance.press("Tab");
  await expect(editor).toContainText("Rejection chance · 100%");
  await click("Apply to all");
  await expect(editor).toHaveCount(0);

  const linked = page.locator(".sc-box");
  await linked.getByText("Store received carriers · Shared defaults").click();
  const local = linked.getByRole("combobox", { name: "Storage / destination" });
  await expect(local.locator("option:checked")).toHaveText(/Quarantine aisle/);
  await local.selectOption({ label: "Receiving store" });
  await click("Close selection");
  await click("Test this process");
  await page.getByLabel("Replay minute").press("End");
  const view = page.getByRole("region", { name: "Schedule outlook" });
  await view
    .getByText("Storage & quality · 5 occupied slots · 0 units available")
    .click();
  const units = view.getByRole("list", { name: "Stock by unit" });
  await expect(units.getByText("Blocked", { exact: true })).toHaveCount(9);
  const rows = units.getByRole("listitem");
  await expect(
    rows.filter({ hasText: "Stored · Receiving store" }),
  ).toHaveCount(4);
  await expect(
    rows.filter({ hasText: "Stored · Quarantine aisle" }),
  ).toHaveCount(5);
  expect(
    await units.evaluate((list) => list.scrollWidth - list.clientWidth),
  ).toBeLessThan(3);
});
