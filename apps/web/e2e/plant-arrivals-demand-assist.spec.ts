import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("compare a smaller mixing order in the offline assistant, accept and undo", async ({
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
  await page.getByLabel("Product name").fill("Warehouse arrivals");
  await button("Create product").click();
  await page
    .getByRole("button", { name: /^Add Receiving to production · Example/ })
    .click();
  await expect(button("Supply mixing order")).toHaveCount(1);
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await page.getByRole("button", { name: /^Try a smaller order/ }).click();
  await expect(page.getByLabel("Message assistant")).toHaveValue(
    /800 kg.*Supply mixing order.*1200 kg/,
  );
  await button("Send message").click();
  const amount = page
    .getByRole("group", { name: "Edit proposed process" })
    .getByRole("spinbutton", { name: "Minimum quantity (kg)" });
  await expect(amount).toHaveValue("800");
  await button("Test draft").click();
  const dialog = page.getByRole("dialog", { name: "Draft process test" });
  for (const name of ["Original", "Draft"]) {
    const view = dialog.getByRole("region", { name, exact: true });
    await view.locator(".demand-log > summary").click();
    const order = view.getByRole("region", {
      name: "Supply mixing order",
      exact: true,
    });
    const goal = name === "Original" ? 1200 : 800;
    await expect(order).toContainText("Requested " + goal + " kg");
    await expect(order).toContainText("Delivered " + goal + " kg");
    await expect(order).toContainText("Outstanding 0 kg");
    await expect(order).toContainText(
      "Mix batch started at +" + (name === "Original" ? 128 : 100) + " min",
    );
  }
  await page.keyboard.press("Escape");
  await button("Accept").click();
  await button("Undo assistant edit").click();
  await expect(button("Undo assistant edit")).toHaveCount(0);
  expect(calls).toEqual([]);
});
