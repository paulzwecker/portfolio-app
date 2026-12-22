import { expect, test } from "@playwright/test";
import { legacyDraft } from "./site-builder-legacy";

test.beforeEach(legacyDraft);

test("edit the plant without changing the game, save, undo and reload", async ({
  page,
  isMobile,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/lean-or-leave");
  await page.getByRole("link", { name: "Site Builder" }).click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(page.getByText("800 × 500 m")).toBeVisible();
  const mixer = button("Mischer · M3");
  if (isMobile) await mixer.tap();
  else await mixer.click();
  const input = (name: string) => page.getByLabel(name, { exact: true });
  const edit = async (label: string, value: string) => {
    const field = input(label);
    await field.fill(value);
    await field.press("Enter");
  };
  const rect = mixer.locator("rect").first();
  const initial = await rect.boundingBox();
  await edit("Nutzmenge je Batch", "600");
  expect((await rect.boundingBox())!.width).toBeCloseTo(initial!.width);
  await edit("Breite", "14");
  expect((await rect.boundingBox())!.width).toBeGreaterThan(initial!.width);
  await button("Rückgängig").click();
  await expect(input("Breite")).toHaveValue("11");
  await button("Wiederholen").click();
  await expect(input("Breite")).toHaveValue("14");
  await page
    .getByText("Komponenten & Wartung", { exact: false })
    .first()
    .click();
  await input("Wartungsintervall").first().fill("360");
  await input("Wartungsintervall").first().press("Enter");
  await button("Eigenschaften schließen").click();
  await page.reload();
  await mixer.click();
  await expect(input("Nutzmenge je Batch")).toHaveValue("600");
  await expect(input("Breite")).toHaveValue("14");
  await page
    .getByText("Komponenten & Wartung", { exact: false })
    .first()
    .click();
  await expect(input("Wartungsintervall").first()).toHaveValue("360");
  expect(
    await page.evaluate(() => localStorage.getItem("lean-or-leave.prepreg.v1")),
  ).toBeNull();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("place a wall, remove it and restore the model", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-or-leave/site-builder");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const canvas = page.locator(".sb-drawing");
  await expect(canvas).toBeVisible();
  if (!isMobile) await button("Eigenschaften schließen").click();
  if (isMobile) await button("Baustein hinzufügen").tap();
  const box = await canvas.boundingBox();
  const position = {
    x: Math.round(box!.width * 0.42),
    y: Math.round(box!.height * 0.45),
  };
  if (isMobile) {
    await button("Wand").tap();
    await canvas.tap({ position });
  } else await button("Wand").dragTo(canvas, { targetPosition: position });
  await expect(page.getByLabel("Bezeichnung", { exact: true })).toHaveValue(
    "Wand 1",
  );
  await button("Um 90° drehen").click();
  await expect(page.getByLabel("Tiefe", { exact: true })).toHaveValue("24");
  await button("Entfernen").click();
  await button("Bestätigen").click();
  await expect(button("Wand · Wand 1")).toHaveCount(0);
  await button("Rückgängig").click();
  await expect(button("Wand · Wand 1")).toHaveCount(1);
});

test("dragging keeps a pending inspector edit and copying creates a distinct asset", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Mouse drag with an active text input");
  await page.goto("/lean-or-leave/site-builder");
  const field = page.getByLabel("Nutzmenge je Batch", { exact: true });
  await field.fill("600");
  const box = (await page.locator('[data-asset="M3"]').boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 18, y, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByLabel("Position X", { exact: true })).not.toHaveValue(
    "326",
  );
  await expect(field).toHaveValue("600");
  await page.getByRole("button", { name: "Duplizieren" }).click();
  await expect(page.getByLabel("Bezeichnung", { exact: true })).toHaveValue(
    "M4",
  );
  await expect(field).toHaveValue("600");
  await page.reload();
  await expect(field).toHaveValue("600");
});
