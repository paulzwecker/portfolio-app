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
  await expect(mean).toContainText("68.6%");
  await expect(mean).toContainText("52 min");
  await demo.getByRole("slider", { name: "Paper length" }).press("End");
  await expect(mean).toContainText("81.4%");
  await expect(mean).toContainText("79 min");
  await expect(mean).toContainText("+12.8 pp");
  await expect(mean).toContainText("+27 min");
  await expect(demo.getByText("7 changes", { exact: true })).toBeVisible();
  await expect(demo.getByText("4 changes", { exact: true })).toBeVisible();
  await demo.getByRole("slider", { name: "Time spread" }).press("Home");
  await demo.getByRole("slider", { name: "Typical changeover" }).press("Home");
  await expect(
    demo.getByRole("img", { name: /Every changeover takes 12 minutes/ }),
  ).toBeVisible();
  await demo.getByRole("button", { name: "Reset simulation" }).click();
  await expect(mean).toContainText("68.6%");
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
  const lots = page.getByRole("slider", { name: /Weekly H2 lots moved/ });
  await expect(page.getByText("106.0%", { exact: true })).toBeVisible();
  await lots.press("ArrowRight");
  await lots.press("ArrowRight");
  await expect(page.getByText(/Both mixers are within capacity/)).toBeVisible();
  await lots.press("End");
  await expect(page.getByText(/Mixer 1 now has the higher load/)).toBeVisible();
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
