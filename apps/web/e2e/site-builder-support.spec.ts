import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";

test("support processes inherit material data and change rework demand in the live week", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#campus");
  await openModel(page, "Processes");
  await expect(button("Plant services")).toHaveCount(0);
  await button("Open plant workflow · Preheating").click();
  const panel = page.getByRole("region", { name: "Plant workflow" });
  const switchTo = (label: string) =>
    panel
      .getByRole("combobox", { name: "Plant workflow", exact: true })
      .selectOption({ label });
  const fits = () =>
    panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  await expect(panel).toContainText("Base resin B · 8 h");
  expect(await fits()).toBe(true);
  await button("Diagram").click();
  await button("Load oven").click();
  const loading = panel.getByLabel("Loading per slot");
  const original = Number(await loading.inputValue());
  await loading.fill(String(original + 3));
  await loading.press("Enter");
  await expect(button("Load oven")).toContainText(
    original + 3 + " min per slot",
  );
  await button("Undo").click();
  await expect(loading).toHaveValue(String(original));
  await switchTo("Receiving");
  await expect(button("Add material flow to product")).toBeVisible();
  await expect(panel.getByLabel("Incoming inspection stations")).toHaveValue(
    "2",
  );
  await switchTo("Creeling");
  await expect(panel).toContainText("3,500 m per Spool");
  await switchTo("Supply");
  await expect(panel.getByLabel("Return to warehouse")).toHaveValue("15");
  await switchTo("Rework");
  const daily = panel.getByLabel("Rolls to rework per day");
  await expect(daily).toHaveValue("4");
  await daily.fill("3");
  await daily.press("Enter");
  await button("Undo").click();
  await expect(daily).toHaveValue("4");
  await button("Redo").click();
  await expect(daily).toHaveValue("3");
  expect(await fits()).toBe(true);
  await button("Back to process").click();
  await expect(page.getByLabel("Operations", { exact: true })).toContainText(
    "Resin H1 mixing",
  );
  await button("Open plant workflow · Rework").click();
  await button("Simulate week").click();
  await button("Replay").click();
  const details = page.locator(".sbu-results");
  await expect(details.locator("summary")).toContainText("of 21 rolls");
  await details.locator("summary").click();
  await expect(details).toContainText("person-hours");
  await expect(details).not.toContainText(/NaN|Infinity/);
});
