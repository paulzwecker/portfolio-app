import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { materialFlow } from "./material-flow";
import { addInspectionGate } from "./receipt-rule";
import { inspectProcess } from "./week-process";
import { simulateProcess, validateProcess } from "./process-v7";
import { simulateWeek } from "./week-engine";
import { parseProject } from "./storage";
import type { InventoryPolicy } from "./inventory-policy";
import { planningReport } from "./production-plan";

function fixture() {
  const { site, plan, options } = baselineV7Study();
  const model = materialFlow(site, site.products[0]);
  Object.assign(
    model.blocks.find((b) => b.flowRole === "inventory")!,
    { materialId: "base", to: "stock", amount: 125 },
  );
  const graph = addInspectionGate(model, "receiving")!;
  const lab = graph.blocks.find((b) => b.outcomes)!;
  lab.minutes = 30;
  lab.maxMinutes = 30;
  lab.outcomes!.forEach((o, i) => (o.probability = i ? 0 : 100));
  site.workflows!.push({ id: "goods", name: "Receipt", graph });
  const binding = {
    stage: "receiving" as const,
    modelId: "goods",
    groupId: "receiving",
    releaseId: "",
  };
  const checked = inspectProcess(site, binding);
  expect(checked.issues).toEqual([]);
  const p: InventoryPolicy = {
    ...binding,
    releaseId: checked.exits.find((e) => !e.hold)!.id,
    inventoryId: "inventory",
    materialId: "base",
    locationId: "stock",
    opening: 0,
    inspectEvery: 5,
    suppliers: [
      { id: "A", qualified: true, previous: 0 },
      { id: "B", qualified: false, previous: 0 },
    ],
    confirmed: [{ id: "PO1", quantity: 200, arrival: 0 }],
  };
  site.inventory = [p];
  plan.orders = [{ ...plan.orders[0], batches: 1 }];
  return {
    site,
    plan,
    options,
    p,
    graph,
    lab,
    run: () => simulateWeek(site, plan, options),
  };
}

describe("Executable supplier checks", () => {
  it("a qualified supplier skips testing outside the sample and uses the same branch in trial and week", () => {
    const { site, plan, p, graph, run } = fixture();
    expect(validateProcess(site, graph)).toEqual([]);
    expect(parseProject(JSON.stringify(site)).inventory).toEqual(
      site.inventory,
    );
    for (const [previous, qualified, minutes] of [
      [0, true, 30],
      [4, true, 65],
      [1, false, 65],
    ] as const) {
      p.suppliers![0] = { id: "A", qualified, previous };
      const result = run();
      expect(result.issues).toEqual([]);
      const row = result.inventory![0];
      const single = simulateProcess(site, graph, {
        productId: site.products[0].id,
      });
      expect(single.issues).toEqual([]);
      expect(single.steps.find((s) => s.blockId === "issue")?.end).toBe(
        minutes,
      );
      expect(result.lots[0].stockUses![0].issuedAt).toBe(minutes);
      const tested = minutes === 65;
      expect(row.inspectionDue).toBe(tested);
      expect(
        row.inspection!.result.steps.find((s) => s.blockId === "inspection")
          ?.state,
      ).toBe(tested ? "done" : "skipped");
      expect(row.issued + row.remaining).toBeCloseTo(row.quantity);
    }
    expect(plan.orders).toHaveLength(1);
  });
  it("counts physical deliveries per supplier in arrival order, including unused lots and excluding stock", () => {
    const { p, run, plan } = fixture();
    plan.orders = [];
    p.opening = 200;
    p.confirmed = Array.from({ length: 7 }, (_, i) => ({
      id: "PO" + i,
      quantity: 200,
      arrival: 60 * (7 - i),
      supplierId: i === 3 ? "B" : "A",
    }));
    const result = run();
    expect(result.issues).toEqual([]);
    expect(
      result
        .inventory!.filter((r) => r.source !== "stock")
        .map((r) => [r.supplierId, r.deliveryNumber, r.inspectionDue]),
    ).toEqual([
      ["A", 1, false],
      ["A", 2, false],
      ["A", 3, false],
      ["B", 1, true],
      ["A", 4, false],
      ["A", 5, true],
      ["A", 6, false],
    ]);
    expect(result.inventory!.every((r) => !r.issued)).toBe(true);
  });
  it("rechecks the current graph, holds failed receipts and never lets the planner see the outcome", () => {
    const { site, p, plan, options, lab, graph } = fixture();
    const input = { site, plan, options, weeks: 1, backlog: false };
    const initial = planningReport(input);
    p.inspectEvery = 1;
    lab.outcomes!.forEach((o, i) => (o.probability = i === 1 ? 100 : 0));
    const failure = planningReport(input);
    expect(failure.issues).toEqual([]);
    expect(failure.run.inventory![0]).toMatchObject({
      status: "held",
      issued: 0,
    });
    expect(failure.run.lots[0].start).toBeUndefined();
    expect(failure.operations.map((o) => o.planned)).toEqual(
      initial.operations.map((o) => o.planned),
    );
    expect(
      simulateProcess(site, graph).steps.find((s) => s.blockId === "issue")!
        .state,
    ).toBe("skipped");
  });
  it("refuses a shared delivery decision based on an arbitrary customer's due date", () => {
    const { graph, run } = fixture();
    graph.blocks.find((b) => b.read === "inspectionDue")!.read = "orderDue";
    const outcome = run();
    expect(outcome.issues.join(" ")).toMatch(/several orders/);
    expect(outcome.inventory?.length ?? 0).toBe(0);
  });
  it("rejects ambiguous suppliers and invalid periods on reload", () => {
    const { site, p } = fixture();
    p.inspectEvery = 0;
    expect(() => parseProject(JSON.stringify(site))).toThrow();
    p.inspectEvery = 1;
    p.confirmed![0].supplierId = "gone";
    expect(() => parseProject(JSON.stringify(site))).toThrow();
  });
});
