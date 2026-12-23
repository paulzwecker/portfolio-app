import { expect, test } from "@playwright/test";

test.describe.configure({ timeout: 90_000 });

test("Lean Lab previews the game before launching it", async ({ page }) => {
  await page.goto("/lean-lab");
  await expect(page.getByRole("heading", { name: "Lean Lab" })).toBeVisible();
  await expect(page.getByRole("link", { name: "App Hub" })).toHaveAttribute(
    "href",
    "/",
  );
  await expect(page.getByRole("link", { name: /Lean or Leave/ })).toHaveCount(
    0,
  );
  const game = page.getByRole("button", { name: "Lean or Leave" });
  await game.click();
  const dialog = page.getByRole("dialog", { name: "Lean or Leave" });
  await expect(dialog).toContainText("21 shifts");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(game).toBeFocused();
  await game.press("Enter");
  await dialog.getByRole("link", { name: "Play Lean or Leave" }).click();
  await expect(page).toHaveURL(/\/lean-lab\/lean-or-leave$/);
  await expect(page.getByRole("button", { name: "Start week" })).toBeVisible();
});

test("Factory Twin links both plant entries to the tab guide", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/lean-lab");
  await expect(page.getByRole("link", { name: /Factory Twin/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Factory Twin" }).click();
  const dialog = page.getByRole("dialog", { name: "Factory Twin" });
  await expect(dialog).toContainText("Open to everyone");
  await dialog.getByRole("link", { name: "Explore Factory Twin" }).click();
  await expect(page).toHaveURL(/\/lean-lab\/factory-twin$/);
  await expect(
    page.getByRole("heading", { name: "Factory Twin" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Try a scenario" }).click();
  await expect(
    page.getByRole("slider", { name: "Paper length" }),
  ).toBeVisible();
  const plant = "/lean-lab/factory-twin/plant";
  await expect(
    page.getByRole("link", { name: "Open the plant baseline" }),
  ).toHaveAttribute("href", plant + "#baseline");
  await expect(
    page.getByRole("link", { name: "Explore function blocks" }),
  ).toHaveAttribute("href", plant + "#processes");
  const open = page.getByRole("link", { name: "Open The Plant", exact: true });
  await expect(open).toHaveCount(2);
  for (const entry of await open.all())
    await expect(entry).toHaveAttribute("href", plant + "#guide");
  await open.first().click();
  const guide = page.getByRole("dialog", { name: "Quick guide" });
  await expect(guide).toBeVisible({ timeout: 45000 });
  for (const name of [
    "Plant map",
    "Processes",
    "People",
    "Equipment",
    "Materials",
    "Simulation",
  ])
    await expect(
      guide.getByRole("button", { name, exact: true }),
    ).toBeVisible();
  await guide.getByRole("button", { name: "Simulation" }).click();
  await expect(page).toHaveURL(new RegExp(plant + "$"));
  await expect(
    page.getByRole("heading", { name: "Production week", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Quick guide", exact: true }).click();
  await expect(guide).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide).not.toBeVisible();
});

test("Film rolls affect both lines and keep the sample reproducible", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/lean-lab/factory-twin");
  await page.getByRole("button", { name: "Play factory animation" }).click();
  await page.getByRole("button", { name: "Pause factory animation" }).click();
  const demo = page.locator("#simulation");
  const mean = demo.getByRole("status");
  const typical = demo.getByRole("slider", { name: "Typical changeover" });
  await expect(mean).toContainText("Long-run limit · Tape line");
  await expect(mean).toContainText("73.4%");
  await expect(mean).toContainText("85.7%");
  await expect(demo.getByText("25 changes", { exact: true })).toBeVisible();
  await expect(demo.getByText("23 changes", { exact: true })).toBeVisible();
  await typical.press("End");
  await expect(mean).toContainText("Long-run limit · Film line");
  await expect(mean).toContainText("112 min");
  await typical.press("Home");
  await expect(mean).toContainText("Long-run limit · Tape line");
  await demo.getByRole("slider", { name: "Time spread" }).press("Home");
  await expect(
    demo.getByRole("img", { name: /90th percentile 11 minutes/ }),
  ).toBeVisible();
  await demo.getByRole("slider", { name: "Paper length" }).press("End");
  await demo.getByRole("slider", { name: "Creel length" }).press("Home");
  await expect(demo.getByText("5,000 m", { exact: true })).toBeVisible();
  await demo.getByText("How the 24-hour model works").click();
  await expect(demo.getByRole("img", { name: /Sets waiting/ })).toBeVisible();
  await demo.getByRole("button", { name: "Reset simulation" }).click();
  await expect(mean).toContainText("73.4%");
  await expect(mean).toContainText("85.7%");
});

test("Move equipment, balance workloads and trace operator and lab decisions", async ({
  page,
}) => {
  await page.goto("/lean-lab/factory-twin");
  const map = page.locator("#map");
  const machine = map.getByRole("button", { name: /Film line 2/ });
  await machine.press("ArrowLeft");
  await expect(map.getByRole("status")).toContainText("20 m shorter");
  await map.getByRole("button", { name: "Reset map" }).click();
  await expect(map.getByText("130 m", { exact: true })).toBeVisible();
  await machine.scrollIntoViewIfNeeded();
  const rect = (await machine.boundingBox())!;
  const target = (await map
    .getByRole("button", { name: /Tape line 2/ })
    .boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, rect.y + rect.height / 2, {
    steps: 10,
  });
  await page.mouse.up();
  await expect(map.getByRole("status")).toContainText("80 m shorter");
  const annual = page.locator("#equipment");
  const lots = annual.getByRole("slider", { name: "H2 orders to Mixer 1" });
  const result = annual.getByRole("status");
  await expect(result).toContainText("106.0%");
  await lots.press("End");
  await expect(result).toContainText("Annual plan fits");
  for (let i = 0; i < 10; i++) await lots.press("ArrowLeft");
  await annual
    .getByRole("button", { name: /Set time reduction to 10%/ })
    .click();
  await expect(result).toContainText("16.5 min spare");
  await annual.getByRole("button", { name: "Reset annual plan" }).click();
  await expect(result).toContainText("526.9 h short");
  const batch = page.locator("#people");
  await expect(batch.getByRole("status")).toContainText(
    "M1 waits 3 min for the oven.",
  );
  await batch.getByRole("button", { name: "3", exact: true }).click();
  await expect(batch.getByRole("status")).toContainText(
    "M1 waits 7 min for the oven.",
  );
  await batch.getByRole("button", { name: "A · Direct" }).click();
  await expect(batch.getByRole("status")).toContainText("Setup takes 8 min");
  await batch.getByRole("button", { name: "Rules" }).click();
  await expect(batch.getByText(/Recipe A skips preheating/)).toBeVisible();
  const process = page.locator("#processes");
  await process.getByRole("button", { name: "Suspect" }).click();
  await expect(process.getByRole("status")).toContainText("On hold");
  await process.getByRole("button", { name: /Test sample/ }).click();
  await expect(process.getByText("Inspect", { exact: true })).toBeVisible();
  await process.getByRole("button", { name: "Pass" }).click();
  await expect(process.getByRole("status")).toContainText("Released");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
});
