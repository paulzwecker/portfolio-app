import { expect, test } from "@playwright/test";

test("the visitor edits a shared material inspection and can reset a local exception", async ({
  page,
}) => {
  await page.goto("/lean-or-leave/beispiel");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Materialien").click();
  await button("Kohlefaser bearbeiten").click();
  const length = page.getByLabel("Lauflänge je Gebinde (m)");
  await expect(length).toHaveValue("3500");
  await length.fill("4000");
  await button("Speichern").click();
  await expect(button("Kohlefaser bearbeiten")).toContainText("4000 m");
  await button("Harz H1 bearbeiten").click();
  await page
    .getByRole("dialog")
    .locator("summary")
    .filter({ hasText: "Prüfplan" })
    .click();
  await expect(page.getByLabel("Prüfplan verwenden")).toBeChecked();
  await page.getByLabel("Labormessung (min)").fill("45");
  await page.getByLabel("Prüfhäufigkeit").selectOption("lotOrAmount");
  await page.getByLabel("Intervall", { exact: true }).fill("75");
  const dialog = page.getByRole("dialog");
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("Speichern").click();
  await expect(button("Harz H1 bearbeiten")).toContainText(
    "Je Los oder alle 75 kg",
  );
  await button("Prozesse").click();
  await button("Harz H1 mischen").click();
  await button("Probe").click();
  const probe = page.getByRole("region", { name: "Wertstrom der Laborprobe" });
  await expect(probe).toContainText("Prüfplan · Harz H1");
  await expect(probe.getByText("80 min", { exact: true })).toBeVisible();
  await probe.getByText("Abweichung festlegen").click();
  const measurement = probe.getByLabel("Messung abweichend");
  await measurement.fill("60");
  await measurement.press("Enter");
  await expect(probe.getByText("95 min", { exact: true })).toBeVisible();
  await expect(probe).toContainText("Abweichung · Standard 45");
  expect(
    await probe.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("Prüfplan wieder übernehmen").click();
  await expect(probe.getByText("80 min", { exact: true })).toBeVisible();
});
