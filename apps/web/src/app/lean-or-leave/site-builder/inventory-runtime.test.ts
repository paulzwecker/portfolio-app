import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { processCoverage } from "./process-coverage";
import { materialFlow } from "./material-flow";
import { inspectProcess } from "./week-process";
import { simulateProcess } from "./process-v7";
import { planningReport } from "./production-plan";
import { departmentStaff } from "./department-staff";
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
  return { site, plan, policy, lab, run, graph, options };
}

describe("Material-linked calendar", () => {
  it("distinguishes an active receipt, a ledger decision and an unlinked copy", () => {
    const { site, graph, plan, lab } = fixture();
    const available = graph.blocks.find((b) => b.flowRole === "available")!;
    expect(processCoverage(site, graph, "goods", lab, plan).label).toBe(
      "Linked to week",
    );
    expect(processCoverage(site, graph, "goods", available, plan).label).toBe(
      "Inventory rule",
    );
    expect(processCoverage(site, graph, "copy", lab, plan).label).toBe(
      "Process test",
    );
    const inverted = structuredClone(site);
    const invalid = inverted.workflows!.find((w) => w.id === "goods")!.graph;
    for (const edge of invalid.edges.filter((e) => e.from === available.id))
      edge.when = edge.when === "yes" ? "no" : "yes";
    expect(
      processCoverage(inverted, invalid, "goods", available, plan).label,
    ).toBe("Check weekly link");
  });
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
  it("never picks a reserved opening lot before order release or backdates oven work", () => {
    const { policy, plan, run } = fixture();
    policy.opening = 2000;
    plan.orders = [{ ...plan.orders[0], release: 1200, batches: 1 }];
    const result = run();
    expect(result.issues).toEqual([]);
    const lot = result.lots[0];
    const issued = lot.stockUses![0].issuedAt!;
    expect(lot.stockRuns![0].started).toBeGreaterThanOrEqual(1200);
    expect(issued).toBeGreaterThanOrEqual(1215);
    const oven = result.support!.events.find((e) =>
      e.resource.startsWith("Oven slot"),
    )!;
    expect(oven.start).toBeGreaterThanOrEqual(issued);
    expect(lot.start).toBeGreaterThanOrEqual(oven.end);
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

function approvalFlow() {
  const flow = fixture();
  const { site, graph, plan } = flow;
  site.materials!.find((m) => m.id === "base")!.deliveryLeadDays = 0;
  plan.orders = [{ ...plan.orders[0], batches: 1 }];
  graph.blocks.push({
    id: "approval",
    groupId: "flow",
    kind: "activity",
    name: "Purchase approval",
    minutes: 120,
    people: 1,
  });
  graph.edges.find((e) => e.from === "open" && e.when === "no")!.to =
    "approval";
  graph.edges.push({ from: "approval", to: "purchase", kind: "information" });
  return flow;
}

describe("Purchase execution from editable material branches", () => {
  it("executes a new 120 minute approval in the single trial and the calendar", () => {
    const { site, graph, run } = approvalFlow();
    const trial = simulateProcess(site, graph);
    expect(trial.issues).toEqual([]);
    expect(trial.steps.find((s) => s.blockId === "issue")?.end).toBe(185);
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.inventory?.[0].approval?.released).toBe(true);
    expect(result.inventory?.[0].arrival).toBe(120);
    expect(result.lots[0].stockUses![0].issuedAt).toBe(185);
    expect(
      result.events.find((e) => e.blockId === "approval")?.processOwner,
    ).toBe("Purchasing");
  });
  it("holds the purchase for purchasing staff and never charges a production operator", () => {
    const { site, run } = approvalFlow();
    site.departmentStaff = departmentStaff(site);
    site.departmentStaff.Purchasing.Früh = 0;
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.inventory?.[0].arrival).toBeGreaterThanOrEqual(480 + 120);
  });
  it("skips purchase approvals on confirmed deliveries", () => {
    const { policy, run } = approvalFlow();
    policy.confirmed = [{ id: "open", quantity: 2000, arrival: 15 }];
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.inventory?.[0].approval).toBeUndefined();
    expect(result.lots[0].stockUses![0].issuedAt).toBe(80);
  });
  it.each(["available", "open"])(
    "blocks swapped %s outputs in trial and week",
    (id) => {
      const { site, graph, run } = fixture();
      for (const edge of graph.edges.filter((e) => e.from === id))
        edge.when = edge.when === "yes" ? "no" : "yes";
      const trial = simulateProcess(site, graph);
      expect(trial.issues.join(" ")).toMatch(/Connect (No|Yes)/);
      expect(trial.complete).toBe(false);
      const result = run();
      expect(result.issues.join(" ")).toMatch(/Connect (No|Yes)/);
      expect(result.lots).toEqual([]);
    },
  );
  it("never receives from a disconnected putaway", () => {
    const { site, graph, run } = fixture();
    graph.edges = graph.edges.filter((e) => e.to !== "putaway");
    expect(simulateProcess(site, graph).issues.join(" ")).toContain("Putaway");
    expect(run().issues.join(" ")).toContain("Putaway");
  });
  it("honours a delayed delivery even when approval completes first", () => {
    const { site, graph, policy, run } = approvalFlow();
    policy.delayHours = 3;
    const trial = simulateProcess(site, graph);
    expect(trial.steps.find((s) => s.blockId === "issue")?.end).toBe(245);
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.inventory?.[0].approval?.started).toBe(0);
    expect(result.inventory?.[0].arrival).toBe(180);
    expect(result.lots[0].stockUses![0].issuedAt).toBe(245);
  });
  it("forecasts a supplier promise without seeing the inspection result or future delay", () => {
    const { site, plan, options, policy, lab } = approvalFlow();
    policy.confirmed = [{ id: "expected", quantity: 2000, arrival: 90 }];
    const input = { site, plan, options, weeks: 1, backlog: false };
    const normal = planningReport(input);
    expect(normal.issues).toEqual([]);
    expect(normal.operations.find((o) => o.step === "mix")?.plannedStart).toBe(
      90,
    );
    expect(normal.run.lots[0].start).toBeDefined();
    policy.delayHours = 5;
    lab.outcomes!.forEach((r, i) => (r.probability = i === 1 ? 100 : 0));
    const failed = planningReport(input);
    expect(failed.issues).toEqual([]);
    expect(failed.run.inventory?.[0].status).toBe("held");
    expect(failed.run.lots[0].start).toBeUndefined();
    expect(failed.operations.map((o) => o.planned)).toEqual(
      normal.operations.map((o) => o.planned),
    );
    policy.confirmed[0].arrival = 300;
    expect(
      planningReport(input).operations.find((o) => o.step === "mix")
        ?.plannedStart,
    ).toBe(300);
  });
  it("explains unsupported work on unscheduled ledger lookups", () => {
    const { graph, run } = fixture();
    graph.blocks.find((b) => b.flowRole === "demand")!.minutes = 120;
    expect(run().issues.join(" ")).toContain("Move timed work");
  });
});
