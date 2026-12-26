import { expect, test } from "@playwright/test";

test("the vehicle returns empty after unloading at the freezer", async ({
  page,
}) => {
  await page.goto("/lean-or-leave/site-builder#week");
  await page.getByLabel("Plant model").selectOption("reference");
  await page.getByRole("button", { name: "Replay", exact: true }).click();
  const map = page.getByRole("region", { name: "Plant map over time" });
  const tap = (name: string) =>
    map.getByRole("button", { name, exact: true }).click();
  await tap("Mon");
  await tap("Next shift");
  const arrival = map.getByRole("img", {
    name: /Vehicle 1 returning empty after delivery to Freezer/,
  });
  await expect(arrival.locator(".lucide-forklift")).toBeVisible();
  await expect(map.getByText("Empty return · fixed travel time")).toBeVisible();
  await expect(map.getByRole("img").locator(".lucide-package")).toHaveCount(0);
  await tap("Previous event");
  await expect(arrival).toHaveCount(0);
  await expect(
    map.getByRole("img", { name: /→ Freezer/ }).locator(".lucide-package"),
  ).toBeVisible();
  await tap("Next event");
  await expect(arrival).toBeVisible();
});
