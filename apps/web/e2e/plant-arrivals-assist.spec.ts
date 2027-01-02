import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("try larger trips on the first arrival in the offline assistant, compare stock, accept and undo", async ({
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
    .getByRole("button", { name: /^Add Truck arrivals · Example/ })
    .click();
  await expect(button("Open group · Gate to dock")).toHaveCount(3);
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await page.getByRole("button", { name: /^Try larger trips/ }).click();
  await expect(page.getByLabel("Message assistant")).toHaveValue(
    /2 carriers per trip.*use 1/,
  );
  await button("Send message").click();
  const proposed = page.getByLabel(
    "Proposed store received carriers · carriers per trip",
    { exact: true },
  );
  await expect(proposed).toHaveValue("2");
  await button("Test draft").click();
  const dialog = page.getByRole("dialog", { name: "Draft process test" });
  const comparison = (name: string) =>
    dialog.getByRole("region", { name, exact: true });
  const trips = (name: string) =>
    comparison(name)
      .getByRole("list", { name: "Cycle history" })
      .getByRole("listitem")
      .filter({ hasText: "Truck 1" });
  for (const name of ["Original", "Draft"]) {
    const view = comparison(name);
    await view.getByText(/Cycle history ·/).click();
    await expect(trips(name)).toHaveCount(name === "Draft" ? 2 : 3);
    await expect(trips(name).last()).toContainText("EUR-01");
    await expect(trips(name).last()).toContainText("Load · 390 kg");
    await view.getByText(/Storage & quality · 5 occupied/).click();
    const stock = view.getByRole("list", { name: "Stock by unit" });
    await expect(stock.getByRole("listitem")).toHaveCount(9);
    await expect(
      stock.getByRole("listitem").filter({ hasText: "IBC-02" }),
    ).toContainText("Available 1000 kg");
  }
  await expect(trips("Draft").first()).toContainText("IBC-01, IBC-02");
  // Read the first completion instead of assuming a fixed unloading time.
  const firstTrip = await trips("Draft").first().innerText();
  const end = firstTrip.match(/– \+(\d+) min/)![1];
  await dialog
    .getByLabel("Compare stock at minute")
    .evaluate((input: HTMLInputElement, minute) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, minute);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }, end);
  for (const name of ["Original", "Draft"]) {
    const stock = comparison(name).getByRole("list", { name: "Stock by unit" });
    const ibcs = stock.getByRole("listitem").filter({ hasText: /IBC-0[12]/ });
    await expect(
      ibcs.filter({ hasText: "Stored · Receiving store" }),
    ).toHaveCount(name === "Draft" ? 2 : 1);
    await expect(ibcs.filter({ hasText: "Testing" })).toHaveCount(2);
    await expect(ibcs.filter({ hasText: "Available 0 kg" })).toHaveCount(2);
  }
  await page.keyboard.press("Escape");
  await button("Accept").click();
  await button("Undo assistant edit").click();
  await expect(button("Undo assistant edit")).toHaveCount(0);
  expect(calls).toEqual([]);
});
