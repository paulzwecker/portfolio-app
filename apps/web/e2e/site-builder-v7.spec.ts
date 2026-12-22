import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("Das Werk exposes the reference week and distinguishes output from capacity in the following year", async ({
  page,
}) => {
  await page.goto("/lean-or-leave/beispiel");
  await button(page, "Basisfall V7").click();
  const week = page.getByRole("region", { name: "Basiswoche" });
  const forecast = page.getByRole("region", {
    name: "Kapazitätsplanung im Folgejahr",
  });
  const peak = forecast.getByRole("status");
  const metric = (name: string) =>
    week.locator("dl > div").filter({ hasText: name }).locator("dd");
  await expect(metric("OTIF")).toHaveText("84 %");
  await expect(week).toContainText("21 von 25 im Ziel");
  await expect(metric("F2")).toHaveText("43,1 %");
  await expect(metric("T2")).toHaveText("37,9 %");
  await expect(peak).toContainText("M2 · 106 %");
  await expect(peak).toContainText("fehlen");
  await button(page, "+2 Springer").click();
  await expect(week).toContainText("165 min → 0 min");
  await expect(metric("Gutfläche")).toHaveText("64.000 m²");
  await expect(peak).toContainText("M2 · 106 %");
  await forecast.getByLabel("H2 von M2 auf M1 verlagern").selectOption("2");
  await expect(peak).toContainText("M2 · 95,8 %");
  await expect(peak).toContainText("frei");
  await expect(metric("OTIF")).toHaveText("84 %");
  await button(page, "Woche erkunden").click();
  await expect(
    page.getByRole("region", { name: "Wochenergebnis" }),
  ).toContainText("21 / 25");
  await button(page, "Versuch verlassen").click();
  await expect(
    page.getByRole("heading", { name: "Werkswoche", exact: true }),
  ).toBeVisible();
});

test("a visitor groups a heating activity, changes its state machine and compares the bypass in the same model", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await page.goto("/lean-or-leave/beispiel#prozesse");
  const editor = page.getByRole("region", {
    name: "Funktionsblöcke und Zustandsautomaten",
  });
  const report = page.getByRole("region", {
    name: "Engpassanalyse des Prozessmodells",
  });
  const duration = page.locator(".ps-out");
  const heat = button(page, "Temperatur halten");
  const group = "Zeit im Ofen";
  await expect(
    page.getByLabel("Prozessmodell auswählen").locator("option:checked"),
  ).toContainText("M2 · F2 · T2");
  await expect(duration).toHaveText("49 h 25 min");
  for (const name of ["Harzherstellung", "Vorbereitung", "Temperieren"])
    await click("Gruppe öffnen · " + name);
  await click("Neue Gruppe");
  const dialog = page.getByRole("dialog", { name: "Neue Gruppe" });
  await dialog.getByLabel("Name", { exact: true }).fill(group);
  await dialog.getByRole("checkbox", { name: "Temperatur halten" }).check();
  await click("Gruppe anlegen");
  await expect(editor.getByRole("navigation")).toContainText(group);
  await expect(duration).toHaveText("49 h 25 min");
  await heat.click();
  await click("Zustände");
  await click("Zustand hinzufügen");
  await expect(editor.getByLabel("Minuten im Zustand")).toHaveValue("480");
  await click("Zustand hinzufügen");
  const state = editor
    .locator("details[open]")
    .filter({ hasText: "Zustand 2" });
  await state.getByLabel("Zustandsname").fill("Nachwärmen");
  await state.getByLabel("Zustandsname").press("Enter");
  const minutes = editor.getByRole("spinbutton", {
    name: "Minuten im Zustand",
  });
  await minutes.fill("15");
  await minutes.press("Enter");
  await expect(duration).toHaveText("49 h 40 min");
  await click("Rückgängig");
  await expect(duration).toHaveText("49 h 25 min");
  await click("Wiederholen");
  await expect(duration).toHaveText("49 h 40 min");
  await click("Engpassanalyse");
  const row = report
    .locator(".ps-lanes button")
    .filter({ hasText: "Temperatur halten" });
  await expect(row).toContainText("8 h 15 min");
  await row.click();
  await expect(report.locator("aside")).toContainText("Nachwärmen");
  await page
    .getByRole("combobox", { name: "Temperieren", exact: true })
    .selectOption("direct");
  await expect(row).toContainText("Entfällt");
  await expect(duration).toHaveText("41 h 5 min");
  await report
    .locator("aside")
    .getByRole("button", { name: "Temperatur halten" })
    .click();
  await expect(editor.getByRole("navigation")).toContainText(group);
  await click("Lauf");
  await expect(heat).toContainText("Übersprungen");
  await click("Übergänge");
  await expect(editor.getByRole("complementary")).toContainText(
    "Ofen entladen",
  );
  await editor
    .getByRole("complementary")
    .getByRole("button", { name: /Ofen entladen/ })
    .click();
  await expect(editor.getByLabel("Name des Bausteins")).toHaveValue(
    "Ofen entladen",
  );
  await expect(editor.getByRole("navigation")).not.toContainText(group);
  expect(
    await editor.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await page.reload();
  await expect(duration).toHaveText("49 h 25 min");
  await expect(editor.getByLabel("Direkt zum Baustein")).not.toContainText(
    group,
  );
});

test("the map finds linked activities and a new signal can hold and release the process", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await page.goto("/lean-or-leave/beispiel");
  await click("Funktionsblöcke öffnen");
  await click("Gruppe öffnen · Harzherstellung");
  await click("Gruppe öffnen · Vorbereitung");
  await click("Mischer vorbereiten");
  await click("Auf Werkskarte zeigen");
  await expect(page.getByLabel("Bezeichnung", { exact: true })).toHaveValue(
    "M2",
  );
  await page
    .locator(".v7-links summary")
    .filter({ hasText: "M2 · F2" })
    .click();
  await click("Harz herstellen");
  await expect(page.getByLabel("Name des Bausteins")).toHaveValue(
    "Harz herstellen",
  );
  await click("Übergänge");
  await page
    .locator(".ve-path")
    .filter({ hasText: "Gebinde abstellen" })
    .getByText("Übergang bearbeiten")
    .click();
  await click("Baustein dazwischen");
  const dialog = page.getByRole("dialog", { name: "Neuer Baustein" });
  await dialog.getByLabel("Name", { exact: true }).fill("Abfüllen freigeben");
  await dialog.getByRole("button", { name: /^Warten/ }).click();
  await click("Einfügen");
  const signal = page.getByLabel("Warten auf Signal");
  await signal.fill("Chargenfreigabe");
  await signal.press("Enter");
  await expect(page.locator(".ps-out")).toHaveText("Blockiert");
  await click("Engpassanalyse");
  await expect(
    page.locator(".ps-lanes button").filter({ hasText: "Abfüllen freigeben" }),
  ).toContainText("Blockiert");
  await page.getByLabel("Startsignale").fill("Chargenfreigabe");
  await expect(page.locator(".ps-out")).toHaveText("49 h 25 min");
  await page.getByLabel("Gleichzeitig einsetzbar").selectOption("1");
  await expect(page.locator(".ps-out")).toHaveText("Blockiert");
  await page.getByLabel("Gleichzeitig einsetzbar").selectOption("4");
  await expect(page.locator(".ps-out")).toHaveText("49 h 25 min");
});

test("the product rule and team matrix act on the same short training model", async ({
  page,
}) => {
  await page.goto("/lean-or-leave/beispiel#prozesse");
  await page.getByLabel("Prozessmodell auswählen").selectOption("training");
  await button(page, "Engpassanalyse").click();
  const product = page.getByLabel("Produkt für Bedingungen");
  const crew = page.getByLabel("Gleichzeitig einsetzbar");
  await product.selectOption("h2-a-c");
  await crew.selectOption("1");
  await expect(page.locator(".ps-out")).toHaveText("8 h 45 min");
  await crew.selectOption("2");
  await expect(page.locator(".ps-out")).toHaveText("8 h 25 min");
  await product.selectOption("h1-a-g");
  await expect(page.locator(".ps-out")).toHaveText("15 min");
  await crew.selectOption("1");
  await expect(page.locator(".ps-out")).toHaveText("15 min");
});

test("a longer M2 state replays only the matched route against the unchanged order book", async ({
  page,
}) => {
  await page.goto("/lean-or-leave/beispiel#prozesse");
  await page.getByLabel("Direkt zum Baustein").selectOption("mix");
  await button(page, "Zustände").click();
  await page
    .locator("summary")
    .filter({ hasText: "Produktion · 430 min" })
    .click();
  const minutes = page
    .locator("details[open]")
    .filter({
      has: page.locator("summary").filter({ hasText: "Produktion · 430 min" }),
    })
    .last()
    .getByLabel("Minuten im Zustand");
  await minutes.fill("490");
  await minutes.press("Enter");
  await button(page, "Engpassanalyse").click();
  const week = page.getByRole("region", { name: "Wochenwirkung" });
  await expect(week).toContainText("21 → 19 von 25");
  await expect(week).toContainText("64.000 → 63.000 m²");
  await button(page, "Basisfall V7").click();
  await expect(page.getByRole("region", { name: "Basiswoche" })).toContainText(
    "21 von 25 im Ziel",
  );
});
