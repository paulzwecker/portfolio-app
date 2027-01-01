import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("review filling times locally, change pack and undo the recipe edit", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80000);
  const calls: string[] = [];
  await page.route("**/api/lean-or-leave/assistant/**", async (route) => {
    calls.push(route.request().url());
    await route.abort();
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  await button("Copy example plant").click();
  await button("Create copy").click();
  await openModel(page, "Equipment editor");
  if (isMobile) await field("Select equipment").selectOption("M1");
  else await button("M1").click();
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await page.getByRole("button", { name: /^Time the filling/ }).click();
  await button("Send message").click();
  const pack = field("Proposed filling pack");
  await expect(pack).toHaveValue("Drum");
  await pack.selectOption("");
  await expect(pack).toHaveValue("");
  await pack.selectOption("Drum");
  await field("Proposed minutes per container").fill("5");
  await expect(button("Accept")).toBeEnabled();
  await button("Accept").click();
  await page.getByRole("tab", { name: "Filling" }).click();
  await expect(field("Filling pack")).toHaveValue("Drum");
  const result = page.getByRole("region", { name: "Filling result" });
  await expect(result).toContainText("21 min filling");
  await expect(result).toContainText("Last container 40 kg");
  await button("Undo assistant edit").click();
  await page.getByRole("tab", { name: "Filling" }).click();
  await expect(button("Enable timed filling")).toBeVisible();
  expect(calls).toEqual([]);
});
