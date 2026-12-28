import { expect, test, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function setLabOutcome(page: Page, result: "pass" | "fail") {
  await button(page, "Open group · Sample release and retest").click();
  await button(page, "Laboratory test").click();
  const chances = result === "pass" ? ["100", "0", "0"] : ["0", "100", "0"];
  for (const [i, chance] of chances.entries()) {
    const field = page.getByLabel("Chance " + (i + 1) + " (%)", {
      exact: true,
    });
    await field.fill(chance);
    await field.press("Tab");
  }
  await expect(page.getByText("100% of 100%")).toBeVisible();
  await button(page, "Close selection").click();
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(80000);
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await button(page, "New product").click();
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Incoming sample");
  await button(page, "Create product").click();
  await page.getByLabel("Search components").fill("Sample release and retest");
  await page
    .getByRole("button", { name: /^Add Sample release and retest ·/ })
    .first()
    .click();
});

test("the lab needs its own shift coverage even when production has enough operators", async ({
  page,
}) => {
  await setLabOutcome(page, "pass");
  await openModel(page, "People");
  await page
    .locator("summary")
    .filter({ hasText: "Department staffing" })
    .click();
  const early = page.getByLabel("Lab · Early shift", { exact: true });
  await early.fill("0");
  await early.press("Enter");
  await expect(
    page.getByLabel("Lab · Late shift", { exact: true }),
  ).toHaveValue("2");
  await openModel(page, "Processes");
  await button(page, "Test this process").click();
  const report = page.getByRole("region", {
    name: "Process bottleneck analysis",
  });
  await expect(report).toContainText("Lab staffing · 0 of 1 free");
  await page.getByLabel("Max. working at once").selectOption("10");
  await expect(report).toContainText("Lab staffing · 0 of 1 free");
  await page.getByLabel("Use team from").selectOption("Spät");
  await expect(report).toContainText("Lead time");
  await expect(report).not.toContainText("Lab staffing · 0 of 1 free");
});

test("the lab model runs on an empty calendar and leads to its actual process history", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await setLabOutcome(page, "pass");
  await click("Test this process");
  await page.getByText("Scenario inputs", { exact: true }).click();
  await click("Next draw");
  await click("Try in empty week");
  await expect(
    page
      .getByRole("combobox", { name: "Process model", exact: true })
      .locator("option:checked"),
  ).toHaveText("Incoming sample");
  const schedule = button(page, "Schedule delivery");
  await expect(schedule).toBeDisabled();
  await page
    .getByRole("combobox", { name: "Release step", exact: true })
    .selectOption({ label: "Release stock" });
  const seed = page.getByLabel("Process seed");
  await expect(seed).toHaveValue("2");
  await seed.fill("2147483648");
  await expect(schedule).toBeDisabled();
  await seed.fill("1");
  await schedule.click();
  await page.getByLabel("Deliveries", { exact: true }).selectOption("2");
  await expect(
    page.getByRole("region", { name: "Weekly results" }),
  ).toHaveCount(0);
  await click("Compare simulated week");
  await expect(
    page.getByRole("region", { name: "Weekly results" }),
  ).toContainText("Process labor");
  await click("Simulate");
  await click("Replay");
  await click("Lot tracking");
  await page.getByLabel("Select lot").selectOption("D01-2");
  const trace = page.getByRole("region", { name: "Process run" });
  await expect(trace).toContainText("Release stock");
  await expect(trace).toContainText("Seed 2");
  await expect(trace).toContainText("Laboratory test");
  await expect(trace).toContainText("Quality");
  await expect(trace).toContainText("Passed");
  await expect(
    page.getByRole("button", { name: /D01-1 used .* until/ }),
  ).toBeVisible();
  await expect(page.getByText("Material origins", { exact: true })).toHaveCount(
    0,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await click("Leave experiment");
  await page
    .getByRole("button", { name: "Discard experiment", exact: true })
    .click();
  await click("Orders");
  await expect(
    page.getByRole("button", { name: "Order D01 · Edit" }),
  ).toHaveCount(0);
});

test("an order can replace a receipt check and then restore its standard rule", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await setLabOutcome(page, "fail");
  await click("Simulate");
  await click("Orders");
  if (await button(page, "Unlock week").isVisible()) await click("Unlock week");
  await expect(
    page.getByRole("region", { name: "Weekly results" }),
  ).toHaveCount(0);
  await click("Compare simulated week");
  const initial = await page
    .getByRole("region", { name: "Weekly results" })
    .innerText();
  await page
    .getByRole("button", { name: /^Order .+ · Edit$/ })
    .first()
    .click();
  await click("Use process");
  await page
    .getByRole("combobox", { name: "Process model", exact: true })
    .selectOption({ label: "Incoming sample" });
  await page
    .getByRole("combobox", { name: "Process scope", exact: true })
    .selectOption({ label: "Sample release and retest" });
  await page
    .getByRole("combobox", { name: "Release step", exact: true })
    .selectOption({ label: "Release stock" });
  await page.getByLabel("Shared delivery ID").fill("Lot-7");
  await click("Apply process");
  await expect(
    page.getByRole("region", { name: "Production plan" }),
  ).toContainText("Receiving · Lot-7");
  const blocked = page.getByRole("button", { name: /A01-1 · Blocked/ });
  await expect(blocked).toBeVisible();
  await expect(blocked).toContainText("Receiving · Mon 06:00");
  await click("Hide simulated week");
  await expect(blocked).toHaveCount(0);
  await click("Compare simulated week");
  await click("Restore standard check");
  await expect(page.getByRole("region", { name: "Weekly results" })).toHaveText(
    initial,
    { useInnerText: true },
  );
});

test("apply a failed lab trial directly to the production order without approving quarantine", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await setLabOutcome(page, "fail");
  await click("Test this process");
  await click("Apply to order");
  const panel = page.getByRole("region", {
    name: "Apply to order",
    exact: true,
  });
  if (await panel.getByRole("button", { name: "Unlock week" }).isVisible())
    await click("Unlock week");
  await panel.getByLabel("Production order").selectOption("A01");
  const release = panel.getByRole("combobox", { name: "Release step" });
  await expect(release.getByRole("option")).toHaveText([
    "Choose a successful exit",
    "Release stock",
  ]);
  await expect(panel.getByRole("status")).toContainText("Quarantine lot");
  await expect(button(page, "Apply process")).toBeDisabled();
  await release.selectOption({ label: "Release stock" });
  await expect(panel.getByRole("status")).toContainText("Release stock");
  expect(
    await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await click("Apply process");
  const review = page.getByRole("region", { name: "Week review" });
  await expect(review).toContainText("Effect of modeled checks");
  await expect(review).toContainText("A01-1");
  await expect(review).toContainText("A01-2");
  await expect(review).toContainText("60,000 m²");
  await click("Undo");
  await expect(review).not.toContainText("Effect of modeled checks");
});

test("a refreshed trial protects a changed horizon on leaving and starting another lab run", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await click("Plan");
  await click("Load example schedule");
  const period = page.getByLabel("Planning horizon");
  await period.selectOption("6");
  await openModel(page, "People");
  await page.getByRole("searchbox", { name: "Filter people" }).fill("P001");
  await click("P001 · F1 · Not qualified");
  await click("Plan");
  await click("Use updated model and reset comparison");
  await click("Leave experiment");
  const dialog = page.getByRole("dialog", { name: "Discard experiment?" });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(period).toHaveValue("6");
  await openModel(page, "Processes");
  await click("Test this process");
  await click("Try in empty week");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await click("Plan");
  await expect(period).toHaveValue("6");
});

test("edit named lab probabilities at the source, then stress just the alternative", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await click("Open group · Sample release and retest");
  await click("Laboratory test");
  await click("Distribution · Laboratory test · Outcomes");
  const dialog = page.getByRole("dialog", {
    name: /Laboratory test · Outcomes/,
  });
  await expect(dialog.getByLabel("Distribution type")).toHaveValue(
    "categorical",
  );
  await dialog.getByLabel("Passed", { exact: true }).fill("90");
  await expect(button(page, "Save distribution")).toBeDisabled();
  await dialog.getByLabel("Failed", { exact: true }).fill("8");
  await dialog.getByLabel("Origin", { exact: true }).selectOption("measured");
  await dialog
    .getByLabel("Source note", { exact: true })
    .fill("Inspection register");
  await click("Save distribution");
  await expect(page.getByLabel("Chance 1 (%)", { exact: true })).toHaveValue(
    "90",
  );
  await click("Close selection");
  await click("Simulate");
  await click("Orders");
  if (await button(page, "Unlock week").isVisible()) await click("Unlock week");
  await page
    .getByRole("button", { name: /^Order .+ · Edit$/ })
    .first()
    .click();
  await click("Use process");
  for (const [name, label] of [
    ["Process model", "Incoming sample"],
    ["Process scope", "Sample release and retest"],
    ["Release step", "Release stock"],
  ]) {
    await page
      .getByRole("combobox", { name, exact: true })
      .selectOption({ label });
  }
  await click("Apply process");
  await click("Simulate");
  await click("Compare");
  await click("Set as baseline");
  await click("Monte Carlo");
  const panel = page.getByRole("region", { name: "Monte Carlo", exact: true });
  await expect(panel).toContainText("Inspection register");
  await panel
    .getByRole("button", { name: /^Distribution · Laboratory test · Outcomes/ })
    .click();
  await dialog.getByLabel("Passed", { exact: true }).fill("0");
  await dialog.getByLabel("Failed", { exact: true }).fill("100");
  await dialog.getByLabel("Inconclusive", { exact: true }).fill("0");
  await expect(dialog.getByLabel("Origin", { exact: true })).toHaveValue(
    "assumption",
  );
  await click("Apply override");
  await expect(panel).toContainText("Failed 100%");
  await expect(panel).toContainText("Inspection register");
  await panel.getByLabel("Run mode").selectOption("fixed");
  await panel.getByLabel("Trials per setting").fill("2");
  await click("Run Monte Carlo");
  await expect(panel).toContainText("2 matched pairs", { timeout: 45000 });
  await click("Edit settings");
  await click("Restore all model defaults");
  await expect(panel).toContainText("Passed 90%");
  await expect(panel).not.toContainText("Failed 100%");
});
