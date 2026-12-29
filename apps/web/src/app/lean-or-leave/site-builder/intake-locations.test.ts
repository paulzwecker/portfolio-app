import { describe, expect, it } from "vitest";
import { createAsset, emptySite } from "./example";
import { updateRow } from "./intake-data";
import { checkIntake } from "./intake-summary";
import { materialBlock } from "./material-flow";
import { openingQuantity } from "./inventory-ledger";
import { stockLocation } from "./inventory-policy";
import { previewMixerOutput } from "./machines-approval";
import { blankMaterial, materialUses, saveMaterial } from "./materials";
import type { Material } from "./model";
import {
  defaultPlace,
  kanbanRoute,
  materialUnitIssue,
  validPlace,
} from "./places";
import { parseProject } from "./storage";

function fixture() {
  const raw = (id: string): Material => ({
    ...blankMaterial(id),
    name: id,
    materialType: "raw",
    quantity: 80,
    container: "Drum",
    storage: "Dry",
  });
  const base = raw("Base"),
    filler = raw("Filler");
  const resin: Material = { ...raw("H1"), materialType: "wip" };
  const mixer = createAsset("mixer", []);
  const store = createAsset("room", []);
  const delivery = createAsset("inbound", []);
  const pickup = createAsset("outbound", []);
  const raws = {
    materialId: base.id,
    material: base.name,
    materialIds: [base.id, filler.id],
  };
  delivery.place = { ...defaultPlace("inbound"), machineId: mixer.id, ...raws };
  pickup.place = {
    ...defaultPlace("outbound"),
    machineId: mixer.id,
    materialId: resin.id,
    material: resin.name,
  };
  store.place = { ...defaultPlace("room"), ...raws, occupied: 2 };
  const site = {
    ...emptySite(),
    assets: [mixer, store, delivery, pickup],
    materials: [base, filler, resin],
  };
  return { site, mixer, store, delivery, pickup, base, filler, resin };
}

describe("Mixer master data", () => {
  it("opens usage gaps on the real rack, preserving the selected level or slot", () => {
    const { site, mixer } = fixture();
    const rack = createAsset("rack", site.assets, "r4");
    const buffer = createAsset("buffer", site.assets, "f1");
    buffer.storage = { mode: "inbound" };
    buffer.place = defaultPlace("inbound");
    const slot = { bay: 2, level: 2, slot: 1 };
    rack.storage = {
      layout: { bays: 2, levels: 2, slots: 2 },
      uses: [
        { level: 1, role: "outbound", place: defaultPlace("outbound") },
        {
          ...slot,
          role: "kanban",
          place: { ...defaultPlace("kanban"), machineId: mixer.id },
        },
      ],
    };
    site.assets.push(rack, buffer);
    const gaps = checkIntake(site).findings.filter((f) => f.tab === 0);
    expect(gaps).toHaveLength(3);
    expect(gaps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          asset: rack,
          scope: { level: 1 },
          field: "machine",
        }),
        expect.objectContaining({
          asset: rack,
          scope: slot,
          field: "material",
        }),
        expect.objectContaining({ asset: buffer, field: "machine" }),
      ]),
    );
    expect(gaps.every((f) => site.assets.includes(f.asset!))).toBe(true);
    rack.storage.uses![0].place.machineId = mixer.id;
    buffer.place.machineId = mixer.id;
    expect(checkIntake(site).findings.filter((f) => f.tab === 0)).toMatchObject(
      [{ asset: rack, scope: slot, field: "material" }],
    );
  });
  it("checks hazards on individual reservations and ignores fully overridden handoffs", () => {
    const { site, base } = fixture();
    base.hazards = ["Toxic"];
    const rack = createAsset("rack", site.assets);
    const scope = { bay: 2, level: 1, slot: 2 };
    rack.storage = {
      layout: { bays: 2, levels: 2, slots: 2 },
      mode: "inbound",
      uses: [
        { level: 1, role: "random", place: defaultPlace("rack") },
        { level: 2, role: "random", place: defaultPlace("rack") },
        {
          ...scope,
          role: "random",
          place: {
            ...defaultPlace("rack"),
            material: base.name,
            materialId: base.id,
          },
        },
      ],
    };
    rack.place = defaultPlace("inbound");
    site.assets.push(rack);
    const gaps = () =>
      checkIntake(site).findings.filter((f) => f.asset === rack);
    expect(gaps()).toMatchObject([{ scope, field: "conditions" }]);
    rack.storage.overrides = [{ ...scope, allowed: ["Toxic"] }];
    expect(gaps()).toEqual([]);
  });
  it("accepts compatible unrestricted storage without assigning it and excludes dedicated handoffs", () => {
    const { site, store, delivery } = fixture();
    delete store.place;
    store.storage = {};
    const planned = structuredClone(site);
    const gaps = () => checkIntake(site).findings.filter((f) => f.tab === 0);
    expect(gaps()).toEqual([]);
    expect(site).toEqual(planned);
    site.assets = site.assets.filter((a) => a !== store);
    delivery.kind = "buffer";
    delivery.storage = { mode: "inbound" };
    expect(gaps().map((f) => f.label)).toEqual(["Base", "Filler"]);
  });
  it("points incompatible secondary rack reservations to the responsible rule", () => {
    const { site, store, mixer, base, filler } = fixture();
    const rack = createAsset("rack", site.assets);
    rack.storage = {
      parentId: store.id,
      layout: { bays: 2, levels: 2, slots: 2 },
    };
    rack.place = {
      ...defaultPlace("rack"),
      materialId: base.id,
      material: base.name,
      materialIds: [base.id, filler.id],
    };
    site.assets.push(rack);
    const issues = () =>
      checkIntake(site).findings.filter((f) => f.asset === rack);
    expect(issues()).toEqual([]);
    delete store.place!.materialIds;
    expect(issues()).toMatchObject([
      {
        tab: 0,
        field: "material",
        label: rack.name + " · " + filler.name,
        message: expect.stringContaining(store.name),
      },
    ]);
    store.place!.materialIds = [base.id, filler.id];
    const other = createAsset("mixer", site.assets);
    site.assets.push(other);
    rack.place.machineId = other.id;
    expect(issues().map((i) => i.field)).toEqual(["machine", "machine"]);
    rack.place.machineId = mixer.id;
    expect(issues()).toEqual([]);
    filler.hazards = ["Toxic"];
    expect(issues()).toMatchObject([
      {
        tab: 0,
        field: "conditions",
        label: rack.name + " · " + filler.name,
        message: expect.stringContaining("No slot"),
      },
    ]);
    rack.storage.overrides = [
      { bay: 1, level: 2, slot: 1, allowed: ["Toxic"] },
    ];
    expect(issues()).toEqual([]);
    delete rack.storage.overrides;
    store.storage = { allowed: ["Toxic"] };
    expect(issues()).toEqual([]);
    rack.storage.allowed = [];
    expect(issues()[0].field).toBe("conditions");
    delete rack.place.materialIds;
    expect(issues()).toEqual([]);
  });
  it("checks each pickup material against the linked mixer's approved outputs", () => {
    const { site, mixer, base, resin } = fixture();
    const wrong = previewMixerOutput(site, mixer, base.id).next;
    const pickup = wrong.assets.find((a) => a.kind === "outbound")!;
    const missing = expect.objectContaining({
      asset: wrong.assets[0],
      field: "approval",
      message: expect.stringContaining(resin.name),
    });
    expect(checkIntake(wrong).findings).toContainEqual(missing);
    pickup.place = {
      ...pickup.place!,
      materialId: base.id,
      material: base.name,
      materialIds: [base.id, resin.id],
    };
    expect(checkIntake(wrong).findings).toContainEqual(missing);
    const fixed = previewMixerOutput(wrong, wrong.assets[0], resin.id).next;
    expect(
      checkIntake(fixed).findings.filter((f) => f.field === "approval"),
    ).toEqual([]);
    delete wrong.products[0].steps[0].outputMaterialId;
    expect(
      checkIntake(wrong).findings.filter((f) => f.field === "approval"),
    ).toEqual([]);
  });
  it("prefers mapped Kanban supply and never routes through an incompatible store", () => {
    const { site, store, base, filler } = fixture();
    const bin = createAsset("kanban", site.assets);
    bin.place!.materialId = filler.id;
    const rack = createAsset("rack", site.assets);
    rack.place = {
      ...defaultPlace("rack"),
      materialId: base.id,
      material: base.name,
    };
    const generic = createAsset("rack", [rack]);
    site.assets.unshift(rack, generic, bin);
    expect(kanbanRoute(site, bin).source).toBe(store);
    delete store.place!.materialIds;
    expect(kanbanRoute(site, bin).source).toBe(generic);
    site.assets = site.assets.filter((a) => a !== generic);
    site.products.push({
      id: "p",
      name: "Mix",
      steps: [],
      links: [],
      flows: [
        {
          id: "restock",
          name: "Restock",
          kind: "material",
          method: "kanban",
          materialId: filler.id,
          from: { assetId: store.id },
          to: { assetId: bin.id },
        },
      ],
    });
    expect(kanbanRoute(site, bin).source).toBeUndefined();
  });
  it("preserves shared storage, delivery and pickup references on reopen and rename", () => {
    const { site, store, delivery, pickup, base, filler, resin } = fixture();
    const loaded = parseProject(JSON.stringify(site));
    expect(loaded).toEqual(site);
    expect(stockLocation(store, base.id)).toBe(true);
    expect(stockLocation(store, filler.id)).toBe(true);
    expect(stockLocation(store, resin.id)).toBe(false);
    const withGeneric = {
      ...loaded,
      assets: [createAsset("room", loaded.assets), ...loaded.assets],
    };
    expect(materialBlock("inventory", withGeneric).to).toBe(store.id);
    expect(materialUses(loaded, filler.id)).toEqual([
      store.name + " · Material location",
      delivery.name + " · Material location",
    ]);
    expect(materialUses(loaded, resin.id)).toEqual([
      pickup.name + " · Material location",
    ]);
    expect(openingQuantity(loaded, base, store.id)).toBe(0);
    expect(openingQuantity(loaded, filler, store.id)).toBe(0);
    const repaired = saveMaterial(loaded, { ...base, name: "Renamed" });
    expect(
      repaired.assets.find((a) => a.id === store.id)?.place?.material,
    ).toBe("Renamed");
    expect(
      checkIntake(repaired).findings.filter((f) => f.tab === 0 || f.tab === 4),
    ).toEqual([]);
  });
  it("routes missing links and unit conflicts to the affected fields, including a secondary material", () => {
    const { site, mixer, store, delivery, pickup, filler, resin } = fixture();
    delete store.place!.materialIds;
    filler.unit = "litres";
    resin.storage = "";
    delete pickup.place!.materialId;
    delete delivery.place!.machineId;
    expect(checkIntake(site).findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ asset: mixer, field: "approval" }),
        expect.objectContaining({
          label: filler.name,
          tab: 0,
          message: expect.stringContaining("compatible storage"),
        }),
        expect.objectContaining({ asset: delivery, field: "machine" }),
        expect.objectContaining({ asset: pickup, field: "material" }),
        expect.objectContaining({ materialId: resin.id, field: "storage" }),
      ]),
    );
    expect(materialUnitIssue(site, filler)).toBeUndefined();
    delivery.place!.machineId = mixer.id;
    expect(checkIntake(site).findings).toContainEqual(
      expect.objectContaining({
        materialId: filler.id,
        field: "unit",
        message: expect.stringContaining("requires kg"),
      }),
    );
    const fixed = saveMaterial(site, { ...filler, unit: "kg" });
    expect(checkIntake(fixed).findings.some((f) => f.field === "unit")).toBe(
      false,
    );
    expect(fixed.materials![1].quantity).toBe(80);
  });
  it("keeps generic stores and rejects dangling, duplicate and machine-bound storage", () => {
    const { site, store, mixer } = fixture();
    const generic = createAsset("room", []);
    expect(validPlace(generic, site)).toBe(true);
    expect(stockLocation(generic, "other")).toBe(true);
    store.place!.machineId = mixer.id;
    expect(validPlace(store, site)).toBe(false);
    delete store.place!.machineId;
    store.place!.materialIds!.push("missing");
    expect(validPlace(store, site)).toBe(false);
    store.place!.materialIds![2] = store.place!.materialId!;
    expect(validPlace(store, site)).toBe(false);
  });
  it("preserves existing recipe capacity when editing mixer data", () => {
    const { site, mixer } = fixture();
    mixer.recipes = [
      {
        productId: "p",
        stepId: "s",
        name: "Batch",
        inputs: [{ name: "Base", amount: 220, unit: "kg" }],
        phases: [],
      },
    ];
    expect(() =>
      updateRow(site, mixer, { capacity: { text: "219", status: "measured" } }),
    ).toThrow(/must fit every existing recipe/);
    expect(
      updateRow(site, mixer, { capacity: { text: "220", status: "measured" } })
        .assets[0].capacity,
    ).toBe(220);
  });
});
