import { expect, test } from "@playwright/test";

test("support processes inherit material data and change rework demand in the live week", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-or-leave/beispiel#campus");
  await button("Prozesse").click();
  await button("Unterstützende Prozesse").click();
  const panel = page.getByRole("region", { name: "Unterstützende Prozesse" });
  const fits = () =>
    panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  await expect(panel).toContainText("Basisharz B · 8 h");
  expect(await fits()).toBe(true);
  await button("Wareneingang").click();
  await expect(panel.getByLabel("Prüfplätze Wareneingang")).toHaveValue("2");
  await button("Creelen").click();
  await expect(panel).toContainText("3.500 m je Spule");
  await button("Bereitstellung").click();
  await expect(panel.getByLabel("Rückfahrt zum Lager")).toHaveValue("15");
  await button("Nacharbeit").click();
  const daily = panel.getByLabel("Nacharbeitsrollen pro Tag");
  await expect(daily).toHaveValue("4");
  await daily.fill("3");
  await daily.press("Enter");
  await button("Rückgängig").click();
  await expect(daily).toHaveValue("4");
  await button("Wiederholen").click();
  await expect(daily).toHaveValue("3");
  expect(await fits()).toBe(true);
  await button("Hauptprozesse").click();
  await expect(button("Harz H1 mischen")).toBeVisible();
  await button("Simulation").click();
  const details = page.locator(".sbu-results");
  await expect(details.locator("summary")).toContainText("von 21 Rollen");
  await details.locator("summary").click();
  await expect(details).toContainText("Personenstunden");
  await expect(details).not.toContainText(/NaN|Infinity/);
});
