import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await button(page, "Planning rules").click();
});

test("preview the current practice, review late orders and follow the planned buffer", async ({
  page,
}) => {
  const rules = page.getByRole("form", { name: "Planning rules" });
  await expect(rules).toContainText("Manual starts and due dates stay fixed.");
  await expect(page.getByLabel("Mixer → Film line unit")).toHaveValue("weeks");
  await expect(page.getByLabel("Tape line → Slitter gap")).toHaveValue("0");
  await rules.getByText("Preview first 12 changes").click();
  await expect(rules).toContainText("Automatic → W2 Mon 06:00");
  await rules.getByText(/planning conflicts/).click();
  await expect(rules).toContainText("customer due date");
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll(".ww,.pp,.pr-panel")].every(
        (el) => el.scrollWidth <= el.clientWidth + 1,
      ),
    ),
  ).toBe(true);
  await button(page, "Apply rules").click();
  await expect(rules).toBeHidden();
  await expect(page.getByLabel("Planning horizon")).toHaveValue("1");
  await page.getByRole("button", { name: /Show through week/ }).click();
  await expect(page.getByLabel("Follow-up demand")).toHaveValue("carry");
  await page.getByLabel("Visible week").selectOption("2");
  await page.getByLabel("Schedule machine").selectOption("F2");
  const buffer = page.getByRole("group", { name: "Buffer before target" });
  await expect(buffer).toContainText("Planned buffer");
  await expect(buffer).toContainText("After release");
  await expect(buffer).toContainText("At line");
  await expect(page.getByText("Plant rule", { exact: true })).toBeVisible();
  await expect(button(page, "Clear manual start")).toHaveCount(0);
  await button(page, "Set start").click();
  await expect(page.getByText("Manual start", { exact: true })).toBeVisible();
  await button(page, "Clear manual start").click();
  await expect(page.getByText("Plant rule", { exact: true })).toBeVisible();
});

test("edit product exceptions, validate gaps and remove rules independently of manual starts", async ({
  page,
}) => {
  const scope = page.getByLabel("Rule scope");
  const tape = page.getByLabel("Film line → Tape line gap");
  const unit = page.getByLabel("Film line → Tape line unit");
  await unit.selectOption("hours");
  await tape.fill("-1");
  await expect(button(page, "Apply rules")).toBeDisabled();
  await tape.fill("36");
  await scope.selectOption("h1-a-c");
  await expect(tape).toHaveValue("36");
  await unit.selectOption("days");
  await tape.fill("2");
  await button(page, "Apply rules").click();
  await button(page, "Planning rules").click();
  await expect(tape).toHaveValue("36");
  await scope.selectOption("h1-a-c");
  await expect(unit).toHaveValue("days");
  await expect(tape).toHaveValue("2");
  await button(page, "Reset Film line → Tape line").click();
  await expect(tape).toHaveValue("36");
  await button(page, "Cancel").click();
  await button(page, "Undo").click();
  await expect(button(page, "Planning rules")).not.toContainText("On");
  await button(page, "Redo").click();
  await button(page, "Planning rules").click();
  await scope.selectOption("h1-a-c");
  await expect(tape).toHaveValue("2");
  await button(page, "Remove rules").click();
  await button(page, "Confirm removal").click();
  await expect(button(page, "Planning rules")).not.toContainText("On");
  await expect(
    page.getByText(/25 orders in week 1 · 0 planned starts/),
  ).toBeVisible();
});

test("filter the delivery plan by material and follow the consuming operation", async ({
  page,
}) => {
  await button(page, "Apply rules").click();
  await page.getByRole("button", { name: /Show through week/ }).click();
  await button(page, "Orders").click();
  await page.locator(".sb-receipts summary").click();
  const select = page.getByLabel("Filter planned deliveries by material");
  await select.selectOption("c");
  const row = page
    .getByRole("region", { name: "Planned deliveries" })
    .getByRole("row")
    .nth(1);
  await expect(row.getByRole("rowheader")).toHaveText("Carbon fibre");
  await expect(row.getByRole("cell").nth(1)).toHaveText("Day +14");
  await select.selectOption("paper");
  await expect(row.getByRole("cell").nth(1)).toHaveText("Day +7");
  await select.selectOption("");
  await page
    .locator(".sb-receipt-pages")
    .getByRole("button", { name: "Next" })
    .click();
  await expect(page.locator(".sb-receipt-pages")).toContainText("101–200");
});
