import { expect, test, type Page } from "@playwright/test";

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
  await click("Restore standard check");
  await expect(page.getByRole("region", { name: "Weekly results" })).toHaveText(
    initial,
    { useInnerText: true },
  );
});
