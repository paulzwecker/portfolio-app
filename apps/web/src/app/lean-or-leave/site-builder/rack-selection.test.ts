import { describe, expect, it } from "vitest";
import { createAsset, emptySite } from "./example";
import { blankMaterial } from "./materials";
import {
  applyRackEdit,
  selectionSlots,
  toggleSlot,
  selectedSlot,
  type RackSelection,
} from "./rack-selection";
import { storageConditions } from "./storage-layout";
import { usageAt, capacityAt } from "./storage-uses";
import { parseProject } from "./storage";

const a = { bay: 1, level: 1, slot: 1 },
  b = { bay: 2, level: 2, slot: 1 },
  c = { ...a, slot: 2 };
function example() {
  const site = emptySite();
  const rack = createAsset("rack", [], "r");
  site.assets = [rack, createAsset("mixer", [], "x")];
  site.materials = ["A", "B"].map((name) => ({
    ...blankMaterial(name),
    name,
    container: "Drum",
    storage: "Dry",
  }));
  return { site, rack };
}
describe("Rack front view", () => {
  it("adds or removes a slot from an entire rack, a bay or a level, down to no selection", () => {
    const { rack } = example();
    for (const scope of [{}, { bay: 1 }, { level: 1 }, { bay: 1, level: 1 }]) {
      const size = selectionSlots(rack, [scope]);
      const without = toggleSlot(rack, [scope], a);
      expect(selectedSlot(without, a)).toBe(false);
      expect(without).toHaveLength(size - 1);
      expect(toggleSlot(rack, without, a)).toHaveLength(size);
    }
    const pair = toggleSlot(rack, [a], b);
    expect(toggleSlot(rack, pair, a)).toEqual([b]);
    expect(toggleSlot(rack, [b], b)).toEqual([]);
    expect(toggleSlot(rack, [], a)).toEqual([a]);
  });
  it("changes just one property, keeping each slot's usage, other permissions and material after reopening", () => {
    const { site, rack } = example();
    const lower = applyRackEdit(site, rack, [{ level: 1 }], {
      role: "inbound",
      machineId: "x",
      materialIds: ["A"],
      allowed: ["Toxic"],
    });
    const upper = applyRackEdit(site, lower, [b], {
      role: "kanban",
      materialIds: ["B"],
      temperatureC: 8,
      allowed: ["Corrosive"],
    });
    const changed = applyRackEdit(site, upper, [a, b], {
      property: { name: "Water hazardous", allowed: true },
      machineId: null,
    });
    expect(usageAt(upper, a).place.machineId).toBe("x");
    expect(capacityAt(changed, { level: 1 })).toBe(3);
    const copy = parseProject(
      JSON.stringify({
        ...site,
        assets: [changed, { ...site.assets[1], x: 40 }],
      }),
    ).assets[0];
    expect(usageAt(copy, a).place.machineId).toBeUndefined();
    expect(usageAt(copy, a)).toMatchObject({
      role: "inbound",
      place: { materialId: "A" },
    });
    expect(usageAt(copy, b)).toMatchObject({
      role: "kanban",
      place: { materialId: "B", reorderAt: 0 },
    });
    expect(usageAt(copy, c).place.machineId).toBe("x");
    expect(storageConditions(site, copy, a).allowed).toEqual([
      "Toxic",
      "Water hazardous",
    ]);
    expect(storageConditions(site, copy, b)).toEqual({
      temperatureC: 8,
      allowed: ["Corrosive", "Water hazardous"],
    });
    expect(storageConditions(site, copy, c).allowed).toEqual(["Toxic"]);
  });
  it("rejects a bad final slot, unsupported role, invalid material or stock conflict atomically", () => {
    const { site, rack } = example();
    const loaded = applyRackEdit(site, rack, [b], { materialIds: ["A"] });
    usageAt(loaded, b).place.occupied = 1;
    const before = JSON.stringify(loaded);
    expect(() =>
      applyRackEdit(site, loaded, [a, b], { materialIds: ["B"] }),
    ).toThrow(/stock/);
    expect(() =>
      applyRackEdit(site, loaded, [a, b], { machineId: "missing" }),
    ).toThrow();
    expect(() =>
      applyRackEdit(site, loaded, [a, b], {
        role: "kanban",
        materialIds: ["A", "B"],
      }),
    ).toThrow();
    for (const bad of [
      [],
      [a, a],
      [a, { ...b, slot: 500 }],
      [{ bay: 1 }, a],
    ] as RackSelection[])
      expect(() =>
        applyRackEdit(site, loaded, bad, { temperatureC: 4 }),
      ).toThrow();
    expect(JSON.stringify(loaded)).toBe(before);
  });
  it("stores a million-slot structural choice as one rule", () => {
    const { site, rack } = example();
    const large = {
      ...rack,
      capacity: 1_000_000,
      storage: { layout: { bays: 2, levels: 2, slots: 250_000 } },
    };
    expect(selectionSlots(large, [{ level: 1 }])).toBe(500_000);
    const result = applyRackEdit(site, large, [{ level: 1 }], {
      role: "outbound",
    });
    expect(result.storage?.uses).toHaveLength(1);
    expect(capacityAt(result, { level: 1 })).toBe(500_000);
  });
});
