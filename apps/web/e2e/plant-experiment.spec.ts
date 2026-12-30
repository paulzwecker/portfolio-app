import { test, expect, type Page } from "@playwright/test";
test.use({ actionTimeout: 20000 });

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const plant = "/lean-lab/factory-twin/plant";
async function compare(page: Page) {
  await button(page, "Simulate").click();
  await button(page, "Compare").click();
  await button(page, "Monte Carlo").click();
  return page.getByRole("region", { name: "Monte Carlo", exact: true });
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

test("edit provenance, combine two decisions and reopen a private experiment without replacing the draft", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto(plant);
  const panel = await compare(page);
  await panel.getByLabel("Experiment name").fill("Weekend staffing");
  await panel.getByLabel("What to test").selectOption("film");
  await panel.getByLabel("Values to test").fill("0,1");
  await button(page, "Add decision").click();
  await panel
    .getByRole("combobox", { name: "Decision 2", exact: true })
    .selectOption("vehicles");
  await panel.getByRole("textbox", { name: "Values to test · 2" }).fill("1,2");
  await panel.getByLabel("Run mode").selectOption("fixed");
  await panel.getByLabel("Convergence method").selectOption("rate");
  await panel.getByLabel("Trials per setting").fill("2");
  await panel.getByRole("button", { name: /^Browse inputs/ }).click();
  await panel.getByLabel("Search inputs").fill("Inbound delay");
  await panel
    .getByRole("button", { name: /^Distribution · Inbound delay/ })
    .click();
  const dialog = page.getByRole("dialog", { name: /Inbound delay/ });
  await dialog.getByLabel("Distribution type").selectOption("triangular");
  await dialog.getByLabel("Minimum", { exact: true }).fill("9");
  await dialog.getByLabel("Maximum", { exact: true }).fill("4");
  await expect(button(page, "Apply override")).toBeDisabled();
  await dialog.getByLabel("Distribution type").selectOption("skew");
  await dialog.getByLabel("Location", { exact: true }).fill("1");
  await dialog.getByLabel("Origin", { exact: true }).selectOption("expert");
  await dialog.getByLabel("Source note", { exact: true }).fill("Inbound log");
  await button(page, "Apply override").click();
  await expect(panel).toContainText("Inbound log");
  await expect(panel).toContainText("Expert estimate");
  await panel.getByText("Objectives & constraints").click();
  await button(page, "Add objective").click();
  await button(page, "Add objective").click();
  await panel
    .getByLabel("Objective 2", { exact: true })
    .selectOption("freezerPeak");
  await panel.getByLabel("Threshold 2", { exact: true }).fill("100");
  await expect(panel).toContainText("4 settings × 2 trials");
  await fits(page);
  const download = page.waitForEvent("download");
  await button(page, "Save experiment").click();
  const path = await (await download).path();
  await panel.getByLabel("Experiment name").fill("Still editing");
  await panel.locator("input[type=file]").setInputFiles(path!);
  await expect(panel.getByLabel("Experiment name")).toHaveValue(
    "Weekend staffing",
  );
  await expect(panel).toContainText("Inbound log");
  await expect(panel.getByRole("button", { name: /^Open source/ })).toHaveCount(
    0,
  );
  await expect(panel.getByLabel("Run mode")).toHaveValue("fixed");
  await expect(panel.getByLabel("Convergence method")).toHaveValue("rate");
  await button(page, "Run Monte Carlo").click();
  const goals = panel.getByRole("table", { name: "Objective attainment" });
  await expect(goals).toContainText("All targets in the same trial", {
    timeout: 60000,
  });
  await fits(page);
  await button(page, "Return to active plan").click();
  await expect(panel.getByLabel("Experiment name")).toHaveValue(
    "Still editing",
  );
  await panel.getByRole("button", { name: /^Browse inputs/ }).click();
  await panel.getByLabel("Search inputs").fill("shift absence");
  await button(page, "Select matching").click();
  await expect(panel).toContainText("3 selected");
  await button(page, "Distribution · Shared override · 3 inputs (%)").click();
  await page.getByLabel("Absence probability", { exact: true }).fill("10");
  await button(page, "Apply override").click();
  await expect(panel).toContainText("4 overridden");
  await button(page, "Restore all model defaults").click();
  await expect(panel).toContainText("0 overridden");
  await panel.getByLabel("Search inputs").fill("Sample transport");
  const kind = panel.getByRole("combobox", { name: "Input type", exact: true });
  await kind.selectOption({ label: "Duration · min" });
  await expect(
    panel
      .getByRole("button", { name: /^Distribution · Sample transport ·/ })
      .first(),
  ).toBeVisible();
  await expect(
    panel.getByRole("button", {
      name: /^Distribution · Sample transport failure/,
    }),
  ).toHaveCount(0);
  await kind.selectOption({ label: "Failure · %" });
  await expect(
    panel
      .getByRole("button", { name: /^Distribution · Sample transport failure/ })
      .first(),
  ).toBeVisible();
  await fits(page);
});

test("navigate to the shift, vary a model value and restore its unchanged provenance", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto(plant);
  const panel = await compare(page);
  await panel.getByLabel("Experiment name").fill("Shift coverage");
  await panel.getByRole("button", { name: /^Browse inputs/ }).click();
  await panel.getByLabel("Search inputs").fill("Early shift absence");
  const source = panel.getByRole("button", {
    name: /^Open source · Early shift absence/,
  });
  await source.click();
  const editor = button(page, "Distribution · Early shift absence");
  await expect(editor).toBeVisible();
  await editor.click();
  await page.getByLabel("Absence probability", { exact: true }).fill("7");
  await page.getByLabel("Origin", { exact: true }).selectOption("measured");
  await page.getByLabel("Source note", { exact: true }).fill("Attendance log");
  await button(page, "Save distribution").click();
  await compare(page);
  await expect(panel.getByLabel("Experiment name")).toHaveValue(
    "Shift coverage",
  );
  await expect(panel).toContainText("Attendance log");
  await expect(panel).toContainText("Measured");
  await panel.getByLabel(/^Mode · Early shift absence/).selectOption("fixed");
  await expect(panel).toContainText("0 active");
  await button(page, "Restore all model defaults").click();
  await expect(panel).toContainText("1 active");
  await panel
    .getByRole("button", { name: /^Distribution · Early shift absence/ })
    .click();
  await page.getByLabel("Absence probability", { exact: true }).fill("12");
  await expect(page.getByLabel("Origin", { exact: true })).toHaveValue(
    "assumption",
  );
  await button(page, "Apply override").click();
  await expect(panel).toContainText("1 overridden");
  await source.click();
  await editor.click();
  await expect(
    page.getByLabel("Absence probability", { exact: true }),
  ).toHaveValue("7");
  await expect(page.getByLabel("Origin", { exact: true })).toHaveValue(
    "measured",
  );
  await fits(page);
});

test("filter measured shift rates and retain the same provenance in a reopened experiment", async ({
  page,
}) => {
  await page.goto(plant);
  const panel = await compare(page);
  await panel.getByRole("button", { name: /^Browse inputs/ }).click();
  await panel.getByLabel("Search inputs").fill("Early shift absence");
  await panel
    .getByRole("button", { name: /^Distribution · Early shift absence/ })
    .click();
  const dialog = page.getByRole("dialog", { name: /Early shift absence/ });
  await dialog.getByLabel("Distribution type").selectOption("empirical");
  await dialog.getByLabel("Observations").fill("0, 5, 120");
  await expect(button(page, "Apply override")).toBeDisabled();
  await dialog.getByLabel("Observations").fill("0, 0, 5, 10, 15");
  await dialog.getByLabel("Origin", { exact: true }).selectOption("measured");
  await dialog
    .getByLabel("Source note", { exact: true })
    .fill("December roster");
  await button(page, "Apply override").click();
  await panel.getByLabel("Search inputs").fill("December roster");
  const filter = panel.getByLabel("Filter by origin");
  await filter.selectOption("assumption");
  await expect(panel).toContainText("No inputs match");
  await filter.selectOption("measured");
  await expect(panel).toContainText("Measured · Per shift");
  await fits(page);
  const file = page.waitForEvent("download");
  await button(page, "Save experiment").click();
  const path = await (await file).path();
  await button(page, "Restore all model defaults").click();
  await panel.locator("input[type=file]").setInputFiles(path!);
  await expect(panel.getByLabel("Run mode")).toHaveValue("automatic");
  await expect(panel.getByLabel("Trials per setting")).toHaveCount(0);
  await expect(panel).toContainText("December roster");
  await expect(panel).toContainText("Empirical · n = 5");
  await fits(page);
});
