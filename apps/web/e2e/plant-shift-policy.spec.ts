import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { STUDY_ENGINE } from "../src/app/lean-or-leave/site-builder/week-study";
import { openModel } from "./plant-navigation";

test("edit both break windows in People and override the strategy only for a plan copy", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#planning");
  await openModel(page, "People");
  await button("Shift settings").click();
  await button("Breaks and relief").click();
  const dialog = page.getByRole("dialog", { name: "Breaks and relief" });
  await expect(dialog).toContainText("Early start 09:00–10:30");
  const help = button("About Coverage and handovers");
  const hint = dialog.getByText(/Handover reserves the incoming operator/);
  await expect(hint).toBeHidden();
  await help.click();
  await expect(hint).toBeVisible();
  await help.press("Escape");
  await expect(hint).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Regular duration")).toHaveValue("30");
  await expect(dialog.getByLabel("Flexible duration")).toHaveValue("15");
  await dialog.getByLabel("Apply to all shifts in this model").check();
  await dialog.getByLabel("Default strategy").selectOption("random");
  await dialog.getByLabel("Random seed").fill("32");
  await dialog.getByLabel("Regular latest start").fill("300");
  await expect(dialog.getByRole("alert")).toContainText(
    "regular break must finish",
  );
  await expect(button("Save rules")).toBeDisabled();
  await dialog.getByLabel("Regular latest start").fill("280");
  await expect(button("Save rules")).toBeEnabled();
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("Save rules").click();
  await expect(dialog).toHaveCount(0);
  await button("Plan").click();
  await button("Load example schedule").click();
  await page.getByText("Flow settings", { exact: true }).click();
  const mode = page.getByRole("combobox", {
    name: "Break strategy",
    exact: true,
  });
  await expect(mode.locator("option:checked")).toHaveText(
    "From model · Random",
  );
  await mode.selectOption("fixed");
  await button("Compare").click();
  await button("Custom experiment").click();
  await expect(mode).toHaveValue("fixed");
  await mode.selectOption("");
  await expect(mode.locator("option:checked")).toHaveText(
    "From model · Random",
  );
  await openModel(page, "People");
  await button("Shift settings").click();
  await expect(page.getByText(/Plan uses a separate model/)).toBeVisible();
  await button("Breaks and relief").click();
  await expect(dialog.getByLabel("Random seed")).toHaveValue("32");
  await dialog.getByLabel("Random seed").fill("0");
  await expect(button("Save rules")).toBeDisabled();
  await button("Cancel").click();
  await button("Breaks and relief").click();
  await expect(dialog.getByLabel("Random seed")).toHaveValue("32");
});

test("recalculate an archived shift week and show a discrepancy in recorded walking time", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-or-leave/site-builder#week");
  await page.getByLabel("Plant model").selectOption("reference");
  await button("Compare").click();
  await button("Custom experiment").click();
  await page
    .getByRole("combobox", { name: "Break strategy", exact: true })
    .selectOption("staggered");
  const save = page.waitForEvent("download");
  await button("Export experiment").click();
  const file = JSON.parse(await readFile(await (await save).path(), "utf8"));
  expect(file.engine).toBe(STUDY_ENGINE);
  expect(file.recorded.variant.taken).toBeGreaterThan(0);
  const actual = file.recorded.variant.walkMinutes;
  file.recorded.variant.walkMinutes = actual + 1;
  await page.locator(".ww-tools input[type=file]").setInputFiles({
    name: "recorded.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await page.getByText(/Results differ from file/).click();
  const row = page
    .locator(".study-record tbody tr")
    .filter({ hasText: "Walking · person min" });
  await expect(row).toHaveAttribute("data-change", "true");
  await expect(row.getByRole("cell")).toHaveText(
    [actual + 1, actual].map((n) => n.toLocaleString("en-GB")),
  );
});
