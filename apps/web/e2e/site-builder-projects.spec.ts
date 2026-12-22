import { randomUUID } from "node:crypto";
import { expect, test, type Page, type Locator } from "@playwright/test";

// These cases create persistent rows. Only the disposable PostgreSQL harness opts in.
test.beforeEach(({ baseURL }) => {
  test.skip(
    process.env.LEAN_TEST_PROJECTS !== "1" ||
      !baseURL ||
      !["localhost", "127.0.0.1", "[::1]"].includes(new URL(baseURL).hostname),
    "Needs the local SQL integration harness",
  );
  test.setTimeout(60_000);
});

const builder = "/lean-or-leave/site-builder";
const button = (root: Page | Locator, name: string) =>
  root.getByRole("button", { name, exact: true });
async function open(page: Page) {
  await button(page, "Werke und Varianten").click();
  const dialog = page.getByRole("dialog", { name: "Werke und Varianten" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function create(
  page: Page,
  kind: "Werk" | "Entwurf" | "Variante" = "Werk",
) {
  const title = kind + " " + randomUUID();
  const dialog = await open(page);
  await button(dialog, kind + " anlegen").click();
  await dialog.getByLabel("Name für " + kind).fill(title);
  if (kind === "Werk")
    await dialog.getByLabel("Ausgangspunkt").selectOption("example");
  await button(dialog, kind + " speichern").click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/[?&]projekt=[0-9a-f-]{36}/);
  return { url: page.url(), title };
}

async function mixer(page: Page, value?: string) {
  await button(page, "Werksaufnahme").click();
  await button(page, "Stammdaten M3 bearbeiten").click();
  const dialog = page.getByRole("dialog", { name: "M3 · Mischer" });
  const field = dialog.getByLabel("Kapazität", { exact: true });
  if (!value) {
    const current = await field.inputValue();
    await button(dialog, "Abbrechen").click();
    return current;
  }
  await field.fill(value);
  await dialog.getByLabel("Herkunft Kapazität").selectOption("measured");
  await dialog.getByLabel("Quelle Kapazität").fill("Private Quelle 01");
  const saved = page.waitForResponse(
    (r) =>
      r.request().method() === "PUT" &&
      r.url().includes("/api/lean-or-leave/projects/"),
  );
  await button(dialog, "Übernehmen").click();
  return String((await saved).status());
}

test("SQL autosave survives reload, named versions compare and restore with a backup", async ({
  page,
}) => {
  await page.goto(builder);
  const work = await create(page);
  const initial = await mixer(page);
  let dialog = await open(page);
  await button(dialog, "Versionen").click();
  await dialog.getByLabel("Versionsname").fill("Ausgangslage");
  await button(dialog, "Version sichern").click();
  await expect(dialog.getByText("Ausgangslage")).toBeVisible();
  await button(dialog, "Schließen").click();
  expect(await mixer(page, "610")).toBe("200");
  await page.reload();
  await expect(page).toHaveURL(work.url);
  expect(await mixer(page)).toBe("610");
  dialog = await open(page);
  await button(dialog, "Versionen").click();
  await dialog.getByText("Ausgangslage").click();
  await expect(dialog.getByText(/Werkskarte · M3 geändert/)).toBeVisible();
  await button(dialog, "Version wiederherstellen").click();
  await expect(dialog).toBeHidden();
  await page.reload();
  expect(await mixer(page)).toBe(initial);
  dialog = await open(page);
  await button(dialog, "Versionen").click();
  await expect(dialog.getByText(/Vor Rückkehr zu R/)).toBeVisible();
});

test("variants are independent and a concurrent edit can be rescued as a draft", async ({
  page,
  context,
}) => {
  await page.goto(builder);
  const work = await create(page);
  const initial = await mixer(page);
  const variant = await create(page, "Variante");
  expect(variant.url).not.toBe(work.url);
  const other = await context.newPage();
  await other.goto(variant.url);
  expect(await mixer(other)).toBe(initial);
  expect(await mixer(page, "640")).toBe("200");
  expect(await mixer(other, "645")).toBe("409");
  const dialog = await open(other);
  await expect(dialog.getByText(/Ein anderer Tab/)).toBeVisible();
  await button(dialog, "Kopie sichern").click();
  const draft = "Entwurf " + randomUUID();
  await dialog.getByLabel("Name für Entwurf").fill(draft);
  await button(dialog, "Entwurf speichern").click();
  await expect(dialog).toBeHidden();
  expect(other.url()).not.toBe(variant.url);
  await other.reload();
  expect(await mixer(other)).toBe("645");
  await page.reload();
  expect(await mixer(page)).toBe("640");
  const library = await open(page);
  await expect(library.getByText(draft)).toBeVisible();
  await library.getByText(work.title).click();
  await expect(page).toHaveURL(work.url);
  expect(await mixer(page)).toBe(initial);
});

test("demo preview requires opt-in, shares only aggregates and coarse layout, then revokes visitor access", async ({
  page,
  browser,
}) => {
  await page.goto(builder);
  const work = await create(page);
  expect(await mixer(page, "1015")).toBe("200");
  const dialog = await open(page);
  await button(dialog, "Teilen").click();
  const preview = dialog.getByRole("article", { name: "Demoansicht" });
  await expect(preview).toBeVisible();
  await expect(preview.getByRole("img")).toHaveCount(0);
  await expect(preview.getByText(/Gutfläche pro Woche/)).toHaveCount(0);
  await dialog.getByLabel("Grobe Werkskarte").check();
  await dialog.getByLabel("Simulationsergebnisse").check();
  await expect(preview.getByRole("img")).toBeVisible();
  await expect(preview.getByText(/Gutfläche pro Woche/)).toBeVisible();
  await button(dialog, "Demo-Link erstellen").click();
  const link = await dialog
    .getByLabel("Demo-Link", { exact: true })
    .inputValue();
  const url = new URL(link);
  expect(url.origin).toBe(new URL(page.url()).origin);
  expect(url.pathname).toBe("/lean-or-leave/demo");
  expect(url.hash.length).toBe(44);
  const guest = await browser.newContext({ httpCredentials: undefined });
  try {
    const viewer = await guest.newPage();
    const response = viewer.waitForResponse((r) =>
      r.url().endsWith("/api/lean-or-leave/demo"),
    );
    await viewer.goto(link);
    const result = await response;
    expect(result.status()).toBe(200);
    expect(result.headers()["cache-control"]).toContain("no-store");
    const payload = await result.text();
    expect(payload).not.toContain(work.title);
    expect(payload).not.toMatch(
      /Private Quelle|Comet|Basisharz|"name"|"people":\[|provenance|recipes/,
    );
    const live = viewer.getByRole("article", { name: "Demoansicht" });
    await expect(live.getByRole("img")).toBeVisible();
    await expect(live.getByText(/Gutfläche pro Woche/)).toBeVisible();
    await dialog.getByLabel("Grobe Werkskarte").uncheck();
    await expect(dialog.getByLabel("Demo-Link", { exact: true })).toHaveCount(
      0,
    );
    await expect(dialog.getByText(/Ein älterer Link ist aktiv/)).toBeVisible();
    await viewer.reload();
    await expect(live.getByRole("img")).toBeVisible();
    await button(dialog, "Link widerrufen").click();
    await expect(button(dialog, "Demo-Link erstellen")).toBeVisible();
    await viewer.reload();
    await expect(
      viewer.getByText(/Diese Demo ist nicht verfügbar/),
    ).toBeVisible();
    await expect(live).toHaveCount(0);
  } finally {
    await guest.close();
  }
});
