import { openModel } from "./plant-navigation";
import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const station = (page: Page) => page.getByLabel("Station in focus");
async function lab(page: Page) {
  const option = station(page)
    .locator("option")
    .filter({ hasText: "Test lab" })
    .first();
  await station(page).selectOption(
    (await option.getAttribute("value")) as string,
  );
}
test.beforeEach(async ({ page }) => {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
});

test("Test lab fits both directions, including after zooming, filtering and opening a sample", async ({
  page,
}) => {
  const canvas = page.getByRole("region", { name: "Station flows" });
  await lab(page);
  await expect(station(page).locator("option:checked")).toContainText(
    "Test lab · Lab (22)",
  );
  const fits = () =>
    canvas.evaluate((el) => {
      const v = el.getBoundingClientRect();
      const nodes = Array.from(el.querySelectorAll("article,.sv-focus"));
      return (
        nodes.length > 0 &&
        nodes.every((n) => {
          const r = n.getBoundingClientRect();
          return (
            r.left >= v.left &&
            r.right <= v.right &&
            r.top >= v.top &&
            r.bottom <= v.bottom - 48
          );
        })
      );
    });
  await expect(canvas.locator("article")).toHaveCount(22);
  await expect(canvas.locator("svg.sv-curves g")).toHaveCount(22);
  await expect.poll(fits).toBe(true);
  const first = canvas.locator("article").first();
  const width = await first.evaluate((e) => e.getBoundingClientRect().width);
  await button(page, "Zoom in").click();
  await expect
    .poll(() => first.evaluate((e) => e.getBoundingClientRect().width))
    .toBeGreaterThan(width);
  await button(page, "Fit to view").click();
  await expect.poll(fits).toBe(true);
  for (const name of ["Material", "Information"]) {
    await button(page, name).click();
    await expect(canvas.locator("article")).toHaveCount(11);
    await expect.poll(fits).toBe(true);
  }
  await button(page, "Material").click();
  await first.locator(".sv-edge").click();
  await expect(
    page.getByRole("region", { name: "Lab sample value stream" }),
  ).toBeVisible();
  await button(page, "Back to flowchart").click();
  await expect.poll(fits).toBe(true);
  await button(page, "Whole process").click();
  await expect(
    page.getByRole("region", { name: "Flow diagram" }),
  ).toBeVisible();
  await expect(button(page, "Undo")).toBeDisabled();
});

test("a new prepreg product runs the connected receipt, lab and shipping path", async ({
  page,
}) => {
  await button(page, "New product").click();
  await page.getByLabel("Product name").fill("Orion QA");
  await button(page, "Create product").click();
  await expect(
    page.getByLabel("Product", { exact: true }).locator("option:checked"),
  ).toHaveText("Orion QA");
  await expect(button(page, "Open group · Receipt and release")).toBeVisible();
  await expect(
    button(page, "Open group · Slitting and shipping"),
  ).toBeVisible();
  await button(page, "Expand all steps").click();
  await expect(button(page, "Raw materials received")).toBeVisible();
  await expect(button(page, "Hand over to shipping")).toBeVisible();
  await button(page, "Collapse groups").click();
  await lab(page);
  await page
    .getByRole("button", {
      name: "Open model block · Request lab test · Receiving dock → Test lab",
      exact: true,
    })
    .first()
    .click();
  await expect(page.getByLabel("Block name")).toHaveValue("Request lab test");
  await button(page, "Test this process").click();
  await expect(
    page.getByLabel("Process model", { exact: true }).locator("option:checked"),
  ).toHaveText("Orion QA");
  const row = page
    .locator(".ps-lanes button")
    .filter({ hasText: "Hand over to shipping" });
  await expect(row).toBeVisible();
  await expect(row).not.toContainText(/Skipped|Blocked/);
  await page.locator("summary").filter({ hasText: "Scenario inputs" }).click();
  await page.getByLabel("Initial signals").fill("incoming-hold");
  await expect(row).toContainText("Skipped");
  await button(page, "Edit model").click();
  await expect(page.getByLabel("Block name")).toHaveValue("Request lab test");
  await page.reload();
  await openModel(page, "Processes");
  await expect(page.getByLabel("Product", { exact: true })).not.toContainText(
    "Orion QA",
  );
});

test("components on a blank product can be wired and moved at different zoom levels", async ({
  page,
  isMobile,
}) => {
  const click = (name: string) => button(page, name).click();
  await click("New product");
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Atlas");
  await click("Create product");
  const flow = page.getByRole("region", { name: "Flow diagram" });
  await expect(button(page, "Test this process")).toBeDisabled();
  // The fitted diagram recentres the first tile. Drop the second clear of
  // its output port even when the Model tools take space on the left.
  const width = await flow.evaluate((el) => el.clientWidth);
  const activity = page.getByRole("button", { name: /^Add Activity ·/ });
  if (isMobile) await activity.click();
  else
    await activity.dragTo(flow, {
      targetPosition: { x: width * 0.25, y: 170 },
    });
  await expect(page.getByLabel("Block name")).toHaveValue("Activity");
  await click("Close selection");
  const event = page.getByRole("button", { name: /^Add Event ·/ });
  if (isMobile) await event.click();
  else
    await event.dragTo(flow, { targetPosition: { x: width * 0.82, y: 290 } });
  await click("Close selection");
  const port = button(page, "Connect from Activity");
  if (isMobile) {
    await port.click();
    await click("Event");
  } else {
    await port.dragTo(button(page, "Event"));
  }
  await expect(
    page.locator(".ve-path").filter({ hasText: "Event" }),
  ).toBeVisible();
  await click("Close selection");
  await click("Fit to view");
  await click("Zoom out");
  const tile = button(page, "Activity");
  const before = await tile.boundingBox();
  if (!before) throw new Error("Missing activity");
  await page.mouse.move(before.x + 14, before.y + 14);
  await page.mouse.down();
  await page.mouse.move(before.x + 58, before.y + 70, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => Math.abs((await tile.boundingBox())!.x - before.x - 44))
    .toBeLessThan(4);
  await click("Undo");
  await expect
    .poll(async () => Math.abs((await tile.boundingBox())!.x - before.x))
    .toBeLessThan(4);
  await click("Redo");
  await expect
    .poll(async () => Math.abs((await tile.boundingBox())!.y - before.y - 56))
    .toBeLessThan(4);
});
