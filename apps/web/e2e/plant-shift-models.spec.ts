import { expect, test, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function propose(page: Page, message: string) {
  if (await button(page, "Open assistant").isVisible())
    await button(page, "Open assistant").click();
  if (await button(page, "Conversation").isVisible())
    await button(page, "Conversation").click();
  await page.getByLabel("Message assistant").fill(message);
  await button(page, "Send message").click();
  await expect(button(page, "Accept")).toBeEnabled();
}
async function collapse(page: Page) {
  if (await button(page, "Collapse assistant").isVisible())
    await button(page, "Collapse assistant").click();
}
test.beforeEach(async ({ page }) => {
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await button(page, "Copy example plant").click();
  await button(page, "Create copy").click();
  await openModel(page, "People");
  await collapse(page);
  await button(page, "Shift models").click();
});
test("a manual pattern supports optional Saturday review, mixed coverage and personal overrides", async ({
  page,
}) => {
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await button(page, "Add shift model").click();
  const saturday = field("Sat · 06:00–14:00");
  await expect(saturday).not.toBeChecked();
  await field("Model name").fill("Weekend");
  await button(page, "Save model").click();
  await propose(page, "Enable optional shifts for Weekend");
  await expect(saturday).toBeChecked();
  await button(page, "Accept").click();
  await collapse(page);
  await button(page, "Edit shift model · Weekend").click();
  await expect(saturday).toBeChecked();
  await button(page, "Cancel").click();
  await button(page, "Production").click();
  await field("P001 · Shift model and team").selectOption({
    label: "Weekend · Team A",
  });
  await button(page, "Weekend · Team A · 1 person").click();
  await field("Coverage day").selectOption({ label: "Sat" });
  await expect(page.getByText("Off shift", { exact: true })).toHaveCount(0);
  await button(page, "Distribution · Production absence · Weekend").click();
  await field("Absence probability").fill("12");
  await button(page, "Save distribution").click();
  const personal = button(page, "Distribution · P001 absence");
  await personal.click();
  await expect(page.getByText("From Weekend · 12%")).toBeVisible();
  await field("Absence probability").fill("0");
  await button(page, "Save distribution").click();
  await expect(personal).toHaveAttribute("data-set", "true");
});
test("a reviewed four-team model stays editable and a manual reassignment blocks a stale suggestion", async ({
  page,
}) => {
  await propose(page, "Add shift model 24/7 named Continuous");
  const proposed = page.getByRole("region", { name: "Proposed shift models" });
  await proposed.getByLabel("Model name").fill("Dispatch");
  await button(page, "Accept").click();
  await collapse(page);
  await expect(button(page, "Edit shift model · Dispatch")).toBeVisible();
  await button(page, "Production").click();
  const assignment = page.getByLabel("P001 · Shift model and team");
  await propose(page, "Assign P001 to Dispatch team B");
  await page
    .getByLabel("Proposed shift", { exact: true })
    .selectOption({ label: "Dispatch · Team C" });
  await button(page, "Accept").click();
  await collapse(page);
  await expect(assignment.locator("option:checked")).toHaveText(
    "Dispatch · Team C",
  );
  await propose(page, "Assign P001 to Dispatch team A");
  await collapse(page);
  await assignment.selectOption({ label: "Dispatch · Team D" });
  await button(page, "Open assistant").click();
  await expect(button(page, "Accept")).toBeDisabled();
  await button(page, "Decline").click();
  await collapse(page);
  await expect(assignment.locator("option:checked")).toHaveText(
    "Dispatch · Team D",
  );
  await button(page, "Dispatch · Team D · 1 person").click();
  await expect(page.getByText("Off shift", { exact: true })).toBeVisible();
  await page.getByLabel("Coverage day").selectOption({ label: "Wed" });
  await expect(page.getByText("Off shift", { exact: true })).toHaveCount(0);
});
