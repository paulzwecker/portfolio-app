import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("one truck uses a larger forklift load and its replay shows each completed trip", async ({
  page,
}) => {
  test.setTimeout(80000);
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
  await click("New product");
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Pallet trips");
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
  const count = { name: "Carriers per trip", exact: true };
  const shared = editor.getByRole("spinbutton", count);
  await expect(shared).toHaveValue("1");
  await expect(editor).toContainText("Duration applies per trip");
  await shared.fill("2");
  await shared.press("Escape");
  await expect(shared).toHaveValue("1");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(editor).toHaveCount(0);

  const linked = page.locator(".sc-box");
  await linked.getByText("Store received carriers · Shared defaults").click();
  const local = linked.getByRole("spinbutton", count);
  await expect(local).toHaveValue("");
  await local.fill("2");
  await local.press("Tab");
  await expect(linked).toContainText("Store received carriers · 1 local");
  await click("Close selection");

  await click("Test this process");
  const minute = page.getByLabel("Replay minute");
  await minute.press("Home");
  const view = page.getByRole("region", { name: "Schedule outlook" });
  await view.getByText("Cycle history · 0 complete · 0 active").click();
  await expect(view.getByText("No cycles started yet.")).toBeVisible();
  await minute.press("End");
  await expect(
    view.getByText("Cycle history · 4 complete · 0 active"),
  ).toBeVisible();
  const log = view.getByRole("list", { name: "Cycle history" });
  const trips = log.getByRole("listitem");
  await expect(trips).toHaveCount(4);
  const first = trips.filter({ hasText: "Trip 1 · IBC-01, IBC-02" });
  await expect(first).toContainText("Truck 1 · Store received carriers");
  await expect(first).toContainText("Warehouse forklift");
  await expect(first).toContainText("Load · 2000 kg");
  await expect(first).toContainText("Completed · 4 min");
  await expect(trips.filter({ hasText: "Trip 2 · EUR-01" })).toContainText(
    "Load · 390 kg",
  );
  expect(
    await log.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
});
