import { expect, test, type Page } from "@playwright/test";
import { openModel } from "./plant-navigation";

async function competingOrders(page: Page, preview = false) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto(
    "/lean-lab/factory-twin/plant" + (preview ? "?view=plant-preview" : ""),
  );
  if (preview) {
    await button("Copy example plant").click();
    await button("Create copy").click();
  }
  await openModel(page, "Processes");
  await button("New product").click();
  await page.getByText("Blank canvas", { exact: true }).click();
  await page.getByLabel("Product name").fill("Shared staging");
  await button("Create product").click();
  await page
    .getByRole("button", { name: /^Add Competing orders · Example/ })
    .click();
  await expect(button("Supply mixing order A")).toHaveCount(1);
  await expect(button("Supply mixing order B")).toHaveCount(1);
  return button;
}

test("two orders reserve different pallets and share the delivery point until production takes over", async ({
  page,
}) => {
  test.setTimeout(80000);
  const button = await competingOrders(page);
  await button("Supply mixing order B").click();
  const point = page.getByRole("combobox", {
    name: "Delivery point",
    exact: true,
  });
  await expect(point.locator("option:checked")).toContainText(
    "Mixer staging · 2 slots",
  );
  await button("Close selection").click();
  await button("Test this process").click();
  const view = page.getByRole("region", { name: "Schedule outlook" });
  const a = view.getByRole("region", { name: "Supply mixing order A" });
  const b = view.getByRole("region", { name: "Supply mixing order B" });
  const slider = page.getByLabel("Replay minute");
  await slider.press("Home");
  await view
    .getByText("Production demand · 0 of 2 filled", { exact: true })
    .click();
  const seek = (minute: number) =>
    slider.evaluate((input: HTMLInputElement, at: number) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, String(at));
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, minute);
  await seek(122);
  await expect(b).toContainText("Reserved in storage 0 kg");
  await seek(123);
  await expect(a).toContainText("At delivery point 800 kg");
  await expect(a).toContainText(
    "2/2 slots held by this process · 2 for this order",
  );
  await expect(b).toContainText("Reserved in storage 800 kg");
  await expect(b).toContainText("In transit 0 kg");
  await expect(b).toContainText(
    "No compatible slot currently free at Mixer staging",
  );
  await seek(140);
  await expect(a).toContainText("Mix batch A started at +140 min");
  await expect(a).toContainText("At delivery point 0 kg");
  await expect(b).toContainText("Reserved in storage 400 kg");
  await expect(b).toContainText("In transit 400 kg");
  await seek(149);
  await expect(b).toContainText("Delivered 400 kg");
  await expect(b).not.toContainText("Mix batch B started");
  await seek(150);
  await expect(b).toContainText("Mix batch B started at +150 min");
  await expect(b).toContainText("0/2 slots held by this process");
  await expect(b).toContainText("Delivered 800 kg");
  expect(
    await b.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(3);
});

test("preview an earlier takeover in the offline assistant, compare both orders, accept and undo", async ({
  page,
}) => {
  test.setTimeout(80000);
  const calls: string[] = [];
  await page.route("**/api/lean-or-leave/assistant/**", async (route) => {
    calls.push(route.request().url());
    await route.abort();
  });
  const button = await competingOrders(page, true);
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await page.getByRole("button", { name: /^Try an earlier start/ }).click();
  await expect(page.getByLabel("Message assistant")).toHaveValue(
    /Planned mixing start A.*140 min.*100 min/,
  );
  await button("Send message").click();
  const edit = page.getByRole("group", { name: "Edit proposed process" });
  await expect(
    edit.getByLabel("Proposed minutes", { exact: true }),
  ).toHaveValue("100");
  await button("Test draft").click();
  const dialog = page.getByRole("dialog", { name: "Draft process test" });
  for (const [name, startA, startB] of [
    ["Original", 140, 150],
    ["Draft", 100, 133],
  ] as const) {
    const view = dialog.getByRole("region", { name, exact: true });
    await view.locator(".demand-log > summary").click();
    await expect(
      view.getByRole("region", { name: "Supply mixing order A" }),
    ).toContainText("Mix batch A started at +" + startA + " min");
    await expect(
      view.getByRole("region", { name: "Supply mixing order B" }),
    ).toContainText("Mix batch B started at +" + startB + " min");
  }
  await page.keyboard.press("Escape");
  await button("Accept").click();
  await button("Undo assistant edit").click();
  await expect(button("Undo assistant edit")).toHaveCount(0);
  expect(calls).toEqual([]);
});
