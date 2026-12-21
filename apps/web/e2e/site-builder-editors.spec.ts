import { expect, test, type Page } from "@playwright/test";

const buttons = (page: Page) => (name: string) =>
  page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-or-leave/site-builder");
});

test("qualified machines own separate recipes and crew-specific resin transitions", async ({
  page,
}) => {
  const button = buttons(page);
  await button("Anlageneditor").click();
  await expect(
    page.getByRole("button", { name: /H1 nach H2 .*gesamt 60 min/ }),
  ).toBeVisible();
  await page.getByLabel("Personen beim Wechsel").selectOption("3");
  await expect(
    page.getByRole("button", { name: /H1 nach H2 .*gesamt 45 min/ }),
  ).toBeVisible();
  await button("Anlage anlegen").click();
  await page.getByLabel("Name der Anlage").fill("Testmischer");
  await button("Anlegen").click();
  const qualification = page.getByRole("checkbox", {
    name: "Comet · H1 · Harz H1 mischen",
  });
  await qualification.check();
  await button("Rezept anlegen").click();
  const ingredient = page.getByLabel("Menge Basisharz A");
  await ingredient.fill("399,5");
  await ingredient.press("Enter");
  await button("Materialien").click();
  await button("Anlageneditor").click();
  await expect(ingredient).toHaveValue("399.5");
  await qualification.uncheck();
  await expect(ingredient).toHaveCount(0);
  await button("Rückgängig").click();
  await expect(ingredient).toHaveValue("399.5");
  await button("Zur Karte").click();
  await expect(page.getByLabel("Bezeichnung", { exact: true })).toHaveValue(
    "Testmischer",
  );
});

test("stored container data is shared across the catalog, pickup capacity check and BOM", async ({
  page,
}) => {
  const button = buttons(page);
  await button("Werkskarte").click();
  await button("Abholplatz · AB1").click();
  await expect(page.getByText("1 Platz fehlt")).toBeVisible();
  await button("Materialien").click();
  await button("Harz H1 bearbeiten").click();
  await page.getByLabel("Materialname").fill("Harz Alpha");
  await page.getByLabel("Menge je Gebinde").fill("125");
  await page.getByLabel("Aufwärmzeit (h)").fill("1,5");
  await expect(button("Entfernen")).toBeDisabled();
  await button("Speichern").click();
  await page.reload();
  await button("Abholplatz · AB1").click();
  await expect(
    page.getByLabel("Material am Platz").locator("option:checked"),
  ).toHaveText("Harz Alpha");
  await button("Ganzen Batch ansetzen · 4 Gebinde").click();
  await expect(page.getByText("Zugang passt")).toBeVisible();
  await expect(page.getByLabel("Belegt", { exact: true })).toHaveValue("0");
  await button("Prozesse").click();
  await button("Oberfilm").click();
  await expect(page.getByLabel("Menge Harz Alpha")).toHaveValue("40");
});

test("records a material with distinct handling times and assigns it to a Kanban area", async ({
  page,
}) => {
  const button = buttons(page);
  await button("Materialien").click();
  await button("Material anlegen").click();
  await page.getByLabel("Materialname").fill("Teststoff");
  await page.getByLabel("Gebinde", { exact: true }).fill("Kartusche");
  await page.getByLabel("Lagerbedingungen").fill("Musterlager");
  await button("Giftig").click();
  await page.getByLabel("Auftauzeit (h)").fill("18");
  await page.getByLabel("Aufwärmzeit (h)").fill("2");
  await page.getByLabel("Outtime (h)").fill("100");
  await button("Speichern").click();
  await expect(button("Teststoff bearbeiten")).toContainText("Giftig");
  await button("Werkskarte").click();
  if (await button("Baustein hinzufügen").isVisible())
    await button("Baustein hinzufügen").click();
  await button("Objekte").click();
  await page.getByRole("button", { name: /^Kanban Kanban/ }).click();
  await page
    .getByLabel("Material am Platz")
    .selectOption({ label: "Teststoff" });
  await expect(page.getByText(/Meldebestand erreicht/)).toBeVisible();
  await button("Materialien").click();
  await button("Teststoff bearbeiten").click();
  await expect(button("Giftig")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Outtime (h)")).toHaveValue("100");
  await expect(button("Entfernen")).toBeDisabled();
});

test("a faster message saves only the wait beyond physical transport", async ({
  page,
}) => {
  const button = buttons(page);
  await button("Prozesse").click();
  await button("Harz H1 mischen").click();
  await button("Probe").click();
  await expect(page.getByText("70 min", { exact: true })).toBeVisible();
  await page.getByLabel("Meldeweg").selectOption("digital");
  await expect(page.getByText("70 min", { exact: true })).toBeVisible();
  const message = page.getByLabel("Benachrichtigung in Minuten");
  await message.fill("0");
  await message.press("Enter");
  await expect(page.getByText("65 min", { exact: true })).toBeVisible();
  await expect(page.getByText("130 min", { exact: true })).toBeVisible();
});
