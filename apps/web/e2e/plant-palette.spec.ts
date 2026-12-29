import { expect, test } from "@playwright/test";
import { legacyDraft } from "./site-builder-legacy";

test.beforeEach(legacyDraft);

test("the palette toggle follows the panel and Objects uses the Blocks categories", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-or-leave/site-builder");
  await expect(page.getByText("800 × 500 m")).toBeVisible();
  const palette = page.getByRole("complementary", { name: "Map objects" });
  const open = page.getByRole("button", { name: "Open Blocks", exact: true });
  const close = palette.getByRole("button", { name: "Close Blocks" });
  if (!(await palette.isVisible())) await open.click();
  await expect(close.locator(".lucide-panel-left-close")).toBeVisible();
  await expect(open).toHaveCount(0);
  await close.click();
  await expect(palette).toHaveCount(0);
  await expect(open.locator(".lucide-panel-left-open")).toBeVisible();
  if (!isMobile) await expect(open.getByText("Blocks")).toBeVisible();
  await open.click();

  const headings = palette.getByRole("heading");
  const groups = [
    "Buildings & roads",
    "Production",
    "Material locations",
    "Storage",
  ];
  await expect(headings).toHaveText(groups);
  const storage = palette.getByRole("group", { name: "Storage" });
  await expect(storage.getByRole("button")).toHaveText([
    "Room",
    "Rack",
    "Buffer",
  ]);
  await palette.getByRole("button", { name: "Objects" }).click();
  await expect(headings).toHaveText(groups);
  await expect(
    storage.getByRole("button", { name: /^Finished goods Freezer/ }),
  ).toBeVisible();
  await expect(
    storage.getByRole("button", { name: /^4 °C Cold room/ }),
  ).toBeVisible();

  const search = palette.getByLabel("Search palette");
  await search.fill("Cold room");
  await expect(headings).toHaveText(["Storage"]);
  await expect(storage.getByRole("button")).toHaveCount(1);
  await storage.getByRole("button").click();
  await expect(page.getByLabel("Label", { exact: true })).toHaveValue("4 °C");
  const dismiss = page.getByRole("button", { name: "Close properties" });
  await expect(dismiss.locator(".lucide-panel-right-close")).toBeVisible();
  await dismiss.click();
});
