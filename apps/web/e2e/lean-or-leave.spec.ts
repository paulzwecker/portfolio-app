import { expect, test } from "@playwright/test";

test("configure a prepreg week and restore the freezer, machine and order controls", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: "Lean or Leave" }).click();
  await page.getByRole("link", { name: "Werk übernehmen" }).click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("Woche starten")).toBeEnabled();
  await button("Werksetup").click();
  await page.getByLabel("Freezer · Plätze").fill("0");
  await expect(button("Werte übernehmen")).toBeDisabled();
  await page.getByLabel("Freezer · Plätze").fill("21");
  await page
    .getByRole("combobox", { name: "Bereich" })
    .selectOption({ label: "Anfangsbestand" });
  await page.getByLabel("Comet · Harzlose").fill("1");
  await button("Werte übernehmen").click();
  await expect(page.getByText("/ 21", { exact: true })).toBeVisible();
  await button("Challenge").click();
  await page.reload();
  await expect(button("Woche starten")).toBeEnabled();
  await expect(button("Challenge")).toHaveAttribute("aria-pressed", "true");
  await button("Kampagne").click();
  await expect(page.getByText("/ 21", { exact: true })).toBeVisible();
  await button("WIP").click();
  await page.getByLabel("Lagerstrategie").selectOption("2");
  await button("Freezer").click();
  await expect(page.getByText("H009 · Harz")).toBeVisible();
  await page.getByText("H001 · Harz").click();
  await page.getByRole("button", { name: /Auftauen ·/ }).click();
  await button("Raum").click();
  await expect(page.getByText("Taut auf").first()).toBeVisible();
  await button("Aufträge").click();
  await button("Vorziehen").first().click();
  await expect(page.getByText(/1\. Boreal/)).toBeVisible();
  await button("Werk").click();
  await button("Film Line 1").click();
  await expect(page.getByRole("option", { name: /Boreal/ })).toHaveJSProperty(
    "disabled",
    true,
  );
  await page.getByLabel("Folgeaufträge").selectOption("2");
  await button("Schließen").click();
  await page.reload();
  await button("Woche starten").click();
  await button("Pause").click();
  await button("Vorspulen").click();
  await expect(page.getByText("Der Slitter kann Techno")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByText("Der Slitter kann Techno")).toBeVisible();
  await page.getByRole("button", { name: /Lager tauschen/ }).click();
  await button("Vorspulen").click();
  await expect(page.getByText("Spät", { exact: true })).toBeVisible();
  await button("Aufträge").click();
  await expect(page.getByText(/1\. Boreal/)).toBeVisible();
  await button("Werk").click();
  await button("Film Line 1").click();
  await expect(page.getByLabel("Folgeaufträge")).toHaveValue("2");
  await button("Schließen").click();
  for (const name of ["WIP", "Team", "Labor", "Bilanz", "Werk"]) {
    await button(name).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
});
test("run all 21 sandbox shifts via the legacy link, reload results and restart", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("/lean-or-leaf/spiel");
  await expect(page).toHaveURL(/\/lean-or-leave\/spiel$/);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("Woche starten")).toBeEnabled();
  await button("Sandbox").click();
  await button("Woche starten").click();
  await button("Pause").click();
  for (let i = 0; i < 21; i++) await button("Vorspulen").click();
  await expect(page.getByText("Versuch beendet")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Versuch beendet")).toBeVisible();
  await button("Neue Woche").click();
  await button("Challenge").click();
  await button("Werksetup").click();
  await expect(page.getByLabel("Freezer · Plätze")).toBeDisabled();
});
