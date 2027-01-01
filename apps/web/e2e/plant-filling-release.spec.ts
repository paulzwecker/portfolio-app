import { expect, test } from "@playwright/test";
import { openModel } from "./plant-navigation";

test("follow an actual mixer recipe into the production week and the final pickup", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto("/lean-lab/factory-twin/plant");
  await openModel(page, "Equipment editor");
  if (isMobile)
    await page
      .getByRole("combobox", { name: "Select equipment", exact: true })
      .selectOption("M1");
  else await button("M1").click();
  await page.getByRole("tab", { name: "Filling" }).click();
  await button("Enable timed filling").click();
  await page
    .getByRole("combobox", { name: "Filling pack", exact: true })
    .selectOption("Drum");
  for (const [label, value] of [
    ["Minutes per container", "4"],
    ["Minutes per slot", "3"],
  ]) {
    await field(label).fill(value);
    await field(label).press("Enter");
  }
  await button("Simulate").click();
  await button("Replay").click();
  await button("Lot tracking").click();
  const lots = page.getByRole("combobox", { name: "Select lot", exact: true });
  await expect(lots.locator('[value="A01-1"]')).toContainText(
    "A01-1 · M2 · Comet",
  );
  await expect(lots.locator('[value="A09-1"]')).toContainText(
    "A09-1 · M1 · Drum",
  );
  await lots.selectOption("A09-1");
  const release = page
    .locator(".wtrace-box")
    .filter({ hasText: "Filling and release" });
  await expect(release).toContainText("3 × Drum");
  await expect(release).toContainText("18 min planned");
  await expect(release).toContainText("Last container 40 kg");
  await expect(release).toContainText("25 min cleaning planned");
  await expect(release).not.toContainText("Pending pickup");
  await expect(release.getByRole("button")).toHaveCount(2);
  expect(
    await release.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await release.getByRole("button").last().click();
  await expect(page.getByLabel("Time in week")).toBeVisible();
});
