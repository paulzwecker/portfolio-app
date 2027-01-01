import { openModel } from "./plant-navigation";
import { expect, test, type Page } from "@playwright/test";
import { legacyDraft } from "./site-builder-legacy";

test.beforeEach(legacyDraft);

const buttons = (page: Page) => (name: string) =>
  page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-or-leave/site-builder");
});

test("compare one resin batch, replay events and diagnose an unconnected product", async ({
  page,
}) => {
  const button = buttons(page);
  const result = page.getByRole("region", { name: "Result" });
  await button("Simulate").click();
  await button("Single batch").click();
  await expect(result).toContainText("Tue 10:15");
  await expect(result).toContainText("78 h 45 min");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  const position = page.getByRole("slider", { name: "Simulation time" });
  await expect(position).toHaveValue("0");
  await button("Next event").click();
  await expect(position).not.toHaveValue("0");

  await button("5 slots").click();
  await expect(result).toContainText("Tue 09:00");
  await expect(result).toContainText("75 min earlier");
  await button("Whole lot").click();
  await expect(result).toContainText("Blocked");
  await expect(result).toContainText("partial pickup");
  await button("Lab +21 h").click();
  await expect(result).toContainText("Tue 11:10");
  await expect(result).toContainText("55 min later");
  await button("Plant default").click();
  await expect(result).toContainText("Tue 10:15");

  await page.getByLabel("Simulate product").selectOption({ index: 1 });
  await expect(
    page.getByRole("heading", { name: "No runnable route" }),
  ).toBeVisible();
  await expect(result).toHaveCount(0);
  await button("Open processes").click();
  await expect(
    page.getByLabel("Product", { exact: true }).locator("option:checked"),
  ).toContainText("Boreal");
});

test("a simulated fifth pickup space leaves the saved site unchanged after reload", async ({
  page,
}) => {
  const button = buttons(page);
  const savedSite = () =>
    page.evaluate(() => localStorage.getItem("lean-or-leave.builder.v1"));
  await button("Mixer · M3").click();
  const width = page.getByLabel("Width", { exact: true });
  await width.fill("14");
  await width.press("Enter");
  await button("Close properties").click();
  const before = await savedSite();
  expect(before).not.toBeNull();

  await button("Simulate").click();
  await button("Single batch").click();
  await button("5 slots").click();
  await expect(page.getByRole("region", { name: "Result" })).toContainText(
    "Tue 09:00",
  );
  await page.reload();
  await button("Pickup point · AB1").click();
  await expect(page.getByLabel("Capacity", { exact: true })).toHaveValue("4");
  expect(await savedSite()).toEqual(before);
});

test("drums on pallets and moulds in crates each fit in one pickup", async ({
  page,
}) => {
  const button = buttons(page);
  const result = page.getByRole("region", { name: "Result" });
  const packing = page
    .getByRole("complementary")
    .filter({ has: button("Drums") });
  await button("Simulate").click();
  await button("Single batch").click();
  await button("Drums").click();
  await expect(packing).toContainText("7 Drums on 4 Pallets");
  await expect(packing).toContainText("last drum 20 kg");
  await expect(result).toContainText("Tue 09:00");

  await button("Moulds").click();
  await expect(packing).toContainText("Moulds in 2 Crates");
  await expect(result).toContainText("Tue 09:00");
  await button("Plant default").click();
  await expect(result).toContainText("Tue 10:15");
});

test("M3 output material packaging survives reload and sets the pickup demand in the simulation and on AB1", async ({
  page,
}) => {
  const button = buttons(page);
  await openModel(page, "Equipment editor");
  await expect(page.getByRole("heading", { name: "Mixer · M3" })).toBeVisible();
  await button("Create recipe").click();
  await page.getByRole("tab", { name: "Filling", exact: true }).click();
  await expect(page.getByLabel("Packaging after mixing")).toHaveCount(0);
  await button("Edit material").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Material name")).toHaveValue("Resin H1");
  await dialog.getByLabel("Quantity per container").fill("200");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".sbr-load:visible")).toContainText("500 kg · 3 ×");
  await page.reload();
  await button("Simulate").click();
  await button("Single batch").click();
  await expect(button("Plant default")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "Result" })).toContainText(
    "Tue 09:00",
  );

  await openModel(page, "Plant map");
  await button("Pickup point · AB1").click();
  await button("About Batch packaging").click();
  await expect(page.locator(".srk-help p:visible")).toContainText(
    "Material default at capacity · 3 containers · 3 slots",
  );
  await expect(page.locator(".srk-help p:visible")).toContainText(
    "500 kg · 3 containers · 3 slots",
  );
  await expect(page.getByLabel("Next receipt")).toHaveCount(0);
  await expect(page.getByLabel("Occupied", { exact: true })).toHaveValue("0");
});

test("the vehicle can constrain pickup independently of the staging area", async ({
  page,
}) => {
  const button = buttons(page);
  await expect(button("Simulate")).toBeVisible();
  await page.goto("/lean-or-leave/site-builder#simulation");
  await button("Drums").click();
  const limit = page.getByLabel("Limit pickup vehicle capacity");
  if (!(await limit.isVisible()))
    await page.getByText("Experiment settings", { exact: true }).click();
  await limit.check();
  await expect(page.getByRole("region", { name: "Result" })).toContainText(
    "Tue 10:15",
  );
  await page.getByText("Compare filling methods", { exact: true }).click();
  const table = page.getByRole("table");
  await expect(
    table.getByRole("row").filter({ hasText: "4 Pallets" }),
  ).toContainText("Tue 10:15");
  await expect(
    table.getByRole("row").filter({ hasText: "2 Crates" }),
  ).toContainText("Tue 09:00");
  await button("Moulds").click();
  await expect(page.getByRole("region", { name: "Result" })).toContainText(
    "Tue 09:00",
  );
  const box = page.getByLabel("Net per crate");
  await box.fill("200");
  await box.press("Enter");
  await button("Drums").click();
  await expect(
    table.getByRole("row").filter({ hasText: "3 Crates" }),
  ).toContainText("200 kg/crate");
  await button("Moulds").click();
  await expect(box).toHaveValue("200");
});

test("collect a pallet during filling and follow its journey after a lab hold", async ({
  page,
}) => {
  const button = buttons(page);
  await openModel(page, "Equipment editor");
  await button("Create recipe").click();
  await page.getByRole("tab", { name: "Filling", exact: true }).click();
  await button("Enable timed filling").click();
  const minutes = page.getByLabel("Minutes per container", { exact: true });
  await minutes.fill("20");
  await minutes.press("Enter");
  await button("Simulate").click();
  await button("Single batch").click();
  const replay = page.getByRole("region", { name: "Replay" });
  await replay.getByRole("button", { name: /^First pickup/ }).click();
  await expect(replay).toContainText("To pack 400 kg");
  await expect(replay).toContainText("In transit 100 kg");
  const verdict = page.getByRole("combobox", { name: "Lab result" });
  if (!(await verdict.isVisible()))
    await page.getByText("Experiment settings", { exact: true }).click();
  await verdict.selectOption("reject");
  await replay.getByRole("button", { name: /Hold/ }).click();
  await expect(replay).toContainText("To pack 200 kg");
  await expect(replay).toContainText("At pickup 200 kg");
  await expect(replay).toContainText("In transit 100 kg");
  await replay.getByRole("slider").press("End");
  await expect(replay).toContainText("Frozen on hold 100 kg");
  await expect(replay).toContainText("In transit 0 kg");
  await expect(replay.getByRole("button", { name: /Mixer free/ })).toHaveCount(
    0,
  );
  expect(
    await replay.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});
