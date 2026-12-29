import { expect, test, type Page } from "@playwright/test";
import { plantFixture } from "./plant-projects";
import {
  createAsset,
  emptySite,
} from "../src/app/lean-or-leave/site-builder/example";
import { blankMaterial } from "../src/app/lean-or-leave/site-builder/materials";
import { parseProject } from "../src/app/lean-or-leave/site-builder/storage";

const home = "/lean-lab/factory-twin/plants";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function enter(p: Page, name: string, n: number) {
  const input = p.getByLabel(name, { exact: true });
  await input.fill(String(n));
  await input.press("Enter");
  await expect(input).toHaveValue(String(n));
}
test("a building contains rooms with inherited rack settings, local exceptions and summed capacity after reopening", async ({
  page,
}) => {
  test.setTimeout(80000);
  const { read, suffix } = await plantFixture(page);
  const name = "Storage" + suffix;
  const click = (label: string) => button(page, label).click();
  await page.goto(home);
  await page.getByRole("button", { name: /Create new plant/ }).click();
  await page.getByLabel("Plant name").fill(name);
  await click("Create plant");
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  await click("Collapse assistant");
  await page
    .getByRole("complementary", { name: "Map objects" })
    .getByRole("button", { name: "Building", exact: true })
    .click();
  await click("Place at centre");
  await click("Add room");
  await enter(page, "Height", 5);
  await enter(page, "Temperature", -18);
  const toxic = page.getByRole("checkbox", { name: "Toxic" });
  await toxic.check();
  await click("Add rack");
  const temperature = page.getByLabel("Temperature", { exact: true });
  await expect(temperature).toHaveValue("-18");
  await expect(toxic).toBeChecked();
  const parent = page.getByLabel("Parent room");
  await expect(parent).toBeVisible();
  expect((await parent.boundingBox())!.width).toBeGreaterThan(110);
  await enter(page, "Bay width", 2);
  await enter(page, "Bays", 3);
  await enter(page, "Levels per bay", 3);
  await enter(page, "Level height", 1.3);
  await expect(page.getByLabel("Height", { exact: true })).toHaveValue("3.9");
  await expect(page.locator(".srk-total")).toContainText("18 slots");
  await click("Bay 2, level 3, slot 1");
  await enter(page, "Temperature", -24);
  await toxic.uncheck();
  await click("Show RT1");
  await enter(page, "Temperature", -15);
  await click("Add rack");
  await expect(temperature).toHaveValue("-15");
  await click("Show RT1");
  await expect(page.locator(".sbi-storage-tree")).toContainText("26 slots");
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.getByLabel("Search plants").fill(name);
  await page.getByRole("link", { name: new RegExp(name + " Plant") }).click();
  await expect(page.locator(".ph-editor-bar")).toContainText("Saved");
  const site = parseProject(JSON.stringify((await read(id)).document.site));
  const [hall, room, rack, second] = site.assets;
  expect(hall.width * hall.height).toBeLessThanOrEqual(
    (site.width * site.height) / 8,
  );
  expect(room.storage?.parentId).toBe(hall.id);
  expect(room.capacity).toBe(26);
  expect(second.storage?.parentId).toBe(room.id);
  expect(rack.storage).toMatchObject({
    parentId: room.id,
    heightM: 3.9,
    layout: { bays: 3, levels: 3, slots: 2 },
    overrides: [{ bay: 2, level: 3, slot: 1, temperatureC: -24, allowed: [] }],
  });
  await click("Rack · R1");
  await expect(temperature).toHaveValue("-15");
  await click("Bay 2, level 3, slot 1");
  await expect(temperature).toHaveValue("-24");
  await expect(toxic).not.toBeChecked();
  await click("Restore inheritance");
  await expect(temperature).toHaveValue("-15");
  await expect(toxic).toBeChecked();
});
test("rack reservations search materials, narrow by machine and keep one active Kanban on duplicate", async ({
  page,
}) => {
  test.setTimeout(75000);
  const { read, suffix } = await plantFixture(page);
  const site = emptySite();
  site.name = "Stock" + suffix;
  const mixer = createAsset("mixer", [], "mix");
  const delivery = { ...createAsset("inbound", [], "delivery"), x: 30 };
  const source = { ...createAsset("room", [], "source"), x: 50 };
  const rack = { ...createAsset("rack", [], "rack"), x: 80 };
  site.materials = ["Base resin", "Hardener", "Paper"].map((name, i) => ({
    ...blankMaterial("m" + i),
    name,
    container: "Drum",
    storage: "Dry",
  }));
  Object.assign(delivery.place!, {
    machineId: mixer.id,
    material: "Base resin",
    materialId: "m0",
    materialIds: ["m0", "m1"],
  });
  site.assets = [mixer, delivery, source, rack];
  await page.goto(home);
  await page.getByRole("button", { name: /Import plant/ }).click();
  await page.getByLabel("Plant file").setInputFiles({
    name: "layout.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(site)),
  });
  const click = (label: string) => button(page, label).click();
  await click("Import as new plant");
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  await click("Rack · R1");
  const search = page.getByLabel("Search materials for rack");
  await search.fill("paper");
  const results = page.locator(".srk-results");
  await expect(results).toHaveText("Paper");
  await page.getByLabel("Rack equipment").selectOption("mix");
  await expect(results).toContainText("No matching materials");
  await search.fill("res");
  await click("Base resin");
  await click("Hardener");
  await expect(page.locator(".srk-tags button")).toHaveCount(2);
  await click("Remove reservation Hardener");
  await page
    .getByRole("combobox", { name: "Rack type" })
    .selectOption("kanban");
  await page
    .getByRole("checkbox", { name: "Simulate Kanban replenishment" })
    .check();
  await enter(page, "Occupied", 3);
  await click("Duplicate");
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL(/\/plants$/);
  const saved = parseProject(JSON.stringify((await read(id)).document.site));
  const racks = saved.assets.filter((a) => a.kind === "rack");
  expect(racks).toHaveLength(2);
  expect(racks[0].place).toMatchObject({
    machineId: "mix",
    materialId: "m0",
    occupied: 3,
    replenishment: { leadMinutes: 60 },
  });
  expect(racks[1].storage?.mode).toBe("kanban");
  expect(racks[1].place?.occupied).toBe(0);
  expect(racks[1].place?.replenishment).toBeUndefined();
});
