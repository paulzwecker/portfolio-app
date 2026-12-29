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
const section = (p: Page, label: string) =>
  p.locator(".sbi-group summary").filter({ hasText: label }).click();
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
  await expect(page.locator(".sbi-group[open]")).toHaveCount(0);
  await expect(page.getByLabel("Position X")).toHaveCount(0);
  await expect(page.getByText("Material at location")).toHaveCount(0);
  await section(page, "Floor plan");
  await enter(page, "Height", 5);
  await section(page, "Storage conditions");
  await enter(page, "Temperature", -18);
  const toxic = page.getByRole("checkbox", { name: "Toxic" });
  await toxic.check();
  await click("Add rack");
  await expect(page.locator(".sbi-group[open]")).toHaveCount(1);
  await expect(
    page.getByRole("region", { name: "Rack front view" }),
  ).toBeVisible();
  const temperature = page.getByLabel("Temperature", { exact: true });
  await expect(temperature).toHaveValue("-18");
  await expect(toxic).toBeChecked();
  const parent = page.getByLabel("Parent room");
  await expect(parent).toBeVisible();
  expect((await parent.boundingBox())!.width).toBeGreaterThan(110);
  await section(page, "Rack layout");
  await enter(page, "Bay width", 2);
  await enter(page, "Bays", 3);
  await enter(page, "Levels per bay", 3);
  await enter(page, "Level height", 1.3);
  await expect(page.getByLabel("Height", { exact: true })).toHaveValue("3.9");
  await expect(page.locator(".srk-total")).toContainText("18 slots");
  await click("Clear selection");
  await click("Bay 2, level 3, slot 1");
  await enter(page, "Temperature", -24);
  await toxic.uncheck();
  await click("Show RT1");
  await section(page, "Storage conditions");
  await enter(page, "Temperature", -15);
  await click("Add rack");
  await expect(
    page.getByRole("region", { name: "Rack front view" }),
  ).toBeVisible();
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
  await expect(
    page.getByRole("region", { name: "Rack front view" }),
  ).toBeVisible();
  await expect(temperature).toHaveValue("-15");
  await click("Clear selection");
  await click("Bay 2, level 3, slot 1");
  await expect(temperature).toHaveValue("-24");
  await expect(toxic).not.toBeChecked();
  await click("Restore inheritance");
  await expect(temperature).toHaveValue("-15");
  await expect(toxic).toBeChecked();
  const view = page.getByRole("region", { name: "Rack front view" });
  const pressed = view.locator(".srk-cells [aria-pressed=true]");
  await click("Level 1");
  await expect(pressed).toHaveCount(6);
  const omit = "Bay 2, level 1, slot 1",
    add = "Bay 1, level 3, slot 2";
  await click(omit);
  await expect(pressed).toHaveCount(5);
  await click(add);
  await expect(pressed).toHaveCount(6);
  await page.getByLabel("Usage", { exact: true }).selectOption("outbound");
  await expect(view.locator(".srk-cells [data-role=outbound]")).toHaveCount(6);
  await expect(button(page, omit)).toHaveAttribute("data-role", "random");
  await expect(button(page, add)).toHaveAttribute("data-role", "outbound");
  await expect(
    page.getByLabel("Assigned equipment", { exact: true }),
  ).toHaveValue("");
  await enter(page, "Temperature", 3);
  await expect(
    view.locator(".srk-cells [aria-pressed=true][title*='3 °C']"),
  ).toHaveCount(6);
  await expect(button(page, omit)).toHaveAttribute("title", /-15 °C/);
  if (await button(page, "Close rack view").isVisible()) {
    await click("Close rack view");
    await expect(view).toBeHidden();
    await click("Open rack view");
    await expect(pressed).toHaveCount(6);
    await click("Rack · R2");
    await expect(view).toBeVisible();
    await expect(pressed).toHaveCount(8);
  }
  await click("Clear selection");
  await expect(pressed).toHaveCount(0);
  await expect(page.getByLabel("Usage", { exact: true })).toHaveCount(0);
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
  Object.assign(rack, {
    place: { occupied: 2, incoming: 1, material: "Paper", materialId: "m2" },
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
  await expect(
    page.getByRole("region", { name: "Rack front view" }),
  ).toBeVisible();
  await click("Remove reservation Paper");
  await expect(page.locator(".srk-tags")).toContainText("Paper");
  await expect(page.getByText(/Clear the saved stock values/)).toBeVisible();
  await click("Clear saved stock values");
  await click("Remove reservation Paper");
  const search = page.getByLabel("Search materials");
  await search.fill("paper");
  const results = page.locator(".srk-results");
  await expect(results).toHaveText("Paper");
  await page
    .getByLabel("Assigned equipment", { exact: true })
    .selectOption("mix");
  await expect(results).toContainText("No matching materials");
  await search.fill("res");
  await click("Base resin");
  await click("Browse materials");
  await click("Hardener");
  await expect(page.locator(".srk-tags button")).toHaveCount(2);
  await click("Remove reservation Hardener");
  await page
    .getByRole("combobox", { name: "Usage", exact: true })
    .selectOption("kanban");
  await page
    .getByRole("checkbox", { name: "Simulate Kanban replenishment" })
    .check();
  await expect(page.getByLabel("Occupied", { exact: true })).toHaveCount(0);
  await click("Duplicate");
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL(/\/plants$/);
  await page.getByLabel("Search plants").waitFor();
  const saved = parseProject(JSON.stringify((await read(id)).document.site));
  const racks = saved.assets.filter((a) => a.kind === "rack");
  expect(racks).toHaveLength(2);
  expect(racks[0].place).toMatchObject({
    machineId: "mix",
    materialId: "m0",
    occupied: 0,
    replenishment: { leadMinutes: 60 },
  });
  expect(racks[1].storage?.mode).toBe("kanban");
  expect(racks[1].place?.occupied).toBe(0);
  expect(racks[1].place?.replenishment).toBeUndefined();
});

test("whole delivery levels, two independent Kanban slots and a floor pickup survive reopening", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80000);
  const { read, suffix } = await plantFixture(page);
  const site = emptySite();
  site.name = "Staging" + suffix;
  site.materials = ["Base resin", "Hardener"].map((name, i) => ({
    ...blankMaterial("m" + i),
    name,
    container: "Drum",
    storage: "Dry",
  }));
  site.assets = [
    ...["X", "Y"].map((name, i) => ({
      ...createAsset("mixer", [], name),
      x: 15 * i,
      name,
    })),
    ...["R2", "R3", "R4"].map((name, i) => ({
      ...createAsset("rack", [], name),
      width: 15,
      height: 5,
      x: 40 + i * 20,
      y: 12,
      name,
    })),
    { ...createAsset("buffer", [], "floor"), x: 105, name: "Dispatch" },
  ];
  await page.goto(home);
  await page.getByRole("button", { name: /Import plant/ }).click();
  await page.getByLabel("Plant file").setInputFiles({
    name: "layout.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(site)),
  });
  const click = (name: string) => button(page, name).click();
  await click("Import as new plant");
  await page.waitForURL(/\?project=/);
  const id = new URL(page.url()).searchParams.get("project")!;
  const usage = page.getByRole("combobox", { name: "Usage", exact: true });
  const machine = page.getByLabel("Assigned equipment", { exact: true });
  for (const [name, equipment] of [
    ["R2", "X"],
    ["R3", "Y"],
  ]) {
    await click("Rack · " + name);
    await expect(
      page.getByRole("region", { name: "Rack front view" }),
    ).toBeVisible();
    const picker = page.getByRole("region", { name: "Rack front view" });
    const pb = (await picker.boundingBox())!,
      side = (await page.locator(".sb-side").boundingBox())!;
    expect(pb.x).toBeGreaterThanOrEqual(0);
    if (!isMobile) expect(pb.x + pb.width).toBeLessThanOrEqual(side.x + 2);
    else expect(pb.width).toBeLessThanOrEqual(side.width);
    await click("Level 1");
    await usage.selectOption("inbound");
    await machine.selectOption(equipment);
    await expect(
      picker.locator("[data-role=inbound][aria-pressed=true]"),
    ).toHaveCount(4);
    await enter(page, "Temperature", 4);
    await click("Clear selection");
    await click("Bay 2, level 1, slot 1");
    await expect(machine).toHaveValue(equipment);
    await expect(page.getByLabel("Temperature", { exact: true })).toHaveValue(
      "4",
    );
    await click("Close properties");
  }
  await click("Rack · R4");
  await expect(
    page.getByRole("region", { name: "Rack front view" }),
  ).toBeVisible();
  for (const [i, m] of site.materials.entries()) {
    await click("Clear selection");
    await click("Bay 1, level 1, slot " + (i + 1));
    await usage.selectOption("kanban");
    await machine.selectOption("X");
    await page.getByLabel("Search materials", { exact: true }).fill(m.name);
    await click(m.name);
    await expect(page.locator(".srk-tags")).toHaveText(m.name);
  }
  await click("Clear selection");
  await click("Bay 1, level 1, slot 1");
  await expect(page.locator(".srk-tags")).toHaveText("Base resin");
  await click("Close properties");
  await click("Buffer · Dispatch");
  await section(page, "Usage");
  await expect(usage.locator("option")).toHaveText([
    "Storage",
    "Delivery",
    "Pickup",
  ]);
  await usage.selectOption("outbound");
  await machine.selectOption("Y");
  await enter(page, "Capacity", 13);
  await expect(page.getByText("Check capacity")).toHaveCount(0);
  await page.getByRole("link", { name: "My plants", exact: true }).click();
  await page.waitForURL(/\/plants$/);
  await page.getByLabel("Search plants").waitFor();
  const saved = parseProject(JSON.stringify((await read(id)).document.site));
  for (const [index, eq] of ["X", "Y"].entries()) {
    const s = saved.assets[index + 2].storage;
    expect(s?.uses).toMatchObject([
      { level: 1, role: "inbound", place: { machineId: eq } },
    ]);
    expect(s?.uses?.[0].bay).toBeUndefined();
    expect(s?.overrides).toEqual([{ level: 1, temperatureC: 4 }]);
  }
  expect(saved.assets[4].storage?.uses).toMatchObject(
    [1, 2].map((n) => ({
      level: 1,
      bay: 1,
      slot: n,
      role: "kanban",
      place: { machineId: "X", materialId: "m" + (n - 1), reorderAt: 0 },
    })),
  );
  expect(saved.assets[5]).toMatchObject({
    capacity: 13,
    storage: { mode: "outbound" },
    place: { machineId: "Y" },
  });
  await page.getByLabel("Search plants").fill(site.name);
  await page
    .getByRole("link", { name: new RegExp(site.name + " Plant") })
    .click();
  await click("Rack · R4");
  await expect(
    page.getByRole("region", { name: "Rack front view" }),
  ).toBeVisible();
  await click("Clear selection");
  await click("Bay 1, level 1, slot 2");
  await expect(page.locator(".srk-tags")).toHaveText("Hardener");
  await click("Inherit usage");
  await expect(usage).toHaveValue("random");
  await click("Clear selection");
  await click("Bay 1, level 1, slot 1");
  await expect(usage).toHaveValue("kanban");
  await click("Close properties");
  await click("Mixer · X");
  await section(page, "Material locations");
  await page.getByRole("button", { name: /R4 · B1 L1 S1 · Kanban/ }).click();
  await expect(page.locator(".srk-selection")).toContainText(
    "Bay 1 · Level 1 · Slot 1",
  );
  await expect(machine).toBeFocused();
  await machine.selectOption("");
  await expect(machine.locator("option:checked")).toContainText("Shared");
  await click("Remove reservation Base resin");
  await click("Close properties");
  if (await button(page, "Open assistant").isVisible())
    await click("Open assistant");
  await click("Help with setup gaps");
  const gaps = page.getByRole("region", { name: "Setup gaps" });
  await gaps.getByLabel("Filter setup gaps").fill("R4");
  await gaps.getByRole("button", { name: /R4 · B1 L1 S1/ }).click();
  await expect(page.locator(".srk-selection")).toContainText(
    "Bay 1 · Level 1 · Slot 1",
  );
  await expect(
    page.getByLabel("Search materials", { exact: true }),
  ).toBeFocused();
  await click("Base resin");
  await expect(machine).toHaveValue("");
});
