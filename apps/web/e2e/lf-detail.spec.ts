import { expect, test, type Locator, type Page } from "@playwright/test";

const desktop = {
  movie: "/lf-detail/911-v14.mp4",
  reverseMovie: "/lf-detail/911-v14-back.mp4",
  width: 1920,
  height: 1080,
};
const mobile = {
  movie: "/lf-detail/911-v14-mobile.mp4",
  reverseMovie: "/lf-detail/911-v14-mobile-back.mp4",
  width: 1280,
  height: 720,
};
const fps = 24;
const cue = {
  hero: 46,
  polish: 86,
  ceramic: 134,
  engine: 195,
  cabin: 277,
  exit: 364,
};
const tour = (page: Page) => page.locator('div[aria-hidden="true"] > video');

// The phone layout still resolves bookmarks from the former interactive tour.
function tourURL(isMobile: boolean, hash = "") {
  return (isMobile ? "/lf-detail?tour=1" : "/lf-detail") + hash;
}

const poster = (page: Page) => page.locator("[data-quick] img[data-show]");

const draftText = (page: Page) =>
  page
    .locator("#entwurf details")
    .filter({ hasText: "Anfragetext ansehen" })
    .locator("p");

async function checkMobileEntry(page: Page) {
  await expect(page.locator("[data-quick]")).toBeVisible();
  await expect(page.getByRole("button", { name: /3D-Film/ })).toHaveCount(0);
  await expect(page.getByText("Interaktive Tour starten")).toHaveCount(0);
  await expect(page.locator('a[href*="tour=1"]')).toHaveCount(0);
}

async function checkDetailPhoto(page: Page) {
  await checkMobileEntry(page);
  const image = poster(page);
  await expect(image).toBeInViewport();
  await expect(image).toHaveCSS("opacity", "1");
  await expect(image).toHaveAttribute("src", /\/keramik\..*webp/);
  await expect(image).toHaveAttribute("alt", /Wassertropfen.*Lack/i);
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
}

// Range requests may repeat, but a single visit should not fetch both sizes.
function movieRequests(page: Page) {
  const paths = new Set<string>();
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith(".mp4")) paths.add(path);
  });
  return paths;
}

async function checkFormat(clip: Locator, expected: typeof desktop) {
  const { width, height, duration } = await clip.evaluate(
    (v: HTMLVideoElement) => ({
      width: v.videoWidth,
      height: v.videoHeight,
      duration: v.duration,
    }),
  );
  expect([width, height]).toEqual([expected.width, expected.height]);
  expect(duration).toBeCloseTo((cue.exit + 1) / fps, 2);
}

// A seek alone would reach the cue. Check the played interval, allowing a
// frame at either end for rounding of the seek and pause times.
function played(clip: Locator, first: number, last: number) {
  return clip.evaluate(
    (v: HTMLVideoElement, { from, to }) => {
      for (let i = 0; i < v.played.length; i++) {
        if (v.played.start(i) <= from && v.played.end(i) >= to) return true;
      }
      return false;
    },
    { from: (first + 1) / fps, to: (last - 1) / fps },
  );
}

// The film must hold the exact cue underneath the still. A heading alone
// can change halfway through a shot, while the car is still moving.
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
  if (frame === cue.exit) return; // After the drive-away the process section takes over.
  await expect(clip).toBeInViewport();
  await expect(clip.locator("..")).toHaveCSS(
    "opacity",
    surface === "photo" ? "0" : "1",
  );
}

async function sharpStill(page: Page) {
  const layer = page.locator('article[data-current="true"] [data-still]');
  await expect(layer).toHaveCSS("opacity", "1");
  const stacking = (element: Locator) =>
    element.evaluate((el) => Number(getComputedStyle(el).zIndex));
  expect(await stacking(layer)).toBeGreaterThan(
    await stacking(tour(page).locator("..")),
  );
  const photo = layer.locator("img");
  await expect(photo).toBeInViewport();
  expect(
    await photo.evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThanOrEqual(2560);
  // The crop must not shift as the film gives way to the photo.
  const box = (await photo.boundingBox())!;
  const film = (await tour(page).boundingBox())!;
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(box[key]).toBeCloseTo(film[key], 0);
  }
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

test("the hub arrow opens LF Detail and the email draft follows the tour selection", async ({
  page,
  isMobile,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const unexpectedRequests: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" ||
      new URL(request.url()).pathname.startsWith("/api/") ||
      request.url().includes("kein-empfaenger")
    )
      unexpectedRequests.push(request.url());
  });
  await page.goto("/");
  const launch = page.getByRole("link", { name: "LF Detail", exact: true });
  await expect(launch).toHaveAttribute("href", "/lf-detail");
  await launch.click();
  await expect(page).toHaveURL(/\/lf-detail$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Präzision",
  );
  if (isMobile) {
    await checkMobileEntry(page);
    await page.goto(tourURL(true));
    await expect(page.locator("[data-enhanced]")).toBeVisible();
  }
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
  await expect(page).toHaveURL(/#entwurf$/);
  await expect(
    page.getByRole("heading", { name: "Ihre Anfrage" }),
  ).toBeInViewport();
  await expect(
    page.getByRole("checkbox", { name: "Lackpolitur" }),
  ).toBeChecked();
  const interior = page.getByRole("checkbox", { name: "Innenraumpflege" });
  await expect(interior).toBeChecked();
  await interior.uncheck();
  const car = "Coupé 1970 + Cabrio";
  const notes = "Tür & Kotflügel #2 prüfen?\n50% + Glanz &bcc=kein-empfaenger";
  await page.getByLabel("Fahrzeug", { exact: true }).fill(car);
  await page.getByLabel("Ihre Wünsche", { exact: true }).fill(notes);
  await page.getByText("Anfragetext ansehen").click();
  const draft = draftText(page);
  await expect(draft).toContainText(car);
  await expect(draft).toContainText(notes);
  await expect(draft).toContainText("Lackpolitur");
  await expect(draft).not.toContainText("Innenraumpflege");

  // Inspect the handoff without launching a mail client or sending anything.
  const email = page.locator('#anfrage a[href^="mailto:"][href*="body="]');
  await expect(email).toBeVisible();
  const mail = new URL((await email.getAttribute("href"))!);
  expect(mail.pathname).toBe("info@lf-detail.de");
  expect([...mail.searchParams.keys()].sort()).toEqual(["body", "subject"]);
  expect(mail.searchParams.get("subject")).toBeTruthy();
  expect(mail.searchParams.get("body")?.replaceAll("\r\n", "\n")).toBe(
    await draft.textContent(),
  );
  await expect(
    page.locator('a:not([href^="mailto:"])[href*="kein-empfaenger"]'),
  ).toHaveCount(0);
  expect(unexpectedRequests).toEqual([]);
  await page.getByRole("link", { name: "Alle Apps" }).click();
  await expect(
    page.getByRole("heading", { name: "Personal Universe", level: 1 }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

async function checkInquiry(page: Page, packageName: string) {
  await expect(page).toHaveURL(/#entwurf$/);
  await expect(
    page.getByRole("heading", { name: "Ihre Anfrage" }),
  ).toBeInViewport();
  await expect(
    page.locator('#anfrage a[href^="https://lf-detail.de/ubersicht"]'),
  ).toHaveAttribute(
    "href",
    "https://lf-detail.de/ubersicht?paket=" + encodeURIComponent(packageName),
  );
}

test("the free assessment and direct phone contact remain available", async ({
  page,
}) => {
  await page.goto("/lf-detail#anfrage");
  await expect(
    page.locator('#anfrage a[href="tel:+4915156381222"]'),
  ).toBeVisible();
  await expect(
    page.locator('#anfrage a[href="https://lf-detail.de/ubersicht"]'),
  ).toBeVisible();
  await page.getByRole("link", { name: "Bewertung anfragen" }).click();
  await checkInquiry(page, "Fahrzeug bewerten lassen (kostenlos)");
});

test("the offer finder keeps the tour still and sends each goal to the same inquiry", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lf-detail#start");
  await expect(page.locator("[data-enhanced], [data-quick]")).toBeVisible();
  const open = page.getByRole("button", {
    name: "Angebote & Preise",
  });
  const finder = page.getByRole("dialog", { name: "Was haben Sie vor?" });
  await expect(open).toBeInViewport();
  await open.click();
  await expect(finder).toBeVisible();
  expect(await finder.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await gesture(page, isMobile, 1);
  await page.keyboard.press("Escape");
  await expect(finder).toBeHidden();
  await expect(open).toBeFocused();
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();

  for (const [goal, price, packageName] of [
    ["Pflegen & schützen", "399 €", "High-End-Aufbereitung"],
    [
      "Originalzustand bewahren",
      "Kostenlos",
      "Fahrzeug bewerten lassen (kostenlos)",
    ],
    ["Verkauf vorbereiten", "149 €", "Basisreinigung"],
    ["Leasing zurückgeben", "299 €", "Leasingrückgabe-Vorbereitung"],
  ]) {
    await open.click();
    const option = finder.getByRole("link", { name: goal });
    await expect(option).toContainText(price);
    await option.click();
    await expect(finder).toBeHidden();
    await checkInquiry(page, packageName);
    await page.locator('header a[href="#start"]').click();
  }
});

test("the fleet draft keeps private details local and omits inapplicable fields", async ({
  page,
}) => {
  await page.goto("/lf-detail#start");
  await expect(page.locator("[data-enhanced], [data-quick]")).toBeVisible();
  const open = page.getByRole("button", {
    name: "Angebote & Preise",
  });
  const finder = page.getByRole("dialog", { name: "Was haben Sie vor?" });
  await open.click();
  await finder.getByRole("link", { name: /Leasing zurückgeben/ }).click();
  const form = page.locator("#entwurf");
  await form.getByLabel(/^Name/).fill("Alex Muster");
  await form.getByLabel(/Telefon oder E-Mail/).fill("flotte@example.com");
  await form.getByLabel(/Rückgabetermin/).fill("2099-06-22");
  const fleet = form.getByRole("checkbox", {
    name: /Firma oder mehrere Fahrzeuge/,
  });
  await fleet.check();
  await form.getByLabel(/Unternehmen/).fill("Muster & Partner");
  await form.getByLabel(/Anzahl der Fahrzeuge/).fill("17");
  await form.getByText("Anfragetext ansehen").click();
  const draft = draftText(page);
  for (const detail of [
    "Alex Muster",
    "flotte@example.com",
    "22.06.2099",
    "Muster & Partner",
    "17",
  ]) {
    await expect(draft).toContainText(detail);
  }
  // Only the package name crosses over to the optional external booking form.
  await expect(
    page.locator('#anfrage a[href^="https://lf-detail.de/ubersicht"]'),
  ).toHaveAttribute(
    "href",
    "https://lf-detail.de/ubersicht?paket=Leasingr%C3%BCckgabe-Vorbereitung",
  );
  await fleet.uncheck();
  await expect(draft).not.toContainText("Muster & Partner");
  await expect(draft).not.toContainText("17");
  await page.locator('header a[href="#start"]').click();
  await open.click();
  await finder.getByRole("link", { name: /Verkauf vorbereiten/ }).click();
  await checkInquiry(page, "Basisreinigung");
  await expect(form.getByLabel(/Rückgabetermin/)).toBeHidden();
  await expect(draft).not.toContainText("22.06.2099");
  await expect(draft).toContainText("flotte@example.com");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("contact validation and photos keep the complete request on the visitor's device", async ({
  page,
}) => {
  const submitted: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" || r.url().includes("testphoto"))
      submitted.push(r.url());
  });
  await page.goto("/lf-detail#entwurf");
  const form = page.locator("#entwurf");
  const valid = () =>
    form.evaluate((el) => (el as HTMLFormElement).checkValidity());
  await expect(form.getByText(/Name und Kontakt genügen/)).toBeInViewport();
  await form.getByLabel("Name", { exact: true }).fill("Alex Muster");
  const contact = form.getByLabel("Telefon oder E-Mail");
  await contact.fill("keine Adresse");
  expect(await valid()).toBe(false);
  await contact.fill("muster@example.org");
  expect(await valid()).toBe(true);
  await contact.fill("+49 721 123456");
  expect(await valid()).toBe(true);
  await form.getByText("Fahrzeugfotos hinzufügen").click();
  await form.locator('input[type="file"]').setInputFiles({
    name: "testphoto.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+p5qgoAAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await expect(
    form.getByRole("link", { name: "Ohne Fotos öffnen" }),
  ).toBeVisible();
  const result = page.waitForEvent("download");
  await form
    .getByRole("button", { name: /Entwurf mit Fotos speichern/ })
    .click();
  const draft = await result;
  expect(draft.suggestedFilename()).toBe("LF-Detail-Anfrage.eml");
  await draft.delete();
  await form.getByRole("button", { name: "Fotoauswahl löschen" }).click();
  await expect(form.getByRole("link", { name: "E-Mail öffnen" })).toBeVisible();
  expect(submitted).toEqual([]);
});

test("the header shows local hours and the map loads only on request", async ({
  page,
  baseURL,
}) => {
  const address = "Wolfartsweierer Str. 42a, 76137 Karlsruhe";
  const origin = new URL(baseURL!).origin;
  const maps: URL[] = [];
  await page.route(
    (url) => url.origin !== origin,
    (route) => route.abort(),
  );
  await page.route("https://maps.google.com/**", (route) => {
    maps.push(new URL(route.request().url()));
    return route.fulfill({
      contentType: "text/html",
      body: "<p>Testkarte</p>",
    });
  });
  await page.clock.setFixedTime(new Date("2026-12-22T11:00:00Z"));
  await page.goto("/lf-detail#start");
  const logo = page.locator('header a[href="#start"] img');
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute("src", /\/lf-logo\..*png/);
  await expect(logo).toHaveJSProperty("naturalWidth", 378);
  const hours = page.locator('header a[href="#anfahrt"]:visible');
  await expect(hours).toHaveAccessibleName(/Jetzt geöffnet · bis 17 Uhr/);
  await hours.click();
  await expect(page).toHaveURL(/#anfahrt$/);
  const visit = page.locator("#anfahrt");
  await expect(visit.getByRole("heading")).toBeInViewport();
  await expect(visit.locator("ol li time")).toHaveText([
    /^Mo/,
    /^Di/,
    /^Mi/,
    /^Do/,
    /^Fr/,
    /^Sa/,
    /^So/,
  ]);
  const today = visit.locator('li[aria-current="date"]');
  await expect(today.locator("time")).toHaveAttribute("datetime", "2026-12-22");
  await expect(today).toContainText("8–17");
  await expect(
    visit.locator('a[href="https://www.oelwechselstation.de"]'),
  ).toBeVisible();
  const directions = visit.getByRole("link", {
    name: "Route zu LF Detail in Google Maps starten",
  });
  const route = new URL((await directions.getAttribute("href"))!);
  expect(route.origin + route.pathname).toBe(
    "https://www.google.com/maps/dir/",
  );
  expect(route.searchParams.get("dir_action")).toBe("navigate");
  expect(route.searchParams.get("destination")).toBe(address);

  await expect(visit.locator("iframe")).toHaveCount(0);
  expect(maps).toHaveLength(0);
  await visit.getByRole("button", { name: "Google Maps laden" }).click();
  await expect(
    visit.frameLocator("iframe").getByText("Testkarte"),
  ).toBeVisible();
  expect(maps).toHaveLength(1);
  expect(maps[0].searchParams.get("q")).toBe(address);
});

test("the workshop gallery links each example to its own appointment package", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lf-detail#start");
  await expect(page.locator("[data-enhanced], [data-quick]")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
  if (isMobile) await nav.getByRole("button", { name: "Menü" }).click();
  await nav.getByRole("link", { name: "Werkstatt" }).click();
  await expect(page).toHaveURL(/#werkstatt$/);
  await expect(
    page.locator("#werkstatt h2").filter({ hasText: "Luca & Felix" }),
  ).toBeInViewport();

  const packages = [
    "High-End-Aufbereitung",
    "Basic Keramikversiegelung",
    "Motorraumreinigung mit Trockeneis",
    "Innenreinigung mit Heißdampf",
  ];
  const booking = page.getByRole("link", { name: "Paket anfragen" });
  const checkPackage = async (name: string) => {
    const caption = page.locator("#werkstatt figcaption");
    await expect(caption).toBeVisible();
    await expect(caption).toHaveText(
      name === packages[2] ? "Beispielbild · KI-generiert" : "Beispielbild",
    );
    await booking.click();
    await checkInquiry(page, name);
    if (isMobile) await nav.getByRole("button", { name: "Menü" }).click();
    await nav.getByRole("link", { name: "Werkstatt" }).click();
    await expect(page).toHaveURL(/#werkstatt$/);
  };
  await checkPackage(packages[0]);
  for (const name of packages.slice(1)) {
    await page.getByRole("button", { name: "Nächstes Beispiel" }).click();
    await checkPackage(name);
  }
  await page.getByRole("button", { name: "Vorheriges Beispiel" }).click();
  await checkPackage(packages[2]);
});

test.describe("mobile service search", () => {
  test.skip(({ isMobile }) => !isMobile, "Exercises the phone entry point.");
  const preview = (page: Page) =>
    page.locator("[data-quick] video[data-preview]");

  async function checkQuickAccess(page: Page) {
    await checkMobileEntry(page);
    const hero = page.locator("[data-quick]");
    await expect(
      hero.getByRole("button", { name: "Angebote & Preise" }),
    ).toBeInViewport();
    const phone = hero.getByRole("link", { name: /Anrufen/i });
    const route = hero.getByRole("link", { name: /Route starten/i });
    await expect(phone).toHaveAttribute("href", "tel:+4915156381222");
    // On small phones the contact row can sit one short swipe below the fold.
    for (const action of [phone, route]) {
      await expect(action).toBeVisible();
      expect(
        await action.evaluate(
          (el) => el.getBoundingClientRect().bottom - innerHeight,
        ),
      ).toBeLessThanOrEqual(160);
    }
    expect(
      new URL((await route.getAttribute("href"))!).searchParams.get(
        "destination",
      ),
    ).toBe("Wolfartsweierer Str. 42a, 76137 Karlsruhe");
    await expect(page.locator("[data-enhanced]")).toHaveCount(0);
    await expect(page.locator("#leistungen")).toBeVisible();
    expect(
      await page
        .locator("#leistungen")
        .evaluate((el) => el.getBoundingClientRect().top - innerHeight),
    ).toBeLessThanOrEqual(240);
    await gesture(page, true, 1);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
  }

  test("the inline film advances beyond the old stop and a swipe scrolls the page", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 880 });
    const requests = movieRequests(page);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/lf-detail");
    const clip = preview(page);
    await expect(clip).toHaveJSProperty("muted", true);
    await expect(clip).toHaveJSProperty("playsInline", true);
    await expect.poll(() => played(clip, 0, cue.hero + 5)).toBe(true);
    await expect(poster(page)).toHaveCSS("opacity", "0");
    await checkFormat(clip, mobile);
    await checkQuickAccess(page);
    expect([...requests]).toEqual([mobile.movie]);
  });

  test("a slow first frame can start the film after the former timeout", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const release = await delayFilm(page, mobile.movie);
    try {
      await page.goto("/lf-detail", { waitUntil: "domcontentloaded" });
      await expect(preview(page)).toHaveAttribute("src", mobile.movie);
      // Reproduce a network wait longer than the tour’s 2.8 second deadline.
      await page.waitForTimeout(3900);
      await checkDetailPhoto(page);
      await expect(
        page.getByRole("button", { name: "Angebote & Preise" }),
      ).toBeInViewport();
    } finally {
      release();
    }
    await expect.poll(() => played(preview(page), 0, cue.hero + 5)).toBe(true);
    await expect(poster(page)).toHaveCSS("opacity", "0");
    await page.getByRole("button", { name: "Angebote & Preise" }).click();
    await expect(preview(page)).toHaveJSProperty("paused", true);
    await page.keyboard.press("Escape");
    await expect(preview(page)).toHaveJSProperty("paused", false);
    await page.getByRole("button", { name: "Film pausieren" }).click();
    await expect(preview(page)).toHaveJSProperty("paused", true);
    await page.getByRole("button", { name: "Film fortsetzen" }).click();
    await expect(preview(page)).toHaveJSProperty("paused", false);
  });

  test("small phones can see prices, call and get directions without the tour", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/lf-detail");
    await checkDetailPhoto(page);
    await checkQuickAccess(page);
    await page.locator("#basisreinigung a").click();
    await checkInquiry(page, "Basisreinigung");
  });

  test("blocked autoplay leaves the detailing photo without a manual player", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(() => {
      const original = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (this.hasAttribute("data-preview") && !this.dataset.denied) {
          this.dataset.denied = "true";
          return Promise.reject(
            new DOMException("Tap required", "NotAllowedError"),
          );
        }
        return original.call(this);
      };
    });
    await page.goto("/lf-detail");
    await expect(preview(page)).toHaveAttribute("data-denied", "true");
    await checkDetailPhoto(page);
    await expect(page.locator("[data-quick] video")).toHaveCount(1);
    await checkQuickAccess(page);
  });

  test("a stalled or failed film never blocks offers and service links", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const { promise, resolve } = Promise.withResolvers<void>();
    await page.route("**" + mobile.movie, async (route) => {
      await promise;
      await route.abort();
    });
    const failure = page.waitForEvent("requestfailed", (r) =>
      r.url().endsWith(mobile.movie),
    );
    try {
      await page.goto("/lf-detail", { waitUntil: "domcontentloaded" });
      await expect(preview(page)).toHaveAttribute("src", mobile.movie);
      await checkDetailPhoto(page);
      await page.getByRole("button", { name: "Angebote & Preise" }).click();
      await expect(
        page
          .getByRole("dialog")
          .getByRole("link", { name: /Verkauf vorbereiten/ }),
      ).toContainText("149 €");
      await page.keyboard.press("Escape");
    } finally {
      resolve();
    }
    await failure;
    await checkDetailPhoto(page);
    await checkQuickAccess(page);
  });

  test("a service link reaches pricing directly and keeps the selected package", async ({
    page,
  }) => {
    await page.goto("/lf-detail#keramikversiegelung");
    const service = page.locator("#leistungen #keramikversiegelung");
    await expect(service).toBeInViewport();
    await expect(service).toContainText("699 €");
    await service.locator('a[href="#entwurf"]').click();
    await checkInquiry(page, "Basic Keramikversiegelung");
  });

  test("the compact inquiry keeps optional details in the draft when collapsed", async ({
    page,
  }) => {
    await page.goto("/lf-detail#entwurf");
    const form = page.locator("#entwurf");
    const toggle = form
      .locator("summary")
      .filter({ hasText: "Fahrzeug & Wünsche" });
    const car = form.getByLabel("Fahrzeug", { exact: true });
    await expect(toggle).toBeVisible();
    await expect(car).toBeHidden();
    await expect(form.getByLabel("Name", { exact: true })).toBeVisible();
    await expect(form.getByLabel("Telefon oder E-Mail")).toBeVisible();
    await toggle.click();
    await car.fill("Kombi");
    await expect(form.getByLabel("Wunschtermin")).toBeVisible();
    await expect(
      form.locator("summary").filter({ hasText: "Gewünschte Leistungen" }),
    ).toBeVisible();
    await form.getByLabel("Ihre Wünsche").fill("Lack prüfen");
    await toggle.click();
    await expect(car).toBeHidden();
    await form.getByText("Anfragetext ansehen").click();
    const draft = draftText(page);
    await expect(draft).toContainText("Kombi");
    await expect(draft).toContainText("Lack prüfen");
  });

  test("an old tour bookmark can return to the service page even without motion", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(tourURL(true));
    await expect(page.locator("[data-enhanced]")).toBeVisible();
    await page.getByRole("link", { name: "Tour beenden" }).click();
    await expect(page.locator("[data-quick] h1")).toBeInViewport();
    await checkDetailPhoto(page);
    await expect(page.locator("[data-enhanced]")).toHaveCount(0);
  });
});

test("direct links keep both directions of the tour accessible with reduced motion", async ({
  page,
  isMobile,
}) => {
  const media = movieRequests(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(tourURL(isMobile, "#trockeneis"));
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
  expect(media.size).toBe(0);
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
  const expected = isMobile ? mobile : desktop;
  const requests = movieRequests(page);
  // This case runs the entire tour in real time, including the drive-away.
  test.slow();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(tourURL(isMobile, "#start"));
  const clip = tour(page);
  await expect(clip).toHaveAttribute("src", expected.movie);
  await parked(page, cue.hero);
  await sharpStill(page);
  await checkFormat(clip, expected);

  const stops = [
    [cue.polish, "Lackpolitur"],
    [cue.ceramic, "Keramikversiegelung"],
    [cue.engine, "Trockeneisreinigung"],
    [cue.cabin, "Innenraumpflege"],
    [cue.exit, "Ihr Weg zu LF Detail."],
  ] as const;
  let previous = cue.hero;
  for (const [index, [frame, name]] of stops.entries()) {
    const departing = page.locator("article img").nth(index).locator("..");
    await gesture(page, isMobile, 1);
    await expect(page.locator("article [data-still]")).toHaveCount(0);
    await expect(departing).toHaveCSS("opacity", "0");
    await parked(page, frame);
    if (frame !== cue.exit) await sharpStill(page);
    await expect(page.getByRole("heading", { name })).toBeInViewport();
    expect(await played(clip, previous, frame), name).toBe(true);
    previous = frame;
  }

  expect([...requests]).toEqual([expected.movie]);
  await page.keyboard.press("End");
  await expect(page.getByRole("link", { name: "Alle Apps" })).toBeInViewport();
});

test("a missing still leaves the paused film visible and the next stop sharp", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/politur.*.webp*", (route) => route.abort());
  await page.goto(tourURL(isMobile, "#lackpolitur"));
  await parked(page, cue.polish);
  const photo = page.locator('article[data-current="true"] img');
  await expect(photo).toHaveJSProperty("complete", true);
  await expect(photo).toHaveJSProperty("naturalWidth", 0);
  await expect(photo.locator("..")).toHaveCSS("opacity", "0");
  await gesture(page, isMobile, 1);
  await parked(page, cue.ceramic);
  await sharpStill(page);
});

test("a late engine photo cannot cover the moving shot to the cabin", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/motor.*.webp*", async (route) => {
    await held;
    await route.continue();
  });
  const engine = page.locator('article img[src*="motor."]');
  try {
    await page.goto(tourURL(isMobile, "#trockeneis"), {
      waitUntil: "domcontentloaded",
    });
    await parked(page, cue.engine);
    await expect(engine).toHaveJSProperty("complete", false);
    await expect(engine.locator("..")).toHaveCSS("opacity", "0");
    await gesture(page, isMobile, 1);
  } finally {
    release();
  }
  await engine.evaluate((img: HTMLImageElement) => img.decode());
  await expect
    .poll(() =>
      tour(page).evaluate((v: HTMLVideoElement) =>
        v.paused ? 0 : v.currentTime,
      ),
    )
    .toBeGreaterThan((cue.engine + 8) / fps);
  expect(await page.locator("article [data-still]").count()).toBe(0);
  expect(
    await engine.evaluate(
      (img) => getComputedStyle(img.parentElement!).opacity,
    ),
  ).toBe("0");
  await parked(page, cue.cabin);
  await sharpStill(page);
});

test("wheel momentum is consumed by one transition without a photo flash", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(tourURL(isMobile, "#keramikversiegelung"));
  await parked(page, cue.ceramic);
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

  await parked(page, cue.engine);
  expect(await stop.evaluate((finish) => finish())).toBe(false);
  await expect(
    page.getByRole("heading", { name: "Trockeneisreinigung" }),
  ).toBeInViewport();
  await page.mouse.move(260, 550);
  await page.mouse.wheel(0, 60);
  await parked(page, cue.cabin);
});

test("keyboard and arrow links advance by one scene without taking space from buttons", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(tourURL(isMobile, "#lackpolitur"));
  await parked(page, cue.polish);
  await page.keyboard.press("ArrowDown");
  await parked(page, cue.ceramic);
  await page.keyboard.press("PageUp");
  await parked(page, cue.polish);
  await page
    .getByRole("link", { name: "Weiter zu Keramikversiegelung" })
    .click();
  await parked(page, cue.ceramic);
  const add = page.getByRole("button", { name: "Zur Anfrage hinzufügen" });
  await add.press("Space");
  await expect(
    page.getByRole("button", { name: "In der Anfrage" }),
  ).toBeInViewport();
  await parked(page, cue.ceramic);
  await page.getByRole("link", { name: "Zurück zu Lackpolitur" }).click();
  await parked(page, cue.polish);
});

for (const clip of [
  desktop.movie,
  desktop.reverseMovie,
  mobile.movie,
  mobile.reverseMovie,
]) {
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

test("a fresh visit plays the arrival and holds the sharp hero image", async ({
  page,
  isMobile,
}) => {
  const requests = movieRequests(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(tourURL(isMobile));
  await parked(page, cue.hero);
  await sharpStill(page);
  const arrival = await tour(page).evaluate((v: HTMLVideoElement) => [
    v.played.start(0),
    v.played.end(0),
  ]);
  expect(arrival[0]).toBeCloseTo(0, 1);
  expect(arrival[1]).toBeGreaterThan((cue.hero - 1) / fps);
  expect([...requests]).toEqual([(isMobile ? mobile : desktop).movie]);
});

test("a wheel gesture during the arrival continues through the first service", async ({
  page,
  isMobile,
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
  await page.goto(tourURL(isMobile));
  await parked(page, cue.polish);
  await expect(
    page.getByRole("heading", { name: "Lackpolitur" }),
  ).toBeVisible();
});

test("a direct link survives a lost seek before the first frame", async ({
  page,
  isMobile,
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
  await page.goto(tourURL(isMobile, "#innenraum"));
  await parked(page, cue.cabin);
});

test("a direct link skips the arrival and one reverse gesture closes the door", async ({
  page,
  isMobile,
}) => {
  const expected = isMobile ? mobile : desktop;
  const requests = movieRequests(page);
  // Some browser builds include the initial paused seek in video.played.
  // An actual arrival, even if subsequently interrupted, emits a play event.
  await page.addInitScript(() => {
    document.addEventListener(
      "play",
      (event) => {
        if (event.target instanceof HTMLVideoElement)
          event.target.dataset.playStarted = "true";
      },
      true,
    );
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(tourURL(isMobile, "#innenraum"));
  await parked(page, cue.cabin);
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeInViewport();
  const clip = tour(page);
  await expect(clip).not.toHaveAttribute("data-play-started");
  const reverse = page.locator('div[aria-hidden="true"] > span > video');
  await expect(reverse).not.toHaveAttribute("src");
  await sharpStill(page);
  expect([...requests]).toEqual([expected.movie]);
  await gesture(page, isMobile, -1);
  await expect(reverse).toHaveAttribute("src", expected.reverseMovie);
  await expect(page.locator("article [data-still]")).toHaveCount(0);
  await parked(page, cue.engine);
  await sharpStill(page);
  expect([...requests]).toEqual([expected.movie, expected.reverseMovie]);
  await checkFormat(reverse, expected);
  expect(
    await played(reverse, cue.exit - cue.cabin, cue.exit - cue.engine),
  ).toBe(true);

  // A paused decoder can report the right time but still show the cabin.
  // Compare small samples from the decoded video and its matching photo.
  await expect
    .poll(() =>
      clip.evaluate(async (video: HTMLVideoElement) => {
        const photo = document.querySelector<HTMLImageElement>(
          'article[data-current="true"] img',
        )!;
        await photo.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 36;
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        const sample = (source: CanvasImageSource) => {
          ctx.drawImage(source, 0, 0, 64, 36);
          return ctx.getImageData(0, 0, 64, 36).data;
        };
        const frame = sample(video);
        const still = sample(photo);
        return (
          frame.reduce((sum, value, i) => sum + Math.abs(value - still[i]), 0) /
          frame.length
        );
      }),
    )
    .toBeLessThan(9);
});

test("a failed reverse film falls back to the original timeline", async ({
  page,
  isMobile,
}) => {
  const { reverseMovie } = isMobile ? mobile : desktop;
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**" + reverseMovie, (route) => route.abort());
  await page.goto(tourURL(isMobile, "#innenraum"));
  await parked(page, cue.cabin);
  const failed = page.waitForEvent("requestfailed", (r) =>
    r.url().endsWith(reverseMovie),
  );
  await gesture(page, isMobile, -1);
  await failed;
  await parked(page, cue.engine);
  await gesture(page, isMobile, 1);
  await parked(page, cue.cabin);
});

test("one gesture back from a direct process link returns to the cabin", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(tourURL(isMobile, "#ablauf"));
  await expect(page.locator("#ablauf h2")).toBeInViewport();
  await expect
    .poll(() => tour(page).evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThanOrEqual(2);
  await gesture(page, isMobile, -1);
  await parked(page, cue.cabin);
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeVisible();
  await gesture(page, isMobile, -1);
  await parked(page, cue.engine);
  await expect(
    page.getByRole("heading", { name: "Trockeneisreinigung" }),
  ).toBeVisible();
});

test("scrolling up from below the process restores the cabin on re-entry", async ({
  page,
  isMobile,
}) => {
  const { reverseMovie } = isMobile ? mobile : desktop;
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(tourURL(isMobile, "#ablauf"));
  await parked(page, cue.exit);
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
  await parked(page, cue.cabin);
  await expect(
    page.getByRole("heading", { name: "Innenraumpflege" }),
  ).toBeInViewport();
  const reverse = page.locator('div[aria-hidden="true"] > span > video');
  await expect(reverse).toHaveAttribute("src", reverseMovie);
});

// Video seeking can issue further range requests once the fallback is gone.
// Release them all together, including any that arrive later.
async function delayFilm(page: Page, movie: string) {
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route("**" + movie, async (route) => {
    await promise;
    await route.continue();
  });
  return resolve;
}

for (const [visit, from, to] of [
  ["start", cue.hero, cue.polish],
  ["photo navigation", cue.polish, cue.ceramic],
  ["deep link", cue.cabin, cue.engine],
] as const) {
  test(`a delayed film resumes only on the next gesture after ${visit}`, async ({
    page,
    isMobile,
  }) => {
    const { movie } = isMobile ? mobile : desktop;
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const release = await delayFilm(page, movie);

    const backwards = to < from;
    const clip = tour(page);
    try {
      await page.goto(tourURL(isMobile, backwards ? "#innenraum" : ""), {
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
        (backwards ? cue.exit - middle : middle) / fps,
      ),
    ).toBe(true);
  });
}

test("a late film restores a missing cockpit photo without starting playback", async ({
  page,
  isMobile,
}) => {
  const { movie } = isMobile ? mobile : desktop;
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/interieur.*.webp*", (route) => route.abort());
  const release = await delayFilm(page, movie);
  try {
    await page.goto(tourURL(isMobile, "#innenraum"), {
      waitUntil: "domcontentloaded",
    });
    await expect(tour(page)).toHaveAttribute("src", movie);
    await expect(
      page.locator("[data-enhanced]:not([data-film])"),
    ).toBeVisible();
  } finally {
    release();
  }
  await parked(page, cue.cabin);
  const photo = page.locator('article[data-current="true"] img');
  await expect(photo).toHaveJSProperty("naturalWidth", 0);
  await expect(photo.locator("..")).toHaveCSS("opacity", "0");
});

test("blocked autoplay leaves the hero visible and scrolling available", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () =>
      Promise.reject(new DOMException("Gesture required", "NotAllowedError"));
  });
  await page.goto(tourURL(isMobile));
  await parked(page, cue.hero);
  await page.getByRole("link", { name: "Leistungen entdecken" }).click();
  await parked(page, cue.polish);
  await expect(
    page.getByRole("heading", { name: "Lackpolitur" }),
  ).toBeInViewport();
});

test("rotation keeps the original movie size and the standalone player stays desktop-only", async ({
  page,
  isMobile,
}) => {
  const requests = movieRequests(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail?tour=1#start");
  await expect(tour(page)).not.toHaveAttribute("src");
  await page.setViewportSize({ width: 390, height: 844 });
  await parked(page, cue.hero);
  await checkFormat(tour(page), mobile);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(tour(page)).not.toHaveAttribute("src");
  const open = page.getByRole("button", { name: "3D-Film ansehen" });
  if (isMobile) {
    await expect(open).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await parked(page, cue.hero);
    await expect(open).toHaveCount(0);
  } else {
    await open.click();
    const player = page.getByRole("dialog").locator("video");
    await expect(player).toHaveAttribute("src", mobile.movie);
    await expect
      .poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBeGreaterThan(0);
  }
  expect([...requests]).toEqual([mobile.movie]);
});

test("data saving loads only a photo unless the desktop film is requested", async ({
  page,
  isMobile,
}) => {
  const requests = movieRequests(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", {
      value: { saveData: true },
    });
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lf-detail");
  await expect(
    page.locator(isMobile ? "[data-quick]" : "[data-enhanced]"),
  ).toBeVisible();
  if (isMobile) {
    await checkDetailPhoto(page);
    await expect(page.locator("video[data-preview]")).not.toHaveAttribute(
      "src",
    );
    expect(requests.size).toBe(0);
    return;
  }
  expect(requests.size).toBe(0);
  await page.getByRole("button", { name: "3D-Film ansehen" }).click();
  await expect.poll(() => [...requests]).toEqual([desktop.movie]);
});

test("reduced motion keeps the mobile detail photo and desktop keyboard playback", async ({
  page,
  isMobile,
}) => {
  const requests = movieRequests(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/lf-detail");
  await expect(
    page.locator(isMobile ? "[data-quick]" : "[data-enhanced]"),
  ).toBeVisible();
  if (isMobile) {
    await checkDetailPhoto(page);
    await expect(page.locator("video[data-preview]")).not.toHaveAttribute(
      "src",
    );
    expect(requests.size).toBe(0);
    return;
  }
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

test("a missing film leaves photos and selection usable", async ({
  page,
  isMobile,
}) => {
  await page.route("**/lf-detail/*.mp4", (route) => route.abort());
  await page.goto(tourURL(isMobile, "#innenraum"));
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
  if (isMobile) {
    await expect(page.getByRole("button", { name: /3D-Film/ })).toHaveCount(0);
    await page.getByRole("link", { name: "Tour beenden" }).click();
    await checkDetailPhoto(page);
    await expect(page.getByRole("link", { name: "Anfrage (1)" })).toBeVisible();
    return;
  }
  await page.getByRole("button", { name: "3D-Film ansehen" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Der Film konnte nicht geladen werden",
  );
  await page.getByRole("button", { name: "Film schließen" }).click();
});
