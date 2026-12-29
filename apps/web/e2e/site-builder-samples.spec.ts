import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";

test("the visitor edits a shared material inspection and can reset a local exception", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await openModel(page, "Materials");
  await button("Carbon fibre · Edit").click();
  await page
    .locator(".sbm-plan summary")
    .filter({ hasText: "Handling & delivery" })
    .click();
  const length = page.getByLabel("Length per container (m)");
  await expect(length).toHaveValue("3500");
  await length.fill("4000");
  await button("Save").click();
  await expect(button("Carbon fibre · Edit")).toContainText("4000 m");
  await button("Resin H1 · Edit").click();
  await page
    .getByRole("dialog")
    .locator("summary")
    .filter({ hasText: "Test plan" })
    .click();
  await expect(page.getByLabel("Use test plan")).toBeChecked();
  await page.getByLabel("Lab test (min)").fill("45");
  await page.getByLabel("Test frequency").selectOption("lotOrAmount");
  await page.getByLabel("Interval", { exact: true }).fill("75");
  const dialog = page.getByRole("dialog");
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("Save").click();
  await expect(button("Resin H1 · Edit")).toContainText(
    "Per lot or every 75 kg",
  );
  await openModel(page, "Processes");
  await page
    .getByLabel("Operations", { exact: true })
    .selectOption({ label: "Resin H1 mixing" });
  await button("Sample").click();
  const probe = page.getByRole("region", { name: "Lab sample value stream" });
  await expect(probe).toContainText("Test plan · Resin H1");
  await expect(probe.getByText("80 min", { exact: true })).toBeVisible();
  await probe.getByText("Set override").click();
  const measurement = probe.getByLabel("Measurement override");
  await measurement.fill("60");
  await measurement.press("Enter");
  await expect(probe.getByText("95 min", { exact: true })).toBeVisible();
  await expect(probe).toContainText("Override · Default 45");
  expect(
    await probe.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("Revert to test plan").click();
  await expect(probe.getByText("80 min", { exact: true })).toBeVisible();
  const staffed = probe.getByLabel("Require Lab staff");
  await expect(staffed).not.toBeChecked();
  await staffed.check();
  await expect(probe.getByLabel("Lab measurement staffing")).toHaveValue(
    "automatic",
  );
  const prep = probe.getByLabel("Lab preparation (min)");
  await prep.fill("15");
  await prep.press("Enter");
  await expect(probe.getByText("100 min", { exact: true })).toBeVisible();
  await probe.getByLabel("Lab measurement staffing").selectOption("attended");
  await expect(probe.getByLabel("Lab measurement staffing")).toHaveValue(
    "attended",
  );
  await expect(probe).toContainText("Test plan · Resin H1");
  expect(
    await probe.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await staffed.uncheck();
  await expect(probe.getByText("80 min", { exact: true })).toBeVisible();
});
