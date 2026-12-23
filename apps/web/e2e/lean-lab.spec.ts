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

test("Factory Twin previews staffing and load before opening the public plant", async ({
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
  const week = page.locator("#simulation").getByRole("status");
  await expect(week).toContainText("165 min");
  await page.getByRole("button", { name: "+1", exact: true }).click();
  await expect(week).toContainText("165 min");
  await page.getByRole("button", { name: "+2", exact: true }).click();
  await expect(week).toContainText("0 min");
  await expect(week).toContainText("64,000 m²");
  await expect(week).toContainText("21 of 25");
  const lots = page.getByRole("slider", { name: /Weekly H2 lots moved/ });
  await expect(page.getByText("106.0%", { exact: true })).toBeVisible();
  await lots.press("ArrowRight");
  await lots.press("ArrowRight");
  await expect(page.getByText(/Both mixers are within capacity/)).toBeVisible();
  await lots.press("End");
  await expect(page.getByText(/Mixer 1 now has the higher load/)).toBeVisible();
  const plant = "/lean-lab/factory-twin/plant";
  await expect(
    page.getByRole("link", { name: "Open the baseline" }),
  ).toHaveAttribute("href", plant + "#baseline");
  await expect(
    page.getByRole("link", { name: "Explore function blocks" }),
  ).toHaveAttribute("href", plant + "#processes");
  await page.getByRole("link", { name: "Open The Plant" }).first().click();
  await expect(page).toHaveURL(new RegExp(plant + "$"), { timeout: 45_000 });
  await expect(
    page.getByRole("navigation", { name: "Plant areas" }),
  ).toBeVisible();
});
