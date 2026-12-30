import { test, expect, type Page } from "@playwright/test";
import { deepStrictEqual } from "node:assert";
import { projectStore, plantFixture } from "./plant-projects";
import { checkIntake } from "../src/app/lean-or-leave/site-builder/intake-summary";
import type { Project } from "../src/app/lean-or-leave/site-builder/project-model";
import {
  sampleSketch,
  sketchExample,
} from "../src/app/lean-or-leave/site-builder/assistant-sketch-example";

const home = "/lean-lab/factory-twin/plants";
const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
async function sketch(page: Page) {
  const url = await page.evaluate((objects) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1000;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "white";
    c.fillRect(0, 0, 1600, 1000);
    c.fillStyle = "#1d2731";
    c.font = "24px sans-serif";
    c.fillText(
      "Plant 160 × 100 m     |     Origin upper left      |      X →     Y ↓      |      Mixing hall north wall 60 m",
      45,
      56,
    );
    for (const [i, a] of objects.entries()) {
      c.lineWidth = 3;
      c.strokeStyle = "#245570";
      c.strokeRect(a.x * 10, a.y * 10, a.width * 10, a.height * 10);
      c.font = "16px sans-serif";
      c.fillText(a.name, a.x * 10 + 8, a.y * 10 + 27);
      c.font = "22px sans-serif";
      c.fillText(
        a.name +
          "    (" +
          a.kind +
          ")    x=" +
          a.x +
          " m   y=" +
          a.y +
          " m      " +
          a.width +
          " × " +
          a.height +
          " m",
        55,
        600 + i * 53,
      );
    }
    return canvas.toDataURL();
  }, sampleSketch);
  return {
    name: "plant.png",
    mimeType: "image/png",
    buffer: Buffer.from(url.split(",")[1], "base64"),
  };
}

async function create(page: Page, name: string) {
  await page.goto(home);
  await expect(page.getByRole("heading", { name: "My plants" })).toBeVisible();
  expect(
    await page
      .locator(".ph-shell main")
      .evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBeTruthy();
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await page.getByLabel("Plant name").fill(name);
  await click(page, "Create plant");
  await page.waitForURL(/\?project=/);
  await expect(
    page.getByRole("button", { name: "Blocks", exact: true }),
  ).toBeVisible();
  expect(
    await page
      .locator(".ph-editor-bar")
      .evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBeTruthy();
  return new URL(page.url()).searchParams.get("project")!;
}

async function field(page: Page, name: string, value: string) {
  const input = page.getByLabel(name, { exact: true });
  await input.fill(value);
  await input.press("Enter");
}
async function manual(page: Page) {
  await click(page, "Collapse assistant");
  await click(page, "Local floor plan");
  await page.getByLabel("Choose floor plan").setInputFiles(await sketch(page));
  await click(page, "Scale by distance");
  const scale = page.getByLabel("Select two points on the floor plan");
  const size = await scale.evaluate((el) =>
    el.getBoundingClientRect().toJSON(),
  );
  const width = Math.min(size.width, size.height * 1.6);
  for (const x of [0.0625, 0.4375]) {
    await scale.click({
      position: {
        x: (size.width - width) / 2 + width * x,
        y: (size.height - width / 1.6) / 2 + width * 0.0625,
      },
    });
  }
  await page.getByLabel("Known distance (m)").fill("60");
  await click(page, "Apply scale");
  const imageWidth = page.getByLabel("Image width (m)");
  expect(Math.abs(Number(await imageWidth.inputValue()) - 160)).toBeLessThan(3);
  await click(page, "Fit to site");
  await click(page, "Save locally");
  await expect(page.locator(".sb-drawing image")).toHaveCount(1);
  const parts = {
    hall: "Building",
    room: "Room",
    freezer: "Room",
    mixer: "Mixer",
    inbound: "Buffer",
    outbound: "Buffer",
  };
  const expand = (name: string) =>
    page
      .locator(".sbi-group")
      .locator("summary")
      .filter({ hasText: name })
      .click();
  for (const a of sampleSketch) {
    const blocks = page.getByRole("complementary", { name: "Map objects" });
    if (!(await blocks.isVisible())) await click(page, "Open Blocks");
    await blocks
      .getByRole("button", { name: parts[a.kind], exact: true })
      .click();
    await click(page, "Place at centre");
    if (a.kind !== "mixer") await field(page, "Label", a.name);
    const handoff = a.kind === "inbound" || a.kind === "outbound";
    if (a.kind === "room" || a.kind === "freezer" || handoff)
      await expand("Floor plan");
    await field(page, "Width", String(a.width));
    await field(page, "Depth", String(a.height));
    if (a.kind === "freezer") {
      await expand("Storage conditions");
      await page
        .getByRole("combobox", { name: "Room use", exact: true })
        .selectOption("freezer");
      await field(page, "Capacity", "18");
    }
    if (handoff) {
      await expand("Usage");
      await page
        .getByRole("combobox", { name: "Usage", exact: true })
        .selectOption(a.kind);
      await page
        .getByLabel("Assigned equipment", { exact: true })
        .selectOption({ label: "M1 · Mixer" });
    }
    await click(page, "Close properties");

    // Enter the surveyed coordinates in master data so the reference
    // drawing can be reproduced exactly at every screen size.
    await click(page, "Plant data");
    await click(page, "Master data " + a.name + " · Edit");
    const dialog = page.getByRole("dialog");
    await dialog
      .getByLabel("X (m)", { exact: true })
      .fill(String(a.kind === "freezer" ? 86 : a.x));
    await dialog.getByLabel("Y (m)", { exact: true }).fill(String(a.y));
    await click(page, "Apply");
    await expect(dialog).toHaveCount(0);
    await click(page, "Open Plant map");
  }
}

async function assisted(page: Page) {
  await expect(page.getByLabel("Message assistant")).toBeVisible();
  await page.getByLabel("Assistant image").setInputFiles(await sketch(page));
  await click(page, "Use as floor plan");
  await expect(
    page.getByRole("button", { name: "Send message" }),
  ).toBeDisabled();
  await page.getByLabel("Reference in sketch").fill("Mixing hall north wall");
  await page.getByLabel("Reference length (m)").fill("60");
  await page.getByLabel("Include plant context").check();
  await page
    .getByLabel("Message assistant")
    .fill(
      "Create all six objects as drawn. Link delivery and pickup to M1. Use the printed measurements and leave other settings at their defaults.",
    );
  await click(page, "Send message");
  await expect(
    page.getByRole("group", { name: "Review suggestions" }),
  ).toContainText("of 6");
  await click(page, "Next change");
  await click(page, "Next change");
  await expect(page.getByLabel("Proposed name")).toHaveValue("Freezer");
  await page.getByLabel("Proposed X (m)").fill("86");
  await expect(
    page.getByRole("img", { name: "Proposed footprint · Freezer" }),
  ).toBeInViewport({ ratio: 0.65 });
  await click(page, "Changes");
  await click(page, "Accept all");
}

function layout(project: Project) {
  const { site } = project.document;
  expect(!!project.document.study).toBe(false);
  expect(JSON.stringify(project)).not.toContain("data:image");
  const mixer = site.assets.find((x) => x.kind === "mixer")!;
  expect(site.assets.length).toBe(6);
  const findings = checkIntake(site)
    .findings.map((f) => [f.label, f.message, f.tab])
    .sort();
  const objects = sampleSketch.map((a) => {
    const row = site.assets.find((x) => x.name === a.name)!;
    const handoff = a.kind === "inbound" || a.kind === "outbound";
    expect({
      kind: row.kind,
      name: row.name,
      x: row.x,
      y: row.y,
      width: row.width,
      height: row.height,
    }).toEqual({
      ...a,
      kind: handoff ? "buffer" : a.kind,
      x: a.kind === "freezer" ? 86 : a.x,
    });
    if (handoff) {
      expect(row.storage?.mode).toBe(a.kind);
      expect(row.place?.machineId).toBe(mixer.id);
    }
    return {
      ...row,
      id: undefined,
      provenance: undefined,
      place: row.place && { ...row.place, machineId: undefined },
    };
  });
  return { objects, findings };
}
async function reopen(page: Page, name: string) {
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.getByLabel("Search plants").fill(name);
  await page.getByRole("link", { name: new RegExp(name + " Plant") }).click();
  await expect(
    page.getByRole("button", { name: "Building · Mixing hall", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".ph-editor-bar")).toContainText("Saved");
}
test("build and reopen the same private plant manually and by reviewing a sketch", async ({
  page,
}) => {
  test.setTimeout(150000);
  page.setDefaultTimeout(25000);
  const { read, suffix } = await plantFixture(page);
  let requests = 0;
  await page.route("**/api/lean-or-leave/assistant/chat", (route) => {
    requests++;
    const input = route.request().postDataJSON();
    expect(input.message).toContain("Mixing hall north wall = 60 m");
    expect(input.image).toMatch(/^data:image\//);

    // Keep CI offline. Both routes still go through the editor's review and save steps.
    return route.fulfill({
      json: sketchExample("60 m", "How wide is the mixing hall in metres?"),
    });
  });
  const id = await create(page, "Manual" + suffix);
  expect((await read(id)).document.site.assets.length).toBe(0);
  await manual(page);
  await reopen(page, "Manual" + suffix);
  await expect(page.locator(".sb-drawing image")).toHaveCount(1);
  expect(requests).toBe(0);
  const original = await read(id);
  const baseline = layout(original);
  const ai = await create(page, "Assisted" + suffix);
  await expect(page.locator(".sb-drawing image")).toHaveCount(0);
  await assisted(page);
  await reopen(page, "Assisted" + suffix);
  expect(requests).toBe(1);
  deepStrictEqual(layout(await read(ai)), baseline);
  deepStrictEqual(await read(id), original);
});
test("local preview asks for scale and imports the scaled layout without private requests", async ({
  page,
}) => {
  test.setTimeout(85000);
  page.setDefaultTimeout(25000);
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/lean-or-leave/")) requests.push(r.url());
  });
  const route = "/lean-lab/factory-twin/plant?view=plant-preview";
  await page.goto(route);
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await page.getByLabel("Plant name").fill("Sketch");
  await click(page, "Create plant");
  await expect(page.getByLabel("Message assistant")).toBeVisible();
  await page.getByRole("button", { name: /Sketch a mixing hall/ }).click();
  await click(page, "Send message");
  await expect(
    page.getByText(/How wide is the mixing hall/).first(),
  ).toBeVisible();
  await page.getByLabel("Message assistant").fill("60 m");
  await click(page, "Send message");
  await expect(
    page.getByRole("button", { name: "Examples", exact: true }),
  ).toBeDisabled();
  await click(page, "Changes");
  await click(page, "Accept all");
  await page.getByRole("button", { name: /Try sample materials/ }).click();
  await click(page, "Send message");
  await expect(
    page.getByRole("group", { name: "Review suggestions" }),
  ).toContainText("of 5");
  await click(page, "Review changes");
  await click(page, "Accept all");
  await expect(
    page.getByRole("button", { name: /Try sample materials/ }),
  ).toHaveCount(0);
  const download = page.waitForEvent("download");
  await click(page, "Export plant");
  const file = await (await download).path();
  await page.goto(route);
  await page.getByRole("button", { name: /Import plant/ }).click();
  const picker = page.locator("dialog input[type=file]");
  await picker.setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from("{"),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: /JSON/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Import as new plant" }),
  ).toBeDisabled();
  await picker.setInputFiles(file);
  await click(page, "Import as new plant");
  await expect(
    page.getByRole("button", { name: "Building · Mixing hall", exact: true }),
  ).toBeVisible();
  expect(requests).toEqual([]);
});
test("a conflict during navigation keeps the new objects available for recovery", async ({
  page,
}) => {
  test.setTimeout(60000);
  const projects = await projectStore(page);
  const id = await create(page, "Recovery");
  const existing = projects.get(id)!;
  projects.set(id, { ...existing, revision: existing.revision + 1 });
  await click(page, "Building");
  await click(page, "Place at centre");
  await click(page, "Close properties");
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await expect(page.getByText(/Another tab saved/).first()).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Building · / }).first(),
  ).toBeVisible();
  expect(projects.get(id)!.document.site.assets.length).toBe(0);
});
test("only an explicit example copy includes demand and leaves the existing work alone", async ({
  page,
}) => {
  test.setTimeout(75000);
  const projects = await projectStore(page);
  const id = await create(page, "Empty");
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.getByRole("button", { name: /Explore example/ }).click();
  await click(page, "Create copy");
  await page.waitForURL(/\?project=/);
  const copy = new URL(page.url()).searchParams.get("project")!;
  expect(copy).not.toBe(id);
  expect(
    projects.get(copy)?.document.study?.plan.orders.length,
  ).toBeGreaterThan(0);
  expect(projects.get(id)?.revision).toBe(1);
  expect(projects.get(id)?.document.site.assets.length).toBe(0);
  await click(page, "Project");
  await click(page, "Plants & variants");
  await click(page, "Open local draft");
  await expect(page).toHaveURL(/\/lean-or-leave\/site-builder$/);
  await expect(page.getByRole("button", { name: "Plant data" })).toBeVisible();
});

test("the assistant starts compact, closes by drag and keeps an unsent draft", async ({
  page,
}) => {
  await projectStore(page);
  await create(page, "Getting started");
  await expect(page.locator('.sb-tip[data-step="start"]')).toBeInViewport();
  const handle = page.getByRole("separator", { name: "Resize assistant" });
  await expect(handle).toHaveAttribute("aria-valuenow", "25");
  const starter = page.getByRole("button", { name: /Add first machine/ });
  await expect(starter).toBeInViewport();
  await starter.click();
  const draft = page.getByLabel("Message assistant");
  const text = await draft.inputValue();
  expect(text).toContain("first machine");
  await expect(page.getByLabel("Include plant context")).not.toBeChecked();
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, box.y + 110, { steps: 10 });
  await expect(page.getByText("Release to close")).toBeVisible();
  await page.mouse.up();
  await click(page, "Open assistant");
  await expect(draft).toHaveValue(text);
  await handle.press("End");
  await expect(handle).toHaveAttribute("aria-valuenow", "90");
  await handle.press("Home");
  await handle.press("ArrowDown");
  await click(page, "Open assistant");
  await draft.press("Escape");
  await expect(
    page.getByRole("button", { name: "Open assistant" }),
  ).toBeFocused();
  await click(page, "Mixer");
  await click(page, "Place at centre");
  await click(page, "Close properties");
  await click(page, "Open assistant");
  await expect(starter).toHaveCount(0);
  const next = page.getByRole("region", { name: "Suggested conversations" });
  for (const name of [
    "Add another machine",
    "Check equipment details",
    "Set up a recipe",
    "Set up changeovers",
  ])
    await expect(next).toContainText(name);
});
