import { describe, expect, it } from "vitest";
import { createAsset, emptySite } from "./example";
import { blankMaterial } from "./materials";
import { defaultPlace } from "./places";
import { processResources } from "./process-v7-resources";
import type { ProcessBlock } from "./process-v7";

function fixture() {
  const x = createAsset("mixer", [], "x");
  const y = createAsset("mixer", [x], "y");
  const freezer = createAsset("freezer", [], "f");
  const rack = createAsset("rack", [], "rack");
  rack.capacity = 4;
  rack.storage = {
    layout: { bays: 1, levels: 2, slots: 2 },
    overrides: [{ bay: 1, level: 1, slot: 1, allowed: ["Toxic"] }],
  };
  const materials = [
    blankMaterial("ordinary"),
    { ...blankMaterial("toxic"), hazards: ["Toxic"] },
    { ...blankMaterial("water"), hazards: ["Water hazardous"] },
  ];
  const site = { ...emptySite(), assets: [x, y, rack, freezer], materials };
  let n = 0;
  function move(materialId: string, from = "x", to = "rack"): ProcessBlock {
    const id = "move" + ++n;
    return {
      id,
      name: id,
      kind: "transport",
      materialId,
      from,
      to,
      minutes: 1,
    };
  }
  const pool = () =>
    processResources(site, { blocks: [], edges: [], groups: [] }, {});
  return { rack, pool, move };
}

describe("process storage reservations", () => {
  it.each(["ordinary", "toxic"])(
    "shares total capacity without locking in the first load's permissions (%s first)",
    (first) => {
      const { move, pool } = fixture();
      const resources = pool();
      const a = move(first),
        b = move(first === "ordinary" ? "toxic" : "ordinary");
      expect(resources.reserve(a)).toHaveProperty("crew");
      expect(resources.reserve(b)).toHaveProperty("crew");
      expect(resources.reserve(move("toxic"))).toHaveProperty("wait");
      resources.release(a, []);
      resources.release(b, []);
      expect(resources.reserve(move("toxic"))).toHaveProperty("wait");
      expect(resources.reserve(move("ordinary"))).toHaveProperty("crew");
      expect(resources.reserve(move("ordinary"))).toHaveProperty("crew");
      expect(resources.reserve(move("ordinary"))).toHaveProperty("wait");
      expect(resources.reserve(move("toxic", "rack", "y"))).toHaveProperty(
        "crew",
      );
      expect(resources.reserve(move("toxic"))).toHaveProperty("crew");
    },
  );

  it("does not fall back to the entire rack when no assigned slot is eligible", () => {
    const { move, pool, rack } = fixture();
    rack.storage!.uses = [
      {
        level: 1,
        role: "outbound",
        place: { ...defaultPlace("outbound"), machineId: "y" },
      },
    ];
    const resources = pool();
    expect(resources.reserve(move("toxic", "x"))).toHaveProperty("wait");
    expect(resources.reserve(move("toxic", "y"))).toHaveProperty("crew");
  });

  it("uses a flexible slot once even when two hazards share it and releases cancelled claims", () => {
    const { move, pool, rack } = fixture();
    rack.storage!.overrides = [
      { bay: 1, level: 1, slot: 1, allowed: ["Toxic", "Water hazardous"] },
      { bay: 1, level: 1, slot: 2, allowed: ["Toxic"] },
    ];
    const resources = pool();
    const water = move("water");
    expect(resources.reserve(move("toxic"))).toHaveProperty("crew");
    expect(resources.reserve(water)).toHaveProperty("crew");
    expect(resources.reserve(move("toxic"))).toHaveProperty("wait");
    expect(resources.reserve(move("water"))).toHaveProperty("wait");
    resources.abort(water, []);
    expect(resources.reserve(move("water"))).toHaveProperty("crew");
  });

  it("blocks receipts when opening occupancy exceeds the allowed subset", () => {
    const { move, pool, rack } = fixture();
    rack.place = { ...defaultPlace("rack"), occupied: 2, materialId: "toxic" };
    const resources = pool();
    expect(resources.reserve(move("toxic"))).toHaveProperty("wait");
    expect(resources.reserve(move("toxic", "rack", "y"))).toHaveProperty(
      "crew",
    );
    expect(resources.reserve(move("toxic"))).toHaveProperty("wait");
    expect(resources.reserve(move("toxic", "rack", "y"))).toHaveProperty(
      "crew",
    );
    expect(resources.reserve(move("toxic"))).toHaveProperty("crew");
  });

  it("collects from the actual pickup level after a wait for a shared rack", () => {
    const { move, pool, rack } = fixture();
    rack.storage!.uses = ["x", "y"].map((machineId, i) => ({
      level: i + 1,
      role: "outbound",
      place: { ...defaultPlace("outbound"), machineId },
    }));
    const resources = pool();
    const incoming = move("ordinary", "y"),
      collect = move("ordinary", "rack", "f");
    expect(resources.reserve(incoming)).toHaveProperty("crew");
    expect(resources.reserve(collect)).toHaveProperty("wait");
    resources.release(incoming, []);
    expect(resources.reserve(collect)).toHaveProperty("crew");
    expect(resources.release(collect, [])).toContain("L2");
    expect(resources.reserve(move("ordinary", "rack", "f"))).toHaveProperty(
      "wait",
    );
  });
});
