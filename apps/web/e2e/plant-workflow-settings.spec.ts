import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("review a plant-wide workflow edit, correct it in the editor and undo", async ({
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
  await button("Open plant workflow · Preheating").click();
  const panel = page.getByRole("region", { name: "Plant workflow" });
  const original = panel.getByLabel("Loading per slot", { exact: true });
  const initial = Number(await original.inputValue());
  if (await button("Open assistant").isVisible())
    await button("Open assistant").click();
  await page.getByRole("button", { name: /^Adjust Preheating/ }).click();
  await expect(page.getByLabel("Message assistant")).toHaveValue(
    /Preheating · Loading per slot/,
  );
  await button("Send message").click();
  const draft = panel.getByLabel(
    "Proposed value · Preheating · Loading per slot",
    { exact: true },
  );
  await expect(draft).toHaveValue(String(initial + 10));
  await expect(original).toHaveValue(String(initial));
  await draft.fill(String(initial + 5));
  await button("Accept").click();
  await expect(original).toHaveValue(String(initial + 5));
  await button("Undo assistant edit").click();
  await expect(original).toHaveValue(String(initial));
  expect(calls).toEqual([]);
});
