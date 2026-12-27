import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { materialFlow } from "./material-flow";
import { inspectProcess } from "./week-process";
import { simulateWeek } from "./week-engine";
import { parseProject } from "./storage";
import type { InventoryPolicy } from "./inventory-policy";

function fixture() {
  const { site, plan, options } = baselineV7Study();
  const graph = materialFlow(site, site.products[0]);
  const stock = graph.blocks.find((b) => b.flowRole === "inventory")!;
  stock.materialId = "base";
  stock.to = "stock";
  const lab = graph.blocks.find((b) => b.outcomes)!;
  lab.minutes = 30;
  lab.maxMinutes = 30;
  lab.outcomes!.forEach((r, i) => (r.probability = i ? 0 : 100));
  site.workflows!.push({ id: "goods", name: "Material flow", graph });
  const binding = {
    stage: "receiving" as const,
    modelId: "goods",
    groupId: "receiving",
    releaseId: "",
  };
  const inspected = inspectProcess(site, binding);
  expect(inspected.issues).toEqual([]);
  const policy: InventoryPolicy = {
    ...binding,
    releaseId: inspected.exits.find((e) => !e.hold)!.id,
    inventoryId: stock.id,
    materialId: "base",
    locationId: "stock",
    opening: 0,
  };
  site.inventory = [policy];
  plan.orders = plan.orders.slice(0, 2);
  const run = () => simulateWeek(site, plan, options);
  return { site, plan, policy, lab, run };
}

describe("Material-linked calendar", () => {
  it("releases a pooled purchase before the week and picks for each Comet batch once", () => {
    const { site, run } = fixture();
    expect(parseProject(JSON.stringify(site)).inventory).toEqual(
      site.inventory,
    );
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.inventory).toHaveLength(1);
    const [row] = result.inventory!;
    expect(row.status).toBe("released");
    expect(row.readyAt).toBe(row.arrival + 50);
    expect(row.readyAt).toBeLessThan(0);
    expect(result.lots).toHaveLength(4);
    expect(
      result.lots.every(
        (l) =>
          l.stockUses?.[0]?.lotId === row.id && l.stockUses[0].issuedAt! >= 15,
      ),
    ).toBe(true);
    expect(result.events.every((e) => e.start >= 0)).toBe(true);
    expect(row.issued).toBeGreaterThan(0);
    expect(row.issued + row.remaining).toBeCloseTo(row.quantity);
  });
  it("does not re-test released opening stock, even if the inspection would fail", () => {
    const { policy, run, lab } = fixture();
    policy.opening = 2000;
    lab.outcomes!.forEach((r, i) => (r.probability = i === 1 ? 100 : 0));
    const result = run();
    expect(result.inventory).toHaveLength(1);
    expect(result.inventory![0].inspection).toBeUndefined();
    expect(result.lots.every((l) => l.batchEnd !== undefined)).toBe(true);
  });
  it("receives an open purchase once, then wakes every reservation after a delayed release", () => {
    const { policy, run } = fixture();
    policy.confirmed = [{ id: "WE-001", quantity: 2000, arrival: 60 }];
    policy.delayHours = 2;
    const result = run();
    expect(result.inventory).toHaveLength(1);
    expect(result.inventory![0]).toMatchObject({
      arrival: 180,
      readyAt: 230,
      status: "released",
    });
    expect(
      result.events.filter((e) => e.label === "Laboratory test"),
    ).toHaveLength(1);
    for (const l of result.lots)
      expect(l.stockUses![0].issuedAt).toBeGreaterThanOrEqual(245);
  });
  it("carries a busy lab across Monday 06:00 and holds only the affected consumers", () => {
    const { policy, run, lab } = fixture();
    policy.opening = 180;
    policy.confirmed = [{ id: "WE-002", quantity: 2000, arrival: -20 }];
    lab.outcomes!.forEach((r, i) => (r.probability = i === 1 ? 100 : 0));
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.inventory!.find((r) => r.inspection)?.status).toBe("held");
    expect(result.lots[0].batchEnd).toBeDefined();
    expect(result.lots[1].status).toBe("blocked");
    expect(result.inventory!.find((r) => r.inspection)?.issued).toBe(0);
  });
  it("processes a confirmed truck independently of production", () => {
    const { policy, plan, run } = fixture();
    policy.confirmed = [{ id: "WE-002", quantity: 2000, arrival: 25 }];
    plan.orders = [];
    const result = run();
    expect(result.inventory?.[0]).toMatchObject({
      status: "released",
      readyAt: 75,
      issued: 0,
    });
    expect(result.lots).toHaveLength(0);
    expect(result.totalOrders).toBe(0);
  });
  it("keeps a short shelf life usable at call-off, and checks expiry again after picking", () => {
    const { policy, run } = fixture();
    policy.shelfLifeHours = 24;
    const valid = run();
    expect(valid.inventory![0].arrival).toBe(-720);
    expect(valid.lots[0].stockUses![0].issuedAt).toBeDefined();
    policy.shelfLifeHours = 1;
    policy.confirmed = [{ id: "SHORT", quantity: 2000, arrival: 0 }];
    const expired = run();
    expect(expired.inventory![0]).toMatchObject({
      status: "expired",
      issued: 0,
    });
    expect(expired.lots[0].reason).toMatch(/Shelf life expired/);
  });
  it("detects conflicting Kanban supply and avoids consuming an input twice", () => {
    const { site, run } = fixture();
    const store = site.assets.find((a) => a.id === "stock")!;
    site.assets.push({
      ...store,
      id: "kanban-test",
      kind: "kanban",
      place: {
        materialId: "base",
        material: "Base resin",
        machineId: "M1",
        occupied: 1,
        incoming: 0,
        reorderAt: 1,
        replenishment: { unitsPerSlot: 100, leadMinutes: 15 },
      },
    });
    expect(run().issues.join(" ")).toContain(
      "already supplies this input through Kanban",
    );
  });
  it("refuses to skip consumption when the stock unit no longer matches the recipe", () => {
    const { site, run } = fixture();
    site.materials!.find((m) => m.id === "base")!.unit = "drums";
    const result = run();
    expect(result.issues.join(" ")).toMatch(/Check material and unit/);
    expect(result.lots).toEqual([]);
  });
  it("uses the chosen receipt group for an independent inventory node with standard supply", () => {
    const { site, run } = fixture();
    const model = site.workflows!.find((w) => w.id === "goods")!;
    for (const b of model.graph.blocks)
      if (b.flowRole !== "inventory") delete b.flowRole;
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.inventory?.[0].issued).toBeGreaterThan(0);
    expect(result.lots[0].stockRuns).toBeUndefined();
  });
  it("rejects invalid quantities, duplicate bindings and a dangling process", () => {
    const { site, policy, run } = fixture();
    expect(() =>
      parseProject(JSON.stringify({ ...site, inventory: [policy, policy] })),
    ).toThrow(/inventory/);
    expect(() =>
      parseProject(
        JSON.stringify({ ...site, inventory: [{ ...policy, opening: -1 }] }),
      ),
    ).toThrow(/inventory/);
    policy.groupId = "removed";
    expect(run().issues[0]).toMatch(/missing receiving/);
  });
});
