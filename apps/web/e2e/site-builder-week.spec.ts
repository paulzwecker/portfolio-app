import { test, expect, type Page } from "@playwright/test";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const result = (page: Page) =>
  page.getByRole("region", { name: "Wochenergebnis" });

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-or-leave/site-builder#werkwoche");
  await page.getByLabel("Werksmodell").selectOption("reference");
  await expect(result(page)).toContainText("32.000 m²");
});

test("replay and compare the same orders on the production calendar", async ({
  page,
}) => {
  const tap = (name: string) => button(page, name).click();
  const time = page.getByRole("slider", { name: "Wochenzeit" });
  const first = await time.inputValue();
  await tap("Nächste Schicht");
  await expect(time).not.toHaveValue(first);
  await tap("Auslastung");
  await tap("B · Produktion 24/7");
  await expect(result(page)).toContainText("32.000 m²");
  await tap("C · Werk 24/7");
  await expect(result(page)).toContainText("42.000 m²");
  await tap("Experimente");
  await expect(
    page.getByText("Welche Lose erklären die Differenz?"),
  ).toBeVisible();
  await page.getByLabel("Logistik 24/7").uncheck();
  await expect(result(page)).toContainText("42.000 m²");
  await page.getByLabel("Labor 24/7").uncheck();
  await expect(result(page)).toContainText("32.000 m²");
  await page.getByLabel("Produktion 24/7", { exact: true }).uncheck();
  await page.getByText("Lagerflächen", { exact: true }).click();
  await page.getByLabel("Auftauplätze", { exact: true }).fill("16");
  await page.getByLabel("Auftauplätze", { exact: true }).press("Enter");
  await expect(result(page)).toContainText("64.000 m²");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("inspect lots, test a wait cause and edit a campaign", async ({
  page,
}) => {
  const tap = (name: string) => button(page, name).click();
  await tap("Losverfolgung");
  await page.getByLabel("Los auswählen").selectOption("A02-1");
  await expect(page.getByLabel("Erzeugnis auswählen")).toBeVisible();
  await tap("Im Werk anzeigen");
  await expect(page.getByLabel("Station auf der Karte")).toHaveValue("F2");
  await expect(page.getByRole("slider", { name: "Wochenzeit" })).toHaveValue(
    "1635",
  );
  await tap("Losverfolgung");
  await tap("Verbesserung simulieren");
  await expect(page.getByLabel("10 % kürzere Rezeptzeit")).toHaveValue("F2");
  await expect(button(page, "Ausgangswerte wiederherstellen")).toBeVisible();
  await tap("Ausgangswerte wiederherstellen");
  await tap("Aufträge");
  await page.getByLabel("Kampagnengröße").selectOption("3");
  await expect(page.getByLabel("Kampagnengröße")).toHaveValue("3");
  await tap("Auftrag hinzufügen");
  await expect(result(page)).toContainText("/ 11");
  await tap("Werk live");
  await expect(
    page.getByRole("region", { name: "Werkskarte im Zeitverlauf" }),
  ).toBeVisible();
});

test("a study reproduces a custom scenario without overwriting the user's plant", async ({
  page,
}) => {
  const tap = (name: string) => button(page, name).click();
  const site = () =>
    page.evaluate(() => localStorage.getItem("lean-or-leave.builder.v1"));
  const original = await site();
  await tap("Experimente");
  await page.getByText("Lagerflächen", { exact: true }).click();
  await page.getByLabel("Passende Lose vorziehen").check();
  const computed = await result(page).innerText();
  const file = page.waitForEvent("download");
  await tap("Versuch exportieren");
  const path = await (await file).path();
  await tap("A · Ist-Zustand");
  await page.locator(".ww-tools input[type=file]").setInputFiles(path);
  await expect(page.getByLabel("Werksmodell")).toHaveValue("import");
  expect(await result(page).innerText()).toBe(computed);
  await tap("A · Ist-Zustand");
  await expect(result(page)).toContainText("32.000 m²");
  await page.getByLabel("Werksmodell").selectOption("example");
  await page.getByLabel("Werksmodell").selectOption("import");
  await tap("Eigener Versuch");
  expect(await result(page).innerText()).toBe(computed);
  expect(await site()).toEqual(original);
});
