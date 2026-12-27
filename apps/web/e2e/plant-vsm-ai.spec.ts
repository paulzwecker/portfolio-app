import { test, expect, type Page } from "@playwright/test";
import { vsmExample } from "../src/app/lean-or-leave/site-builder/vsm-draft";

const endpoint = "**/api/lean-or-leave/vsm/draft";
const mapImage = {
  name: "sensitive-filename.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
};
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function open(page: Page, guest = false) {
  await page.goto(
    guest
      ? "/lean-lab/factory-twin/plant#processes"
      : "/lean-or-leave/site-builder#processes",
  );
  await button(page, "Review VSM").click();
  return page.getByRole("dialog", { name: "Review value stream map" });
}

test("review a map with plant context, answer a question and test the approved group before linking", async ({
  page,
}) => {
  const ready = JSON.parse(vsmExample);
  ready.steps[1].source = "Operator answer · 17 minutes";
  ready.steps[1].minutes = 17;
  ready.steps[2].passPercent = 100;
  const incomplete = JSON.parse(vsmExample);
  incomplete.steps[1].minutes = null;
  incomplete.questions = ["How long does registration take?"];
  const requests: {
    notes: string;
    image: string;
    context: Record<string, string | string[]>;
    previous?: string;
  }[] = [];
  await page.route(endpoint, (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      json: { draft: requests.length === 1 ? incomplete : ready },
    });
  });
  const modal = await open(page);
  const submit = button(page, "Generate draft");
  await expect(submit).toBeDisabled();
  await expect(modal).toContainText("OpenAI");
  await modal
    .getByLabel("Process notes")
    .fill("Wareneingang bis Laborfreigabe. Quarantäne bei Fehler.");
  await modal.getByLabel("Map image").setInputFiles(mapImage);
  await expect(
    modal.getByRole("img", { name: "Map selected for review" }),
  ).toBeVisible();
  const optIn = modal.getByLabel("Include plant names");
  await expect(optIn).not.toBeChecked();
  await optIn.check();
  await modal.getByLabel("Context product").selectOption("h1-a-c");
  await modal.getByText("Inspect names to send").click();
  await expect(modal.locator("dl")).toContainText("Comet");
  await expect(modal.locator("dl")).toContainText("M2");
  expect(requests).toHaveLength(0);
  await submit.click();
  await expect(modal.getByRole("alert")).toContainText(
    "How long does registration take?",
  );
  expect(requests).toHaveLength(1);
  const first = requests[0];
  expect(first.previous).toBeUndefined();
  expect(first.image).toMatch(/^data:image\/jpeg;base64,/);
  expect(first.context.product).toMatch(/Comet/);
  expect(Object.keys(first.context).sort()).toEqual([
    "equipment",
    "labs",
    "locations",
    "materials",
    "processes",
    "product",
  ]);
  expect(JSON.stringify(first)).not.toContain("sensitive-filename");
  await expect(button(page, "Add group")).toBeDisabled();
  await modal.getByText(/^Connections ·/).click();
  await expect(modal.getByText(/Example · sample handed to lab/)).toBeVisible();
  await modal
    .getByLabel("Answers and corrections")
    .fill("17 Minuten für die Anmeldung.");
  await button(page, "Revise draft").click();
  await expect(modal).toContainText("17 min");
  await expect(modal.getByText("Changes since previous draft")).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[1].image).toBe(first.image);
  expect(requests[1].context).toEqual(first.context);
  expect(requests[1].notes).toContain(first.notes);
  expect(requests[1].notes).toContain("17 Minuten");
  expect(JSON.parse(requests[1].previous!)).toEqual(incomplete);
  expect(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(
    true,
  );
  await expect(
    modal.getByRole("combobox", { name: "Target product" }),
  ).toHaveValue("h1-a-c");
  const variant = modal.getByLabel("Target process");
  if (await variant.isVisible()) await variant.selectOption({ index: 1 });
  await expect(button(page, "Add group")).toBeDisabled();
  await modal.getByLabel(/I checked the map/).check();
  await button(page, "Add group").click();
  await expect(modal).not.toBeVisible();
  await button(page, "Test group").click();
  await expect(
    page.getByRole("dialog", { name: "Test group", exact: true }),
  ).toContainText("Complete · 47 min");
  await button(page, "Close group test").click();
  await button(page, "Undo").click();
  await expect(button(page, "Register delivery")).toHaveCount(0);
  expect(requests).toHaveLength(2);
});

test("cancel and retry without sharing catalogue names or losing a reviewed proposal", async ({
  page,
}) => {
  let calls = 0;
  let resume: () => void = () => {};
  const delayed = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const draft = JSON.parse(vsmExample);
  await page.route(endpoint, async (route) => {
    calls++;
    const payload = route.request().postDataJSON();
    expect(payload.context).toEqual({
      materials: [],
      locations: [],
      labs: [],
      equipment: [],
      processes: [],
    });
    if (calls === 1) {
      await delayed;
      await route.fulfill({
        json: { draft: { ...draft, title: "Stale review" } },
      });
    } else if (calls === 2) await route.fulfill({ json: { draft } });
    else await route.fulfill({ status: 503, body: "private provider detail" });
  });
  const modal = await open(page);
  const notes = modal.getByLabel("Process notes");
  await notes.fill("Receive and check the lot.");
  await button(page, "Generate draft").click();
  await expect.poll(() => calls).toBe(1);
  await button(page, "Cancel request").click();
  resume();
  await expect(notes).toHaveValue("Receive and check the lot.");
  await button(page, "Generate draft").click();
  await expect(modal).toContainText("Incoming quality check");
  const correction = modal.getByLabel("Answers and corrections");
  await correction.fill("Please change the lab time to 20 min.");
  await button(page, "Revise draft").click();
  await expect(modal.getByRole("alert")).toContainText("unavailable");
  await expect(modal).not.toContainText("private provider detail");
  await expect(modal).not.toContainText("Stale review");
  await expect(modal).toContainText("Incoming quality check");
  await expect(correction).toHaveValue("Please change the lab time to 20 min.");
  await expect(button(page, "Add group")).toBeDisabled();
  expect(calls).toBe(3);
});

test("public map review remains local", async ({ page }) => {
  const requests: string[] = [];
  await page.route(endpoint, (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  const modal = await open(page, true);
  await expect(button(page, "Draft with AI")).toHaveCount(0);
  await expect(modal.getByLabel("VSM draft (JSON)")).toBeVisible();
  await button(page, "Load example").click();
  await expect(modal).toContainText("Incoming quality check");
  expect(requests).toEqual([]);
});

test("returning to a draft cannot send revoked inputs or overwrite local edits", async ({
  page,
}) => {
  const requests: {
    notes: string;
    image?: string;
    previous?: string;
    context: { locations: string[] };
  }[] = [];
  await page.route(endpoint, (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { draft: JSON.parse(vsmExample) } });
  });
  const modal = await open(page);
  const manual = modal.getByLabel("VSM draft (JSON)");
  const click = (label: string) => button(page, label).click();
  const value = "Unfinished local draft";
  await click("Paste JSON");
  await manual.fill(value);
  await click("Draft with AI");
  await expect(button(page, "Load example")).toHaveCount(0);
  const notes = modal.getByLabel("Process notes");
  const include = modal.getByLabel("Include plant names");
  await notes.fill("Old notes");
  await include.check();
  await modal.getByLabel("Map image").setInputFiles(mapImage);
  await expect(
    modal.getByRole("img", { name: "Map selected for review" }),
  ).toBeVisible();
  await click("Generate draft");
  await click("Edit source");
  const back = button(page, "Return to draft");
  await expect(back).toBeVisible();
  await include.uncheck();
  await expect(back).toHaveCount(0);
  await include.check();
  await expect(back).toBeVisible();
  await notes.fill("New notes");
  await expect(back).toHaveCount(0);
  await notes.fill("Old notes");
  await click("Remove image");
  await expect(back).toHaveCount(0);
  await include.uncheck();
  await notes.fill("New notes");
  await click("Generate draft");
  await click("Edit draft");
  await click("Keep pasted JSON");
  await click("Edit source");
  await click("Paste JSON");
  await expect(manual).toHaveValue(value);
  await click("Draft with AI");
  await back.click();
  await click("Edit draft");
  await click("Replace pasted JSON");
  await expect(manual).toHaveValue(vsmExample);
  expect(requests).toHaveLength(2);
  expect(requests[0].context.locations.length).toBeGreaterThan(0);
  expect(requests[0].image).toBeTruthy();
  expect(requests[1].notes).toBe("New notes");
  expect(requests[1].context.locations).toEqual([]);
  expect(requests[1].image).toBeUndefined();
  expect(requests[1].previous).toBeUndefined();
});
