import { expect, test } from "@playwright/test";

test("the planner keeps a frozen week, adjusts paired lengths and brings an awarded order forward exactly once", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const enter = async (label: string, value: string) => {
    await field(label).fill(value);
    await field(label).press("Enter");
  };
  await page.goto("/lean-or-leave/beispiel#campus");
  await button("Simulation").click();
  await button("Aufträge").click();
  const orders = page.locator(".wplan > ol > li");
  await expect(orders).toHaveCount(15);
  if (await button("Wochenplan fixieren").isVisible()) {
    await button("Wochenplan fixieren").click();
  }
  await expect(button("Auftrag hinzufügen")).toBeDisabled();
  await page.locator(".wc-pool summary").click();
  await button("Neu auslosen").click();
  await expect(field("Startwert")).toHaveValue("2608");
  await expect(button("In diese Woche vorziehen")).toBeDisabled();
  await expect(orders).toHaveCount(15);
  await button("Wochenplan entsperren").click();
  await page.locator(".wc-campaigns summary").click();
  await field("Kampagne F1").selectOption("3");
  await expect(field("Kampagne F1")).toHaveValue("3");
  await button("Auftrag A01 bearbeiten").click();
  await enter("Ober- und Unterfilm", "1600");
  await enter("Tape je Rolle", "800");
  await enter("Kundenlänge", "4800");
  await expect(page.locator(".wc-sizing")).toContainText("Geplant 4.800 m");
  await expect(page.locator(".wc-sizing")).toContainText(
    "innerhalb der Toleranz",
  );
  await button("In diese Woche vorziehen").click();
  await expect(orders).toHaveCount(16);
  await button("Zurück zu offenen Zusagen").click();
  await expect(orders).toHaveCount(15);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
