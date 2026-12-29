import { describe, expect, it } from "vitest";
import { legacyCampus } from "./campus";
import { upgradeSite } from "./recipe-upgrade";
import { weekRoutes } from "./week-routes";
import { exampleSite, createAsset, emptySite } from "./example";
import { saveMaterial, materialUses, removeMaterial } from "./materials";
import { capacityCheck, batchContainers } from "./places";
import { copyRecipe } from "./recipes";
import { duplicateProduct } from "./process-helpers";
import { withoutAsset } from "./model";
import { parseProject } from "./storage";

describe("plant material balances", () => {
  it("keeps slot material links on rename and removes the supply rule with its equipment", () => {
    const site = emptySite();
    const mixer = createAsset("mixer", [], "mix");
    const rack = createAsset("rack", [], "shelf");
    const material = exampleSite().materials!.find((m) => m.id === "h1")!;
    site.materials = [material];
    site.assets = [mixer, rack];
    rack.x = 30;
    rack.storage = {
      layout: { bays: 2, levels: 2, slots: 2 },
      uses: [
        {
          bay: 1,
          level: 1,
          slot: 2,
          role: "kanban",
          place: {
            machineId: mixer.id,
            materialId: material.id,
            material: material.name,
            occupied: 0,
            incoming: 0,
            reorderAt: 0,
            replenishment: { unitsPerSlot: 80, leadMinutes: 20 },
          },
        },
      ],
    };
    expect(removeMaterial(site, material.id)).toBe(site);
    const renamed = saveMaterial(site, { ...material, name: "Updated resin" });
    expect(renamed.assets[1].storage?.uses?.[0].place.material).toBe(
      "Updated resin",
    );
    const saved = parseProject(JSON.stringify(withoutAsset(renamed, mixer.id)));
    const ref = saved.assets[0].storage!.uses![0].place;
    expect(ref.materialId).toBe(material.id);
    expect(ref.machineId).toBeUndefined();
    expect(ref.replenishment).toBeUndefined();
  });

  it("binds every example ingredient to the catalog, including film and tape rolls", () => {
    const site = exampleSite();
    for (const p of site.products)
      for (const step of p.steps)
        for (const item of step.inputs) {
          expect(
            site.materials?.find((m) => m.id === item.materialId),
          ).toMatchObject({ name: item.name, unit: item.unit });
        }
  });
  it("uses whole slots and keeps planned loads distinct from current stock", () => {
    const site = exampleSite();
    const ab = site.assets.find((a) => a.id === "AB1")!;
    expect(capacityCheck(4, ab.place!).missing).toBe(1);
    expect(capacityCheck(5, ab.place!)).toEqual({
      free: 5,
      missing: 0,
      remaining: 0,
      replenish: false,
    });
    expect(ab.place!.occupied).toBe(0);
    const kb = site.assets.find((a) => a.id === "KB")!;
    expect(capacityCheck(4, kb.place!).replenish).toBe(true);
    expect(capacityCheck(4, { ...kb.place!, occupied: 2 }).replenish).toBe(
      false,
    );
    expect(batchContainers(507, 8.45)).toBe(60);
    expect(batchContainers(507.01, 8.45)).toBe(61);
    expect(batchContainers(1, 100)).toBe(1);
  });

  it("renames only ID-linked references, protects used materials and copies overrides independently", () => {
    const site = exampleSite(),
      comet = site.products[0];
    const film = site.assets.find((a) => a.id === "F1")!;
    const override = copyRecipe(film, comet.id, comet.steps[1]);
    override.inputs[0].amount = 51.25;
    film.recipes = [override];
    const h1 = site.materials!.find((m) => m.id === "h1")!;
    expect(materialUses(site, h1.id)).toHaveLength(8);
    expect(removeMaterial(site, h1.id)).toBe(site);
    const duplicate = duplicateProduct(site, comet, "Test");
    const updated = saveMaterial(duplicate, {
      ...h1,
      name: "New",
      quantity: 75,
    });
    expect(updated.products[0].steps[1].inputs[0].name).toBe("New");
    expect(updated.assets.find((a) => a.id === "AB1")?.place?.material).toBe(
      "New",
    );
    const copies = updated.assets.find((a) => a.id === "F1")!.recipes!;
    expect(copies[1]).toMatchObject({
      productId: updated.products[2].id,
      stepId: updated.products[2].steps[1].id,
    });
    expect(copies[1].inputs[0]).toMatchObject({
      name: "New",
      amount: 51.25,
      materialId: "h1",
    });
    expect(copies[1].phases).not.toBe(copies[0].phases);
    expect(override.inputs[0].name).toBe("Resin H1");
    expect(parseProject(JSON.stringify(updated))).toEqual(updated);
  });

  it("clears location references while preserving the other settings", () => {
    const result = withoutAsset(withoutAsset(exampleSite(), "M3"), "lab");
    const p = result.assets.find((a) => a.id === "AB1")!.place!;
    expect(p.machineId).toBeUndefined();
    expect(p.materialId).toBe("h1");
    expect(result.products[0].steps[0].sample?.labId).toBeUndefined();
    expect(parseProject(JSON.stringify(result))).toEqual(result);
  });

  it("reads legacy free-text projects without new fields", () => {
    const site = exampleSite();
    site.assets = site.assets.filter(
      (a) => a.kind !== "inbound" && a.kind !== "outbound",
    );
    delete site.materials;
    for (const a of site.assets) {
      delete a.place;
      delete a.changeovers;
    }
    for (const p of site.products) delete p.flows;
    for (const p of site.products)
      for (const step of p.steps) {
        delete step.sample;
        for (const i of step.inputs) delete i.materialId;
      }
    expect(parseProject(JSON.stringify(site))).toEqual(site);
  });

  it("rejects inconsistent assignments and invalid timing, slot and container data", () => {
    const site = exampleSite();
    const invalid = () =>
      expect(() => parseProject(JSON.stringify(site))).toThrow();
    const m = site.materials![0];
    for (const patch of [
      { outtime: 0 },
      { thaw: -1 },
      { warm: -1 },
      { quantity: 0 },
      { name: "Resin H1" },
      { container: "" },
      { hazards: [""] },
    ]) {
      const copy = { ...m, ...patch };
      site.materials![0] = copy;
      invalid();
    }
    site.materials![0] = m;
    const kb = site.assets.find((a) => a.id === "KB")!;
    const before = kb.place!;
    for (const patch of [
      { machineId: "lab" },
      { materialId: "h2" },
      { occupied: 5 },
      { incoming: -1 },
      { reorderAt: 4 },
    ]) {
      kb.place = { ...before, ...patch };
      invalid();
    }
    kb.place = before;
    kb.changeovers = [];
    invalid();
    delete kb.changeovers;
    site.products[0].steps[0].sample!.labId = "M3";
    invalid();
  });
});

it("keeps the matrix independent of a resin display name before and after the V6 upgrade", () => {
  const old = legacyCampus();
  const named = saveMaterial(old, {
    ...old.materials!.find((m) => m.id === "h1")!,
    name: "Alpha",
  });
  const site = upgradeSite(named);
  const h1 = site.materials!.find((m) => m.id === "h1")!;
  expect(h1.resinSystem).toBe("H1");
  const h4 = site.materials!.find((m) => m.id === "h4")!;
  const renamed = saveMaterial(saveMaterial(site, { ...h4, name: "Titan" }), {
    ...h1,
    name: "Neue Label",
  });
  const { routes, sales } = weekRoutes(parseProject(JSON.stringify(renamed)));
  expect(sales[0].resin).toBe("H4");
  expect(routes.find((r) => r.upper.material.id === "h1")!.resin).toBe("H1");
  const changed = saveMaterial(site, { ...h1, resinSystem: "Alpha" });
  expect(
    weekRoutes(changed).routes.find((r) => r.upper.material.id === "h1")!.resin,
  ).toBe("Alpha");
  h1.resinSystem = " ";
  expect(() => parseProject(JSON.stringify(site))).toThrow(/Material master/);
});
