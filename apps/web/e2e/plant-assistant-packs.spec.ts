import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("additional pack review leaves the primary load untouched and a test plan reaches the same material", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const send = async (message: string) => {
    if (await button("Open assistant").isVisible())
      await button("Open assistant").click();
    if (await button("Conversation").isVisible())
      await button("Conversation").click();
    await page.getByLabel("Message assistant").fill(message);
    await button("Send message").click();
    await expect(button("Accept")).toBeEnabled();
  };
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await button("Copy example plant").click();
  await button("Create copy").click();
  await openModel(page, "Materials");
  await send("Add pack 160 kg, ±10% for Base resin");
  const proposed = page.getByRole("region", { name: "Proposed materials" });
  await expect(
    proposed.getByLabel("Proposed quantity per container"),
  ).toHaveValue("160");
  await proposed.getByLabel("Proposed quantity per container").fill("180");
  await button("Accept").click();
  await send("Test Base resin after receipt and at 75% of 60 days");
  await proposed.locator("summary").filter({ hasText: "Test plan" }).click();
  await proposed.getByLabel("Proposed test at", { exact: true }).fill("50");
  await button("Accept").click();
  await button("Base resin · Edit").click();
  const dialog = page.getByRole("dialog", { name: "Edit material" });
  const nominal = dialog.getByLabel("Quantity per container");
  await expect(nominal).toHaveValue("200");
  await dialog.getByLabel("Allowed packs").selectOption("1");
  await expect(nominal).toHaveValue("180");
  await dialog.locator("summary").filter({ hasText: "Test plan" }).click();
  await expect(dialog.getByText("Test after 30 days")).toBeVisible();
});
