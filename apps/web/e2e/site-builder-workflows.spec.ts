import { expect, test } from "@playwright/test";
import { legacyDraft } from "./site-builder-legacy";

test.beforeEach(legacyDraft);

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-or-leave/site-builder");
});

test("qualifying F06 for M3 closes the gap in the early shift and persists", async ({
  page,
}) => {
  const personal = page.getByRole("button", { name: "Personal", exact: true });
  const early = page.getByRole("button", { name: /^Früh/ });
  const skill = page.getByRole("button", {
    name: /^Team F06 für M3 qualifiziert/,
  });
  await personal.click();
  await expect(early).toContainText("23 / 24");
  await skill.click();
  await expect(early).toContainText("24 / 24");
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(early).toContainText("23 / 24");
  await page.getByRole("button", { name: "Wiederholen" }).click();
  await expect(early).toContainText("24 / 24");
  await page.reload();
  await personal.click();
  await expect(skill).toHaveAttribute("aria-pressed", "true");
  await expect(early).toContainText("24 / 24");
});

test("film inputs and rework are product specific and mixers cannot be reworked", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const back = button("Zum Fließdiagramm");
  const u2 = page.getByRole("checkbox", { name: "U2", exact: true });
  const resin = page.getByLabel("Menge Harz H1");
  await button("Prozesse").click();
  await button("Harz H1 mischen").click();
  await button("Anlagen").click();
  await expect(
    page.getByText("Nach dem Mischen ist keine Nacharbeit möglich."),
  ).toBeVisible();
  await expect(u2).toHaveCount(0);

  if (await back.isVisible()) await back.click();
  await button("Oberfilm").click();
  await button("Stückliste").click();
  await resin.fill("42,5");
  await resin.press("Enter");
  await button("Anlagen").click();
  await expect(page.getByRole("checkbox", { name: "M3" })).toHaveCount(0);
  await u2.check();

  if (await back.isVisible()) await back.click();
  await page
    .getByRole("combobox", { name: "Produkt" })
    .selectOption({ label: "Boreal · H2" });
  await button("Oberfilm").click();
  await expect(page.getByLabel("Menge Harz H2")).toHaveValue("48");
  await button("Anlagen").click();
  await expect(u2).not.toBeChecked();

  await page.reload();
  await button("Prozesse").click();
  await button("Oberfilm").click();
  await expect(resin).toHaveValue("42.5");
  await button("Anlagen").click();
  await expect(u2).toBeChecked();
});
