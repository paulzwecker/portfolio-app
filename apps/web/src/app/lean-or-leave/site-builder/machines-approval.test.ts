import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { previewApproval } from "./machines-approval";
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
