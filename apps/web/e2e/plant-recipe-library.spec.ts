import { test, expect } from "@playwright/test";
import { plantFixture } from "./plant-projects";
import { openModel } from "./plant-navigation";

test("a typed recipe can start without machines, mix existing and inline materials and be adapted twice", async ({
  page,
}) => {
  test.setTimeout(130000);
  const { read, suffix } = await plantFixture(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const fill = async (name: string, text: string) => {
    await field(name).fill(text);
    await field(name).press("Enter");
  };
  await page.goto("/lean-lab/factory-twin/plants");
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await field("Plant name").fill("Typed recipes" + suffix);
  await button("Create plant").click();
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  await openModel(page, "Materials");
  await button("Add material").click();
  await field("Material name").fill("Additive A");
  await field("Container").fill("Bag");
  await button("Save").click();
  await openModel(page, "Equipment editor");
  await button("New mixer recipe").click();
  await field("Recipe name").fill("Blend A");
  await button("New output").click();
  await field("Material name").fill("Output A");
  await field("Container").fill("IBC");
  await page.locator("summary").filter({ hasText: "Carrier & load" }).click();
  await page
    .getByRole("combobox", { name: "Load carrier", exact: true })
    .selectOption("ibc");
  for (const [name, value] of [
    ["Width (mm)", "1200"],
    ["Depth (mm)", "1000"],
    ["Height (mm)", "1150"],
    ["Quantity per container", "190"],
  ]) {
    await field(name).fill(value);
  }
  await expect(field("Carrier weight (kg)")).toHaveValue("60");
  await expect(field("Gross weight (kg)")).toHaveText("250 kg gross");
  await button("Add to recipe").click();
  await page
    .getByRole("combobox", { name: "Add from materials", exact: true })
    .selectOption({ label: "Additive A · kg" });
  await fill("Quantity Additive A", "5");
  await button("New material").click();
  await field("Material name").fill("Raw A");
  await field("Container").fill("Drum");
  await button("Add to recipe").click();
  await fill("Quantity Raw A", "95");
  await button("Next · Procedure").click();
  for (const [phase, minutes] of [
    ["Load oven", "120"],
    ["Mix", "30"],
    ["Cool", "10"],
  ]) {
    await page
      .getByRole("combobox", { name: "Phase template", exact: true })
      .selectOption({ label: phase });
    await field("New phase minutes").fill(minutes);
    await button("Add phase").click();
  }
  await button("Create recipe").click();
  const base = page.getByRole("button", { name: /Blend A.*160 min/ });
  await expect(base).toContainText("Unassigned");
  await button("Film Line").click();
  await expect(base).toHaveCount(0);
  await button("Mixer").click();
  await base.click();
  await button("Edit base").click();
  await fill("Quantity Raw A", "85");
  await button("Save base").click();
  for (const name of ["Alpha", "Beta"]) {
    await button("Add equipment").click();
    await field("Equipment name").fill(name);
    await button("Add").click();
    await tab("Recipes & BOM").click();
    await button("New recipe").click();
    await button("Use mixer recipe").click();
    await base.click();
    await button("Use on " + name).click();
    await expect(field("Fixed batch size")).toHaveValue("90");
    if (name === "Alpha") await fill("Fixed batch size", "180");
  }
  await openModel(page, "Materials");
  await button("Used by · Raw A").click();
  await page.getByRole("button", { name: /Alpha.*Machine recipe/ }).click();
  await expect(field("Fixed batch size")).toHaveValue("180");
  await openModel(page, "Materials");
  await button("Used by · Output A").click();
  await page.getByRole("button", { name: /Blend A.*Base recipe/ }).click();
  await expect(base).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("85 kg", { exact: true })).toBeVisible();
  expect(
    await page
      .locator(".sbma-content")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL("/lean-lab/factory-twin/plants");
  const project = await read(id);
  const { site } = project.document;
  expect(site.products).toHaveLength(1);
  expect(site.products[0].steps[0].machines).toHaveLength(2);
  expect(site.materials).toHaveLength(3);
  expect(
    site.materials?.find((m) => m.name === "Output A")?.carrier,
  ).toMatchObject({ kind: "ibc", heightMm: 1150, tareKg: 60, grossKg: 250 });
  for (const name of ["Alpha", "Beta"]) {
    const recipe = site.assets.find((a) => a.name === name)!.recipes![0];
    expect(recipe.phases.map((p) => p.name)).toEqual([
      "Load oven",
      "Mix",
      "Cool",
    ]);
    expect(recipe.inputs[1].amount).toBe(name === "Alpha" ? 170 : 85);
  }
  expect(project.document.study).toBeUndefined();
  await page.goto("/lean-lab/factory-twin/plants?project=" + id);
  await openModel(page, "Equipment editor");
  await button("Recipe library").click();
  await expect(base).toContainText("Alpha, Beta");
});
