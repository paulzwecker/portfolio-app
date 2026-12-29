import { test, expect } from "@playwright/test";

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
  // The properties panel changes the view after dropping. Compare metres,
  // not viewport pixels, to the outline on the 10 m wide mixer.
  const point = await preview.evaluate((rect) => {
    const plant = document.querySelector(".sb-drawing > rect")!;
    const scale = Number(rect.getAttribute("width")) / 10;
    return ["x", "y"].map((key) =>
      Math.round(
        (Number(rect.getAttribute(key)) - Number(plant.getAttribute(key))) /
          scale,
      ),
    );
  });
  if (isMobile) await button("Place at centre").tap();
  else await page.mouse.up();
  await expect(preview).toHaveCount(0);
  const tip = page.locator('.sb-tip[data-step="machine"]');
  await expect(tip).toContainText("M1");
  const edit = button("Edit in Equipment");
  await expect(edit).toHaveCSS("animation-name", "sb-equipment-pulse");
  for (const [i, axis] of ["X", "Y"].entries())
    await expect(
      page.getByLabel("Position " + axis, { exact: true }),
    ).toHaveValue(String(point[i]));

  await button("Close properties").click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (!(await mixer.isVisible())) await button("Open Blocks").click();
  await mixer.click();
  await button("Place at centre").click();
  await expect(map.locator("[data-asset]")).toHaveCount(2);
  await expect(tip).toHaveCount(0);
  await expect(edit).toHaveCSS("animation-name", "none");
});
