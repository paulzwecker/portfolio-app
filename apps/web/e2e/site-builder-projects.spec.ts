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
  await button(page, "Plants and variants").click();
  const dialog = page.getByRole("dialog", { name: "Plants and variants" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function create(
  page: Page,
  kind: "Plant" | "Draft" | "Variant" = "Plant",
) {
  const title = kind + " " + randomUUID();
  const dialog = await open(page);
  await button(dialog, kind + " · Create").click();
  await dialog.getByLabel("Name for " + kind).fill(title);
  if (kind === "Plant")
    await dialog.getByLabel("Starting point").selectOption("example");
  await button(dialog, kind + " · Save").click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/[?&]projekt=[0-9a-f-]{36}/);
  return { url: page.url(), title };
}

async function mixer(page: Page, value?: string) {
  if (
    !(await page
      .getByRole("region", { name: "Plant data", exact: true })
      .isVisible())
  )
    await button(page, "Plant data").click();
  await button(page, "Master data M3 · Edit").click();
  const dialog = page.getByRole("dialog", { name: "M3 · Mixer" });
  const field = dialog.getByLabel("Capacity", { exact: true });
  if (!value) {
    const current = await field.inputValue();
    await button(dialog, "Cancel").click();
    return current;
  }
  await field.fill(value);
  await dialog.getByLabel("Origin Capacity").selectOption("measured");
  await dialog.getByLabel("Source Capacity").fill("Private Source 01");
  // M3 already has a 1,000 kg recipe. Use valid capacities to exercise persistence.
  const saved = page.waitForResponse(
    (r) =>
      r.request().method() === "PUT" &&
      r.url().includes("/api/lean-or-leave/projects/"),
  );
  await button(dialog, "Apply").click();
  return String((await saved).status());
}

test("SQL autosave survives reload, named versions compare and restore with a backup", async ({
  page,
}) => {
  await page.goto(builder);
  const work = await create(page);
  const initial = await mixer(page);
  let dialog = await open(page);
  await button(dialog, "Versions").click();
  await dialog.getByLabel("Version name").fill("Initial version");
  await button(dialog, "Save version").click();
  await expect(dialog.getByText("Initial version")).toBeVisible();
  await button(dialog, "Close").click();
  expect(await mixer(page, "1060")).toBe("200");
  await page.reload();
  await expect(page).toHaveURL(work.url);
  expect(await mixer(page)).toBe("1060");
  dialog = await open(page);
  await button(dialog, "Versions").click();
  await dialog.getByText("Initial version").click();
  await expect(dialog.getByText(/Plant map · M3 changed/)).toBeVisible();
  await button(dialog, "Restore version").click();
  await expect(dialog).toBeHidden();
  await page.reload();
  expect(await mixer(page)).toBe(initial);
  dialog = await open(page);
  await button(dialog, "Versions").click();
  await expect(dialog.getByText(/Before restoring R/)).toBeVisible();
});

test("variants are independent and a concurrent edit can be rescued as a draft", async ({
  page,
  context,
}) => {
  await page.goto(builder);
  const work = await create(page);
  const initial = await mixer(page);
  const variant = await create(page, "Variant");
  expect(variant.url).not.toBe(work.url);
  const other = await context.newPage();
  await other.goto(variant.url);
  expect(await mixer(other)).toBe(initial);
  expect(await mixer(page, "1040")).toBe("200");
  expect(await mixer(other, "1045")).toBe("409");
  const dialog = await open(other);
  await expect(dialog.getByText(/Another tab/)).toBeVisible();
  await button(dialog, "Save a copy").click();
  const draft = "Draft " + randomUUID();
  await dialog.getByLabel("Name for Draft").fill(draft);
  await button(dialog, "Draft · Save").click();
  await expect(dialog).toBeHidden();
  expect(other.url()).not.toBe(variant.url);
  await other.reload();
  expect(await mixer(other)).toBe("1045");
  await page.reload();
  expect(await mixer(page)).toBe("1040");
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
  await button(dialog, "Share").click();
  const preview = dialog.getByRole("article", { name: "Demo view" });
  await expect(preview).toBeVisible();
  await expect(preview.getByRole("img")).toHaveCount(0);
  await expect(preview.getByText(/Released area per week/)).toHaveCount(0);
  await dialog
    .getByRole("checkbox", { name: "Simplified plant map", exact: true })
    .check();
  await dialog.getByLabel("Simulation results").check();
  await expect(preview.getByRole("img")).toBeVisible();
  await expect(preview.getByText(/Released area per week/)).toBeVisible();
  await button(dialog, "Create demo link").click();
  const link = await dialog
    .getByLabel("Demo link", { exact: true })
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
      /Private Source|Comet|Base resin|"name"|"people":\[|provenance|recipes/,
    );
    const live = viewer.getByRole("article", { name: "Demo view" });
    await expect(live.getByRole("img")).toBeVisible();
    await expect(live.getByText(/Released area per week/)).toBeVisible();
    await dialog
      .getByRole("checkbox", { name: "Simplified plant map", exact: true })
      .uncheck();
    await expect(dialog.getByLabel("Demo link", { exact: true })).toHaveCount(
      0,
    );
    await expect(dialog.getByText(/An earlier link is active/)).toBeVisible();
    await viewer.reload();
    await expect(live.getByRole("img")).toBeVisible();
    await button(dialog, "Revoke link").click();
    await expect(button(dialog, "Create demo link")).toBeVisible();
    await viewer.reload();
    await expect(viewer.getByText(/This study is unavailable/)).toBeVisible();
    await expect(live).toHaveCount(0);
  } finally {
    await guest.close();
  }
});
