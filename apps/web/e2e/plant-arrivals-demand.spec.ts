import { test, expect, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function receiving(page: Page) {
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
  await button(page, "New product").click();
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Scheduled demand");
  await button(page, "Create product").click();
  await page
    .getByRole("button", { name: /^Add Receiving to production · Example/ })
    .click();
  await expect(button(page, "Supply mixing order")).toHaveCount(1);
}

async function replay(page: Page) {
  await button(page, "Test this process").click();
  const view = page.getByRole("region", { name: "Schedule outlook" });
  const slider = page.getByLabel("Replay minute");
  await slider.press("Home");
  await view
    .getByText("Production demand · 0 of 1 filled", { exact: true })
    .click();
  const demand = view.getByRole("region", { name: "Supply mixing order" });
  const seek = (at: number) =>
    slider.evaluate((input: HTMLInputElement, v: number) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, String(v));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, at);
  return { view, demand, seek, slider };
}

test("a production request is delayed until the last physical delivery and remains short after a rejected lot", async ({
  page,
}) => {
  test.setTimeout(80000);
  await receiving(page);
  const { view, demand, seek, slider } = await replay(page);
  await expect(demand).toContainText("Not requested yet");
  await seek(77);
  await expect(demand).toContainText("Waiting for quality release");
  await seek(100);
  await expect(demand).toContainText("Requested 1200 kg");
  await expect(demand).toContainText("Delivered 800 kg");
  await expect(demand).toContainText("Outstanding 400 kg");
  await seek(127);
  await expect(demand).toContainText("In transit 400 kg");
  await expect(demand).not.toContainText("Mix batch started");
  await seek(128);
  await expect(demand).toContainText("Filled at +128 min");
  await expect(demand).toContainText("Mix batch started at +128 min");
  await expect(demand).toContainText(
    "Material arrived 28 min after the other inputs.",
  );
  await view.locator(".cycle-log > summary").click();
  const trips = view
    .getByRole("list", { name: "Cycle history" })
    .getByRole("listitem")
    .filter({ hasText: "Supply mixing order" });
  await expect(trips).toHaveCount(3);
  await expect(trips.first()).toContainText("PAL-1 (Truck 1)");
  await expect(trips.last()).toContainText("PAL-1 (Truck 2)");
  expect(
    await demand.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
  await page.getByText("Scenario inputs", { exact: true }).click();
  await page
    .getByLabel(/Truck 1 · Inspect incoming material · First result/)
    .selectOption("rejected");
  await slider.press("End");
  await expect(demand).toContainText("Blocked");
  await expect(demand).toContainText("Outstanding 400 kg");
  await expect(demand).not.toContainText("Mix batch started");
});

test("manually reducing the order lets mixing start at the planned minute", async ({
  page,
}) => {
  test.setTimeout(80000);
  await receiving(page);
  await button(page, "Supply mixing order").click();
  await expect(
    page.getByRole("combobox", { name: "Stock action" }),
  ).toHaveValue("supply");
  await expect(
    page
      .getByRole("combobox", { name: "Demand material" })
      .locator("option:checked"),
  ).toContainText("Liquid additive");
  const input = page.getByRole("spinbutton", {
    name: "Minimum quantity (kg)",
    exact: true,
  });
  await expect(input).toHaveValue("1200");
  await input.fill("400");
  await input.press("Escape");
  await expect(input).toHaveValue("1200");
  await input.fill("800");
  await input.press("Tab");
  await button(page, "Close selection").click();
  const { demand, seek, slider } = await replay(page);
  await seek(99);
  await expect(demand).toContainText("Requested 800 kg");
  await expect(demand).toContainText("Filled at +92 min");
  await expect(demand).not.toContainText("Mix batch started");
  await seek(100);
  await expect(demand).toContainText("Mix batch started at +100 min");
  await slider.press("End");
  await expect(slider).toHaveValue("130");
});
