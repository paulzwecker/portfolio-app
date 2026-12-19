import { expect, test, type Page } from "@playwright/test";

const click = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
const today = "2026-03-29";
async function start(page: Page) {
  await page.clock.setFixedTime(new Date(today + "T12:00:00"));
  await page.goto("/");
  await page.getByRole("link", { name: "Blattwerk" }).click();
  await expect(page).toHaveURL(/\/plants$/);
  await click(page, "Erste Pflanze hinzufügen");
}

async function photo(page: Page, color: string) {
  const data = await page.evaluate((color) => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 300, 150);
    return canvas.toDataURL().split(",")[1];
  }, color);
  await page
    .getByLabel("Galeriefoto")
    .setInputFiles({
      name: "sample.png",
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    });
}

test("Gießen, feuchte Erde, Trockendünger und Korrekturen bleiben getrennt", async ({
  page,
}) => {
  await start(page);
  await click(page, "Ohne Foto anlegen");
  await page.getByLabel("Name", { exact: true }).fill("Monstera");
  await page.locator("[name=feedDue]").fill(today);
  await click(page, "Pflanze speichern");
  await click(page, "Noch feucht");
  await expect(page.getByText("1 von 2 erledigt")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /30. März 2026, Gießen/ }),
  ).toBeVisible();
  await click(page, "Rückgängig");
  await click(page, "Gegossen");
  await click(page, "Gedüngt");
  await page.reload();
  await expect(page.getByText("2 von 2 erledigt")).toBeVisible();
  await click(page, "Nächster Monat");
  await page
    .getByRole("button", { name: /5. April 2026, Gießen/ })
    .first()
    .click();
  await expect(page.getByText("Erde prüfen")).toBeVisible();
  await expect(page.getByRole("button", { name: "Gegossen" })).toHaveCount(0);
  await click(page, "Zu heute");
  await click(page, "Pflanzen");
  await page.getByRole("button", { name: /Monstera/ }).click();
  await expect(page.getByText(/Heute · Nächste Prüfung 5. Apr/)).toBeVisible();
  await click(page, "Pflegeplan");
  await page.getByLabel("Düngen pausieren").check();
  await click(page, "Änderungen speichern");
  await expect(page.getByText(/Trockendünger · Pausiert/)).toBeVisible();
  await click(page, "Verlauf");
  await expect(page.getByText("Gegossen · Wasser")).toBeVisible();
  await expect(page.getByText("Gedüngt · Trockendünger")).toBeVisible();
});

test("photo consent, recognition, comparison, plan approval, backup and restore", async ({
  page,
}) => {
  const requests: Record<string, unknown>[] = [];
  await page.route("**/api/plants/analyze", (route) => {
    requests.push(route.request().postDataJSON());
    const first = requests.length === 1;
    return route.fulfill({
      json: {
        species: "Fensterblatt",
        confidence: "medium",
        concern: first ? "none" : "watch",
        observation: first ? "Blätter wirken grün." : "Neue helle Stellen.",
        action: "Blattunterseiten prüfen.",
        water_days: first ? 6 : 9,
        feed_days: first ? null : 84,
        reason: "Wachstum beobachten.",
      },
    });
  });
  await start(page);
  await expect(page.getByLabel("Kamerafoto")).toHaveAttribute(
    "capture",
    "environment",
  );
  await photo(page, "green");
  await expect(page.getByText(/an OpenAI/)).toBeVisible();
  expect(requests).toHaveLength(0);
  await click(page, "Pflanze erkennen");
  const field = page.locator("[name=waterDays]");
  await expect(field).toHaveValue("6");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue(
    "Fensterblatt",
  );
  await page.getByLabel("Standort").fill("Küche");
  await page.getByLabel("Notiz zum Foto").fill("Neue Pflanze");
  await click(page, "Pflanze speichern");
  await click(page, "Gegossen");
  await click(page, "Fensterblatt");
  await click(page, "Neues Foto");
  await photo(page, "olive");
  await click(page, "Fotos vergleichen");
  const approval = page.getByLabel("Plan beim Speichern anpassen");
  await expect(approval).toBeVisible();
  await expect(approval).not.toBeChecked();
  expect(requests[0].previous).toBeNull();
  expect(requests[1].previous).toBe(requests[0].image);
  expect(requests[1].image).toMatch(/^data:image\/jpeg;base64,/);
  expect(requests[1].last_water).toBe(today);
  expect(JSON.stringify(requests)).not.toMatch(/Neue Pflanze|Küche/);
  await approval.check();
  await click(page, "Foto und Plan speichern");
  await expect(page.getByText(/Wasser · Alle 9 Tage/)).toBeVisible();
  await expect(page.getByText(/Trockendünger · Alle 84 Tage/)).toBeVisible();
  await expect(page.getByText(/Neue helle Stellen/)).toBeVisible();
  await click(page, "Verlauf");
  await page
    .getByRole("button", { name: /Foto mit Analyse · Neue Pflanze/ })
    .click();
  await expect(page.getByRole("dialog").getByRole("img")).toHaveAttribute(
    "src",
    String(requests[0].image),
  );
  await click(page, "Schließen");
  await click(page, "Kalender");
  await expect(page.getByText(/Auffälligkeit im Foto/)).toBeVisible();
  await click(page, "Speicher & Sicherung");
  const download = page.waitForEvent("download");
  await click(page, "Sicherung herunterladen");
  const file = await (await download).path();
  await click(page, "Schließen");
  await click(page, "Fensterblatt");
  await click(page, "Pflegeplan");
  await click(page, "Pflanze löschen");
  await click(page, "Endgültig löschen");
  await expect(page.getByText("Erste Pflanze hinzufügen")).toBeVisible();
  await click(page, "Speicher & Sicherung");
  await page.getByLabel("Sicherungsdatei").setInputFiles(file);
  await click(page, "Sicherung wiederherstellen");
  await expect(page.getByText(/Auffälligkeit im Foto/)).toBeVisible();
  await click(page, "Fensterblatt");
  await click(page, "Aktuelles Foto öffnen");
  await click(page, "Mit vorherigem Foto vergleichen");
  await expect(page.getByRole("dialog").getByRole("img")).toHaveCount(2);
  expect(requests).toHaveLength(2);
});

test("keeps a photo locally if analysis is unavailable", async ({ page }) => {
  await page.route("**/api/plants/analyze", (route) =>
    route.fulfill({ status: 503 }),
  );
  await start(page);
  await photo(page, "green");
  await click(page, "Pflanze erkennen");
  await expect(
    page.getByRole("alert").filter({ hasText: "nicht verfügbar" }),
  ).toBeVisible();
  await click(page, "Ohne Analyse fortfahren");
  await page.getByLabel("Name", { exact: true }).fill("Farn");
  await click(page, "Pflanze speichern");
  await click(page, "Farn");
  await expect(
    page.getByRole("button", { name: "Aktuelles Foto öffnen" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "+ 7 Tage" })).toHaveCount(0);
});
