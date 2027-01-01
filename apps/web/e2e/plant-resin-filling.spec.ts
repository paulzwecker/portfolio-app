import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("the mixer recipe keeps its rates and follows the selected output pack in Materials", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const tab = (name: string) =>
    page.getByRole("tab", { name, exact: true }).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const select = (name: string) =>
    page.getByRole("combobox", { name, exact: true });
  const set = async (label: string, value: string) => {
    await field(label).fill(value);
    await field(label).press("Enter");
  };
  const pick = async (mixer: string) => {
    if (isMobile) await select("Select equipment").selectOption(mixer);
    else await button(mixer).click();
  };
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Equipment editor");
  await pick("M1");
  await expect(field("Fixed batch size")).toHaveValue("200");
  const key = await select("Recipe for").inputValue();
  await tab("Filling");
  await button("Enable timed filling").click();
  await set("Minutes per container", "4");
  await set("Minutes per slot", "3");
  const pack = select("Filling pack");
  const result = page.getByRole("region", { name: "Filling result" });
  await expect(pack).toHaveValue("");
  await expect(result).toContainText("7 min filling");
  await expect(result).toContainText("Last container 200 kg");
  await pack.selectOption("Drum");
  await expect(result).toContainText("18 min filling");
  await expect(result).toContainText("3 containers × 4 min + 2 slots × 3 min");
  await expect(result).toContainText("Last container 40 kg");
  await expect(result).toContainText("Last slot 40 kg");
  await expect(result).toContainText("cleaning takes 25 min");
  await tab("Procedure");
  await expect(field("Calculated filling minutes")).toHaveText("18");
  await expect(field("Minutes Fill containers")).toHaveCount(0);
  await expect(field("Minutes Cleaning")).toHaveValue("25");
  await button("Fill containers earlier").click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Keep one Fill phase" }),
  ).toBeVisible();
  await tab("Filling");
  await button("Edit material").click();
  const dialog = page.getByRole("dialog", { name: "Edit material" });
  await expect(
    dialog.getByRole("combobox", { name: "Allowed packs", exact: true }),
  ).toHaveValue("1");
  await expect(dialog.getByLabel("Container", { exact: true })).toHaveValue(
    "Drum",
  );
  await dialog.getByLabel("Quantity per container").fill("100");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(result).toContainText("11 min filling");
  await expect(result).toContainText("Last container 100 kg");
  await expect(result).toContainText("Last slot 200 kg");
  await pick("M2");
  await tab("Filling");
  await expect(button("Enable timed filling")).toBeVisible();
  await pick("M1");
  await select("Recipe for").selectOption(key);
  await tab("Filling");
  await expect(pack).toHaveValue("Drum");
  await expect(field("Minutes per container")).toHaveValue("4");
  await expect(field("Minutes per slot")).toHaveValue("3");
  await expect(result).toContainText("11 min filling");
  expect(
    await page
      .locator(".sbma-content")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("Disable timed filling").click();
  await tab("Procedure");
  await expect(field("Minutes Fill containers")).toHaveValue("20");
});

test("configure per-container filling in a new recipe with no fixed filling phase", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(70000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const select = (name: string) =>
    page.getByRole("combobox", { name, exact: true });
  const tab = (name: string) =>
    page.getByRole("tab", { name, exact: true }).click();
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Equipment editor");
  if (isMobile) await select("Select equipment").selectOption("M1");
  else await button("M1").click();
  await button("New recipe").click();
  await field("Recipe name").fill("Small batch");
  await select("Output material").selectOption("h1");
  await select("Add from materials").selectOption("base");
  await field("Quantity Base resin").fill("95");
  await field("Quantity Base resin").press("Enter");
  await button("Next · Procedure").click();
  await field("New phase minutes").fill("50");
  await button("Add phase").click();
  await tab("Filling");
  await button("Enable timed filling").click();
  await select("Filling pack").selectOption("Drum");
  await field("Minutes per container").fill("5");
  await field("Minutes per container").press("Enter");
  await button("Create recipe").click();
  await tab("Filling");
  const result = page.getByRole("region", { name: "Filling result" });
  await expect(result).toContainText("10 min filling");
  await expect(result).toContainText("Last container 15 kg");
  await expect(result).toContainText("The last pickup frees the mixer");
  await tab("Procedure");
  await expect(
    page.getByText("Sequence per lot · Total time 1 h", { exact: true }),
  ).toBeVisible();
});
