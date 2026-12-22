import { expect, test } from "@playwright/test";

test("the campus keeps batch mass separate from capacity and previews one variable roll without changing a run", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-or-leave/beispiel#campus");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const select = async (id: string) => {
    if (isMobile) await field("Anlage wählen").selectOption(id);
    else await button(id).click();
  };
  const enter = async (label: string, value: string) => {
    await field(label).fill(value);
    await field(label).press("Enter");
  };
  await button("Anlageneditor").click();
  await select("M1");
  await expect(field("Feste Batchgröße")).toHaveValue("200");
  await expect(field("Menge Basisharz B")).toHaveValue("40");
  await expect(page.locator(".sbb-batch")).toContainText("280 kg");
  await expect(page.locator(".sbb-note")).toContainText("8 h");
  await enter("Feste Batchgröße", "220");
  await expect(field("Menge Basisharz B")).toHaveValue("44");
  await expect(page.locator(".sbb-batch")).toContainText("280 kg");
  await select("F1");
  const projected = page.locator(".sbb-rate b");
  await expect(field("Bezug Harz H1")).toHaveValue("m2");
  await enter("Vorschau je Rolle", "1600");
  await expect(projected).toHaveText(["64 kg", "1.600 m", "1 Stk", "1 Stk"]);
  await expect(page.locator(".sbb-preview")).toContainText("64 min");
  await enter("Menge Harz H1", "0,05");
  await expect(projected.first()).toHaveText("80 kg");
  await select("T1");
  await enter("Vorschau je Rolle", "800");
  await expect(projected).toHaveText([
    "800 m",
    "800 m",
    "128 kg",
    "1 Stk",
    "1 Stk",
  ]);
  await expect(page.locator(".sbb-note")).toContainText("3.500 m");
  await select("F1");
  await expect(field("Vorschau je Rolle")).toHaveValue("1000");
  await expect(projected.first()).toHaveText("50 kg");
  await select("M1");
  await expect(field("Feste Batchgröße")).toHaveValue("220");
});
