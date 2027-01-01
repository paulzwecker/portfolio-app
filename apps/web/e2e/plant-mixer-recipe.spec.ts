import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("edit, reorder and reopen mixer charges with an underdose and a conditional top-up", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const select = (name: string) =>
    page.getByRole("combobox", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const set = async (label: string, value: string) => {
    await field(label).fill(value);
    await field(label).press("Enter");
  };
  const pick = async (id: string) => {
    if (isMobile) await select("Select equipment").selectOption(id);
    else await button(id).click();
  };
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Equipment editor");
  await pick("M1");
  await button("New recipe").click();
  await field("Recipe name").fill("Sequential resin");
  await select("Output material").selectOption("h1");
  await select("Add from materials").selectOption("base");
  await set("Quantity Base resin", "90");
  await select("Add from materials").selectOption("agent-h1");
  await set("Quantity Hardener H1", "10");
  await button("Next · Procedure").click();
  for (const [preset, minutes] of [
    ["Charge-base", "5"],
    ["Automatic mixing", "40"],
    ["Charge-agent-h1", "4"],
    ["Check-agent-h1", "3"],
  ]) {
    await select("Phase template").selectOption(preset);
    await field("New phase minutes").fill(minutes);
    await button("Add phase").click();
  }
  await expect(select("People for Automatic mixing · 2")).toHaveValue("0");
  await expect(select("Staffing for Charge Hardener H1 · 3")).toHaveValue(
    "manual",
  );
  await button("Check Hardener H1 earlier").click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Charge the ingredient before" }),
  ).toBeVisible();
  await expect(field("Phase 4")).toHaveValue("Check Hardener H1");
  await button("Automatic mixing earlier").click();
  await expect(field("Phase 1")).toHaveValue("Automatic mixing");
  await button("Automatic mixing later").click();
  await set("Shortfall · Hardener H1", "1,5");
  await set("Top-up time · Hardener H1", "4");
  await expect(page.getByText(/First charge 8.5 kg/)).toContainText(
    "check again (+7 min)",
  );
  await expect(
    page.getByText("Sequence per lot · Total time 59 min", { exact: true }),
  ).toBeVisible();
  await button("Create recipe").click();
  await expect(field("Fixed batch size")).toHaveValue("100");
  const key = await select("Recipe for").inputValue();
  await button("Hardener H1 · Remove").click();
  await expect(field("Quantity Hardener H1")).toHaveValue("10");
  await set("Fixed batch size", "200");
  await expect(field("Quantity Hardener H1")).toHaveValue("20");
  await pick("M2");
  await pick("M1");
  await select("Recipe for").selectOption(key);
  await page.getByRole("tab", { name: "Procedure" }).click();
  await expect(field("Shortfall · Hardener H1")).toHaveValue("3");
  await expect(page.getByText(/First charge 17 kg/)).toContainText(
    "Top up 3 kg",
  );
  await expect(field("Top-up time · Hardener H1")).toHaveValue("4");
  expect(
    await page
      .locator(".sbma-content")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await button("Check Hardener H1 · Remove").click();
  await expect(field("Shortfall · Hardener H1")).toHaveCount(0);
  await select("Material action for Charge Hardener H1 · 3").selectOption("");
  await button("Link ingredients").click();
  await select("Material action for Charge Hardener H1 · 3").selectOption(
    "Charge-agent-h1",
  );
  await expect(
    select("Material action for Charge Hardener H1 · 3"),
  ).toHaveValue("Charge-agent-h1");
});
