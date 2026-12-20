import { expect, test } from "@playwright/test";

test("LF Detail opens from the hub, selects a service and prepares the request locally", async ({
  page,
  isMobile,
}) => {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" ||
      new URL(request.url()).pathname.startsWith("/api/")
    )
      writes.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("link", { name: "LF Detail", exact: true }).click();
  await expect(page).toHaveURL(/\/lf-detail$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Präzision",
  );
  await page.getByRole("link", { name: "Leistungen entdecken" }).click();
  const polish = page.getByRole("heading", { name: "Lackpolitur" });
  await expect(polish).toBeInViewport();
  await page.getByRole("button", { name: "Zur Anfrage hinzufügen" }).click();
  await page
    .getByRole("button", { name: isMobile ? "Menü" : "Leistungen" })
    .click();
  await page
    .getByRole("link", { name: "Innenraumpflege", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeInViewport();
  await page.getByRole("button", { name: "Zur Anfrage hinzufügen" }).click();
  await page.getByRole("link", { name: "Anfrage (2)" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Lackpolitur" }),
  ).toBeChecked();
  const interior = page.getByRole("checkbox", { name: "Innenraumpflege" });
  await expect(interior).toBeChecked();
  await interior.uncheck();
  await page.getByLabel("Fahrzeug", { exact: true }).fill("Coupé 1970");
  await page.getByText("Anfragetext ansehen").click();
  const draft = page.locator("#anfrage details p");
  await expect(draft).toContainText("Coupé 1970");
  await expect(draft).toContainText("Lackpolitur");
  await expect(draft).not.toContainText("Innenraumpflege");
  expect(writes).toEqual([]);
  await page.getByRole("link", { name: "Alle Apps" }).click();
  await expect(page.getByRole("heading", { name: "Your apps" })).toBeVisible();
});

test("direct links keep both directions of the tour accessible with reduced motion", async ({
  page,
}) => {
  const media: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith(".mp4")) media.push(request.url());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/lf-detail#trockeneis");
  await expect(page.locator("[data-enhanced]")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Trockeneisreinigung" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Zurück zu Keramikversiegelung" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Keramikversiegelung" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Weiter zu Trockeneisreinigung" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Trockeneisreinigung" }),
  ).toBeVisible();
  expect(media).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("the 3D take scrubs in both directions and stays out of the service stops", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail");
  await expect(page.locator("[data-enhanced]")).toBeVisible();
  const clip = page.locator('div[aria-hidden="true"] > video');
  await expect
    .poll(() => clip.evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2);
  const move = async (id: string, fraction: number) => {
    await page.locator("#" + id).evaluate((stop, part) => {
      const next = stop.nextElementSibling!;
      const point = stop.getBoundingClientRect().top;
      window.scrollBy({
        top: point + (next.getBoundingClientRect().top - point) * part,
        behavior: "instant",
      });
    }, fraction);
  };
  const time = () =>
    clip.evaluate((v: HTMLVideoElement) => (v.seeking ? -1 : v.currentTime));
  const opacity = () =>
    clip.evaluate((v) => getComputedStyle(v.parentElement!).opacity);

  await expect(clip).toHaveAttribute("src", "/lf-detail/gt-vi.mp4");
  await expect
    .poll(() => clip.evaluate((v: HTMLVideoElement) => v.duration))
    .toBeCloseTo(322 / 24, 2);

  // Pausing just after a photograph should leave one distinct car, even
  // if the motion stops before reaching the middle of the transition.
  await move("start", 0.15);
  await expect.poll(opacity).toBe("1");

  // A continuous gesture must show the previously decoded frame while its
  // successor loads. Stopping at each sample would conceal decoder flicker.
  const visible = await clip.evaluate(async (video) => {
    const start =
      document.getElementById("keramikversiegelung")!.getBoundingClientRect()
        .top + scrollY;
    const end =
      document.getElementById("trockeneis")!.getBoundingClientRect().top +
      scrollY;
    let displayed = 0;
    for (let step = 0; step < 16; step++) {
      scrollTo({
        top: start + (end - start) * (0.25 + 0.03 * step),
        behavior: "instant",
      });
      await new Promise(requestAnimationFrame);
      if (getComputedStyle(video.parentElement!).opacity === "1") displayed++;
    }
    return displayed;
  });
  expect(visible).toBeGreaterThan(10);
  await move("keramikversiegelung", 0.44);
  await expect(
    page.getByRole("heading", { name: "Trockeneisreinigung" }),
  ).toBeVisible();
  await move("keramikversiegelung", 0.5);
  await expect.poll(time).toBeCloseTo(130 / 24, 1);
  await expect.poll(opacity).toBe("1");
  await move("trockeneis", 0.6);
  await expect.poll(time).toBeGreaterThan(8);
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeVisible();

  // The door closes and the coupé rolls out before the next section.
  const exit = async (fraction: number) => {
    await page.locator("#innenraum").evaluate((last, part) => {
      const first = last.getBoundingClientRect().top;
      const end =
        last.parentElement!.getBoundingClientRect().bottom -
        last.nextElementSibling!.getBoundingClientRect().height;
      window.scrollBy({
        top: first + (end - first) * part,
        behavior: "instant",
      });
    }, fraction);
  };
  await exit(0.55);
  await expect.poll(time).toBeGreaterThan(11.5);
  await expect.poll(opacity).toBe("1");
  await exit(1);
  await expect.poll(time).toBeCloseTo(321.25 / 24, 2);
  await exit(0);
  await expect.poll(time).toBeCloseTo(236.25 / 24, 2);
  await expect.poll(opacity).toBe("0");
  await move("keramikversiegelung", 0.5);
  await expect.poll(time).toBeCloseTo(130 / 24, 1);
  await move("trockeneis", 0);
  await expect.poll(opacity).toBe("0");
  await expect(
    page.getByRole("heading", { name: "Trockeneisreinigung" }),
  ).toBeVisible();
});

test("the GT VI movie supports small range requests for scrubbing", async ({
  request,
}) => {
  const response = await request.get("/lf-detail/gt-vi.mp4", {
    headers: { Range: "bytes=0-63" },
  });
  expect(response.status()).toBe(206);
  expect(response.headers()["content-type"]).toContain("video/mp4");
  expect(response.headers()["content-range"]).toMatch(/^bytes 0-63\/\d+$/);
  const bytes = await response.body();
  expect(bytes.byteLength).toBe(64);
  expect(bytes.toString("ascii", 4, 8)).toBe("ftyp");
  expect(bytes.toString("ascii")).toContain("moov");
});

test("a fresh visit plays the entry once and parks on the hero photograph", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    document.addEventListener(
      "playing",
      (event) => {
        if (event.target instanceof HTMLVideoElement)
          event.target.dataset.started = "true";
      },
      true,
    );
  });
  await page.goto("/lf-detail");
  const clip = page.locator('div[aria-hidden="true"] > video');
  await expect(clip).toHaveAttribute("data-started", "true");
  await expect
    .poll(() =>
      clip.evaluate((v: HTMLVideoElement) =>
        v.paused && !v.seeking ? v.currentTime : -1,
      ),
    )
    .toBeCloseTo(44.25 / 24, 2);
  await expect
    .poll(() =>
      clip.evaluate((v) => getComputedStyle(v.parentElement!).opacity),
    )
    .toBe("0");
});

test("a direct service link skips the arrival and cues the open door", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail#innenraum");
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeInViewport();
  const clip = page.locator('div[aria-hidden="true"] > video');
  await expect
    .poll(() =>
      clip.evaluate((v: HTMLVideoElement) =>
        v.paused && !v.seeking ? v.currentTime : -1,
      ),
    )
    .toBeCloseTo(236.25 / 24, 2);
  expect(await clip.evaluate((v: HTMLVideoElement) => v.played.length)).toBe(0);
});

test("blocked autoplay leaves the hero visible and scrolling available", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () =>
      Promise.reject(new DOMException("Gesture required", "NotAllowedError"));
  });
  await page.goto("/lf-detail");
  const clip = page.locator('div[aria-hidden="true"] > video');
  await expect
    .poll(() =>
      clip.evaluate((v: HTMLVideoElement) =>
        v.paused && !v.seeking ? v.currentTime : -1,
      ),
    )
    .toBeCloseTo(44.25 / 24, 2);
  await expect
    .poll(() =>
      clip.evaluate((v) => getComputedStyle(v.parentElement!).opacity),
    )
    .toBe("0");
  await page.getByRole("link", { name: "Leistungen entdecken" }).click();
  await expect(
    page.getByRole("heading", { name: "Lackpolitur" }),
  ).toBeInViewport();
});

test("data saving keeps the tour photo-only until the film is explicitly requested", async ({
  page,
}) => {
  const movies: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith(".mp4")) movies.push(r.url());
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", {
      value: { saveData: true },
    });
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail");
  await expect(page.locator("[data-enhanced]")).toBeVisible();
  expect(movies).toEqual([]);
  await page.getByRole("button", { name: "3D-Film ansehen" }).click();
  await expect.poll(() => movies.length).toBeGreaterThan(0);
  expect(movies.every((url) => url.endsWith("/lf-detail/gt-vi.mp4"))).toBe(
    true,
  );
});

test("the film can be played explicitly and dismissed with the keyboard", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/lf-detail");
  await expect(page.locator("[data-enhanced]")).toBeVisible();
  await page.getByRole("button", { name: "3D-Film ansehen" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect
    .poll(() =>
      dialog.locator("video").evaluate((v: HTMLVideoElement) => v.currentTime),
    )
    .toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: "3D-Film ansehen" }),
  ).toBeFocused();
});

test("a missing film leaves photos and selection usable", async ({ page }) => {
  await page.route("**/lf-detail/*.mp4", (route) => route.abort());
  await page.goto("/lf-detail#innenraum");
  await expect(page.locator("[data-enhanced]")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Zur Anfrage hinzufügen" }).click();
  await expect(page.getByRole("link", { name: "Anfrage (1)" })).toBeVisible();
  await page
    .getByRole("link", { name: "LF Detail – zum Anfang" })
    .first()
    .click();
  await page.getByRole("button", { name: "3D-Film ansehen" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Der Film konnte nicht geladen werden",
  );
  await page.getByRole("button", { name: "Film schließen" }).click();
});
