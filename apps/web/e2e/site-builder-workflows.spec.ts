import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";
import { legacyDraft } from "./site-builder-legacy";

test.beforeEach(legacyDraft);

test.beforeEach(async ({ page }) => {
  await page.goto("/lean-or-leave/site-builder");
});

test("qualifying F06 for M3 closes the gap in the early shift and persists", async ({
  page,
}) => {
  const early = page.getByRole("button", { name: /^Early/ });
  const skill = page.getByRole("button", {
    name: /^Team F06 · M3 · /,
  });
  await openModel(page, "People");
  await expect(early).toContainText("23 / 24");
  await skill.click();
  await expect(skill).toHaveAccessibleName("Team F06 · M3 · In training");
  await expect(early).toContainText("23 / 24");
  await skill.click();
  await expect(skill).toHaveAccessibleName("Team F06 · M3 · Qualified");
  await expect(early).toContainText("24 / 24");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(early).toContainText("23 / 24");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(early).toContainText("24 / 24");
  await page.reload();
  await openModel(page, "People");
  await expect(skill).toHaveAttribute("aria-pressed", "true");
  await expect(early).toContainText("24 / 24");
});

test("film inputs and rework are product specific and mixers cannot be reworked", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const back = button("Back to flowchart");
  const u2 = page.getByRole("checkbox", { name: "U2", exact: true });
  const resin = page.getByLabel("Quantity Resin H1");
  await openModel(page, "Processes");
  await button("Resin H1 mixing").click();
  await button("Equipment").click();
  await expect(
    page.getByText("Rework is unavailable after mixing."),
  ).toBeVisible();
  await expect(u2).toHaveCount(0);

  if (await back.isVisible()) await back.click();
  await button("Top film").click();
  await button("Bill of materials").click();
  await resin.fill("42.5");
  await resin.press("Enter");
  await button("Equipment").click();
  await expect(page.getByRole("checkbox", { name: "M3" })).toHaveCount(0);
  await u2.check();

  if (await back.isVisible()) await back.click();
  await page
    .getByRole("combobox", { name: "Product" })
    .selectOption({ label: "Boreal · H2" });
  await button("Top film").click();
  await expect(page.getByLabel("Quantity Resin H2")).toHaveValue("48");
  await button("Equipment").click();
  await expect(u2).not.toBeChecked();

  await page.reload();
  await openModel(page, "Processes");
  await button("Top film").click();
  await expect(resin).toHaveValue("42.5");
  await button("Equipment").click();
  await expect(u2).toBeChecked();
});
