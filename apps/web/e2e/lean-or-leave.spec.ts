import { expect, test } from "@playwright/test";

test("play a week with both lines, all radio calls and no skipped decisions", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: "Lean or Leave" }).click();
  await page.getByRole("link", { name: "Schicht übernehmen" }).click();
  await expect(page).toHaveURL(/\/lean-or-leave\/spiel$/);
  const button = (name: string) => page.getByRole("button", { name });
  const decision = page.getByRole("dialog", {
    name: "Entscheidung erforderlich",
  });
  for (let d = 0; d < 5; d++) {
    await button("Schicht starten").click();
    for (let n = 0; n < 3; n++) {
      await button("Vorspulen").click();
      await expect(decision).toBeVisible();
      const change = await decision
        .getByText("Das letzte Tape ist durch")
        .isVisible();
      if (change) await button("SMED-Team dazuholen").click();
      else await decision.getByRole("button").first().click();
    }
    await button("Vorspulen").click();
    await expect(page.getByText(/Schichtbericht/)).toBeVisible();
    await page
      .getByRole("button", { name: /Weiter zum|Zur Wochenbilanz/ })
      .click();
  }
  await expect(page.getByText("Lean. Ihr bleibt!")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Lean. Ihr bleibt!")).toBeVisible();
  await button("Schichtbuch").click();
  await expect(
    page.getByRole("dialog").getByText(/Lager tauschen/),
  ).toBeVisible();
  await button("Schließen").click();
  await button("Neue Woche").click();
  await expect(button("Schicht starten")).toBeVisible();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("lean-or-leave.v2")!),
  );
  expect(saved.shifts).toHaveLength(0);
  expect(saved.best).toBeGreaterThan(0);
});

test("old links, interrupted calls, fast-forward and changeover in progress", async ({
  page,
}) => {
  await page.goto("/lean-or-leaf/spiel");
  await expect(page).toHaveURL(/\/lean-or-leave\/spiel$/);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Linie 2").click();
  await button("Sprint").last().click();
  await button("Schicht starten").click();
  await button("Pause").click();
  await button("Details Linie 1").click();
  await expect(
    page.getByRole("dialog").getByText("Zwischenlager"),
  ).toBeVisible();
  await button("Schließen").click();
  await button("Weiter").click();
  await button("Vorspulen").click();
  await expect(page.getByText("Der Slitter kann Techno")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Der Slitter kann Techno")).toBeVisible();
  await page.getByRole("button", { name: /Den Beat aufnehmen/ }).click();
  await button("Vorspulen").click();
  await expect(page.getByText("Das letzte Tape ist durch")).toBeVisible();
  await page.getByRole("button", { name: /Standardwechsel/ }).click();
  await button("Pause").click();
  await expect(page.getByText(/Changeover ·/).first()).toBeVisible();
  await page.reload();
  await expect(button("Weiter")).toBeVisible();
  await expect(page.getByText(/Changeover ·/).first()).toBeVisible();
  await button("Neustart").click();
  await button("Abbrechen").click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
