import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("preheat one ingredient during inspection, weigh the released recipe and put the rest back", async ({
  page,
}) => {
  test.setTimeout(80000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Processes");
  await button("New product").click();
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Prepared batch");
  await button("Create product").click();
  await page
    .getByRole("button", { name: /^Add Material preparation · Example/ })
    .click();
  await expect(button("Preheat ingredient A")).toHaveCount(1);
  await expect(button("Return remaining A")).toHaveCount(1);
  await button("Test this process").click();
  const view = page.getByRole("region", { name: "Schedule outlook" });
  const slider = page.getByLabel("Replay minute");
  await slider.press("End");
  const details = view.locator(".preparation-log");
  await view.locator(".preparation-log > summary").click();
  const a = details.getByRole("region", {
    name: "Weigh ingredient A",
    exact: true,
  });
  const b = details.getByRole("region", {
    name: "Weigh ingredient B",
    exact: true,
  });
  await expect(a).toContainText("Weighed 405 kg");
  await expect(b).toContainText("Weighed 80 kg");
  await expect(a).toContainText("Returned to storage 195 kg");
  await a.getByText("Trace 4 packs", { exact: true }).click();
  const drum = a.locator(".portion-list p").filter({ hasText: "DRUM-3" });
  await expect(drum).toContainText("Lot A-401 · PAL-2");
  await expect(drum).toContainText("Weighed 105 kg · Remaining 45 kg");
  expect(
    await details.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
  const stock = view.locator(".cargo-stock-log > summary");
  await expect(stock).toContainText("1 occupied slot · 2 units available");
  const seek = (minute: number) =>
    slider.evaluate((input: HTMLInputElement, at: number) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, String(at));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, minute);
  await seek(100);
  await expect(a).toContainText("Preheat ingredient A · +92 min – In progress");
  await seek(581);
  await expect(a).not.toContainText("Weighed 405 kg");
  await seek(582);
  await expect(a).toContainText("Weighed 405 kg");
  await expect(a).toContainText("Remaining 195 kg");
  await expect(b).not.toContainText("Weighed 80 kg");
  await seek(591);
  await expect(b).toContainText("Weighed 80 kg");
  await expect(a).not.toContainText("Returned to storage 195 kg");
  await expect(stock).toContainText("0 units available");
  await seek(592);
  await expect(a).toContainText("Returned to storage 195 kg");
  await expect(stock).toContainText("1 occupied slot · 2 units available");
  await page.getByText("Scenario inputs", { exact: true }).click();
  await page
    .getByLabel(/Truck 2 · Inspect incoming material · First result/)
    .selectOption("rejected");
  await slider.press("End");
  await expect(a).not.toContainText("Weighed 405 kg");
  await expect(b).not.toContainText("Weighed 80 kg");
  await expect(stock).toContainText("0 units available");
});

test("compare a delayed inspection during preheating, accept the draft and undo it", async ({
  page,
}) => {
  test.setTimeout(80000);
  const calls: string[] = [];
  await page.route("**/api/lean-or-leave/assistant/**", async (route) => {
    calls.push(route.request().url());
    await route.abort();
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await button("Copy example plant").click();
  await button("Create copy").click();
  await openModel(page, "Processes");
  await button("New product").click();
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Delayed inspection");
  await button("Create product").click();
  await page
    .getByRole("button", { name: /^Add Material preparation · Example/ })
    .click();
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await page
    .getByRole("button", { name: /^Delay the second inspection/ })
    .click();
  await expect(page.getByLabel("Message assistant")).toHaveValue(
    /600 min for use 2/,
  );
  await button("Send message").click();
  await button("Test draft").click();
  const dialog = page.getByRole("dialog", { name: "Draft process test" });
  for (const [name, time] of [
    ["Original", 582],
    ["Draft", 693],
  ] as const) {
    const view = dialog.getByRole("region", { name, exact: true });
    await view.locator(".preparation-log > summary").click();
    const resin = view.getByRole("region", {
      name: "Weigh ingredient A",
      exact: true,
    });
    await expect(resin).toContainText(
      "Preheat ingredient A · +92 min – +572 min",
    );
    await expect(resin).toContainText("Weighed at +" + time + " min");
    await expect(resin).toContainText("Returned to storage 195 kg");
  }
  await page.keyboard.press("Escape");
  await button("Accept").click();
  await button("Undo assistant edit").click();
  await expect(button("Undo assistant edit")).toHaveCount(0);
  expect(calls).toEqual([]);
});
