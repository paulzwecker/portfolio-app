import { expect, test } from "@playwright/test";
import { emptySite } from "../src/app/lean-or-leave/site-builder/example";

test("the public example runs in memory even in a browser with an owner draft", async ({
  page,
}) => {
  const calls: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/lean-or-leave/**", (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  const key = "lean-or-leave.builder.v1";
  const owner = JSON.stringify({ ...emptySite(), name: "Privater Entwurf" });
  await page.goto("/lean-or-leave");
  await page.evaluate(
    ([key, data]) => localStorage.setItem(key, data),
    [key, owner],
  );
  // Fail on reads as well as writes, even when the editor catches a storage error.
  page.on("console", (msg) => {
    if (msg.text().startsWith("private access:")) calls.push(msg.text());
  });
  await page.addInitScript((key) => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      if (name === key) console.warn("private access: draft");
      return get.call(this, name);
    };
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, version) {
      if (name === "lean-or-leave.plans.v1")
        console.warn("private access: plans");
      return open.call(this, name, version);
    };
  }, key);
  await page.getByRole("link", { name: /Beispielwerk testen/ }).click();
  await expect(page).toHaveURL(/\/lean-or-leave\/beispiel$/);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const name = page.getByLabel("Werksname", { exact: true });
  const open = page.getByTitle("Werksgröße bearbeiten");
  const checkPublic = async () => {
    await expect(
      page.getByRole("strong").filter({ hasText: "Besucherzugang" }),
    ).toBeVisible();
    for (const action of [
      "Projekt",
      "Werke und Varianten",
      "Werksaufnahme",
      "Lokaler Grundriss",
      "Versuch als Kopie sichern",
    ])
      await expect(button(action)).toHaveCount(0);
    await expect(page.locator("input[type=file]")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("Privater Entwurf");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(await page.evaluate((k) => localStorage[k], key)).toBe(owner);
    expect(calls).toEqual([]);
    expect(errors).toEqual([]);
  };
  await expect(page.locator('[data-asset="p1"]')).toBeVisible();
  await checkPublic();
  await open.click();
  const original = await name.inputValue();
  expect(original).toBe("Das Werk");
  await name.fill("Besuch");
  await name.press("Enter");
  await button("Rückgängig").click();
  await expect(name).toHaveValue(original);
  await button("Wiederholen").click();
  await expect(name).toHaveValue("Besuch");
  await button("Simulation").click();
  await expect(
    page.getByRole("region", { name: "Wochenergebnis" }),
  ).toBeVisible();
  const result = page.getByRole("region", { name: "Wochenergebnis" });
  await expect(result).toContainText("64.000 m²");
  await expect(result).toContainText("5.000 kg");
  await expect(result).toContainText("21 / 25");
  await button("B · Produktion 24/7").click();
  await expect(result).toContainText("64.000 m²");
  await expect(result).toContainText("22 / 25");
  await button("Labor 24/7 testen").click();
  await expect(result).toContainText("72.000 m²");
  await expect(result).toContainText("24 / 25");
  await expect(page.getByLabel("Logistik 24/7")).not.toBeChecked();
  await button("C · Werk 24/7").click();
  await checkPublic();
  await button("Beispiel zurücksetzen").click();
  await button("Bestätigen").click();
  await expect(button("Rückgängig")).toBeDisabled();
  await expect(button("Wiederholen")).toBeDisabled();
  await page.keyboard.press("Control+z");
  await open.click();
  await expect(name).toHaveValue(original);
  await name.fill("Nur im Tab");
  await name.press("Enter");
  await page.goto(
    "/lean-or-leave/beispiel?projekt=56aa3cb5-e303-4053-ad39-b669f9b88758",
  );
  await open.click();
  await expect(name).toHaveValue(original);
  await checkPublic();
});

test("visitors can inspect the slow coating grade, edit its rate and follow a direct sale", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-or-leave/beispiel#campus");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByLabel("Halle einpassen").selectOption("p3");
  await expect(page.locator('[data-asset="F1"]')).toBeVisible();
  await button("Anlageneditor").click();
  if (isMobile) await page.getByLabel("Anlage wählen").selectOption("F1");
  else await button("F1").click();
  await page
    .getByLabel("Rezept für")
    .selectOption(JSON.stringify(["h3-b-c", "upper"]));
  const rate = page.getByLabel("Bahngeschwindigkeit", { exact: true });
  await expect(rate).toHaveValue("10");
  await rate.fill("20");
  await rate.press("Enter");
  await expect(page.getByText(/50 min Produktion/)).toBeVisible();
  await button("Simulation").click();
  await button("Losverfolgung").click();
  await page.getByLabel("Los auswählen").selectOption("A03-1");
  await expect(page.locator(".wtrace")).toContainText("Direktverkauf");
  await expect(page.getByLabel("Erzeugnis auswählen")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("NaN");
});
