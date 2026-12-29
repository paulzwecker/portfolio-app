import { test, expect, type Locator } from "@playwright/test";

test("the placement outline matches the saved footprint and the first mixer explains Equipment once", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lean-lab/factory-twin/plant?view=plant-preview");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await page.getByLabel("Plant name").fill("Placement check");
  await button("Create plant").click();
  const map = page.locator(".sb-drawing");
  const preview = map.locator('[data-block-preview="mixer"]');
  const mixer = button("Mixer");
  await mixer.click();
  await expect(preview).toBeVisible();
  if (!isMobile) {
    await button("Zoom in").click();
    const box = (await map.boundingBox())!;
    const x = box.x + box.width / 2 + 55;
    const y = box.y + box.height / 2 + 25;
    const centre = (await preview.boundingBox())!;
    await page.mouse.move(x, y);
    await expect
      .poll(async () => (await preview.boundingBox())?.x)
      .toBeGreaterThan(centre.x + 30);
    await button("Exit tool").click();
    await expect(preview).toHaveCount(0);
    await expect(map.locator("[data-asset]")).toHaveCount(0);
    const from = (await mixer.boundingBox())!;
    await page.mouse.move(from.x + 20, from.y + 16);
    await page.mouse.down();
    await page.mouse.move(from.x + 28, from.y + 18, { steps: 2 });
    await page.mouse.move(x, y, { steps: 6 });
    await page.mouse.move(x, y);
    await expect(preview).toBeVisible();
  }
  // The inspector changes the viewport. Express the preview and the
  // committed rectangle relative to the plant bounds at each zoom.
  const footprint = (rect: Locator) =>
    rect.evaluate((node) => {
      const plant = node
        .closest("svg")!
        .querySelector(":scope > rect")!
        .getBoundingClientRect();
      const box = node.getBoundingClientRect();
      return [
        (box.x - plant.x) / plant.width,
        (box.y - plant.y) / plant.height,
        box.width / plant.width,
        box.height / plant.height,
      ];
    });
  const expected = await footprint(preview);
  if (isMobile) await button("Place at centre").tap();
  else await page.mouse.up();
  await expect(preview).toHaveCount(0);
  const tip = page.locator('.sb-tip[data-step="machine"]');
  await expect(tip).toContainText("M1");
  const edit = button("Edit in Equipment");
  await expect(edit).toHaveCSS("animation-name", "sb-equipment-pulse");
  const body = map.locator(
    "[data-asset] > g:first-of-type > rect:last-of-type",
  );
  await expect
    .poll(() => footprint(body))
    .toEqual(expected.map((value) => expect.closeTo(value, 5)));
  await expect(page.getByLabel(/^Position [XY]$/)).toHaveCount(0);
  await expect(button("Centre on map")).toHaveCount(0);

  await button("Close properties").click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (!(await mixer.isVisible())) await button("Open Blocks").click();
  await mixer.click();
  await button("Place at centre").click();
  await expect(map.locator("[data-asset]")).toHaveCount(2);
  await expect(tip).toHaveCount(0);
  await expect(edit).toHaveCSS("animation-name", "none");
});
