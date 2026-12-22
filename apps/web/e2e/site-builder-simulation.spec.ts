import { expect, test, type Page } from "@playwright/test";
import { legacyDraft } from "./site-builder-legacy";

test.beforeEach(legacyDraft);

const buttons = (page: Page) => (name: string) =>
  page.getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-or-leave/site-builder");
});

test("compare one resin batch, replay events and diagnose an unconnected product", async ({
  page,
}) => {
  const button = buttons(page);
  const result = page.getByRole("region", { name: "Ergebnis" });
  await button("Simulation").click();
  await button("Einzelbatch").click();
  await expect(result).toContainText("Di 10:15");
  await expect(result).toContainText("78 h 45 min");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  const position = page.getByRole("slider", { name: "Simulationszeit" });
  await expect(position).toHaveValue("0");
  await button("Nächstes Ereignis").click();
  await expect(position).not.toHaveValue("0");

  await button("5 Plätze").click();
  await expect(result).toContainText("Di 09:00");
  await expect(result).toContainText("75 min früher");
  await button("Ganzes Los").click();
  await expect(result).toContainText("Blockiert");
  await expect(result).toContainText("Teilabholung");
  await button("Labor +21 h").click();
  await expect(result).toContainText("Di 11:10");
  await expect(result).toContainText("55 min später");
  await button("Werkstandard").click();
  await expect(result).toContainText("Di 10:15");

  await page.getByLabel("Produkt simulieren").selectOption({ index: 1 });
  await expect(
    page.getByRole("heading", { name: "Keine ausführbare Route" }),
  ).toBeVisible();
  await expect(result).toHaveCount(0);
  await button("Prozesse öffnen").click();
  await expect(
    page.getByLabel("Produkt", { exact: true }).locator("option:checked"),
  ).toContainText("Boreal");
});

test("a simulated fifth pickup space leaves the saved site unchanged after reload", async ({
  page,
}) => {
  const button = buttons(page);
  const savedSite = () =>
    page.evaluate(() => localStorage.getItem("lean-or-leave.builder.v1"));
  await button("Mischer · M3").click();
  const width = page.getByLabel("Breite", { exact: true });
  await width.fill("14");
  await width.press("Enter");
  await button("Eigenschaften schließen").click();
  const before = await savedSite();
  expect(before).not.toBeNull();

  await button("Simulation").click();
  await button("Einzelbatch").click();
  await button("5 Plätze").click();
  await expect(page.getByRole("region", { name: "Ergebnis" })).toContainText(
    "Di 09:00",
  );
  await page.reload();
  await button("Abholplatz · AB1").click();
  await expect(page.getByLabel("Kapazität", { exact: true })).toHaveValue("4");
  expect(await savedSite()).toEqual(before);
});

test("drums on pallets and moulds in crates each fit in one pickup", async ({
  page,
}) => {
  const button = buttons(page);
  const result = page.getByRole("region", { name: "Ergebnis" });
  const packing = page
    .getByRole("complementary")
    .filter({ has: button("Fässer") });
  await button("Simulation").click();
  await button("Einzelbatch").click();
  await button("Fässer").click();
  await expect(packing).toContainText("7 Fässer auf 4 Paletten");
  await expect(packing).toContainText("letztes Fass 20 kg");
  await expect(result).toContainText("Di 09:00");

  await button("Gussformen").click();
  await expect(packing).toContainText("Gussformen in 2 Kisten");
  await expect(result).toContainText("Di 09:00");
  await button("Werkstandard").click();
  await expect(result).toContainText("Di 10:15");
});

test("M3 recipe packaging survives reload and sets the pickup demand in the simulation and on AB1", async ({
  page,
}) => {
  const button = buttons(page);
  await button("Anlageneditor").click();
  await expect(
    page.getByRole("heading", { name: "Mischer · M3" }),
  ).toBeVisible();
  await button("Rezept anlegen").click();
  await page
    .getByLabel("Gebinde nach dem Mischen")
    .selectOption({ label: "Fässer auf Paletten" });
  const drumsPerPallet = page.getByLabel("Fässer je Palette", { exact: true });
  await drumsPerPallet.fill("3");
  await drumsPerPallet.press("Enter");
  await expect(
    page.getByText("7 Fässer auf 3 Paletten", { exact: true }),
  ).toBeVisible();
  await page.reload();

  await button("Simulation").click();
  await button("Einzelbatch").click();
  await expect(button("Fässer")).toHaveAttribute("aria-pressed", "true");
  await expect(drumsPerPallet).toHaveValue("3");
  await expect(page.getByRole("region", { name: "Ergebnis" })).toContainText(
    "Di 09:00",
  );

  await button("Werkskarte").click();
  await button("Abholplatz · AB1").click();
  const recipe = page.getByRole("button", {
    name: /^Rezept ansetzen · 3 Plätze/,
  });
  await expect(recipe).toContainText("7 Fässer auf 3 Paletten");
  await recipe.click();
  await expect(page.getByLabel("Nächster Zugang")).toHaveValue("3");
  await expect(page.getByText("Danach 1 Platz frei")).toBeVisible();
  await expect(page.getByLabel("Belegt", { exact: true })).toHaveValue("0");
});

test("the vehicle can constrain pickup independently of the staging area", async ({
  page,
}) => {
  const button = buttons(page);
  await expect(button("Simulation")).toBeVisible();
  await page.goto("/lean-or-leave/site-builder#simulation");
  await button("Fässer").click();
  const limit = page.getByLabel("Abholfahrzeug begrenzen");
  if (!(await limit.isVisible()))
    await page.getByText("Versuchsparameter", { exact: true }).click();
  await limit.check();
  await expect(page.getByRole("region", { name: "Ergebnis" })).toContainText(
    "Di 10:15",
  );
  await page.getByText("Abfüllungen vergleichen", { exact: true }).click();
  const table = page.getByRole("table");
  await expect(
    table.getByRole("row").filter({ hasText: "4 Paletten" }),
  ).toContainText("Di 10:15");
  await expect(
    table.getByRole("row").filter({ hasText: "2 Kisten" }),
  ).toContainText("Di 09:00");
  await button("Gussformen").click();
  await expect(page.getByRole("region", { name: "Ergebnis" })).toContainText(
    "Di 09:00",
  );
  const box = page.getByLabel("Netto je Kiste");
  await box.fill("200");
  await box.press("Enter");
  await button("Fässer").click();
  await expect(
    table.getByRole("row").filter({ hasText: "3 Kisten" }),
  ).toContainText("200 kg/Kiste");
  await button("Gussformen").click();
  await expect(box).toHaveValue("200");
});
