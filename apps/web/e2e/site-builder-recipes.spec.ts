import { openModel } from "./plant-navigation";
import { expect, test } from "@playwright/test";
test("edits one resin for all consumer routes, inspects its source and separates a variant", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await openModel(page, "Equipment editor");
  if (isMobile) await page.getByLabel("Select equipment").selectOption("M1");
  else await button("M1").click();
  const options = page
    .getByRole("combobox", { name: "Recipe for", exact: true })
    .locator("option");
  await expect(options).toHaveCount(3);
  const kg = page.getByLabel("Fixed batch size");
  await kg.fill("210");
  await kg.press("Enter");
  await openModel(page, "Processes");
  await page.getByLabel("Product", { exact: true }).selectOption("h1-b-g");
  await page
    .getByLabel("Operations", { exact: true })
    .selectOption({ label: "Resin H1 mixing" });
  await expect(page.getByLabel("Output material")).toHaveValue("h1");
  await expect(page.locator(".sbp-effective-card")).toContainText("42 kg");
  await button("Edit in equipment editor").click();
  await expect(kg).toHaveValue("210");
  await expect(page.getByText(/operations use this recipe/)).toHaveCount(0);
  await button("Recipe library").click();
  await page
    .getByRole("button", { name: /Resin H1 mixing.*4 operations/ })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Product route" }),
  ).toHaveCount(0);
  await page
    .locator(".sbr-uses summary")
    .filter({ hasText: "M1 · 4 operations" })
    .click();
  await page
    .getByRole("button", { name: /^Detach operation · .*H1-B Glass.*M1$/ })
    .click();
  await expect(options).toHaveCount(4);
  await kg.fill("220");
  await kg.press("Enter");
  await page
    .getByRole("combobox", { name: "Recipe for", exact: true })
    .selectOption(JSON.stringify(["h1-a-c", "resin"]));
  await expect(kg).toHaveValue("210");
  await expect(page.locator(".sbma-content")).toBeVisible();
  expect(
    await page
      .locator(".sbma-content")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});
