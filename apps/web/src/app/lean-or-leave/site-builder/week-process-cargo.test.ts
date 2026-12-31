import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import type { ProcessGraph } from "./process-v7";
import { simulateWeek } from "./week-engine";
import { compileProcesses, inspectProcess } from "./week-process";

function missingUnit() {
  const { site, plan, options } = baselineV7Study();
  const material = site.materials!.find((m) => m.id === "base")!;
  const graph: ProcessGraph = {
    groups: [
      { id: "in", name: "Inbound" },
      { id: "other", name: "Inspection" },
    ],
    blocks: [
      {
        id: "unload",
        name: "Unload shipment",
        groupId: "in",
        kind: "activity",
        minutes: 5,
        cargo: [
          {
            id: "D1",
            lot: "L1",
            carrierId: "P1",
            materialId: material.id,
            container: material.container,
            unit: material.unit,
            expected: material.quantity,
            actual: 0,
          },
        ],
      },
      {
        id: "inspect",
        name: "Inspect material",
        groupId: "other",
        kind: "activity",
        minutes: 3,
      },
    ],
    edges: [],
  };
  site.workflows!.push({ id: "yard", name: "Yard", graph });
  const binding = {
    modelId: "yard",
    groupId: "in",
    releaseId: "unload",
    stage: "receiving" as const,
  };
  plan.orders = plan.orders.slice(0, 1);
  return { site, plan, options, binding };
}

describe("Manifest boundaries in the plant week", () => {
  it("does not grant credit for a full purchase on completion of a missing unit check", () => {
    const { site, plan, options, binding } = missingUnit();
    site.inventory = [
      {
        ...binding,
        locationId: "stock",
        materialId: "base",
        opening: 0,
        confirmed: [{ id: "L1", quantity: 2000, arrival: 25 }],
      },
    ];
    plan.orders = [];
    const week = simulateWeek(site, plan, options);
    expect(
      week.inventory?.filter((r) => r.status === "released") ?? [],
    ).toHaveLength(0);
    expect(week.issues).toContainEqual(
      expect.stringContaining("standalone delivery"),
    );
  });

  it("keeps the manifest on a delivery while permitting separate production checks from the same model", () => {
    const { site, plan, binding } = missingUnit();
    const [order] = plan.orders;
    order.process = { ...binding, deliveryId: "L1" };
    const { issues, models } = compileProcesses(site, plan);
    expect(issues).toContainEqual(
      expect.stringContaining("standalone delivery"),
    );
    expect(models.get(order)?.has("receiving")).toBe(false);
    expect(
      inspectProcess(site, { ...binding, stage: "film" }).issues,
    ).toContainEqual(expect.stringContaining("standalone delivery"));
    expect(
      inspectProcess(site, { ...binding, stage: "delivery" }).issues,
    ).toEqual([]);
    expect(
      inspectProcess(site, {
        ...binding,
        groupId: "other",
        releaseId: "inspect",
      }).issues,
    ).toEqual([]);
  });
});
