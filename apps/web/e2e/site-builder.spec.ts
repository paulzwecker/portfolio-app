import { expect, test } from "@playwright/test";
import { legacyDraft } from "./site-builder-legacy";

test.beforeEach(legacyDraft);

test("edit the plant without changing the game, save, undo and reload", async ({
  page,
  isMobile,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/lean-or-leave/site-builder");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(page.getByText("800 × 500 m")).toBeVisible();
  const mixer = button("Mixer · M3");
  if (isMobile) await mixer.tap();
  else await mixer.click();
  const input = (name: string) => page.getByLabel(name, { exact: true });
  const edit = async (label: string, value: string) => {
    const field = input(label);
    await field.fill(value);
    await field.press("Enter");
  };
  const rect = mixer.locator("rect").first();
  // Measure the actual machine geometry, excluding the transient touch/focus stroke.
  const width = () =>
    rect.evaluate((node) => (node as SVGRectElement).getBBox().width);
  const initial = await width();
  await expect(input("Usable quantity per batch")).toHaveCount(0);
  await expect(input("Label")).not.toBeEditable();
  await expect(
    page.getByText("Components & maintenance", { exact: false }),
  ).toHaveCount(0);
  expect(await width()).toBeCloseTo(initial);
  await edit("Width", "14");
  expect(await width()).toBeGreaterThan(initial);
  await button("Undo").click();
  await expect(input("Width")).toHaveValue("11");
  await button("Redo").click();
  await expect(input("Width")).toHaveValue("14");
  await button("Edit in Equipment").click();
  await page.getByRole("tab", { name: "Equipment details" }).click();
  await edit("Usable quantity per batch", "600");
  await page
    .getByText("Components & maintenance", { exact: false })
    .first()
    .click();
  await expect(
    page.getByText(/Operating hours do not trigger downtime/),
  ).toBeVisible();
  await input("Maintenance interval").first().fill("360");
  await input("Maintenance interval").first().press("Enter");
  await page.reload();
  await mixer.click();
  await expect(input("Width")).toHaveValue("14");
  await button("Edit in Equipment").click();
  await page.getByRole("tab", { name: "Equipment details" }).click();
  await expect(input("Usable quantity per batch")).toHaveValue("600");
  await page
    .getByText("Components & maintenance", { exact: false })
    .first()
    .click();
  await expect(input("Maintenance interval").first()).toHaveValue("360");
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
  if (!isMobile) await button("Close properties").click();
  if (isMobile) await button("Open Blocks").tap();
  const box = await canvas.boundingBox();
  const position = {
    x: Math.round(box!.width * 0.42),
    y: Math.round(box!.height * 0.45),
  };
  if (isMobile) {
    await button("Wall").tap();
    await canvas.tap({ position });
  } else await button("Wall").dragTo(canvas, { targetPosition: position });
  await expect(page.getByLabel("Label", { exact: true })).toHaveValue("Wall 1");
  await button("Rotate 90°").click();
  await expect(page.getByLabel("Depth", { exact: true })).toHaveValue("24");
  await button("Remove").click();
  await button("Confirm").click();
  await expect(button("Wall · Wall 1")).toHaveCount(0);
  await button("Undo").click();
  await expect(button("Wall · Wall 1")).toHaveCount(1);
});

test("dragging keeps a pending inspector edit and copying creates a distinct asset", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Mouse drag with an active text input");
  await page.goto("/lean-or-leave/site-builder");
  const field = page.getByLabel("Width", { exact: true });
  await field.fill("14");
  const machine = page.locator('[data-asset="M3"]');
  const box = (await machine.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 18, y, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(async () => (await machine.boundingBox())!.x)
    .toBeGreaterThan(box.x + 10);
  await expect(field).toHaveValue("14");
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page.getByLabel("Label", { exact: true })).toHaveValue("M4");
  await expect(field).toHaveValue("14");
  await page.reload();
  await expect(field).toHaveValue("14");
});
