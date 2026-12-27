import { expect, test, type Page } from "@playwright/test";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const overview = (p: Page) => p.getByRole("region", { name: "Plant overview" });
const details = (p: Page) =>
  p.getByRole("complementary", { name: "Process details" });
test.beforeEach(async ({ page }) => {
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await expect(overview(page)).toBeVisible();
  await expect(page.getByLabel("Filter by product")).toHaveValue("");
  await page.getByLabel("Filter by product").selectOption("h1-a-c");
});
test("plant handovers lead to a product, its groups and real plant services", async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click();
  await expect(details(page)).toContainText("A01");
  await expect(details(page)).toContainText("Comet");
  await expect(details(page)).not.toContainText("Boreal");
  await click("Inspect Order scheduled");
  await expect(details(page)).toContainText("shortfall");
  await expect(button(page, "Inspect Order released")).toBeVisible();
  await click("Inspect Goods receipt");
  await expect(details(page)).toContainText("A delivery creates a lot");
  await details(page)
    .getByRole("button", { name: "Receiving", exact: true })
    .click();
  await expect(button(page, "Back to process")).toBeVisible();
  await click("Plant overview");
  await click("Resin production");
  await expect(button(page, "Open group · Preparation")).toBeVisible();
  await click("Open group · Preparation");
  await expect(button(page, "Schedule order")).toHaveCount(0);
  await expect(button(page, "Order released")).toHaveCount(0);
  await click("Plant overview");
  await click("Product flow");
  await expect(button(page, "Order scheduled")).toBeVisible();
  await expect(button(page, "Order released")).toBeVisible();
  await expect(page.getByLabel("Product", { exact: true })).toHaveValue(
    "h1-a-c",
  );
});
test("opening the order book from planning stays on the live plant and refreshes the release window", async ({
  page,
}) => {
  await expect(overview(page)).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [
          ...document.querySelectorAll(
            ".po-tools, .po-canvas, .po-node strong, .po-node small",
          ),
        ].every((e) => e.scrollWidth <= e.clientWidth + 1),
    ),
  ).toBe(true);
  await button(page, "Orders & purchases").click();
  const first = button(page, "Order A01 · Edit");
  await expect(first).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Weekly results" }),
  ).toHaveCount(0);
  const unlock = button(page, "Unlock week");
  if (await unlock.isVisible()) await unlock.click();
  await first.click();
  await page
    .getByLabel("Earliest start · Time")
    .selectOption({ label: "07:00" });
  await button(page, "Model").click();
  if (await button(page, "Close model tools").isVisible())
    await button(page, "Processes").click();
  await expect(overview(page)).toBeVisible();
  await expect(details(page)).toContainText("Release Mon 07:00");
  await button(page, "Open order A01").click();
  await expect(page.getByLabel("Earliest start · Time")).toHaveValue("60");
  await button(page, "Model").click();
  if (await button(page, "Close model tools").isVisible())
    await button(page, "Processes").click();
  await button(page, "Open schedule").click();
  await expect(
    page.getByRole("region", { name: "Machine schedule" }),
  ).toBeVisible();
});
