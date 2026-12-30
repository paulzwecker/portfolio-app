import { describe, expect, it } from "vitest";
import { createAsset, emptySite } from "./example";
import { blankMaterial } from "./materials";
import { defaultPlace } from "./places";
import { simulateProcess, type ProcessBlock } from "./process-v7";
import { processResources } from "./process-v7-resources";
import { supplySlots, syncStorage } from "./storage-layout";

function fixture() {
  const room = createAsset("room", [], "room");
  room.storage = { temperatureC: 20, allowed: ["Toxic"] };
  const rack = createAsset("rack", [], "rack");
  rack.storage = {
    parentId: room.id,
    layout: { bays: 2, levels: 2, slots: 2 },
    overrides: [{ bay: 1, level: 1, slot: 1, temperatureC: 4 }],
  };
  const material = {
    ...blankMaterial("a"),
    name: "A",
    quantity: 50,
    container: "Box",
    hazards: ["Toxic"],
    maxTemperatureC: 4,
  };
  const x = createAsset("mixer", [], "x");
  const y = createAsset("mixer", [x], "y");
  const site = {
    ...emptySite(),
    assets: [room, rack, x, y],
    materials: [material],
  };
  return { room, rack, material, site };
}

function move(id: string, from: string, to: string): ProcessBlock {
  return {
    id,
    name: id,
    kind: "transport",
    from,
    to,
    materialId: "a",
    minutes: 5,
  };
}

describe("Transport through a room with racks", () => {
  it.each([
    ["room", "room", "room"],
    ["room", "rack", "rack"],
    ["rack", "room", "room"],
  ])(
    "shares the only compatible position across %s, %s and %s",
    (first, second, collect) => {
      const { site, room, material } = fixture();
      const current = syncStorage(site);
      expect(supplySlots(current, room, material)).toBe(1);
      const result = simulateProcess(current, {
        groups: [],
        edges: [],
        blocks: [
          move("first", "x", first),
          move("second", "x", second),
          move("collect", collect, "y"),
        ],
      });
      expect(result.issues).toEqual([]);
      expect(result.complete).toBe(true);
      expect(result.steps.find((s) => s.blockId === "collect")?.start).toBe(5);
      expect(result.steps.find((s) => s.blockId === "second")?.start).toBe(5);
    },
  );

  it("uses the next compatible rack, excludes dedicated handoffs and releases the correct claim on abort", () => {
    const { site, rack } = fixture();
    const other = { ...structuredClone(rack), id: "other", name: "R2", x: 7 };
    const pickup = { ...structuredClone(rack), id: "pickup", name: "R3", y: 3 };
    pickup.storage!.mode = "outbound";
    pickup.place = defaultPlace("outbound");
    site.assets.push(other, pickup);
    const pool = processResources(
      syncStorage(site),
      { blocks: [], edges: [], groups: [] },
      {},
    );
    const first = move("first", "x", "rack");
    const next = move("next", "x", "room");
    const collect = move("collect", "room", "y");
    expect(pool.reserve(first)).toHaveProperty("crew");
    expect(pool.reserve(next)).toHaveProperty("crew");
    expect(pool.reserve(move("full", "x", "room"))).toHaveProperty("wait");
    expect(pool.reserve(collect)).toMatchObject({
      blockers: ["first", "next"],
    });
    pool.abort(next, []);
    expect(pool.reserve(next)).toHaveProperty("crew");
    expect(pool.release(next, [])).toContain("R2");
    expect(pool.reserve(collect)).toHaveProperty("crew");
    expect(pool.release(collect, [])).toContain("R2");
    expect(pool.reserve(move("reuse", "x", "other"))).toHaveProperty("crew");
  });

  it("checks the default room temperature before a process transfer", () => {
    const { site, room, material } = fixture();
    site.assets = site.assets.filter((a) => a.kind !== "rack");
    delete room.storage;
    material.hazards = [];
    const run = () =>
      simulateProcess(site, {
        groups: [],
        edges: [],
        blocks: [move("send", "x", "room")],
      });
    expect(supplySlots(site, room, material)).toBe(0);
    expect(run().issues).toContain("send · Material for room is not approved.");
    room.storage = { temperatureC: 4 };
    expect(run().complete).toBe(true);
  });

  it("keeps a legacy room without mapped stock usable as a process origin", () => {
    const { site, room } = fixture();
    site.assets = site.assets.filter((a) => a.kind !== "rack");
    delete room.storage;
    const result = simulateProcess(site, {
      groups: [],
      edges: [],
      blocks: [{ ...move("collect", "room", "y"), materialId: undefined }],
    });
    expect(result.complete).toBe(true);
    expect(result.steps[0].start).toBe(0);
  });
});
