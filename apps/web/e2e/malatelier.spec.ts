import { expect, test } from "@playwright/test";

test("Malatelier opens from the hub, filters motifs and locks alignment", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Malatelier", exact: true }).click();
  await expect(page).toHaveURL(/\/malatelier$/);
  await expect(
    page.getByRole("heading", { name: "Dein Motiv. Dein Kunstwerk." }),
  ).toBeVisible();
  await page.waitForFunction(() => {
    const canvas = document.querySelector("canvas");
    return (
      canvas
        ?.getContext("2d")
        ?.getImageData(
          Math.floor(canvas.width / 2),
          Math.floor(canvas.height / 2),
          1,
          1,
        ).data[3] === 255
    );
  });
  await page.getByRole("button", { name: "Obst", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Feurige Chilis/ }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /Sonnige Zitronen/ }).click();
  await expect(page.locator("canvas")).toHaveAttribute(
    "aria-label",
    "Sonnige Zitronen",
  );
  await page
    .getByRole("button", { name: "Glasspiegelung", exact: true })
    .click();
  await page.getByRole("button", { name: "Spiegeln", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Spiegeln", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Fixieren", exact: true }).click();
  await expect(page.getByLabel("Größe")).toBeDisabled();
  await page.getByRole("button", { name: "Vollbild", exact: true }).click();
  await expect(page.locator(".ma-expanded")).toBeVisible();
  await page.getByRole("button", { name: "Schließen", exact: true }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("camera denial is recoverable and an uploaded image is local", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: () =>
        Promise.reject(new DOMException("Denied", "NotAllowedError")),
    }),
  );
  await page.goto("/malatelier");
  await page
    .getByRole("button", { name: "Kamera starten", exact: true })
    .click();
  await expect(page.locator(".ma-status")).toContainText(
    "Kamera nicht freigegeben",
  );
  await page.locator("input[type=file]").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await expect(page.locator("canvas")).toHaveAttribute(
    "aria-label",
    "test.png",
  );
  await page.getByRole("button", { name: "Vorlage", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Kamera starten", exact: true }),
  ).toHaveCount(0);
});
