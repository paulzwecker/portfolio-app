import { exampleInspection } from "./sample-plan";
import { describe, expect, it } from "vitest";
import { applyAssistant, assistantTargets } from "./assistant-model";
import {
  acceptChanges,
  previewChanges,
  reviewProposals,
} from "./assistant-review";
import type { ObjectChange } from "./assistant-types";
import { emptySite } from "./example";
import { contained } from "./geometry";
import { materialFit } from "./material-fit";
import type { Site } from "./model";
import { parseProject } from "./storage";
import { storageConditions } from "./storage-layout";

const edit = (id: string, values: Record<string, string>): ObjectChange => ({
  id,
  fields: Object.entries(values).map(([key, value]) => ({ key, value })),
  reason: "Configure storage",
  assumption: false,
});
const preview = (site: Site, ...changes: ObjectChange[]) =>
  previewChanges(site, assistantTargets(site), changes);

const material = edit("create:material:1", {
  name: "Chilled resin",
  container: "Drum",
  quantity: "80",
  unit: "kg",
  carrierType: "euro-pallet",
  containersPerSlot: "2",
  heightMm: "900",
  grossKg: "190,5",
  minTemperatureC: "-2.5",
  maxTemperatureC: "8",
  hazards: "toxic, Water hazardous",
});
const hall = edit("create:location:1", {
  name: "Store",
  kind: "hall",
  width: "60",
  height: "40",
});
const room = edit("create:location:2", {
  name: "Chilled room",
  kind: "room",
  parent: hall.id,
  temperatureC: "4",
  allowed: "Water hazardous,Toxic",
  heightM: "6",
});
const rack = edit("create:location:3", {
  name: "R1",
  kind: "rack",
  parent: room.id,
  heightM: "4",
  bays: "3",
  levels: "4",
  slotsPerLevel: "2",
});
const load = () => applyAssistant(emptySite(), [rack, room, hall, material]);
const rackId = "location:location-3";
const roomId = "location:location-2";
const materialId = "material:material-1";
const store = (site: Site) => site.assets.find((a) => a.id === "location-2")!;
const shelf = (site: Site) => site.assets.find((a) => a.id === "location-3")!;

describe("Physical material and storage proposals", () => {
  it("builds a linked hierarchy, checks the complete load and exposes compatible slots through the shared model", () => {
    const site = emptySite();
    const proposals = preview(site, rack, room, hall, material);
    expect(proposals[0].review.dependsOn).toEqual(["Location · Chilled room"]);
    expect(proposals[1].review.dependsOn).toEqual(["Location · Store"]);
    expect(proposals[0].review.after).toContain("3 × 4 × 2 bays/levels/slots");
    expect(proposals[0].review.after).toContain("Height 4 m");
    expect(proposals[3].review.after).toContain("1200 × 800 × 900 mm");
    expect(() => acceptChanges(site, [proposals[0]])).toThrow();
    const next = parseProject(JSON.stringify(acceptChanges(site, proposals)));
    const m = next.materials![0];
    expect(m).toMatchObject({
      carrier: {
        kind: "euro-pallet",
        widthMm: 1200,
        depthMm: 800,
        heightMm: 900,
        grossKg: 190.5,
      },
      containersPerSlot: 2,
      minTemperatureC: -2.5,
      maxTemperatureC: 8,
      hazards: ["Toxic", "Water hazardous"],
    });
    expect(store(next)).toMatchObject({
      capacity: 24,
      storage: { heightM: 6, parentId: "location-1" },
    });
    expect(shelf(next)).toMatchObject({
      width: 8.1,
      capacity: 24,
      storage: {
        heightM: 4,
        layout: { bays: 3, levels: 4, slots: 2 },
        parentId: "location-2",
      },
    });
    expect(contained(shelf(next), store(next))).toBe(true);
    expect(materialFit(next, m)).toMatchObject({ slots: 24, missing: [] });
    const taller = applyAssistant(next, [
      edit(materialId, { heightMm: "1100" }),
    ]);
    expect(materialFit(taller, taller.materials![0]).slots).toBe(0);
    const resized = applyAssistant(taller, [
      edit(rackId, { levels: "3", heightM: "4.5" }),
    ]);
    expect(store(resized).capacity).toBe(18);
    expect(materialFit(resized, resized.materials![0]).slots).toBe(18);
    expect(site).toEqual(emptySite());
  });

  it("supports partial carrier edits, custom properties, changing carrier type and clearing optional values", () => {
    const site = load();
    const proposals = preview(
      site,
      edit(materialId, {
        carrierType: "ibc",
        widthMm: "1000",
        depthMm: "1200",
        heightMm: "1150",
        grossKg: "150",
        spoolLengthM: "1500",
        hazards: "Corrosive, Keep dry",
      }),
    );
    const next = acceptChanges(site, proposals);
    expect(next.materials![0]).toMatchObject({
      containersPerSlot: 1,
      carrier: {
        kind: "ibc",
        widthMm: 1000,
        depthMm: 1200,
        heightMm: 1150,
        grossKg: 150,
      },
      spoolLengthM: 1500,
      hazards: ["Corrosive", "Keep dry"],
    });
    expect(materialFit(next, next.materials![0]).missing).toContain(
      "Unmapped properties",
    );
    const updated = applyAssistant(next, [
      edit(materialId, { grossKg: "160", hazards: "keep dry" }),
    ]);
    expect(updated.materials![0].hazards).toEqual(["Keep dry"]);
    expect(updated.materials![0].carrier).toEqual({
      ...next.materials![0].carrier,
      grossKg: 160,
    });
    expect(
      reviewProposals(assistantTargets(updated), proposals)[0].conflict,
    ).toBeTruthy();
    const cleared = applyAssistant(updated, [
      edit(materialId, {
        carrierType: "none",
        hazards: "none",
        minTemperatureC: "none",
        maxTemperatureC: "none",
        spoolLengthM: "none",
      }),
    ]);
    const m = parseProject(JSON.stringify(cleared)).materials![0];
    expect(m.hazards).toEqual([]);
    for (const field of [
      "carrier",
      "minTemperatureC",
      "maxTemperatureC",
      "spoolLengthM",
    ])
      expect(m).not.toHaveProperty(field);
  });

  it("rejects incomplete or impossible loads against unchanged and edited values", () => {
    const site = load();
    const bad: Record<string, string>[] = [
      { carrierType: "ibc", grossKg: "350" },
      { carrierType: "none", widthMm: "10" },
      { quantity: "100" },
      { containersPerSlot: "5", grossKg: "500" },
      { minTemperatureC: "9" },
      { maxTemperatureC: "-4" },
      { minTemperatureC: "-273.16" },
      { grossKg: "0" },
      { spoolLengthM: "0" },
      { hazards: "Toxic,toxic" },
    ];
    for (const values of bad)
      expect(() => applyAssistant(site, [edit(materialId, values)])).toThrow();
    expect(
      applyAssistant(site, [
        edit(materialId, { quantity: "110", grossKg: "250" }),
      ]).materials![0].quantity,
    ).toBe(110);
    expect(site.materials![0].quantity).toBe(80);
  });

  it("reparents a room with racks, preserving offsets and checking linked parents on review", () => {
    const site = load();
    const added = applyAssistant(site, [
      edit("create:location:4", {
        kind: "hall",
        name: "New building",
        width: "80",
        height: "55",
      }),
    ]);
    const move = preview(
      added,
      edit(roomId, { parent: "location:location-4" }),
    );
    const modified = applyAssistant(added, [edit(rackId, { heightM: "5" })]);
    expect(() => acceptChanges(modified, move)).toThrow();
    const moved = acceptChanges(added, move);
    const target = moved.assets.find((a) => a.id === "location-4")!;
    expect(contained(store(moved), target)).toBe(true);
    expect(contained(shelf(moved), store(moved))).toBe(true);
    expect(shelf(moved).x - store(moved).x).toBeCloseTo(
      shelf(site).x - store(site).x,
    );
    expect(storageConditions(moved, shelf(moved)).temperatureC).toBe(4);
    const detached = applyAssistant(moved, [edit(rackId, { parent: "none" })]);
    expect(shelf(detached).storage?.parentId).toBeUndefined();
    expect(store(detached).capacity).toBe(store(moved).storage?.floorSlots);
    expect(storageConditions(detached, shelf(detached)).temperatureC).toBe(20);
    const attached = applyAssistant(detached, [
      edit(rackId, { parent: roomId }),
    ]);
    expect(store(attached).capacity).toBe(24);
    expect(storageConditions(attached, shelf(attached)).temperatureC).toBe(4);
  });

  it("guards assigned slots and storage boundaries when changing layout", () => {
    const site = applyAssistant(load(), [
      edit(rackId, {
        scope: "B3L4S2",
        usage: "kanban",
        material: materialId,
        temperatureC: "3",
      }),
    ]);
    const before = structuredClone(site);
    for (const change of [
      edit(rackId, { levels: "3" }),
      edit(rackId, { slotsPerLevel: "1" }),
      edit(rackId, { bays: "2" }),
      edit(rackId, { levels: "7", capacity: "24" }),
      edit(rackId, { heightM: "6.1" }),
      edit(rackId, { bays: "1001" }),
      edit(rackId, { levels: "1001" }),
      edit(rackId, { slotsPerLevel: "90000" }),
      edit(rackId, { parent: "location:location-1" }),
      edit(rackId, { parent: roomId, x: "100", y: "100" }),
      edit(roomId, { parent: rackId }),
      edit(roomId, { heightM: "3.9" }),
      edit(roomId, { levels: "4" }),
      edit("location:location-1", { heightM: "3" }),
    ])
      expect(() => applyAssistant(site, [change])).toThrow();
    expect(site).toEqual(before);
    const expanded = applyAssistant(site, [
      edit(rackId, { bays: "4", width: "10", levels: "5" }),
    ]);
    expect(shelf(expanded).width).toBe(10);
    expect(shelf(expanded).storage?.uses).toEqual(shelf(site).storage?.uses);
    expect(store(expanded).capacity).toBe(40);
  });
});

it("calculates gross using the edited quantity and applies inspection events together", () => {
  const site = load();
  const m = site.materials![0];
  m.inspection = exampleInspection();
  const next = applyAssistant(site, [
    edit("material:" + m.id, {
      quantity: "90",
      tareKg: "25",
      twoSigmaPct: "10",
      containersPerSlot: "3",
      testTriggers: "receipt,age,dispatch",
      agePercent: "75",
      shelfLifeDays: "60",
    }),
  ]);
  const pack = parseProject(JSON.stringify(next)).materials![0];
  expect(pack.carrier).toMatchObject({ grossKg: 295, tareKg: 25 });
  expect(pack.twoSigmaPct).toBe(10);
  expect(pack.inspection).toMatchObject({
    triggers: ["receipt", "age", "dispatch"],
    agePercent: 75,
    shelfLifeDays: 60,
  });
  expect(pack.inspection?.trigger).toBeUndefined();
  const cases: Record<string, string>[] = [
    { twoSigmaPct: "100" },
    { agePercent: "120" },
    { testTriggers: "invalid" },
    { tareKg: "-1" },
    { tareKg: "1", grossKg: "10" },
  ];
  for (const invalid of cases) {
    expect(() =>
      applyAssistant(site, [edit("material:" + m.id, invalid)]),
    ).toThrow();
  }
});
