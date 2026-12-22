import { test, expect } from "@playwright/test";

test("the session baseline survives a tab switch and the annual worker compares the same orders", async ({
  page,
}) => {
  test.setTimeout(100_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-or-leave/beispiel#campus");
  await button("Simulation").click();
  await button("Woche & Jahr").click();
  const week = page.getByRole("region", { name: "Wochenvergleich" });
  await expect(week).toContainText("OEE · Slitter");
  await button("Als Basis merken").click();
  await button("Anlageneditor").click();
  await button("Simulation").click();
  await button("Werk live").click();
  await button("C · Werk 24/7").click();
  await button("Woche & Jahr").click();
  await expect(button("Basis aktualisieren")).toBeVisible();
  await expect(week).toContainText("OTIF");
  await button("Jahr · 52 Wochen").click();
  const year = page.getByRole("region", { name: "Jahresergebnis" });
  await expect(year).toContainText("OTIF", { timeout: 80_000 });
  await expect(year).toContainText("OEE · Slitter");
  await expect(year).not.toContainText(/NaN|Infinity/);
  const slider = year.getByRole("slider", { name: "Freigaben je Woche" });
  await slider.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", /^Woche 52/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button("Woche").click();
  await expect(week).toBeVisible();
  expect(errors).toEqual([]);
});
