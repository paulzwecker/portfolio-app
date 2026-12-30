import { expect, test, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function send(page: Page, message: string) {
  await page.getByLabel("Message assistant").fill(message);
  await button(page, "Send message").click();
  await expect(button(page, "Accept")).toBeEnabled();
}
test.beforeEach(async ({ page }) => {
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await button(page, "Copy example plant").click();
  await button(page, "Create copy").click();
  if (await button(page, "Open assistant").isVisible())
    await button(page, "Open assistant").click();
});
test("an operator reviews the people and staffing fields of a specific recipe phase", async ({
  page,
  isMobile,
}) => {
  await openModel(page, "Equipment editor");
  if (isMobile) await page.getByLabel("Select equipment").selectOption("M1");
  else await button(page, "M1").click();
  await page.getByRole("tab", { name: "Recipes & BOM" }).click();
  await page.getByRole("tab", { name: "Procedure" }).click();
  const staffing = page.getByLabel(/^Staffing for /).first();
  const people = page.getByLabel(/^People for /).first();
  await staffing.focus();
  await page.getByRole("button", { name: /^Use field · Staffing for/ }).click();
  await send(page, "Set field to Automatic");
  await button(page, "Accept").click();
  await expect(people).toHaveValue("0");
  await people.focus();
  await page.getByRole("button", { name: /^Use field · People for/ }).click();
  await send(page, "Set field to 3");
  await button(page, "Accept").click();
  await expect(people).toHaveValue("3");
  await expect(staffing).toHaveValue("manual");
});
test("review and amend a team absence rule in People without changing the shift default", async ({
  page,
}) => {
  await openModel(page, "People");
  await button(page, "Shift settings").click();
  await send(page, "Set absence for Production early shift to 5%");
  const rate = page.getByLabel("Proposed absence rate");
  await expect(rate).toHaveValue("5");
  await rate.fill("8");
  await button(page, "Accept").click();
  await page.getByLabel("Early shift teams and people").click();
  await button(page, "Distribution · Production absence · Early").click();
  await expect(
    page.getByLabel("Absence probability", { exact: true }),
  ).toHaveValue("8");
});
test("the component review updates Equipment only after confirmation", async ({
  page,
  isMobile,
}) => {
  await openModel(page, "Equipment editor");
  if (isMobile) await page.getByLabel("Select equipment").selectOption("M1");
  else await button(page, "M1").click();
  await page.getByRole("tab", { name: "Equipment details" }).click();
  await send(page, "Service Agitator on M1 every 450 hours for 35 minutes");
  await page.getByLabel("Proposed service duration").fill("55");
  await page.getByLabel("Proposed maintenance staff").fill("3");
  await page.getByLabel("Proposed last service").fill("2026-03-19");
  await button(page, "Accept").click();
  await expect(
    page
      .getByRole("row")
      .filter({ has: page.getByLabel("Schedule maintenance for Agitator") })
      .getByLabel("Service duration", { exact: true }),
  ).toHaveValue("55");
  await expect(
    page.getByLabel("Schedule maintenance for Agitator"),
  ).toBeChecked();
  await expect(page.getByLabel("Maintenance staff for Agitator")).toHaveValue(
    "3",
  );
  await expect(page.getByLabel("Last service for Agitator")).toHaveValue(
    "2026-03-19",
  );
});
