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

test("live oblique canvas is tracked and corners can be corrected", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: () => {
        const c = document.createElement("canvas");
        c.width = 640;
        c.height = 480;
        const ctx = c.getContext("2d")!;
        const draw = () => {
          ctx.fillStyle = "#333";
          ctx.fillRect(0, 0, 640, 480);
          ctx.beginPath();
          ctx.moveTo(140, 72);
          ctx.lineTo(530, 134);
          ctx.lineTo(460, 394);
          ctx.lineTo(77, 346);
          ctx.closePath();
          ctx.fillStyle = "#eee";
          ctx.fill();
        };
        draw();
        const stream = c.captureStream(10);
        const timer = setInterval(draw, 100);
        stream
          .getVideoTracks()[0]
          .addEventListener("ended", () => clearInterval(timer));
        return Promise.resolve(stream);
      },
    });
  });
  await page.goto("/malatelier");
  await page.waitForFunction(() => {
    const c = document.querySelector("canvas");
    return (
      c
        ?.getContext("2d")
        ?.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1)
        .data[3] === 255
    );
  });
  await page
    .getByRole("checkbox", { name: "Leinwand perspektivisch erfassen" })
    .check();
  await page
    .getByRole("button", { name: "Kamera starten", exact: true })
    .click();
  await expect(
    page.getByText("Leinwand erkannt · Live-Verfolgung aktiv."),
  ).toBeVisible();
  await expect(page.locator("canvas")).toHaveCSS("transform", /^matrix3d/);
  const corner = page.getByRole("button", { name: "Leinwandecke oben links" });
  await expect(corner).toBeVisible();
  await corner.scrollIntoViewIfNeeded();
  const before = await corner.boundingBox();
  if (!before) throw new Error("Missing corner");
  await page.mouse.move(
    before.x + before.width / 2,
    before.y + before.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    before.x + before.width / 2 + 12,
    before.y + before.height / 2 + 8,
    { steps: 4 },
  );
  await page.mouse.up();
  const after = await corner.boundingBox();
  expect(after!.x - before.x).toBeGreaterThan(5);
  await corner.focus();
  await corner.press("ArrowRight");
  await expect(
    page.getByText("Manuelle Ausrichtung · Ziehe die vier Ecken."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Fixieren", exact: true }).click();
  await expect(corner).toHaveCount(0);
  await page
    .getByRole("button", { name: "Kamera stoppen", exact: true })
    .click();
  await expect(page.locator("canvas")).toHaveCSS("transform", "none");
});
