import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";

test("support processes inherit material data and change rework demand in the live week", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant#campus");
  await openModel(page, "Processes");
  await button("Plant services").click();
  const panel = page.getByRole("region", { name: "Plant services" });
  const fits = () =>
    panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  await expect(panel).toContainText("Base resin B · 8 h");
  expect(await fits()).toBe(true);
  await button("Receiving").click();
  await expect(panel.getByLabel("Incoming inspection stations")).toHaveValue(
    "2",
  );
  await button("Creeling").click();
  await expect(panel).toContainText("3,500 m per Spool");
  await button("Supply").click();
  await expect(panel.getByLabel("Return to warehouse")).toHaveValue("15");
  await button("Rework").click();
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
  await button("Simulate").click();
  await button("Replay").click();
  const details = page.locator(".sbu-results");
  await expect(details.locator("summary")).toContainText("of 21 rolls");
  await details.locator("summary").click();
  await expect(details).toContainText("person-hours");
  await expect(details).not.toContainText(/NaN|Infinity/);
});
