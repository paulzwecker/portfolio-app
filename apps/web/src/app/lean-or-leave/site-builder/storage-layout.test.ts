import { describe, it, expect } from "vitest";
import { createAsset, emptySite } from "./example";
import { placeInside } from "./geometry";
import { blankMaterial } from "./materials";
import { type Asset, type Site, withoutAsset } from "./model";
import { parseProject } from "./storage";
import { kanbanRoute, defaultPlace, validPlace } from "./places";
import { stockLocation } from "./inventory-policy";
import {
  availableSlots,
  eligibleSlots,
  conditionPatch,
  storageConditions,
  storageBox,
  syncStorage,
  validStorage,
  equipmentMaterials,
} from "./storage-layout";

function fixture() {
  const hall = createAsset("hall", [], "h");
  const room = placeInside(
    { assets: [hall] },
    createAsset("room", [], "room"),
    hall,
  )!;
  room.capacity = 32;
  room.storage = { ...room.storage, temperatureC: -18, allowed: ["Toxic"] };
  const rack = placeInside(
    { assets: [hall, room] },
    createAsset("rack", [], "r"),
    room,
  )!;
  rack.storage = {
    ...rack.storage,
    layout: { bays: 2, levels: 2, slots: 2 },
    heightM: 3,
  };
  const steel = {
    ...blankMaterial("steel"),
    name: "Steel",
    container: "Box",
    storage: "Dry",
  };
  const resin = { ...steel, name: "Resin", id: "resin", hazards: ["Toxic"] };
  const site = syncStorage({
    ...emptySite(),
    assets: [hall, room, rack],
    materials: [steel, resin],
  });
  return { site, hall, room: site.assets[1], rack, steel, resin };
}
describe("modular storage", () => {
  it("propagates properties independently down every layer and removes reset entries", () => {
    const { site, rack, room, resin } = fixture();
    const slot = { bay: 2, level: 2, slot: 1 };
    rack.storage = conditionPatch(rack, { bay: 2 }, { allowed: [] });
    rack.storage = conditionPatch(
      rack,
      { bay: 2, level: 2 },
      { temperatureC: -23 },
    );
    rack.storage = conditionPatch(rack, slot, { allowed: ["Toxic"] });
    expect(eligibleSlots(site, rack, resin)).toBe(5);
    expect(storageConditions(site, rack, slot)).toEqual({
      temperatureC: -23,
      allowed: ["Toxic"],
    });
    room.storage!.temperatureC = -5;
    expect(
      storageConditions(site, rack, { bay: 2, level: 1, slot: 1 }),
    ).toEqual({ temperatureC: -5, allowed: [] });
    expect(storageBox(site, rack, slot)).toMatchObject({
      width: 1.35,
      height: 1.5,
      z: 1.5,
      depth: 1.2,
      capacity: 1,
    });
    rack.storage = conditionPatch(rack, slot, {
      allowed: undefined,
      temperatureC: undefined,
    });
    expect(rack.storage.overrides).toHaveLength(2);
    expect(eligibleSlots(site, rack, resin)).toBe(4);
    expect(parseProject(JSON.stringify(site))).toEqual(site);
  });
  it("adds and removes slot totals, even with no settings on the original floor", () => {
    const { site, room, rack } = fixture();
    expect(room.capacity).toBe(8);
    const other = placeInside(
      site,
      createAsset("rack", site.assets, "other"),
      room,
    )!;
    const two = syncStorage({ ...site, assets: [...site.assets, other] });
    expect(two.assets[1].capacity).toBe(16);
    const floor = withoutAsset(withoutAsset(two, other.id), rack.id);
    expect(floor.assets[1].capacity).toBe(32);
    expect(floor.assets[1].storage?.floorSlots).toBeUndefined();
    expect(parseProject(JSON.stringify(floor))).toEqual(floor);
    const orphan = withoutAsset(site, room.id);
    expect(orphan.assets[1].storage?.parentId).toBeUndefined();
    expect(parseProject(JSON.stringify(orphan))).toEqual(orphan);
  });
  it("rejects orphan parents, out of range values, conflicting slots and stale totals", () => {
    const { site, room, rack } = fixture();
    for (const patch of [
      { parentId: "h" },
      { parentId: "missing" },
      { heightM: 7 },
      { heightM: 0 },
      { allowed: ["other"] },
      { layout: { bays: 2, levels: 0, slots: 1 } },
      { overrides: [{ bay: 1, slot: 1 }] },
      { overrides: [{ bay: 1, level: 3 }] },
      { overrides: [{ bay: 1 }, { bay: 1 }] },
    ]) {
      expect(
        validStorage({ ...rack, storage: { ...rack.storage, ...patch } }, site),
      ).toBe(false);
    }
    room.capacity = 18;
    expect(() => parseProject(JSON.stringify(site))).toThrow(/Room or rack/);
    delete room.storage;
    expect(() => parseProject(JSON.stringify(site))).toThrow(/Room or rack/);
  });
  it("uses only assigned equipment materials and never supplies a Kanban bin from itself", () => {
    const { site, room, rack, steel, resin } = fixture();
    const mixer = createAsset("mixer", [], "m");
    const handoff = createAsset("inbound", [], "in");
    handoff.place = {
      ...defaultPlace("inbound"),
      materialId: resin.id,
      machineId: mixer.id,
      material: resin.name,
    };
    site.assets.push(mixer, handoff);
    rack.place = { ...defaultPlace("rack"), machineId: mixer.id };
    expect([...equipmentMaterials(site, mixer.id)]).toEqual([resin.id]);
    expect(availableSlots(site, room, steel)).toBe(0);
    expect(stockLocation(rack, steel.id, site)).toBe(false);
    expect(availableSlots(site, room, resin)).toBe(8);
    room.storage!.allowed = [];
    expect(stockLocation(rack, resin.id, site)).toBe(false);
    expect(availableSlots(site, room, resin)).toBe(0);
    expect(availableSlots(withoutAsset(site, rack.id), room, resin)).toBe(0);
    room.storage!.allowed = ["Toxic"];
    rack.place = {
      ...rack.place,
      materialId: resin.id,
      reorderAt: 1,
      material: resin.name,
    };
    rack.storage!.mode = "kanban";
    expect(validPlace(rack, site)).toBe(true);
    expect(stockLocation(room, resin.id, site)).toBe(false);
    expect(kanbanRoute(site, rack).source).toBeUndefined();
    const source: Asset = {
      ...createAsset("room", site.assets, "s"),
      storage: { allowed: [] },
    };
    const updated: Site = { ...site, assets: [...site.assets, source] };
    expect(kanbanRoute(updated, rack).source).toBeUndefined();
    source.storage!.allowed = ["Toxic"];
    expect(kanbanRoute(updated, rack).source?.id).toBe(source.id);
  });
});
