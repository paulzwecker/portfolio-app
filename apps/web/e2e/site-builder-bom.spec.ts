import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";

test("the campus keeps batch mass separate from capacity and previews one variable roll without changing a run", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-lab/factory-twin/plant#campus");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const select = async (id: string) => {
    if (isMobile) await field("Select equipment").selectOption(id);
    else await button(id).click();
  };
  const enter = async (label: string, value: string) => {
    await field(label).fill(value);
    await field(label).press("Enter");
  };
  await openModel(page, "Equipment editor");
  await select("M1");
  await expect(field("Fixed batch size")).toHaveValue("200");
  await expect(field("Quantity Base resin B")).toHaveValue("40");
  await expect(page.locator(".sbb-batch")).toContainText("280 kg");
  await expect(page.locator(".sbb-note")).toContainText("8 h");
  await enter("Fixed batch size", "220");
  await expect(field("Quantity Base resin B")).toHaveValue("44");
  await expect(page.locator(".sbb-batch")).toContainText("280 kg");
  await select("F1");
  const projected = page.locator(".sbb-rate b");
  await expect(field("Basis Resin H1")).toHaveValue("m2");
  await enter("Preview per roll", "1600");
  await expect(projected).toHaveText(["64 kg", "1,600 m", "1 pcs", "1 pcs"]);
  await expect(page.locator(".sbb-preview")).toContainText("64 min");
  await enter("Quantity Resin H1", "0.05");
  await expect(projected.first()).toHaveText("80 kg");
  await select("T1");
  await enter("Preview per roll", "800");
  await expect(projected).toHaveText([
    "800 m",
    "800 m",
    "128 kg",
    "1 pcs",
    "1 pcs",
  ]);
  await expect(page.locator(".sbb-note")).toContainText("3,500 m");
  await select("F1");
  await expect(field("Preview per roll")).toHaveValue("1000");
  await expect(projected.first()).toHaveText("50 kg");
  await select("M1");
  await expect(field("Fixed batch size")).toHaveValue("220");
});
