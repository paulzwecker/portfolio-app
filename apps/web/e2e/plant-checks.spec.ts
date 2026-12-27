import { expect, test, type Page } from "@playwright/test";

const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
const select = (p: Page, name: string) =>
  p.getByRole("combobox", { name, exact: true });

async function openOrder(page: Page, id: string) {
  await click(page, "Orders");
  const unlock = page.getByRole("button", { name: "Unlock week" });
  if (await unlock.isVisible()) await unlock.click();
  await click(page, "Order " + id + " · Edit");
}

async function prepare(page: Page, id: string, addFailure = false) {
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await click(page, "New product");
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Release protocol");
  await click(page, "Create product");
  await page.getByRole("button", { name: /^Add Receiving · Linked/ }).click();
  if (addFailure) {
    await click(page, "New product");
    await page.getByText("Blank canvas", { exact: true }).click();
    await page.getByLabel("Product name").fill("Failed inspection");
    await click(page, "Create product");
    await page
      .getByLabel("Search components")
      .fill("Sample release and retest");
    await page
      .getByRole("button", { name: /^Add Sample release and retest ·/ })
      .first()
      .click();
    await click(page, "Open group · Sample release and retest");
    await click(page, "Laboratory test");
    for (const [i, chance] of ["0", "100", "0"].entries()) {
      const field = page.getByLabel("Chance " + (i + 1) + " (%)", {
        exact: true,
      });
      await field.fill(chance);
      await field.press("Tab");
    }
    await click(page, "Close selection");
  }
  await click(page, "Simulate");
  await openOrder(page, id);
  await click(page, "Use process");
}

async function applyCheck(page: Page, stage: string) {
  await select(page, "Process stage").selectOption(stage);
  await select(page, "Process model").selectOption({
    label: "Release protocol",
  });
  await select(page, "Process scope").selectOption({ label: "Inspection" });
  await select(page, "Release step").selectOption({
    label: "No · Release stock",
  });
  await click(page, "Apply process");
}

test("one order can have several inspections and retain its per-roll histories", async ({
  page,
}) => {
  await prepare(page, "A01");
  await applyCheck(page, "preparation");
  await click(page, "Add check");
  await expect(
    select(page, "Process stage").locator('option[value="preparation"]'),
  ).toHaveCount(0);
  await applyCheck(page, "film");
  await click(page, "Add check");
  await applyCheck(page, "shipping");
  const checks = page.getByRole("group", {
    name: "Order processes",
    exact: true,
  });
  await expect(checks.getByRole("group")).toHaveCount(3);
  await checks
    .getByRole("group", { name: "Shipping" })
    .getByRole("button", { name: "Change process" })
    .click();
  await expect(select(page, "Process stage")).toHaveValue("shipping");
  await expect(
    select(page, "Process scope").locator("option:checked"),
  ).toHaveText("Inspection");
  await click(page, "Cancel");
  await checks
    .getByRole("group", { name: "Preparation" })
    .getByRole("button", { name: "Remove check" })
    .click();
  await expect(checks.getByRole("group")).toHaveCount(2);
  await click(page, "Compare simulated week");
  await page.getByRole("button", { name: /^A01-1 · Complete/ }).click();
  const visits = select(page, "Select process run");
  await expect(
    visits.getByRole("option", { name: /Film test/ }).nth(1),
  ).toBeAttached();
  const shipping = visits.getByRole("option", { name: /Shipping · Released/ });
  await visits.selectOption((await shipping.getAttribute("value"))!);
  const trace = page.getByRole("region", { name: "Process run", exact: true });
  await expect(trace.getByRole("heading", { name: "Shipping" })).toBeVisible();
  await expect(trace).toContainText("Release protocol · Inspection");
  await expect(trace).toContainText("On hold?");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await click(page, "Open process →");
  await expect(
    page.getByRole("complementary", { name: "Process properties" }),
  ).toContainText("Request inspection");
});

test("direct resin skips roll checks and a held shipment has no handover", async ({
  page,
}) => {
  test.setTimeout(80000);
  await prepare(page, "A21", true);
  const stages = select(page, "Process stage");
  await expect(stages.getByRole("option")).toHaveText([
    "Receiving",
    "Preparation",
    "Tempering",
    "Mixer start",
    "Resin test",
    "Shipping",
  ]);
  await applyCheck(page, "tempering");
  await click(page, "Add check");
  await applyCheck(page, "shipping");
  await click(page, "Compare simulated week");
  await expect(
    page.getByRole("button", { name: /^A21-1 · Complete/ }),
  ).toBeVisible();
  await page
    .getByRole("group", { name: "Shipping", exact: true })
    .getByRole("button", { name: "Change process" })
    .click();
  // Group output ports preserve the semantics of the destination outside the group.
  await expect(
    select(page, "Release step").getByRole("option", { name: /Quarantine/ }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Process settings" }),
  ).toContainText("Yes · Quarantine lot");
  await select(page, "Process model").selectOption({
    label: "Failed inspection",
  });
  await select(page, "Release step").selectOption({ label: "Release stock" });
  await click(page, "Apply process");
  const held = page.getByRole("button", { name: /^A21-1 · Blocked/ });
  await expect(
    held.getByText("0 kg handed over", { exact: true }),
  ).toBeVisible();
  await held.click();
  const trace = page.getByRole("region", { name: "Process run", exact: true });
  await expect(trace.getByRole("heading", { name: "Shipping" })).toBeVisible();
  await expect(trace).toContainText("Held");
  await expect(trace).toContainText("Quarantine lot");
  await expect(
    select(page, "Select process run").getByRole("option", {
      name: /Tempering · Released/,
    }),
  ).toHaveCount(1);
});
