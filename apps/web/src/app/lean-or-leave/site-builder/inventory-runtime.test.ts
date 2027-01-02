import { describe, expect, it } from "vitest";
import { dynamicMaterialsStudy } from "./week-dynamic.fixture";
import { filmReuseStudy } from "./week-reuse.fixture";
import { baselineV7Study } from "./baseline-v7";
import { createAsset } from "./example";
import { materialTrial } from "./material-trial";
import { materialFit } from "./material-fit";
import { openingQuantity } from "./inventory-ledger";
import {
  inventoryIssue,
  openingLimit,
  stockLocation,
} from "./inventory-policy";
import { plannedPurchases } from "./procurement-plan";
import { supplySlots, syncStorage } from "./storage-layout";
import { defaultPlace } from "./places";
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

describe("Stored material eligibility across a plant revision", () => {
  function stored() {
    const { site, plan, run, policy, graph } = fixture();
    const rack = createAsset("rack", site.assets, "r1");
    rack.name = "Rack R1";
    rack.storage = {
      temperatureC: 20,
      layout: { bays: 2, levels: 2, slots: 2 },
    };
    site.assets.push(rack);
    const material = site.materials!.find((m) => m.id === "base")!;
    material.minTemperatureC = 15;
    material.maxTemperatureC = 24;
    material.quantity = 100;
    material.containersPerSlot = 4;
    material.carrier = {
      kind: "euro-pallet",
      widthMm: 1200,
      depthMm: 800,
      heightMm: 1100,
      grossKg: 420,
    };
    policy.opening = 3200;
    policy.locationId = rack.id;
    graph.blocks.find((b) => b.id === policy.inventoryId)!.to = rack.id;
    return { site, plan, run, rack, material, policy };
  }

  it("uses the same room capacity before and after the first settings edit", () => {
    const { site, rack, material, policy, run, plan } = stored();
    const room = createAsset("room", site.assets, rack.id);
    room.capacity = 1;
    site.assets[site.assets.indexOf(rack)] = room;
    expect(room.storage).toBeUndefined();
    expect(openingLimit(site, room, material)).toBe(400);
    const issue = inventoryIssue(site, policy);
    expect(issue).toMatch(/3200 kg saved, 400 kg fit/);
    expect(plannedPurchases(site, [plan]).issues).toContain(issue);
    expect(run().issues).toContain(issue);
    const loaded = parseProject(JSON.stringify(site));
    expect(loaded.inventory![0].opening).toBe(3200);
    expect(inventoryIssue(loaded, loaded.inventory![0])).toBe(issue);
    room.storage = { heightM: 6 };
    expect(openingLimit(site, room, material)).toBe(400);
    expect(inventoryIssue(site, policy)).toBe(issue);
    room.capacity = 8;
    expect(inventoryIssue(site, policy)).toBeUndefined();
    expect(run().inventory).toMatchObject([{ source: "stock", issued: 500 }]);
  });

  it.each(["height", "temperature", "permissions", "reservation"])(
    "keeps recorded stock but prevents reservations and issues after a %s conflict",
    (conflict) => {
      const { site, plan, run, rack, material, policy } = stored();
      const slots = () =>
        materialFit(site, material).locations.find((l) => l.asset === rack)
          ?.slots ?? 0;
      const purchases = () => plannedPurchases(site, [plan]);
      const original = structuredClone({ material, rack });
      expect(slots()).toBe(8);
      expect(openingLimit(site, rack, material)).toBe(3200);
      expect(run().inventory).toMatchObject([
        { source: "stock", quantity: 3200, issued: 500 },
      ]);

      if (conflict === "height") material.carrier!.heightMm = 1600;
      if (conflict === "temperature") rack.storage!.temperatureC = -18;
      if (conflict === "permissions") material.hazards = ["Toxic"];
      if (conflict === "reservation")
        rack.place = {
          ...defaultPlace("rack"),
          materialId: "add",
          material: "Additive",
        };

      expect(slots()).toBe(0);
      expect(stockLocation(rack, material.id, site)).toBe(false);
      expect(openingQuantity(site, material)).toBe(0);
      expect(openingLimit(site, rack, material)).toBe(0);
      const issue = inventoryIssue(site, policy);
      expect(issue).toMatch(/Base resin.*Rack R1.*compatible/);
      const blocked = purchases();
      expect(blocked.issues).toContain(issue);
      expect(blocked.lots.some((l) => l.materialId === material.id)).toBe(
        false,
      );
      expect(
        simulateProcess(
          site,
          site.workflows!.find((w) => w.id === "goods")!.graph,
        ).issues,
      ).toContain(issue);
      const result = run();
      expect(result.issues).toContain(issue);
      expect(result.lots).toEqual([]);
      expect(result.inventory).toBeUndefined();
      expect(parseProject(JSON.stringify(site)).inventory![0].opening).toBe(
        3200,
      );

      Object.assign(material, original.material);
      delete rack.place;
      Object.assign(rack, original.rack);
      expect(purchases().issues).toEqual([]);
      expect(run().inventory).toMatchObject([{ source: "stock", issued: 500 }]);
      policy.opening = 0;
      expect(run().inventory).toMatchObject([
        { source: "purchase", issued: 500 },
      ]);
    },
  );

  it("scopes process trial stock without severing the room link or counting unrelated racks", () => {
    const { site, material, rack, policy } = stored();
    const room = createAsset("room", site.assets, "storage");
    room.storage = { temperatureC: 20, allowed: ["Toxic"] };
    material.hazards = ["Toxic"];
    rack.storage = { layout: rack.storage!.layout, parentId: room.id };
    rack.place = {
      ...defaultPlace("rack"),
      occupied: 2,
      materialId: material.id,
    };
    const external = {
      ...rack,
      id: "external",
      storage: { allowed: ["Toxic"] },
    };
    const nested = syncStorage({
      ...site,
      assets: [...site.assets, room, external],
    });
    const graph = nested.workflows!.find((w) => w.id === "goods")!.graph;
    const trialStock = () =>
      materialTrial(nested, graph).get("inventory")?.reason;
    expect(trialStock()).toContain("3200 kg on hand");
    delete policy.opening;
    expect(trialStock()).toContain("800 kg on hand");
    delete nested.inventory;
    graph.blocks.find((b) => b.id === policy.inventoryId)!.to = room.id;
    expect(trialStock()).toContain("800 kg on hand");
    expect(openingQuantity(nested, material)).toBe(1600);
  });

  it("counts inherited overrides, mixed usage and drum quantities identically for the rack and room", () => {
    const { site, material, rack, policy, plan } = stored();
    const room = createAsset("room", site.assets, "room-r1");
    room.storage = { temperatureC: -18, allowed: ["Toxic"] };
    material.hazards = ["Toxic"];
    rack.storage = {
      layout: rack.storage!.layout,
      parentId: room.id,
      overrides: [
        { level: 1, temperatureC: 15 },
        { level: 1, bay: 1, slot: 1, allowed: [] },
        { bay: 2, level: 2, slot: 1, temperatureC: 24 },
      ],
      uses: [
        {
          level: 1,
          bay: 2,
          slot: 2,
          role: "inbound",
          place: defaultPlace("inbound"),
        },
      ],
    };
    const nested = syncStorage({ ...site, assets: [...site.assets, room] });
    const supply = nested.assets.at(-1)!;
    expect(
      materialFit(nested, material).locations.find((l) => l.asset === rack),
    ).toMatchObject({ slots: 3, handoffSlots: 1 });
    expect(supplySlots(nested, supply, material)).toBe(3);
    expect(openingLimit(nested, supply, material)).toBe(1200);
    expect(openingLimit(nested, rack, material)).toBe(1200);
    const blocked = plannedPurchases(nested, [plan]);
    expect(blocked.issues[0]).toMatch(/3200 kg saved, 1200 kg fit/);
    expect(blocked.lots.some((l) => l.materialId === material.id)).toBe(false);
    policy.opening = 1200;
    expect(inventoryIssue(nested, policy)).toBeUndefined();
    material.containersPerSlot = 2;
    expect(inventoryIssue(nested, policy)).toMatch(/1200 kg saved, 600 kg fit/);
    supply.storage!.temperatureC = 20;
    expect(supplySlots(nested, supply, material)).toBe(6);
    expect(inventoryIssue(nested, policy)).toBeUndefined();
  });
});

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

describe("Weekly links in the process editor", () => {
  it("reports a removed release on ordinary activities as well as gates", () => {
    const { site, plan } = fixture();
    const step = {
      id: "check",
      kind: "activity" as const,
      name: "Order check",
      minutes: 5,
    };
    const graph = { blocks: [step], edges: [], groups: [] };
    site.workflows!.push({ id: "check", name: "Order check", graph });
    plan.orders = plan.orders.slice(0, 1);
    const order = plan.orders[0];
    order.process = {
      stage: "preparation",
      modelId: "check",
      releaseId: "old",
    };
    expect(processCoverage(site, graph, "check", step, plan)).toMatchObject({
      label: "Check weekly link",
      hint: expect.stringContaining("valid release"),
    });
    order.process.releaseId = step.id;
    expect(processCoverage(site, graph, "check", step, plan).label).toBe(
      "Linked to week",
    );
  });
  it("detects duplicate receiving before running the calendar", () => {
    const { site, plan, policy, graph, lab, run } = fixture();
    plan.orders = plan.orders.slice(0, 1);
    plan.orders[0].process = {
      stage: "receiving",
      modelId: "goods",
      groupId: policy.groupId,
      releaseId: policy.releaseId,
    };
    const result = processCoverage(site, graph, "goods", lab, plan);
    expect(result).toMatchObject({
      label: "Check weekly link",
      hint: expect.stringContaining("duplicate receiving"),
    });
    expect(run().issues).toContain(result.hint);
  });
});

it("releases the skipped batch's material without reversing any physical receipts", () => {
  const { policy, plan, run } = fixture();
  policy.opening = 500;
  plan.orders = filmReuseStudy().plan.orders;
  const follow = plan.orders[1];
  follow.release = 4500;
  follow.filmReuse = { mode: "prefer", changeMinutes: 7, beforeMix: true };
  const result = run();
  expect(result.issues).toEqual([]);
  expect(result.lots[1].mixCheck!.skipped).toBe(true);
  expect(result.lots[1].stockUses).toBeUndefined();
  const stock = result.inventory![0];
  expect(stock).toMatchObject({
    source: "stock",
    quantity: 500,
    issued: 125,
    remaining: 375,
  });
  follow.filmReuse.beforeMix = false;
  expect(run().inventory![0]).toMatchObject({ issued: 250, remaining: 250 });
});

function reassignment(linked = fixture()) {
  const { site, plan, options } = linked;
  const study = dynamicMaterialsStudy();
  plan.orders = study.plan.orders;
  plan.orders[1].release = 4500;
  plan.orders[2].release = 7000;
  plan.orders[3].release = 8000;
  site.materials = study.site.materials;
  options.dynamicMaterials = true;
  return linked;
}

it("picks the released receipt and cancels its duplicate before purchasing or inspection", () => {
  const { run } = reassignment();
  const result = run();
  expect(result.issues).toEqual([]);
  expect(result.lots[1].mixCheck?.skipped).toBe(true);
  expect(result.lots[1].stockUses).toBeUndefined();
  expect(result.lots[2].stockUses).toEqual([
    expect.objectContaining({
      operation: "C01-1-mix",
      lotId: "IN-base-B01-1-mix",
      amount: 125,
      issuedAt: expect.any(Number),
    }),
  ]);
  expect(
    result.inventory!.map((r) => [
      r.id,
      r.deliveryNumber,
      r.issued,
      r.remaining,
    ]),
  ).toEqual([
    ["IN-base-A01-1-mix", 1, 125, 0],
    ["IN-base-B01-1-mix", 2, 125, 0],
    ["IN-base-D01-1-mix", 3, 125, 0],
  ]);
});

it("waits for the real inspection of an existing supplier order and keeps the confirmed quantity", () => {
  const { policy, run } = reassignment();
  policy.opening = 125;
  policy.confirmed = [{ id: "CONFIRMED", arrival: 4490, quantity: 125 }];
  const result = run();
  expect(result.issues).toEqual([]);
  const row = result.inventory!.find((r) => r.source === "confirmed")!;
  expect(row.readyAt).toBeGreaterThan(4500);
  expect(row).toMatchObject({ quantity: 125, issued: 125, remaining: 0 });
  expect(
    result.materialPlan!.changes.filter((c) => c.materialId === "base"),
  ).toMatchObject([
    { kind: "release", lotId: row.id, at: 4500 },
    {
      kind: "transfer",
      lotId: row.id,
      at: row.readyAt,
      operation: "C01-1-mix",
    },
    { kind: "reduce", at: row.readyAt, after: 0, lotId: "IN-base-C01-1-mix" },
  ]);
  expect(result.lots[2].stockUses![0].lotId).toBe(row.id);
});

it("removes a cancelled purchase from approvals and planner alerts after sign-off", () => {
  const { site, policy, run } = reassignment(approvalFlow());
  site.planner = {
    minutes: 30,
    sequence: "due",
    recovery: "review",
    reviewMinutes: 10,
  };
  site.departmentStaff = departmentStaff(site);
  policy.opening = 125;
  const result = run();
  expect(result.issues).toEqual([]);
  expect(result.planning?.signedAt).toBeDefined();
  expect(result.lots[1].mixCheck?.skipped).toBe(true);
  expect(result.inventory!.filter((r) => r.approval).map((r) => r.id)).toEqual([
    "IN-base-B01-1-mix",
    "IN-base-D01-1-mix",
  ]);
  const approvals = result.events.filter((e) => e.blockId === "approval");
  expect([...new Set(approvals.map((e) => e.lotId))]).toEqual([
    "IN-base-B01-1-mix",
    "IN-base-D01-1-mix",
  ]);
  expect(approvals.reduce((minutes, e) => minutes + e.end - e.start, 0)).toBe(
    240,
  );
  expect(result.lots[2].stockUses![0]).toMatchObject({
    lotId: "IN-base-B01-1-mix",
    amount: 125,
  });
  expect(
    result
      .planning!.decisions.filter((d) =>
        d.reason.includes("Planned delivery outstanding"),
      )
      .map((d) => d.lotId),
  ).toEqual(["B01-1", "D01-1"]);
});

describe("Supplier commitment with a linked approval workflow", () => {
  function timed() {
    const linked = approvalFlow();
    const base = linked.site.materials!.find((m) => m.id === "base")!;
    base.supplierLeadHours = 5;
    base.purchaseReviewHours = 3;
    linked.plan.orders[0].release = 1000;
    return { ...linked, base };
  }
  it("keeps the promised date for early approval and starts picking only after inspection", () => {
    const { run } = timed();
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.purchases).toMatchObject([
      {
        requestAt: 520,
        requestedAt: 520,
        approvedAt: 640,
        commitAt: 700,
        committedAt: 700,
        plannedAt: 1000,
        arrivedAt: 1000,
        releasedAt: 1050,
        status: "released",
      },
    ]);
    expect(result.inventory![0].approval?.released).toBe(true);
    expect(result.lots[0].stockUses![0].issuedAt).toBe(1065);
  });
  it("adds a sampled delay once after late approval even across Monday 06:00", () => {
    const { run, base, plan, policy } = timed();
    plan.orders[0].release = 0;
    base.purchaseReviewHours = 1;
    policy.delayHours = 2;
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.purchases).toMatchObject([
      {
        requestedAt: -360,
        approvedAt: -240,
        committedAt: -240,
        plannedAt: 0,
        arrivedAt: 180,
        releasedAt: 230,
      },
    ]);
    expect(result.inventory![0].arrival).toBe(180);
    expect(result.lots[0].stockUses![0].issuedAt).toBe(245);
  });
  it("does not invent approvals, supplier orders or inspections beyond the horizon", () => {
    const { site, run } = timed();
    site.departmentStaff = departmentStaff(site);
    site.departmentStaff.Purchasing = { Früh: 0, Spät: 0, Nacht: 0 };
    const result = run();
    expect(result.issues).toEqual([]);
    const [trace] = result.purchases!;
    expect(trace).toMatchObject({ requestedAt: 520, status: "review" });
    expect(trace.approvedAt).toBeUndefined();
    expect(trace.committedAt).toBeUndefined();
    expect(trace.arrivedAt).toBeUndefined();
    expect(result.inventory![0].inspection).toBeUndefined();
  });
  it("leaves a confirmed shipment on its own schedule", () => {
    const { run, policy } = timed();
    policy.confirmed = [{ id: "EXISTING", quantity: 500, arrival: 750 }];
    const result = run();
    expect(result.purchases).toBeUndefined();
    expect(result.inventory).toMatchObject([
      { source: "confirmed", arrival: 750, readyAt: 800 },
    ]);
    expect(result.inventory![0].approval).toBeUndefined();
  });
  it("keeps the supplier lead time after the planner signs a late request", () => {
    const { plan, run, site, base } = timed();
    base.supplierLeadHours = 17;
    plan.orders[0].release = 0;
    site.planner = {
      minutes: 30,
      sequence: "due",
      recovery: "review",
      reviewMinutes: 10,
    };
    site.departmentStaff = departmentStaff(site);
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.purchases).toMatchObject([
      {
        requestedAt: 30,
        approvedAt: 150,
        committedAt: 150,
        arrivedAt: 1170,
        releasedAt: 1220,
      },
    ]);
  });

  it.each([4499, 4500, 4501])(
    "locks only at actual supplier commitment for a release at %i",
    (at) => {
      const { site, plan, run } = reassignment(approvalFlow());
      plan.orders = plan.orders.slice(0, 3);
      plan.orders[1].release = at;
      // At 6960 min C01 needs 125 kg. Review starts at 4260, approval
      // finishes at 4380, target binding is 4500 and receipt is due at 5520.
      plan.orders[2].release = 6960;
      const base = site.materials!.find((m) => m.id === "base")!;
      base.supplierLeadHours = 17;
      base.purchaseReviewHours = 4;
      const result = run();
      expect(result.issues).toEqual([]);
      const c = result.purchases![2];
      expect(c).toMatchObject({
        requestedAt: 4260,
        approvedAt: 4380,
        commitAt: 4500,
        plannedAt: 5520,
      });
      expect(result.lots[1].mixCheck?.skipped).toBe(true);
      if (at < 4500) {
        expect(c).toMatchObject({
          status: "cancelled",
          cancelledAt: at,
          quantity: 0,
        });
        expect(result.inventory).toHaveLength(2);
        expect(result.lots[2].stockUses![0].lotId).toBe("IN-base-B01-1-mix");
      } else {
        expect(c).toMatchObject({
          status: "released",
          committedAt: 4500,
          arrivedAt: 5520,
          quantity: 125,
        });
        expect(result.inventory).toHaveLength(3);
        expect(result.inventory![1]).toMatchObject({
          status: "released",
          issued: 0,
          remaining: 125,
        });
        expect(result.lots[2].stockUses![0].lotId).toBe(c.lotId);
      }
    },
  );

  it("stops a running review after its target time without fabricating a purchase or a receipt", () => {
    const { site, run } = reassignment(approvalFlow());
    const base = site.materials!.find((m) => m.id === "base")!;
    base.supplierLeadHours = 18;
    base.purchaseReviewHours = 1;
    const result = run();
    expect(result.issues).toEqual([]);
    const c = result.purchases![2];
    expect(c).toMatchObject({
      status: "cancelled",
      requestedAt: 4420,
      commitAt: 4480,
      cancelledAt: 4500,
      quantity: 0,
    });
    expect(c.approvedAt).toBeUndefined();
    expect(c.committedAt).toBeUndefined();
    expect(c.arrivedAt).toBeUndefined();
    const events = result.events.filter(
      (e) => e.lotId === c.lotId && e.blockId === "approval",
    );
    expect(events.reduce((minutes, e) => minutes + e.end - e.start, 0)).toBe(
      80,
    );
    expect(result.inventory!.map((r) => r.deliveryNumber)).toEqual([1, 2, 3]);
  });

  it.each([2, 1, 0])(
    "settles a simultaneous approval before releasing stock with a %i hour review window",
    (review) => {
      const { site, plan, run } = reassignment(approvalFlow());
      plan.orders = plan.orders.slice(0, 3);
      const at = 4600 + (2 - review) * 60;
      plan.orders[1].release = at;
      const base = site.materials!.find((m) => m.id === "base")!;
      base.supplierLeadHours = 16;
      base.purchaseReviewHours = review;
      const result = run();
      expect(result.issues).toEqual([]);
      expect(result.lots[1].mixCheck?.skipped).toBe(true);
      expect(result.purchases![2]).toMatchObject({
        status: "released",
        approvedAt: at,
        committedAt: at,
        arrivedAt: at + 960,
        quantity: 125,
      });
      expect(result.inventory![1]).toMatchObject({ remaining: 125 });
    },
  );
});
