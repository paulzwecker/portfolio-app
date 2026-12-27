import { openModel } from "./plant-navigation";
import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

const leadTime = (page: Page) =>
  page
    .getByRole("region", { name: "Process bottleneck analysis" })
    .locator(".ps-numbers b")
    .first();
const inputs = (page: Page) =>
  page.locator("summary").filter({ hasText: "Scenario inputs" });
test("The Plant exposes the reference week and distinguishes output from capacity in the following year", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await button(page, "Simulate").click();
  await button(page, "Baseline").click();
  const week = page.getByRole("region", { name: "Baseline week" });
  const forecast = page.getByRole("region", {
    name: "Next year’s capacity plan",
  });
  const peak = forecast.getByRole("status");
  const metric = (name: string) =>
    week.locator("dl > div").filter({ hasText: name }).locator("dd");
  await expect(metric("OTIF")).toHaveText("84 %");
  await expect(week).toContainText("21 of 25 on time");
  await expect(metric("F2")).toHaveText("43.1 %");
  await expect(metric("T2")).toHaveText("37.9 %");
  await expect(peak).toContainText("M2 · 106 %");
  await expect(peak).toContainText("short");
  await button(page, "+2 relief operators").click();
  await expect(week).toContainText("165 min → 0 min");
  await expect(metric("Released area")).toHaveText("64,000 m²");
  await expect(peak).toContainText("M2 · 106 %");
  await forecast.getByLabel("Move H2 lots from M2 to M1").selectOption("2");
  await expect(peak).toContainText("M2 · 95.8 %");
  await expect(peak).toContainText("free");
  await expect(metric("OTIF")).toHaveText("84 %");
  await button(page, "Explore week").click();
  await expect(
    page.getByRole("region", { name: "Weekly results" }),
  ).toContainText("21 / 25");
  await button(page, "Leave experiment").click();
  await expect(
    page.getByRole("heading", { name: "Production week", exact: true }),
  ).toBeVisible();
});

test("a visitor groups a heating activity, changes its state machine and compares the bypass in the same model", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await page.getByRole("button", { name: "Product flow", exact: true }).click();
  const editor = page.getByRole("region", {
    name: "Function blocks and state machines",
  });
  const report = page.getByRole("region", {
    name: "Process bottleneck analysis",
  });
  const duration = leadTime(page);
  const heat = button(page, "Hold temperature");
  const group = "Time in oven";
  await click("Process variants");
  await expect(
    page.getByLabel("Select a process model").locator("option:checked"),
  ).toContainText("M2 · F2 · T2");
  await click("Close variants");
  await expect(duration).toHaveCount(0);
  await expect(button(page, "Bottleneck analysis")).toHaveCount(0);
  await expect(page.getByLabel("Use team from")).toHaveCount(0);
  await expect(button(page, "Run")).toHaveCount(0);
  await click("Test this process");
  await expect(button(page, "Simulate")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(duration).toHaveText("49 h 25 min");
  await click("Edit model");
  for (const name of ["Resin production", "Preparation", "Preheating"])
    await click("Open group · " + name);
  await click("New group");
  const dialog = page.getByRole("dialog", { name: "New group" });
  await dialog.getByLabel("Name", { exact: true }).fill(group);
  await dialog.getByRole("checkbox", { name: "Hold temperature" }).check();
  await click("Create group");
  await expect(editor.getByRole("navigation")).toContainText(group);
  await heat.click();
  await click("States");
  await click("Add state");
  await expect(editor.getByLabel("Minutes in state")).toHaveValue("480");
  await click("Add state");
  const state = editor.locator("details[open]").filter({ hasText: "State 2" });
  await state.getByLabel("State name").fill("Reheating");
  await state.getByLabel("State name").press("Enter");
  const minutes = editor.getByRole("spinbutton", {
    name: "Minutes in state",
  });
  await minutes.fill("15");
  await minutes.press("Enter");
  await click("Test this process");
  await expect(duration).toHaveText("49 h 40 min");
  await click("Undo");
  await expect(duration).toHaveText("49 h 25 min");
  await click("Redo");
  await expect(duration).toHaveText("49 h 40 min");
  const row = report
    .locator(".ps-lanes button")
    .filter({ hasText: "Hold temperature" });
  await expect(row).toContainText("8 h 15 min");
  await row.click();
  await expect(report.locator("aside")).toContainText("Reheating");
  await inputs(page).click();
  await page
    .getByRole("combobox", { name: "Preheating", exact: true })
    .selectOption("direct");
  await expect(row).toContainText("Skipped");
  await expect(duration).toHaveText("41 h 5 min");
  await page.getByText("View path through the model").click();
  const path = page.getByRole("region", { name: "Process path" });
  for (const name of ["Resin production", "Preparation", "Preheating", group])
    await path.getByRole("button", { name: "Open group · " + name }).click();
  await expect(
    path.getByRole("button", { name: /Hold temperature/ }),
  ).toContainText("Skipped");
  await expect(path.getByRole("button", { name: "New group" })).toHaveCount(0);
  await report
    .locator("aside")
    .getByRole("button", { name: "Hold temperature" })
    .click();
  await expect(editor.getByRole("navigation")).toContainText(group);
  await expect(button(page, "Model")).toHaveAttribute("aria-pressed", "true");
  await expect(heat).toBeVisible();
  await click("Transitions");
  await expect(
    editor.getByRole("complementary", { name: "Process properties" }),
  ).toContainText("Unload oven");
  await editor
    .getByRole("complementary", { name: "Process properties" })
    .getByRole("button", { name: /Unload oven/ })
    .click();
  await expect(editor.getByLabel("Block name")).toHaveValue("Unload oven");
  await expect(editor.getByRole("navigation")).not.toContainText(group);
  expect(
    await editor.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await click("Test this process");
  await expect(duration).toHaveText("41 h 5 min");
  await click("Edit model");
  await expect(editor.getByLabel("Block name")).toHaveValue("Unload oven");
  await page.reload();
  await click("Product flow");
  await expect(editor.getByLabel("Jump to block")).not.toContainText(group);
  await click("Test this process");
  await expect(duration).toHaveText("49 h 25 min");
});

test("the map finds linked activities and a new signal can hold and release the process", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
  await page.getByLabel("Product", { exact: true }).selectOption("h2-a-c");
  await click("Open group · Resin production");
  await click("Open group · Preparation");
  await click("Prepare mixer");
  await click("Show on plant map");
  await expect(page.getByLabel("Label", { exact: true })).toHaveValue("M2");
  await page
    .locator(".v7-links summary")
    .filter({ hasText: "M2 · F2" })
    .click();
  await click("Make resin");
  await expect(page.getByLabel("Block name")).toHaveValue("Make resin");
  await click("Transitions");
  await page
    .locator(".ve-path")
    .filter({ hasText: "Drop off containers" })
    .getByText("Edit transition")
    .click();
  await click("Insert block between");
  const dialog = page.getByRole("dialog", { name: "New block" });
  await dialog.getByLabel("Name", { exact: true }).fill("Approve filling");
  await dialog.getByRole("button", { name: /^Wait/ }).click();
  await click("Insert");
  const signal = page.getByLabel("Wait for signal");
  await signal.fill("Batch release");
  await signal.press("Enter");
  await click("Test this process");
  await expect(page.getByText("Time until blocked")).toBeVisible();
  await expect(
    page.locator(".ps-lanes button").filter({ hasText: "Approve filling" }),
  ).toContainText("Blocked");
  await inputs(page).click();
  await page.getByLabel("Initial signals").fill("Batch release");
  await expect(leadTime(page)).toHaveText("49 h 25 min");
  await page.getByLabel("Max. working at once").selectOption("1");
  await expect(page.getByText("Time until blocked")).toBeVisible();
  await page.getByLabel("Max. working at once").selectOption("4");
  await expect(leadTime(page)).toHaveText("49 h 25 min");
});

test("the product rule and team matrix act on the same short training model", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#week");
  await button(page, "Bottleneck analysis").click();
  await page
    .getByLabel("Process model", { exact: true })
    .selectOption("training");
  await expect(page.getByText(/4 of 24/)).toBeVisible();
  await page.getByLabel("Use team from").selectOption("Nacht");
  await expect(page.getByText(/night shift/)).toBeVisible();
  await page.getByLabel("Use team from").selectOption("Früh");
  await inputs(page).click();
  const product = page.getByLabel("Product for decision rules");
  const crew = page.getByLabel("Max. working at once");
  await product.selectOption("h2-a-c");
  await crew.selectOption("1");
  await expect(leadTime(page)).toHaveText("8 h 45 min");
  await crew.selectOption("2");
  await expect(leadTime(page)).toHaveText("8 h 25 min");
  await product.selectOption("h1-a-g");
  await expect(leadTime(page)).toHaveText("15 min");
  await crew.selectOption("1");
  await expect(leadTime(page)).toHaveText("15 min");
  await page.getByLabel("Process model", { exact: true }).selectOption("line1");
  await expect(crew).toHaveValue("4");
  await openModel(page, "Processes");
  await expect(page.getByLabel("Product", { exact: true })).toHaveValue(
    "h1-a-g",
  );
});

test("a longer M2 state replays only the matched route against the unchanged order book", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await page.getByRole("button", { name: "Product flow", exact: true }).click();
  await page.getByLabel("Jump to block").selectOption("mix");
  await button(page, "States").click();
  await page
    .locator("summary")
    .filter({ hasText: "Production · 430 min" })
    .click();
  const minutes = page
    .locator("details[open]")
    .filter({
      has: page.locator("summary").filter({ hasText: "Production · 430 min" }),
    })
    .last()
    .getByLabel("Minutes in state");
  await minutes.fill("490");
  await minutes.press("Enter");
  await button(page, "Test this process").click();
  const week = page.getByRole("region", { name: "Weekly impact" });
  await expect(week).toContainText("21 → 19 of 25");
  await expect(week).toContainText("64,000 → 63,000 m²");
  await button(page, "Back to production week").click();
  await button(page, "Baseline").click();
  await expect(
    page.getByRole("region", { name: "Baseline week" }),
  ).toContainText("21 of 25 on time");
});
