import { expect, test, type Page } from "@playwright/test";

const movie = "/lf-detail/911-v3.mp4";
const reverseMovie = "/lf-detail/911-v3-back.mp4";
const fps = 24;
const tour = (page: Page) => page.locator('div[aria-hidden="true"] > video');

// The decoded image must remain on screen after the motion ends. A heading
// alone can change halfway through a shot, while the car is still moving.
async function parked(
  page: Page,
  frame: number,
  surface: "video" | "photo" = "video",
) {
  const clip = tour(page);
  await expect
    .poll(() =>
      clip.evaluate(
        (v: HTMLVideoElement, rate) =>
          v.paused &&
          !v.seeking &&
          v.readyState >= 2 &&
          !v.parentElement?.hasAttribute("data-reverse")
            ? Math.floor(v.currentTime * rate)
            : -1,
        fps,
      ),
    )
    .toBe(frame);
  if (frame === 341) return; // After the drive-away the process section takes over.
  await expect(clip).toBeInViewport();
  await expect(clip.locator("..")).toHaveCSS(
    "opacity",
    surface === "photo" ? "0" : "1",
  );
}

async function gesture(page: Page, mobile: boolean, direction: 1 | -1) {
  if (!mobile) {
    await page.mouse.move(900, 600);
    await page.mouse.wheel(0, direction * 60);
    return;
  }
  // The mobile project uses Chromium. A browser-generated swipe exercises
  // native scrolling and touch cancellation, unlike a synthetic DOM event.
  const touch = await page.context().newCDPSession(page);
  try {
    for (const distance of [0, 15, 50, 95, 160]) {
      await touch.send("Input.dispatchTouchEvent", {
        type: distance ? "touchMove" : "touchStart",
        touchPoints: [{ x: 260, y: 450 - direction * distance }],
      });
    }
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await touch.detach();
  }
}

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
  const selectService = async (name: string) => {
    const heading = page.getByRole("heading", { name });
    await expect(heading).toBeVisible();
    await expect(heading).toBeInViewport();
    await page
      .locator("article")
      .filter({ has: heading })
      .getByRole("button", { name: "Zur Anfrage hinzufügen" })
      .click();
  };
  await selectService("Lackpolitur");
  await page
    .getByRole("button", { name: isMobile ? "Menü" : "Leistungen" })
    .click();
  await page
    .getByRole("link", { name: "Innenraumpflege", exact: true })
    .click();
  await selectService("Innenraumpflege");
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

test("one wheel notch or swipe plays a full shot, holds the frame and exits into the process", async ({
  page,
  isMobile,
}) => {
  const reverseRequests: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith(reverseMovie)) reverseRequests.push(r.url());
  });
  // This case runs the entire tour in real time, including the drive-away.
  test.slow();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail#start");
  const clip = tour(page);
  await expect(clip).toHaveAttribute("src", movie);
  await parked(page, 46);
  await expect
    .poll(() => clip.evaluate((v: HTMLVideoElement) => v.duration))
    .toBeCloseTo(342 / fps, 2);

  const stops = [
    [86, "Lackpolitur"],
    [111, "Keramikversiegelung"],
    [172, "Trockeneisreinigung"],
    [254, "Innenraumpflege"],
    [341, "Ihr Weg zu LF Detail."],
  ] as const;
  let previous = 46;
  for (const [frame, name] of stops) {
    await gesture(page, isMobile, 1);
    await parked(page, frame);
    await expect(page.getByRole("heading", { name })).toBeInViewport();
    // Reject a jump straight to the cue, even if the final frame is correct.
    const played = await clip.evaluate(
      (v: HTMLVideoElement, { from, to }) => {
        for (let i = 0; i < v.played.length; i++) {
          if (v.played.start(i) <= from && v.played.end(i) >= to) return true;
        }
        return false;
      },
      { from: (previous + 1) / fps, to: (frame - 1) / fps },
    );
    expect(played, name).toBe(true);
    previous = frame;
  }

  expect(reverseRequests).toEqual([]);
  await page.keyboard.press("End");
  await expect(page.getByRole("link", { name: "Alle Apps" })).toBeInViewport();
});

test("wheel momentum is consumed by one transition without a photo flash", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail#keramikversiegelung");
  await parked(page, 111);
  const clip = tour(page);
  const stop = await clip.evaluateHandle((v) => {
    let hidden = false;
    let id = 0;
    function observe() {
      if (getComputedStyle(v.parentElement!).opacity !== "1") hidden = true;
      id = requestAnimationFrame(observe);
    }
    observe();
    // Dispatch this burst in-page. Separate automation round trips on a
    // busy runner can turn trackpad inertia into several distinct gestures.
    for (const deltaY of [80, 120, 110, 75, 35, 20, 12, 6, 3, 1]) {
      v.dispatchEvent(
        new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY }),
      );
    }
    return () => {
      cancelAnimationFrame(id);
      return hidden;
    };
  });

  await parked(page, 172);
  expect(await stop.evaluate((finish) => finish())).toBe(false);
  await expect(
    page.getByRole("heading", { name: "Trockeneisreinigung" }),
  ).toBeInViewport();
  await page.mouse.move(260, 550);
  await page.mouse.wheel(0, 60);
  await parked(page, 254);
});

test("keyboard and arrow links advance by one scene without taking space from buttons", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail#lackpolitur");
  await parked(page, 86);
  await page.keyboard.press("ArrowDown");
  await parked(page, 111);
  await page.keyboard.press("PageUp");
  await parked(page, 86);
  await page
    .getByRole("link", { name: "Weiter zu Keramikversiegelung" })
    .click();
  await parked(page, 111);
  const add = page.getByRole("button", { name: "Zur Anfrage hinzufügen" });
  await add.press("Space");
  await expect(
    page.getByRole("button", { name: "In der Anfrage" }),
  ).toBeInViewport();
  await parked(page, 111);
  await page.getByRole("link", { name: "Zurück zu Lackpolitur" }).click();
  await parked(page, 86);
});

for (const clip of [movie, reverseMovie]) {
  test(`${clip} supports small range requests when seeking`, async ({
    request,
  }) => {
    const response = await request.get(clip, {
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
}

test("a fresh visit plays the arrival and holds the last decoded frame", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail");
  await parked(page, 46);
  const arrival = await tour(page).evaluate((v: HTMLVideoElement) => [
    v.played.start(0),
    v.played.end(0),
  ]);
  expect(arrival[0]).toBeCloseTo(0, 1);
  expect(arrival[1]).toBeGreaterThan(45 / fps);
});

test("a wheel gesture during the arrival continues through the first service", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    document.addEventListener(
      "playing",
      () => {
        window.dispatchEvent(
          new WheelEvent("wheel", { cancelable: true, deltaY: 60 }),
        );
      },
      { capture: true, once: true },
    );
  });
  await page.goto("/lf-detail");
  await parked(page, 86);
  await expect(
    page.getByRole("heading", { name: "Lackpolitur" }),
  ).toBeVisible();
});

test("a direct link survives a lost seek before the first frame", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const media = HTMLMediaElement.prototype;
    const time = Object.getOwnPropertyDescriptor(media, "currentTime")!;
    Object.defineProperty(media, "currentTime", {
      ...time,
      set(this: HTMLMediaElement, seconds: number) {
        if (this.readyState >= 2) time.set!.call(this, seconds);
      },
    });
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail#innenraum");
  await parked(page, 254);
});

test("a direct link skips the arrival and one reverse gesture closes the door", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail#innenraum");
  await parked(page, 254);
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeInViewport();
  const clip = tour(page);
  expect(await clip.evaluate((v: HTMLVideoElement) => v.played.length)).toBe(0);
  const reverse = page.locator('div[aria-hidden="true"] > span > video');
  await expect(reverse).not.toHaveAttribute("src");
  await gesture(page, isMobile, -1);
  await expect(reverse).toHaveAttribute("src", reverseMovie);
  await parked(page, 172);
  // A full reverse shot plays from 341-254 to 341-172. The primary
  // is cued behind it and must only be revealed when playback finishes.
  expect(
    await reverse.evaluate((v: HTMLVideoElement, rate) => {
      for (let i = 0; i < v.played.length; i++) {
        if (v.played.start(i) <= 88 / rate && v.played.end(i) >= 168 / rate)
          return true;
      }
      return false;
    }, fps),
  ).toBe(true);
});

test("a failed reverse film falls back to the original timeline", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**" + reverseMovie, (route) => route.abort());
  await page.goto("/lf-detail#innenraum");
  await parked(page, 254);
  const failed = page.waitForEvent("requestfailed", (r) =>
    r.url().endsWith(reverseMovie),
  );
  await gesture(page, isMobile, -1);
  await failed;
  await parked(page, 172);
  await gesture(page, isMobile, 1);
  await parked(page, 254);
});

test("one gesture back from a direct process link returns to the cabin", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail#ablauf");
  await expect(page.locator("#ablauf h2")).toBeInViewport();
  await expect
    .poll(() => tour(page).evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2);
  await gesture(page, isMobile, -1);
  await parked(page, 254);
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeVisible();
  await gesture(page, isMobile, -1);
  await parked(page, 172);
  await expect(
    page.getByRole("heading", { name: "Trockeneisreinigung" }),
  ).toBeVisible();
});

test("scrolling up from below the process restores the cabin on re-entry", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail#ablauf");
  await parked(page, 341);
  await page.evaluate(() => window.scrollBy(0, window.innerHeight * 0.6));
  await expect(page.locator("#ablauf h2")).not.toBeInViewport();
  // Native wheel scrolling starts below the sticky section and ends with
  // the top of the process section a little over halfway down the screen.
  const delta = await page
    .locator("#ablauf")
    .evaluate(
      (section) =>
        section.getBoundingClientRect().top - window.innerHeight * 0.6,
    );
  await page.mouse.wheel(0, delta);
  await parked(page, 254);
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeInViewport();
  const reverse = page.locator('div[aria-hidden="true"] > span > video');
  await expect(reverse).toHaveAttribute("src", reverseMovie);
});

for (const visit of ["start", "photo navigation", "deep link"] as const) {
  test(`a delayed film resumes only on the next gesture after ${visit}`, async ({
    page,
    isMobile,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    let release!: () => void;
    const delayed = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**" + movie, async (route) => {
      await delayed;
      await route.continue();
    });

    const backwards = visit === "deep link";
    const from = backwards ? 254 : visit === "start" ? 46 : 86;
    const to = backwards ? 172 : visit === "start" ? 86 : 111;
    const clip = tour(page);
    try {
      await page.goto(backwards ? "/lf-detail#innenraum" : "/lf-detail", {
        waitUntil: "domcontentloaded",
      });
      await expect(clip).toHaveAttribute("src", movie);
      await expect(
        page.locator("[data-enhanced]:not([data-film])"),
      ).toBeVisible();
      if (visit === "photo navigation") {
        await page.getByRole("link", { name: "Leistungen entdecken" }).click();
        await expect(
          page.getByRole("heading", { name: "Lackpolitur" }),
        ).toBeVisible();
      }
      await expect(clip.locator("..")).toHaveCSS("opacity", "0");
      await expect(clip).toHaveAttribute("src", movie);
    } finally {
      release();
    }

    // Decoding a late response must leave the current photo in place.
    await parked(page, from, "photo");
    await expect(page.locator("[data-film]")).toHaveCount(0);
    const player = backwards
      ? page.locator('div[aria-hidden="true"] > span > video')
      : clip;
    await gesture(page, isMobile, backwards ? -1 : 1);
    await parked(page, to);
    // A direct seek would reach the right destination without any animation.
    const middle = (from + to) / 2;
    expect(
      await player.evaluate(
        (v: HTMLVideoElement, time) => {
          for (let i = 0; i < v.played.length; i++) {
            if (v.played.start(i) < time && time < v.played.end(i)) return true;
          }
          return false;
        },
        (backwards ? 341 - middle : middle) / fps,
      ),
    ).toBe(true);
  });
}

test("blocked autoplay leaves the hero visible and scrolling available", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () =>
      Promise.reject(new DOMException("Gesture required", "NotAllowedError"));
  });
  await page.goto("/lf-detail");
  await parked(page, 46);
  await page.getByRole("link", { name: "Leistungen entdecken" }).click();
  await parked(page, 86);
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
  expect(movies.every((url) => url.endsWith(movie))).toBe(true);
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
