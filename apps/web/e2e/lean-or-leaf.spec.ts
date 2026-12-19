import { expect, test } from "@playwright/test";

test("play a full week from the hub, keep a record and start again", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: "Lean or Leaf" }).click();
  await page.getByRole("link", { name: "Ins Werk" }).click();
  await expect(page).toHaveURL(/\/lean-or-leaf\/spiel$/);
  const button = (name: string) => page.getByRole("button", { name });
  const decisions = [
    "Lager heute tauschen",
    "Passend zum Bedarf bestellen",
    "Am Band kurz abstimmen",
    "Techniker kommen lassen",
    "Pünktlich Feierabend",
  ];
  for (const decision of decisions) {
    await expect(button("Entscheidung wählen")).toBeDisabled();
    await button(decision).click();
    await button("Schicht starten").click();
    await expect(page.getByText(/Schichtbericht/)).toBeVisible();
    await page
      .getByRole("button", { name: /Weiter zum|Zur Wochenbilanz/ })
      .click();
  }
  await expect(page.getByText("Lieferung geschafft!")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Lieferung geschafft!")).toBeVisible();
  await button("Schichtbuch").click();
  await expect(
    page.getByRole("dialog").getByText("Passend zum Bedarf bestellen"),
  ).toBeVisible();
  await button("Schließen").click();
  await button("Neue Woche").click();
  await expect(
    page.getByRole("heading", { name: "Montag", exact: true }),
  ).toBeVisible();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("lean-or-leaf.v1")!),
  );
  expect(saved.plans).toHaveLength(0);
  expect(saved.best).toBeGreaterThan(0);
});

test("reassign staff, pause a shift, skip ahead and resume after reload", async ({
  page,
}) => {
  await page.goto("/lean-or-leaf/spiel");
  const button = (name: string) => page.getByRole("button", { name });
  await button("Prüfung").click();
  await button("Eilgang").click();
  await button("Holgers Playlist").click();
  await button("Schicht starten").click();
  await button("Pause").click();
  await expect(page.getByRole("heading", { name: "Pause" })).toBeVisible();
  await button("Weiter").click();
  await button("Zum Ende").click();
  await expect(page.getByText("Prüfung · Eilgang")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Dienstag", exact: true }),
  ).toBeVisible();
  await button("Neustart").click();
  await button("Abbrechen").click();
  await expect(
    page.getByRole("heading", { name: "Dienstag", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
