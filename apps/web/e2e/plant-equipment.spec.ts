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
  await expect(
    page.getByRole("tablist", { name: "Equipment settings" }).getByRole("tab"),
  ).toHaveText(["Equipment details", "Recipes & BOM", "Changeover matrix"]);
  await expect(button("Qualify recipe")).toHaveCount(0);
  await expect(button("Use mixer recipe")).toHaveCount(0);
  await tab.press("ArrowRight");
  await expect(button("New recipe")).toBeHidden();
  await tab.click();
  await button("New recipe").click();
  await expect(button("From scratch")).toHaveAttribute("aria-pressed", "true");
  await field("Recipe name").fill("Trial blend");
  await select("Output material").selectOption("h1");
  await select("Add from materials").selectOption("base");
  await field("Quantity Base resin").fill("99");
  await field("Quantity Base resin").press("Enter");
  await button("New material").click();
  await field("Material name").fill("Trial hardener");
  await field("Container").fill("Drum");
  await button("Add to recipe").click();
  await expect(field("Quantity Trial hardener")).toHaveValue("1");
  await pick("M2");
  await expect(button("New recipe")).toBeVisible();
  await pick("M1");
  await expect(field("Recipe name")).toHaveValue("Trial blend");
  await openModel(page, "Materials");
  await page
    .getByRole("searchbox", { name: "Search materials" })
    .fill("Trial hardener");
  await expect(button("Trial hardener · Edit")).toHaveCount(0);
  await openModel(page, "Equipment editor");
  await expect(field("Quantity Trial hardener")).toHaveValue("1");
  await button("Discard").click();
  await page
    .getByRole("dialog", { name: "Discard this recipe?" })
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect(field("Quantity Base resin")).toHaveValue("99");
  await button("Next · Procedure").click();
  await field("New phase minutes").fill("80");
  await button("Add phase").click();
  const staffing = select("Staffing for Production · 1");
  const people = select("People for Production · 1");
  await people.selectOption("0");
  await expect(staffing).toHaveValue("automatic");
  await people.selectOption("2");
  await expect(staffing).toHaveValue("manual");
  await button("Create recipe").click();
  await expect(field("Fixed batch size")).toHaveValue("100");
  const sourceKey = await select("Recipe for").inputValue();
  await pick("M2");
  await button("New recipe").click();
  await button("Qualify recipe").click();
  await select("Source recipe").selectOption({ label: "M1 · Trial blend" });
  await expect(page.getByText(/Scale 100 kg to 300 kg/)).toBeVisible();
  await button("Qualify on M2").click();
  await expect(field("Quantity Trial hardener")).toHaveValue("3");
  await page.getByRole("tab", { name: "Procedure" }).click();
  await expect(people).toHaveValue("2");
  await staffing.selectOption("automatic");
  await expect(people).toHaveValue("0");
  await page.getByRole("tab", { name: "Bill of materials" }).click();
  await field("Fixed batch size").fill("200");
  await field("Fixed batch size").press("Enter");
  await expect(field("Quantity Trial hardener")).toHaveValue("2");
  // The new copy keeps its own batch size but both mixers fill the same H1.
  const filling = page.getByRole("tab", { name: "Filling", exact: true });
  const pack = page.locator(".sbr-load:visible");
  await filling.click();
  await button("Edit material").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Material name")).toHaveValue("Resin H1");
  await dialog.getByLabel("Quantity per container").fill("70");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(pack).toContainText("200 kg · 3 ×");
  await pick("M1");
  await select("Recipe for").selectOption(sourceKey);
  await expect(field("Fixed batch size")).toHaveValue("100");
  await filling.click();
  await expect(pack).toContainText("70 kg per");
  await expect(pack).toContainText("100 kg · 2 ×");
  expect(
    await page
      .locator(".sbma-content")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});

test("M1 previews affected orders and explicitly restores original recipes and routes", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000);
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Equipment editor");
  if (isMobile) await page.getByLabel("Select equipment").selectOption("M1");
  else await page.getByRole("button", { name: "M1", exact: true }).click();
  const review = async () => {
    await page.getByRole("button", { name: "New recipe", exact: true }).click();
    await page
      .getByRole("button", { name: "Use mixer recipe", exact: true })
      .click();
    await page.locator(".sbma-qualifications summary").click();
  };
  const resin = page.getByRole("checkbox", { name: /^Resin H1/ });
  const fixed = page.getByLabel("Fixed batch size");
  const modal = page.getByRole("dialog");
  await expect(fixed).toHaveValue("200");
  await review();
  await resin.click();
  await expect(modal).toContainText("71 → 63");
  await expect(modal).toContainText("A09, A10, A11, A12");
  await expect(modal).toContainText("200 kg");
  await modal.getByRole("button", { name: "Cancel" }).click();
  await expect(resin).toBeChecked();
  await resin.click();
  await modal.getByRole("button", { name: "Remove approval" }).click();
  await expect(resin).not.toBeChecked();
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(page.getByText(/A route or machine is missing/)).toBeVisible();
  await openModel(page, "Equipment editor");
  await review();
  await resin.click();
  await expect(modal).toContainText("63 → 71");
  await modal.getByRole("button", { name: "Restore approval" }).click();
  await page.getByRole("button", { name: "Back to equipment" }).click();
  await expect(fixed).toHaveValue("200");
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(page.getByLabel("Schedule machine")).toBeVisible();
});
