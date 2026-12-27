import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("review a VSM draft, resolve missing evidence and import an isolated, testable group", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await click("Review VSM");
  const modal = page.getByRole("dialog", { name: "Review value stream map" });
  await expect(modal).toContainText("redacted map");
  await modal.getByText("Show instructions").click();
  await expect(modal.getByLabel("VSM instructions")).toHaveValue(
    /factory-twin-vsm/,
  );
  const draft = modal.getByLabel("VSM draft (JSON)");
  await draft.fill("bad draft");
  await click("Review steps");
  await expect(modal.getByRole("alert")).toBeVisible();
  await draft.clear();
  await click("Load example");
  await expect(modal).toContainText("Incoming quality check");
  await expect(modal).toContainText("Example · receiving data box");
  const apply = button(page, "Add group");
  const confirm = modal.getByRole("checkbox");
  await expect(apply).toBeDisabled();
  await expect(confirm).toBeDisabled();
  await click("Edit draft");
  const sample = JSON.parse(await draft.inputValue());
  sample.steps[1].minutes = null;
  await draft.fill(JSON.stringify(sample));
  await click("Review steps");
  await expect(modal.getByRole("alert")).toContainText("Confirm minutes");
  await expect(apply).toBeDisabled();
  await click("Edit draft");
  sample.steps[1].minutes = 17;
  sample.steps[2].passPercent = 100;
  sample.steps[1].source = "Sheet 2 · receipt log";
  await draft.fill(JSON.stringify(sample));
  await click("Review steps");
  await expect(modal).toContainText("17 min");
  await modal
    .getByRole("combobox", { name: "Target product" })
    .selectOption("h1-a-c");
  const variant = modal.getByRole("combobox", { name: "Target process" });
  if (await variant.isVisible()) await variant.selectOption({ index: 1 });
  await expect(apply).toBeDisabled();
  await confirm.check();
  await expect(apply).toBeEnabled();
  expect(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(
    true,
  );
  await click("Add group");
  await expect(modal).not.toBeVisible();
  await expect(page.getByLabel("Product", { exact: true })).toHaveValue(
    "h1-a-c",
  );
  await click("Register delivery");
  await expect(page.getByLabel("VSM source")).toContainText(
    "Sheet 2 · receipt log",
  );
  await expect(page.getByLabel("Duration (min)", { exact: true })).toHaveValue(
    "17",
  );
  await click("Close selection");
  await click("Test group");
  const trial = page.getByRole("dialog", { name: "Test group", exact: true });
  await expect(trial).toContainText("Complete · 47 min");
  await expect(trial).toContainText("Inputs · 0");
  await expect(trial).toContainText("Outputs · 0");
  await click("Close group test");
  await click("Undo");
  await expect(button(page, "Register delivery")).toHaveCount(0);
  await expect(button(page, "Open group · Resin production")).toBeVisible();
});
