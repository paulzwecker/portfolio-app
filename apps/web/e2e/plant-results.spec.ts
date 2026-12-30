import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
test.beforeEach(async ({ page }) => {
  test.setTimeout(80000);
  await page.goto("/lean-lab/factory-twin/plant#processes");
  await button(page, "New product").click();
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Test lot");
  await button(page, "Create product").click();
});
async function add(page: Page, name: string, rename?: string) {
  await page
    .getByRole("button", { name: new RegExp("^Add " + name + " ·") })
    .first()
    .click();
  const field = page.getByLabel("Block name", { exact: true });
  await expect(field).toHaveValue(name);
  if (rename) {
    await field.fill(rename);
    await field.press("Tab");
  }
}
test("a blank product can route a test result to a named output and repeat a test", async ({
  page,
  isMobile,
}) => {
  const click = (name: string) => button(page, name).click();
  const close = () => click("Close selection");
  await add(page, "Goods receipt");
  await close();
  await add(page, "Laboratory test");
  const chance = page.getByLabel("Chance 1 (%)", { exact: true });
  await chance.fill("90");
  await chance.press("Tab");
  await expect(page.getByText("95% of 100%")).toBeVisible();
  await page.getByLabel("Chance 2 (%)", { exact: true }).fill("8");
  await page.getByLabel("Chance 2 (%)", { exact: true }).press("Tab");
  await expect(page.getByText("100% of 100%")).toBeVisible();
  await close();
  await add(page, "Decision");
  await close();
  await add(page, "Activity", "Release stock");
  await close();
  await add(page, "Activity", "Quarantine lot");
  await close();
  async function connect(from: string, to: string, drag = false) {
    const port = button(page, "Connect from " + from);
    if (drag && !isMobile) await port.dragTo(button(page, to));
    else {
      await port.click();
      await click(to);
    }
    await close();
  }
  await connect("Goods receipt", "Laboratory test");
  await connect("Laboratory test", "Decision", true);
  await expect(
    button(page, "Connect from Decision · Inconclusive"),
  ).toBeVisible();
  await connect("Decision · Failed", "Quarantine lot", true);
  await connect("Decision · Passed", "Release stock");
  await connect("Decision · Inconclusive", "Laboratory test");
  await expect(page.locator(".ve-validation")).toHaveCount(0);
  await page
    .getByRole("button", {
      name: /^Edit connection · Laboratory test → Decision/,
    })
    .press("Enter");
  const flow = page.getByRole("dialog", { name: "Flow properties" });
  await flow
    .getByRole("combobox", { name: "Owner", exact: true })
    .selectOption("Quality");
  await flow.getByLabel("Handover (min)").fill("3");
  await flow.getByRole("spinbutton", { name: "People", exact: true }).fill("1");
  await click("Apply flow");
  await expect(
    page.getByRole("button", {
      name: /^Edit connection · Laboratory test → Decision · Quality/,
    }),
  ).toHaveCount(1);
  await click("Test this process");
  await page.getByText("Scenario inputs", { exact: false }).first().click();
  const input = page.getByRole("combobox", {
    name: "Laboratory test · First result",
  });
  await input.selectOption({ label: "Failed · 8%" });
  await expect(page.getByLabel("Labor by owner")).toContainText(
    "Quality · 3 person-min",
  );
  await expect(
    page.locator(".ps-lanes button").filter({ hasText: "Release stock" }),
  ).toHaveAttribute("data-state", "skipped");
  await expect(
    page.locator(".ps-lanes button").filter({ hasText: "Quarantine lot" }),
  ).toHaveAttribute("data-state", "done");
  await input.selectOption({ label: "Passed · 90%" });
  await expect(
    page.locator(".ps-lanes button").filter({ hasText: "Release stock" }),
  ).toHaveAttribute("data-state", "done");
  await expect(
    page.locator(".ps-lanes button").filter({ hasText: "Quarantine lot" }),
  ).toHaveAttribute("data-state", "skipped");
  await input.selectOption({ label: "Inconclusive · 2%" });
  await expect(page.getByLabel("Labor by owner")).toContainText(
    "Quality · 6 person-min",
  );
});
test("dropping a connector on empty space inserts a compatible step", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Touch uses source and destination taps");
  await add(page, "Goods receipt");
  await button(page, "Close selection").click();
  const diagram = page.getByRole("region", { name: "Flow diagram" });
  const bounds = await diagram.boundingBox();
  await button(page, "Connect from Goods receipt").dragTo(diagram, {
    targetPosition: { x: bounds!.width - 100, y: bounds!.height / 2 },
  });
  const picker = page.getByRole("dialog", { name: "Connect a new block" });
  await picker
    .getByRole("button", { name: "Laboratory test", exact: true })
    .click();
  await expect(page.getByLabel("Block name", { exact: true })).toHaveValue(
    "Laboratory test",
  );
  await expect(page.locator(".ve-validation")).toHaveCount(0);
});
test("test only the selected group without changing the product", async ({
  page,
}) => {
  const library = page.getByLabel("Search components");
  await library.fill("Sample release and retest");
  await page
    .getByRole("button", { name: /^Add Sample release and retest ·/ })
    .first()
    .click();
  await button(page, "Open group · Sample release and retest").click();
  await button(page, "Test group").click();
  const trial = page.getByRole("dialog", { name: "Test group", exact: true });
  // A failed sample legitimately routes this draw to quarantine.
  await expect(trial).toContainText(
    /(?:Complete|Lot on hold · Quarantine lot) · [0-9]+ min|Retry limit reached/,
  );
  await expect(trial).toContainText("Laboratory test");
  await button(page, "Next draw").click();
  await button(page, "Close group test").click();
  await expect(
    button(page, "Edit output · Disposition · Inconclusive"),
  ).toHaveCount(1);
  await button(page, "Undo").click();
  await expect(
    button(page, "Open group · Sample release and retest"),
  ).toHaveCount(0);
});
