import { test, expect, type Page } from "@playwright/test";

import { openModel } from "./plant-navigation";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function example(page: Page) {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
  await button(page, "New product").click();
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Warehouse arrivals");
  await button(page, "Create product").click();
  await page
    .getByRole("button", { name: /^Add One-slot receiving · Example/ })
    .click();
  await expect(button(page, "Open group · Pallet shuttle")).toHaveCount(1);
}

test("a forklift takes another job while one slot is full, then moves released or rejected pallets", async ({
  page,
}) => {
  test.setTimeout(80000);
  await example(page);
  await button(page, "Test this process").click();
  const view = page.getByRole("region", { name: "Schedule outlook" });
  const slider = page.getByLabel("Replay minute");
  const seek = (at: number) =>
    slider.evaluate((input: HTMLInputElement, v: number) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, String(v));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, at);
  await seek(40);
  const cycles = view.locator(".cycle-log");
  await cycles.locator("summary").click();
  await expect(cycles).toContainText("2 complete · 1 active · 1 waiting");
  await expect(cycles).toContainText("Waiting · 3 min");
  await expect(cycles).toContainText("Move empty pallets");
  await expect(cycles).toContainText("Shared forklift");
  await expect(cycles).not.toContainText("PAL-2");
  await view.getByText(/Storage & quality · 1 occupied/).click();
  const stock = view.getByRole("region", { name: "Storage & quality" });
  const units = stock
    .getByRole("list", { name: "Stock by unit" })
    .getByRole("listitem");
  await expect(units.filter({ hasText: "Testing" })).toHaveCount(6);
  await expect(
    units.filter({ hasText: "Stored · Receiving store" }),
  ).toHaveCount(2);
  await expect(units.filter({ hasText: "At receiving" })).toHaveCount(4);
  await expect(stock).toContainText("Stored 400 kg");
  await expect(stock).toContainText("Available 0 kg");
  await seek(56);
  await expect(cycles).toContainText("Trip 2 · PAL-2");
  await expect(cycles).toContainText("Waited 19 min");
  await expect(cycles).not.toContainText("PAL-3");
  await slider.press("End");
  await expect(slider).toHaveValue("74");
  await expect(cycles).toContainText("8 complete · 0 active");
  await expect(units.filter({ hasText: "Issued" })).toHaveCount(6);
  await expect(cycles).toContainText("Supply production");
  await page.getByText("Scenario inputs", { exact: true }).click();
  await page
    .getByLabel(/Truck 1 · Inspect incoming material · First result/)
    .selectOption("rejected");
  await slider.press("End");
  await expect(cycles).not.toContainText("Supply production");
  await expect(cycles).toContainText("Collect rejected pallets");
  await expect(units.filter({ hasText: "Removed" })).toHaveCount(6);
  expect(
    await cycles.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
});
