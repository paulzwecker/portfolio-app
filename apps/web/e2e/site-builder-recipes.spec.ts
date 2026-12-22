import { expect, test } from "@playwright/test";
test("edits one resin for all consumer routes, inspects its source and separates a variant", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-or-leave/beispiel");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Anlageneditor").click();
  if (isMobile) await page.getByLabel("Anlage wählen").selectOption("M1");
  else await button("M1").click();
  const options = page
    .getByRole("combobox", { name: "Rezept für", exact: true })
    .locator("option");
  await expect(options).toHaveCount(3);
  const kg = page.getByLabel("Feste Batchgröße");
  await kg.fill("210");
  await kg.press("Enter");
  await button("Prozesse").click();
  await page.getByLabel("Produkt", { exact: true }).selectOption("h1-b-g");
  await button("Harz H1 mischen").click();
  await expect(page.getByLabel("Ausgangsmaterial")).toHaveValue("h1");
  await expect(page.locator(".sbp-effective-card")).toContainText("42 kg");
  await button("Im Anlageneditor bearbeiten").click();
  await expect(kg).toHaveValue("210");
  await page.locator(".sbr-uses summary").click();
  await page
    .getByRole("button", { name: /^Arbeitsgang lösen · .*H1-B Glas/ })
    .click();
  await expect(options).toHaveCount(4);
  await kg.fill("220");
  await kg.press("Enter");
  await page
    .getByRole("combobox", { name: "Rezept für", exact: true })
    .selectOption(JSON.stringify(["h1-a-c", "resin"]));
  await expect(kg).toHaveValue("210");
  await expect(page.locator(".sbma-content")).toBeVisible();
  expect(
    await page
      .locator(".sbma-content")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});
