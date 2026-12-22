import { expect, test } from "@playwright/test";
import { legacyDraft } from "./site-builder-legacy";

test.beforeEach(legacyDraft);

test("group, move, duplicate and undo a line as one change", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lean-or-leave/site-builder");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const groups = button("Gruppen und Kopien");
  await button("Mischer · M3").click();
  await groups.click();
  const panel = page.getByRole("dialog", { name: "Gruppen und Kopien" });
  await panel.getByRole("checkbox", { name: /M2/ }).check();
  await expect(panel.getByText("2 ausgewählt")).toBeVisible();
  await button("Gruppieren").click();
  await expect(groups).toHaveAttribute("aria-pressed", "true");

  if (!isMobile) {
    const m2 = button("Mischer · M2"),
      m3 = button("Mischer · M3");
    const a = await m2.boundingBox(),
      b = await m3.boundingBox();
    await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2);
    await page.mouse.down();
    await page.mouse.move(b!.x + b!.width / 2 + 30, b!.y + b!.height / 2);
    await page.mouse.up();
    const delta = (await m2.boundingBox())!.x - a!.x;
    expect(delta).toBeGreaterThan(10);
    expect((await m3.boundingBox())!.x - b!.x).toBeCloseTo(delta, 1);
    await button("Rückgängig").click();
    await expect(groups).toHaveAttribute("aria-pressed", "true");
  }

  await groups.click();
  await button("Auswahl kopieren").click();
  await expect(button("Mischer · M2 · 2")).toBeVisible();
  await expect(button("Mischer · M3 · 2")).toBeVisible();
  await button("Rückgängig").click();
  await expect(button("Mischer · M2 · 2")).toHaveCount(0);
  await expect(button("Mischer · M3 · 2")).toHaveCount(0);
  await button("Mischer · M2").click();
  await groups.click();
  await button("Gruppe lösen").click();
  await expect(groups).toHaveAttribute("aria-pressed", "false");
});

test("align a local plan in metres, keep it out of the model, reload and remove", async ({
  page,
}) => {
  await page.goto("/lean-or-leave/site-builder");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const open = button("Lokaler Grundriss");
  await open.click();
  const panel = page.getByRole("dialog", { name: "Lokaler Grundriss" });
  const file = panel.getByLabel("Grundriss auswählen");
  await file.setInputFiles({
    name: "falsch.png",
    mimeType: "image/png",
    buffer: Buffer.from("<svg/>"),
  });
  await expect(panel.getByRole("alert")).toContainText("PNG");
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 100;
    canvas.height = 50;
    canvas.getContext("2d")!.fillRect(0, 0, 50, 50);
    return canvas.toDataURL().split(",")[1];
  });
  await file.setInputFiles({
    name: "plan.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await panel.getByLabel("Bildbreite (m)").fill("200");
  await panel.getByLabel("X (m)").fill("220,5");
  await panel.getByLabel("Y (m)").fill("175");
  await panel.getByRole("slider").press("ArrowRight");
  await button("Lokal speichern").click();
  const plan = page.locator(".sb-drawing image");
  await expect(plan).toHaveAttribute("width", "200");
  await expect(plan).toHaveAttribute("height", "100");
  await expect(plan).toHaveAttribute("opacity", "0.46");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "data:image",
  );
  await page.reload();
  await expect(plan).toHaveAttribute("x", "220.5");
  await expect(plan).toHaveAttribute("y", "175");
  await open.click();
  await button("Bild entfernen").click();
  await expect(plan).toHaveCount(0);
  await page.reload();
  await expect(open).toBeEnabled();
  await expect(plan).toHaveCount(0);
});
