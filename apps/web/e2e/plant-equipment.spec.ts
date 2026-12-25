import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";

test("Equipment creates a recipe, adds materials and scales an independent copy", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000);
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const select = (name: string) =>
    page.getByRole("combobox", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  async function pick(id: string) {
    if (isMobile) await select("Select equipment").selectOption(id);
    else await button(id).click();
  }
  await openModel(page, "Equipment editor");
  await pick("M1");
  const tab = page.getByRole("tab", { name: "Recipes & BOM" });
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await tab.press("ArrowRight");
  await expect(button("New recipe")).toBeHidden();
  await tab.click();
  await button("New recipe").click();
  await field("Recipe name").fill("Trial blend");
  await select("Output material").selectOption("h1");
  await field("Production time").fill("80");
  await select("Add from materials").selectOption("base");
  await field("Quantity Base resin").fill("99");
  await field("Quantity Base resin").press("Enter");
  await button("New material").click();
  await field("Material name").fill("Trial hardener");
  await field("Container").fill("Drum");
  await button("Save").click();
  await expect(field("Quantity Trial hardener")).toHaveValue("1");
  await button("Create recipe").click();
  await expect(field("Fixed batch size")).toHaveValue("100");
  const sourceKey = await select("Recipe for").inputValue();
  await pick("M2");
  await button("Qualify recipe").click();
  await select("Source recipe").selectOption({ label: "M1 · Trial blend" });
  await expect(page.getByText(/Scale 100 kg to 300 kg/)).toBeVisible();
  await button("Qualify on M2").click();
  await expect(field("Quantity Trial hardener")).toHaveValue("3");
  await field("Fixed batch size").fill("200");
  await field("Fixed batch size").press("Enter");
  await expect(field("Quantity Trial hardener")).toHaveValue("2");
  await pick("M1");
  await select("Recipe for").selectOption(sourceKey);
  await expect(field("Fixed batch size")).toHaveValue("100");
  expect(
    await page
      .locator(".sbma-content")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});
