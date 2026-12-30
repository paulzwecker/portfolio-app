import { describe, expect, it } from "vitest";
import { createAsset, emptySite } from "./example";
import { materialFit, materialFitIndex } from "./material-fit";
import { containersPerSlot, materialCarrierIssue } from "./material-policy";
import { blankMaterial } from "./materials";
import { defaultPlace } from "./places";
import { parseProject } from "./storage";
import { syncStorage } from "./storage-layout";

const carrier = {
  kind: "euro-pallet" as const,
  widthMm: 1200,
  depthMm: 800,
  heightMm: 1050,
  grossKg: 830,
};
const resin = {
  ...blankMaterial("resin"),
  name: "Base resin",
  container: "Drum",
  quantity: 200,
  containersPerSlot: 4,
  carrier,
};

describe("material handling units", () => {
  it("persists loaded carriers, keeps per-container quantities and leaves legacy packing alone", () => {
    const legacy = {
      ...resin,
      id: "legacy",
      name: "Old",
      carrier: undefined,
      containersPerSlot: undefined,
    };
    const ibc = {
      ...legacy,
      id: "ibc",
      name: "IBC",
      carrier: { ...carrier, kind: "ibc" as const },
      minTemperatureC: 0,
    };
    const site = {
      ...emptySite(),
      materials: [legacy, ibc, { ...resin, maxTemperatureC: -10 }],
    };
    const loaded = parseProject(JSON.stringify(site));
    expect(loaded.materials).toEqual(site.materials);
    expect(loaded.materials?.map(containersPerSlot)).toEqual([2, 1, 4]);
    expect(
      materialCarrierIssue({
        ...resin,
        quantity: 0.1,
        containersPerSlot: 3,
        carrier: { ...carrier, grossKg: 0.3 },
      }),
    ).toBeUndefined();
  });

  it("rejects malformed or contradictory carrier and temperature data on import", () => {
    for (const patch of [
      { carrier: null },
      { carrier: {} },
      { carrier: { ...carrier, kind: "ibc" } },
      { carrier: { ...carrier, kind: "unknown" } },
      { carrier: { ...carrier, widthMm: 0 } },
      { carrier: { ...carrier, depthMm: 1e7 } },
      { carrier: { ...carrier, heightMm: "1000" } },
      { carrier: { ...carrier, grossKg: 799 } },
      { containersPerSlot: 5 },
      { containersPerSlot: 1.5 },
      { minTemperatureC: -274 },
      { maxTemperatureC: 1001 },
      { minTemperatureC: 5, maxTemperatureC: 4 },
    ]) {
      const doc = { ...emptySite(), materials: [{ ...resin, ...patch }] };
      expect(() => parseProject(JSON.stringify(doc))).toThrow();
    }
  });
});

describe("static material storage candidates", () => {
  it("compares exact restrictions, ignoring property order, carrier and identity", () => {
    const material = {
      ...resin,
      hazards: ["Toxic", "Water hazardous"],
      maxTemperatureC: 4,
    };
    const peer = {
      ...material,
      id: "b",
      carrier: undefined,
      hazards: [...material.hazards].reverse(),
    };
    const site = {
      ...emptySite(),
      materials: [
        material,
        peer,
        { ...material, id: "c", maxTemperatureC: 5 },
        { ...material, id: "d", hazards: ["Toxic"] },
      ],
    };
    expect(materialFit(site, material).peers).toEqual([peer]);
  });

  it("uses the same counts in catalog and details, keeping old storage notes distinct", () => {
    const material = { ...resin, storage: "Dry" };
    const peer = { ...resin, id: "b", storage: " dry " };
    const other = { ...resin, id: "c", storage: "Freezer" };
    const site = {
      ...emptySite(),
      assets: [createAsset("rack", [], "r")],
      materials: [material, peer, other],
    };
    const fitFor = materialFitIndex(site);
    expect(fitFor(material).peerCount).toBe(1);
    expect(fitFor(other).peerCount).toBe(0);
    for (const m of [...site.materials, { ...other, storage: "Dry" }]) {
      const { peers, ...summary } = materialFit(site, m);
      expect(fitFor(m)).toEqual({ ...summary, peerCount: peers.length });
    }
  });

  it("counts a room only once, honoring independent temperature, permission and usage overrides", () => {
    const room = createAsset("room", [], "room");
    room.storage = { temperatureC: -12, allowed: ["Toxic", "Water hazardous"] };
    const rack = createAsset("rack", [], "r1");
    const material = {
      ...resin,
      minTemperatureC: 0,
      maxTemperatureC: 0,
      hazards: ["Toxic", "Water hazardous"],
    };
    rack.storage = {
      parentId: room.id,
      layout: { bays: 2, levels: 2, slots: 2 },
      overrides: [
        { bay: 1, temperatureC: 20 },
        { level: 1, temperatureC: 0 },
        { bay: 1, level: 1, allowed: ["Toxic"] },
        { bay: 1, level: 1, slot: 1, allowed: material.hazards },
        { bay: 2, level: 1, slot: 1, temperatureC: 5 },
      ],
      uses: [
        {
          bay: 2,
          level: 1,
          role: "inbound",
          place: { ...defaultPlace("inbound"), occupied: 2, incoming: 7 },
        },
      ],
    };
    const site = syncStorage({ ...emptySite(), assets: [room, rack] });
    expect(materialFit(site, material)).toMatchObject({
      slots: 1,
      handoffSlots: 1,
      locations: [{ asset: rack, slots: 1, handoffSlots: 1 }],
      missing: [],
    });
    expect(materialFit(site, resin)).toMatchObject({
      slots: 6,
      handoffSlots: 2,
    });
    site.assets[0].place = { ...defaultPlace("room"), materialId: "other" };
    expect(materialFit(site, material)).toMatchObject({
      slots: 0,
      handoffSlots: 0,
    });
  });

  it("checks machine and material reservations and keeps dedicated bins separate", () => {
    const rack = createAsset("rack", [], "rack");
    const mixer = createAsset("mixer", [], "mix");
    const place = { ...defaultPlace("rack"), machineId: mixer.id };
    rack.place = place;
    rack.storage = {
      layout: { bays: 2, levels: 2, slots: 2 },
      uses: [
        {
          bay: 1,
          role: "kanban",
          place: { ...defaultPlace("kanban"), materialId: resin.id },
        },
        {
          bay: 2,
          level: 1,
          role: "outbound",
          place: { ...place, materialId: "other" },
        },
      ],
    };
    const site = { ...emptySite(), assets: [rack, mixer] };
    expect(materialFit(site, resin)).toMatchObject({
      slots: 0,
      handoffSlots: 4,
    });
    mixer.recipes = [
      {
        name: "Mix",
        productId: "p",
        stepId: "s",
        phases: [],
        inputs: [
          { name: resin.name, materialId: resin.id, unit: "kg", amount: 1 },
        ],
      },
    ];
    expect(materialFit(site, resin)).toMatchObject({
      slots: 2,
      handoffSlots: 4,
    });
    rack.storage.uses![0].place.materialId = undefined;
    expect(materialFit(site, resin).handoffSlots).toBe(0);
  });

  it("checks a loaded unit against one rack slot, including height and horizontal rotation", () => {
    const rack = createAsset("rack", [], "r1");
    const site = { ...emptySite(), assets: [rack] };
    const fit = (depthMm: number, heightMm: number) =>
      materialFit(site, {
        ...resin,
        carrier: { ...carrier, depthMm, heightMm },
      }).slots;
    expect(fit(1350, 1500)).toBe(8);
    expect(fit(1351, 1500)).toBe(0);
    expect(fit(800, 1501)).toBe(0);
  });

  it("keeps floor limits nominal and makes unverified inputs explicit", () => {
    const room = createAsset("room", [], "room");
    const buffer = createAsset("buffer", [], "buffer");
    buffer.storage = { mode: "inbound" };
    buffer.place = defaultPlace("inbound");
    const site = { ...emptySite(), assets: [room, buffer] };
    expect(materialFit(site, resin)).toMatchObject({
      slots: 8,
      handoffSlots: 6,
      missing: ["Floor slot dimensions"],
    });
    const old = {
      ...resin,
      carrier: undefined,
      storage: "Dry",
      hazards: ["Custom"],
    };
    expect(materialFit(site, old)).toMatchObject({
      slots: 0,
      handoffSlots: 0,
      missing: expect.arrayContaining([
        "Carrier dimensions",
        "Unmapped properties",
        "Temperature range",
      ]),
    });
    expect(materialFit(site, { ...resin, maxTemperatureC: 20 })).toMatchObject({
      slots: 8,
      handoffSlots: 0,
      missing: expect.arrayContaining(["Floor temperature"]),
    });
    buffer.place.materialId = "other";
    expect(
      materialFit(site, { ...resin, maxTemperatureC: 20 }).missing,
    ).not.toContain("Floor temperature");
  });

  it("aggregates sparse exceptions without enumerating every slot", () => {
    const rack = createAsset("rack", [], "rack");
    rack.capacity = 1_000_000;
    rack.storage = {
      layout: { bays: 1000, levels: 100, slots: 10 },
      overrides: [
        { level: 2, temperatureC: 2 },
        { bay: 3, level: 2, slot: 4, temperatureC: 5 },
      ],
    };
    const m = { ...resin, carrier: undefined, maxTemperatureC: 2 };
    expect(materialFit({ ...emptySite(), assets: [rack] }, m).slots).toBe(9999);
  });
});
