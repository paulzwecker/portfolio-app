import { test, expect, type Page } from "@playwright/test";
import { deepStrictEqual } from "node:assert";
import { randomUUID } from "node:crypto";
import { checkIntake } from "../src/app/lean-or-leave/site-builder/intake-summary";
import type { Project } from "../src/app/lean-or-leave/site-builder/project-model";
import {
  sampleSketch,
  sketchExample,
} from "../src/app/lean-or-leave/site-builder/assistant-sketch-example";

const home = "/lean-lab/factory-twin/plants";
const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
async function projectStore(page: Page) {
  const projects = new Map<string, Project>();
  await page.route("**/api/lean-or-leave/projects**", async (route) => {
    const req = route.request();
    const id = new URL(req.url()).pathname.split("/projects/")[1];
    if (req.method() === "GET") {
      return route.fulfill({
        json: id ? projects.get(id) : Array.from(projects.values()),
      });
    }
    const before = projects.get(id);
    const key = id ?? randomUUID();
    const data = req.postDataJSON();
    if (before && before.revision !== data.revision)
      return route.fulfill({ status: 409 });
    const project: Project = {
      kind: "work",
      name: data.name,
      document: data.document,
      id: key,
      work_id: key,
      parent_id: null,
      revision: (before?.revision ?? 0) + 1,
      shared: false,
      updated_at: new Date().toISOString(),
    };
    projects.set(key, project);
    return route.fulfill({ json: project });
  });
  return projects;
}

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
    page.getByRole("button", { name: /Place a building/ }),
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
  await click(page, "Use a floor plan");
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
    room: "Room temperature",
    freezer: "Freezer",
    mixer: "Mixer",
    inbound: "Delivery point",
    outbound: "Pickup point",
  };
  for (const a of sampleSketch) {
    const blocks = page.getByRole("complementary", { name: "Map objects" });
    if (!(await blocks.isVisible())) await click(page, "Add object");
    await blocks
      .getByRole("button", { name: parts[a.kind], exact: true })
      .click();
    await click(page, "Place at centre");
    if (a.kind !== "mixer") await field(page, "Label", a.name);
    await field(page, "Width", String(a.width));
    await field(page, "Depth", String(a.height));
    await field(page, "Position X", String(a.kind === "freezer" ? 86 : a.x));
    await field(page, "Position Y", String(a.y));
    if (a.kind === "inbound" || a.kind === "outbound")
      await page
        .getByLabel("Assigned equipment")
        .selectOption({ label: "M1 · Mixer" });
    await click(page, "Close properties");
  }
}

async function assisted(page: Page) {
  await click(page, "Open assistant");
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
  const byKind = (kind: string) => site.assets.find((x) => x.kind === kind);
  expect(site.assets.length).toBe(6);
  const findings = checkIntake(site)
    .findings.map((f) => [f.label, f.message, f.tab])
    .sort();
  const objects = sampleSketch.map((a) => {
    const row = byKind(a.kind)!;
    expect({
      kind: row.kind,
      name: row.name,
      x: row.x,
      y: row.y,
      width: row.width,
      height: row.height,
    }).toEqual({ ...a, x: a.kind === "freezer" ? 86 : a.x });
    if (a.kind === "inbound" || a.kind === "outbound")
      expect(row.place?.machineId).toBe(byKind("mixer")!.id);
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
  // Only the disposable PostgreSQL browser harness opts into real project writes.
  const database =
    process.env.LEAN_TEST_PROJECTS === "1" &&
    new URL(test.info().project.use.baseURL!).hostname === "127.0.0.1";
  const projects = database ? undefined : await projectStore(page);
  async function read(id: string): Promise<Project> {
    if (projects) return projects.get(id)!;
    return page.evaluate(async (key) => {
      const response = await fetch("/api/lean-or-leave/projects/" + key, {
        cache: "no-store",
      });
      if (!response.ok) throw Error("Could not read the private project.");
      return response.json();
    }, id);
  }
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
  const suffix = database ? " " + randomUUID().slice(0, 8) : "";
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
  await click(page, "Open assistant");
  await page.getByRole("button", { name: /Sketch a mixing hall/ }).click();
  await click(page, "Send message");
  await expect(
    page.getByText(/How wide is the mixing hall/).first(),
  ).toBeVisible();
  await page.getByLabel("Message assistant").fill("60 m");
  await click(page, "Send message");
  await click(page, "Changes");
  await click(page, "Accept all");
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
  await click(page, "Place a building");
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
