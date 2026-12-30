import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { createAsset, emptySite } from "./example";
import { previewApproval, previewMixerOutput } from "./machines-approval";
import { blankMaterial } from "./materials";
import { normalizeDocument } from "./project-model";
import type { Site } from "./model";
import { outputLabel, qualificationGroups } from "./recipe-groups";
import { parseProject } from "./storage";

function resin(site: Site) {
  const m1 = site.assets.find((a) => a.id === "M1")!;
  const group = qualificationGroups(site, m1).find(
    (g) => outputLabel(site, g[0].step) === "Resin H1",
  )!;
  return [site, m1, group] as const;
}

describe("Material approval review", () => {
  it("approves a new kg output once without a recipe, supply permissions or demand", () => {
    const mixer = { ...createAsset("mixer", []), capacity: 280 };
    const resin = {
      ...blankMaterial(),
      name: "R1",
      container: "Drum",
      quantity: 80,
    };
    const site = { ...emptySite(), assets: [mixer], materials: [resin] };
    const review = previewMixerOutput(site, mixer, resin.id);
    expect(site.products).toHaveLength(0);
    expect(review).toMatchObject({
      action: "Approve material",
      material: "R1",
      newOperation: "Mix R1",
      permissions: 0,
      before: 0,
      after: 0,
      recipes: [],
    });
    const reopened = normalizeDocument(
      JSON.parse(JSON.stringify({ site: review.next })),
    );
    expect(reopened).toEqual({ site: review.next });
    const saved = reopened.site;
    expect(saved.assets[0]).toEqual(mixer);
    expect(saved.products).toMatchObject([
      {
        links: [],
        steps: [
          {
            outputMaterialId: resin.id,
            machines: [mixer.id],
            inputs: [],
            phases: [],
          },
        ],
      },
    ]);
    expect(() => previewMixerOutput(saved, saved.assets[0], resin.id)).toThrow(
      /existing/,
    );
    const second = createAsset("mixer", saved.assets);
    const shared = { ...saved, assets: [...saved.assets, second] };
    const group = qualificationGroups(shared, second)[0];
    const added = previewApproval(shared, second, group, true).next;
    expect(added.products).toHaveLength(1);
    expect(added.products[0].steps[0].machines).toEqual([mixer.id, second.id]);
    expect(added.assets[1].recipes).toBeUndefined();
    const removed = previewApproval(
      added,
      second,
      qualificationGroups(added, second)[0],
      false,
    );
    expect(removed.next).toEqual(shared);
  });
  it("rejects unknown materials, incompatible units and unusable mixer capacities", () => {
    const mixer = createAsset("mixer", []);
    const output = {
      ...blankMaterial(),
      name: "R1",
      container: "Can",
      unit: "L",
    };
    const site = { ...emptySite(), assets: [mixer], materials: [output] };
    expect(() => previewMixerOutput(site, mixer, "unknown")).toThrow(
      /existing/,
    );
    expect(() => previewMixerOutput(site, mixer, output.id)).toThrow(/kg/);
    output.unit = "kg";
    mixer.capacity = 0;
    expect(() => previewMixerOutput(site, mixer, output.id)).toThrow(
      /maximum batch/,
    );
    expect(site.products).toEqual([]);
  });
  it("shows M1 losses before the edit and restores the exact batch and original supply pairs after review", () => {
    const { site, plan } = baselineV7Study();
    const snapshot = structuredClone(site);
    const remove = previewApproval(...resin(site), false, plan);
    expect(site).toEqual(snapshot);
    expect(remove).toMatchObject({
      action: "Remove approval",
      before: 71,
      after: 63,
      permissions: 16,
      orders: ["A09", "A10", "A11", "A12"],
    });
    expect(
      remove.recipes[0].inputs.reduce((n, i) => n + i.amount, 0),
    ).toBeCloseTo(200);
    const restore = previewApproval(...resin(remove.next), true, plan, site);
    expect(restore).toMatchObject({
      action: "Restore approval",
      before: 63,
      after: 71,
      permissions: 16,
      orders: ["A09", "A10", "A11", "A12"],
    });
    expect(restore.next).toEqual(snapshot);
    expect(parseProject(JSON.stringify(restore.next))).toEqual(snapshot);
  });

  it("never revives permissions or stale recipes when the previous change differs", () => {
    const { site, plan } = baselineV7Study();
    const remove = previewApproval(...resin(site), false, plan);
    const edited = {
      ...remove.next,
      products: remove.next.products.map((p, i) =>
        i === 0 ? { ...p, name: "Updated product" } : p,
      ),
    };
    const enable = previewApproval(...resin(edited), true, plan, site);
    expect(enable.action).toBe("Approve material");
    expect(enable.permissions).toBe(0);
    expect(enable.next.products[0].name).toBe("Updated product");
    expect(
      enable.recipes[0].inputs.reduce((n, i) => n + i.amount, 0),
    ).toBeCloseTo(280);
    const fresh = previewApproval(...resin(remove.next), true, plan);
    expect(fresh.action).toBe("Approve material");
    expect(fresh.orders).toEqual([]);
  });
});
