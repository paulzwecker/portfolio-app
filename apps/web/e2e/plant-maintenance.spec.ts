import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("activate a component in Equipment, validate its opening meter and restore the rule with Undo", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Equipment editor");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  if (isMobile) await page.getByLabel("Select equipment").selectOption("M1");
  else await button("M1").click();
  await page.getByRole("tab", { name: "Equipment details" }).click();
  await page
    .getByText("Components & maintenance", { exact: false })
    .first()
    .click();
  const enable = page.getByRole("checkbox", {
    name: "Schedule maintenance for Agitator",
  });
  const hours = page.getByLabel("Hours since service", { exact: true });
  const minutes = page.getByLabel("Service duration", { exact: true });
  await expect(enable).not.toBeChecked();
  await expect(hours).toHaveCount(0);
  await enable.check();
  await expect(minutes).toHaveValue("60");
  await minutes.fill("45");
  await minutes.press("Enter");
  await hours.fill("501");
  await expect(hours).toHaveAttribute("aria-invalid", "true");
  await hours.fill("500");
  await hours.press("Enter");
  await expect(page.getByText("Service due at plan start.")).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Schedule maintenance for Drive" }),
  ).not.toBeChecked();
  await enable.uncheck();
  await expect(hours).toHaveCount(0);
  await button("Undo").click();
  await expect(enable).toBeChecked();
  await expect(hours).toHaveValue("500");
  await expect(minutes).toHaveValue("45");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
