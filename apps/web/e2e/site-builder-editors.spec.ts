import { openModel } from "./plant-navigation";
import { expect, test, type Page } from "@playwright/test";
import { legacyDraft } from "./site-builder-legacy";

test.beforeEach(legacyDraft);

const buttons = (page: Page) => (name: string) =>
  page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-or-leave/site-builder");
});

test("qualified machines own separate recipes and crew-specific resin transitions", async ({
  page,
}) => {
  const button = buttons(page);
  await openModel(page, "Equipment editor");
  await page.getByRole("tab", { name: "Changeover matrix" }).click();
  await expect(
    page.getByRole("button", { name: /H1 to H2 .*total 60 min/ }),
  ).toBeVisible();
  await page.getByLabel("Changeover crew").selectOption("3");
  await expect(
    page.getByRole("button", { name: /H1 to H2 .*total 45 min/ }),
  ).toBeVisible();
  await button("Add equipment").click();
  await page.getByLabel("Equipment name").fill("Test mixer");
  await button("Add").click();
  const details = page.getByRole("tab", { name: "Equipment details" });
  const recipes = page.getByRole("tab", { name: "Recipes & BOM" });
  await details.click();
  const qualification = page.getByRole("checkbox", {
    name: "Comet · H1 · Resin H1 mixing",
  });
  await qualification.check();
  await recipes.click();
  await button("Create recipe").click();
  const ingredient = page.getByLabel("Quantity Base resin A");
  await ingredient.fill("399.5");
  await ingredient.press("Enter");
  await page.getByRole("tab", { name: "Procedure", exact: true }).click();
  await expect(
    page.getByText("Staffing by phase", { exact: true }),
  ).toHaveCount(0);
  const staffing = page.getByLabel(/^Staffing for /).first();
  await staffing.selectOption("continuous");
  await openModel(page, "Materials");
  await openModel(page, "Equipment editor");
  await expect(ingredient).toHaveValue("399.5");
  await expect(staffing).toHaveValue("continuous");
  await details.click();
  await qualification.uncheck();
  await expect(ingredient).toHaveCount(0);
  await button("Undo").click();
  await recipes.click();
  await expect(ingredient).toHaveValue("399.5");
  await expect(staffing).toHaveValue("continuous");
  await button("Go to map").click();
  await expect(page.getByLabel("Label", { exact: true })).toHaveValue(
    "Test mixer",
  );
});

test("stored container data is shared across the catalog, pickup packaging and BOM", async ({
  page,
}) => {
  const button = buttons(page);
  await openModel(page, "Plant map");
  await button("Pickup point · AB1").click();
  await expect(page.getByText("Check capacity")).toHaveCount(0);
  await openModel(page, "Materials");
  await button("Resin H1 · Edit").click();
  await page.getByLabel("Material name").fill("Resin Alpha");
  await page.getByLabel("Quantity per container").fill("125");
  await page
    .locator(".sbm-plan summary")
    .filter({ hasText: "Handling & delivery" })
    .click();
  await page.getByLabel("Preheating time (h)").fill("1.5");
  await expect(button("Remove")).toBeDisabled();
  await button("Save").click();
  await page.reload();
  await button("Pickup point · AB1").click();
  await expect(
    page.getByLabel("Material at location").locator("option:checked"),
  ).toHaveText("Resin Alpha");
  await button("About Batch packaging").click();
  await expect(
    page.getByText(/Material default at capacity · 4 containers/),
  ).toBeVisible();
  await expect(page.getByLabel("Occupied", { exact: true })).toHaveValue("0");
  await openModel(page, "Processes");
  await button("Top film").click();
  await expect(page.getByLabel("Quantity Resin Alpha")).toHaveValue("40");
});

test("records a material with distinct handling times and assigns it to a Kanban area", async ({
  page,
}) => {
  const button = buttons(page);
  await openModel(page, "Materials");
  await button("Add material").click();
  await page.getByLabel("Material name").fill("Test material");
  await page.getByLabel("Container", { exact: true }).fill("Cartridge");
  await page.getByLabel("Storage conditions").fill("Test storage");
  await page
    .locator(".sbm-plan summary")
    .filter({ hasText: "Storage requirements" })
    .click();
  await page.getByRole("checkbox", { name: "Toxic" }).check();
  await page
    .locator(".sbm-plan summary")
    .filter({ hasText: "Handling & delivery" })
    .click();
  await page.getByLabel("Thawing time (h)").fill("18");
  await page.getByLabel("Preheating time (h)").fill("2");
  await page.getByLabel("Outtime (h)").fill("100");
  await button("Save").click();
  await expect(
    page.getByRole("row").filter({ has: button("Test material · Edit") }),
  ).toContainText("Toxic");
  await openModel(page, "Plant map");
  if (await button("Open Blocks").isVisible())
    await button("Open Blocks").click();
  await button("Objects").click();
  await page.getByRole("button", { name: /^Kanban Kanban/ }).click();
  await page
    .getByLabel("Material at location")
    .selectOption({ label: "Test material" });
  await expect(page.getByText(/Reorder level reached/)).toBeVisible();
  await expect(
    page.getByText(/does not trigger a replenishment order/),
  ).toBeVisible();
  await openModel(page, "Materials");
  await button("Test material · Edit").click();
  await page
    .locator(".sbm-plan summary")
    .filter({ hasText: "Storage requirements" })
    .click();
  await expect(page.getByRole("checkbox", { name: "Toxic" })).toBeChecked();
  await expect(page.getByLabel("Outtime (h)")).toHaveValue("100");
  await expect(button("Remove")).toBeDisabled();
});

test("a faster message saves only the wait beyond physical transport", async ({
  page,
}) => {
  const button = buttons(page);
  await openModel(page, "Processes");
  await button("Resin H1 mixing").click();
  await button("Sample").click();
  await expect(page.getByText("70 min", { exact: true })).toBeVisible();
  await page.getByLabel("Channel", { exact: true }).selectOption("digital");
  await expect(page.getByText("70 min", { exact: true })).toBeVisible();
  const message = page.getByLabel("Notification time in minutes");
  await message.fill("0");
  await message.press("Enter");
  await expect(page.getByText("65 min", { exact: true })).toBeVisible();
  await expect(page.getByText("130 min", { exact: true })).toBeVisible();
});

test("follows material and information flows and keeps the sample plan as their shared source", async ({
  page,
}) => {
  const button = buttons(page);
  await openModel(page, "Processes");
  await expect(page.getByLabel("Station in focus")).toHaveValue("");
  await page.getByLabel("Station in focus").selectOption("asset:M2");
  const probe = button("Open sample flow · Sample notification · M2 → Y and Z");
  await probe.click();
  const delay = page.getByLabel("Notification time in minutes");
  await delay.fill("9");
  await delay.press("Enter");
  const back = button("Back to flowchart");
  if (await back.isVisible()) await back.click();
  await expect(page.getByLabel("Station in focus")).toHaveValue("asset:M2");
  await expect(probe).toContainText("9 min");
  await page.getByLabel("Station in focus").selectOption("asset:M3");
  await button("Information flow").click();
  await page.getByLabel("Label", { exact: true }).fill("Notify lot");
  await page.getByLabel("Destination", { exact: true }).selectOption("");
  await page.getByLabel("Role as Destination").fill("Shift lead");
  await page.getByLabel("Channel", { exact: true }).selectOption("digital");
  await page.getByLabel("people", { exact: true }).fill("0");
  await button("Save").click();
  await button("Shift lead · Focus on · Notify lot").click();
  const info = button("Edit flow · Notify lot · M3 → Shift lead");
  await expect(info).toContainText("Digital");
  await info.click();
  await button("Remove flow").click();
  await button("Delete").click();
  await expect(info).toHaveCount(0);
  await button("Undo").click();
  await expect(info).toBeVisible();
  await page.getByLabel("Station in focus").selectOption("asset:F1");
  await button("Edit flow · Stage resin · Thaw → F1").click();
  const supply = page.getByRole("combobox", { name: "Supply", exact: true });
  await supply.selectOption("kanban");
  await expect(supply).toHaveAccessibleDescription(
    /does not change delivery timing/,
  );
  await button("Save").click();
  await page.reload();
  await openModel(page, "Processes");
  await page.getByLabel("Station in focus").selectOption("asset:F1");
  await expect(button("Edit flow · Stage resin · Thaw → F1")).toContainText(
    "Kanban",
  );
  await page.getByLabel("Product", { exact: true }).selectOption("b");
  await expect(button("Edit flow · Stage resin · Thaw → F1")).toHaveCount(0);
});
