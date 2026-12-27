import { describe, expect, it } from "vitest";
import { departmentStaff } from "./department-staff";
import type { ProcessGraph } from "./process-v7";
import { planningRoutes, standardWeek, weekPlan } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekLot, type WeekOrder } from "./week-model";
import { weekExample, weekRoutes } from "./week-routes";
import { productionModel } from "./werk-process";
import { werkSite } from "./werk-v7";

function inspection(): ProcessGraph {
  return {
    groups: [],
    blocks: [
      {
        id: "check",
        name: "Check",
        kind: "activity",
        assetId: "lab",
        minutes: 20,
        people: 1,
      },
    ],
    edges: [],
  };
}

function order(id: string, routeId: string): WeekOrder {
  return { id, routeId, batches: 1, release: 0, priority: 2, due: WEEK };
}

// Exclude only the extra trace. Lot genealogy, timestamps, stock and output
// must match even when a check is implemented by a different scheduler.
function physicalLot(lot: WeekLot) {
  const copy = { ...lot };
  delete copy.process;
  delete copy.processRuns;
  return copy;
}

describe("Weekly process reference cases", () => {
  it("two benches still take 40 minutes with one lab worker, regardless of machine qualifications", () => {
    const site = weekExample();
    const graph = inspection();
    graph.blocks[0].skillId = "M1";
    site.workflows = [{ id: "test", name: "Test", graph }];
    site.people = [
      { id: "P001", name: "P001", shift: "Früh", skills: ["M1"] },
      { id: "P002", name: "P002", shift: "Früh", skills: ["M2"] },
    ];
    const orders = ["A", "B"].map((id): WeekOrder => ({
      ...order(id, ""),
      process: { stage: "delivery", modelId: "test", releaseId: "check" },
    }));
    const run = () =>
      simulateWeek(
        site,
        { campaign: 1, orders },
        { ...standardWeek(), labSlots: 2 },
      );
    expect(run().issues.join()).toContain(
      "Machine qualifications require Production",
    );
    delete graph.blocks[0].skillId;
    site.departmentStaff = {
      ...departmentStaff(site),
      Lab: { Früh: 1, Spät: 1, Nacht: 1 },
    };
    const one = run();
    expect(one.issues).toEqual([]);
    expect(one.lots.map((l) => l.end)).toEqual([20, 40]);
    expect(
      one.events.filter((e) => e.kind === "lab").map((e) => e.crew),
    ).toEqual([["Lab · Early 1"], ["Lab · Early 1"]]);
    expect(one.lots[1].process!.result.steps[0].wait).toBe(20);
    site.people[1].skills.push("M1");
    expect(run().lots.map((l) => l.end)).toEqual([20, 40]);
    site.departmentStaff.Lab.Früh = 2;
    const two = run();
    expect(two.lots.map((l) => l.end)).toEqual([20, 20]);
    expect(two.onTime).toBe(2);
  });

  it.each([
    ["raw-1", 1],
    ["raw-2", 2],
  ] as const)(
    "checks two products using the same raw material with second lot %s exactly %i time(s)",
    (second, expected) => {
      const site = werkSite();
      const graph = inspection();
      graph.blocks[0].materialId = "base";
      site.workflows = [{ id: "test", name: "Incoming check", graph }];
      const { routes } = weekRoutes(site);
      const orders = ["h1-a-c", "h1-b-g"].map((product, index): WeekOrder => ({
        ...order(
          product,
          routes.find((r) => r.upper.product.id === product)!.id,
        ),
        process: {
          stage: "receiving",
          modelId: "test",
          releaseId: "check",
          deliveryId: index ? second : "raw-1",
        },
      }));
      const run = simulateWeek(site, { campaign: 1, orders }, standardWeek());
      expect(run.issues).toEqual([]);
      expect(new Set(run.lots.map((l) => l.product)).size).toBe(2);
      expect(run.lots.every((l) => l.process!.released)).toBe(true);
      const tests = run.events.filter(
        (e) => e.processStage === "receiving" && e.kind === "lab",
      );
      expect(tests).toHaveLength(expected);
      expect(tests.reduce((sum, e) => sum + e.end - e.start, 0)).toBe(
        20 * expected,
      );
      expect(run.lots[1].process!.sharedWith).toBe(
        expected === 1 ? run.lots[0].id : undefined,
      );
    },
  );

  it("quarantined resin cannot be consumed or trigger a later inspection", () => {
    const site = weekExample();
    const route = weekRoutes(site).routes[0];
    const graph = inspection();
    graph.blocks.push(
      {
        id: "gate",
        name: "Hold?",
        kind: "decision",
        condition: "product",
        value: route.upper.product.id,
      },
      { id: "approved", name: "Approved", kind: "event" },
      { id: "held", name: "Held", kind: "event" },
    );
    graph.edges.push(
      { from: "check", to: "gate" },
      { from: "gate", to: "approved", when: "no" },
      { from: "gate", to: "held", when: "yes" },
    );
    site.workflows = [{ id: "test", name: "Test", graph }];
    const first = order("A", route.id);
    first.process = { stage: "resin", modelId: "test", releaseId: "approved" };
    first.additionalProcesses = [{ ...first.process, stage: "film" }];
    const run = simulateWeek(
      site,
      { campaign: 1, orders: [first] },
      standardWeek(),
    );
    expect(run.issues).toEqual([]);
    const [lot] = run.lots;
    expect(lot).toMatchObject({
      status: "blocked",
      usedKg: 0,
      area: 0,
      items: [],
    });
    expect(lot.end).toBe(lot.batchEnd! + 20);
    expect(lot.processRuns!.map((r) => r.stage)).toEqual(["resin"]);
    expect(
      lot.units.every((u) => u.usedKg === 0 && u.consumed === undefined),
    ).toBe(true);
    expect(run.events.some((e) => e.assetId === route.upper.film.id)).toBe(
      false,
    );
  });

  it("an equivalent modeled sample matches the standard resin test and all downstream releases", () => {
    const site = werkSite();
    const plan = weekPlan(planningRoutes(site).routes);
    const first = plan.orders.find((o) => o.id === "A01")!;
    const route = weekRoutes(site).routes.find((r) => r.id === first.routeId)!;
    const graph = productionModel(site, route);
    graph.blocks = graph.blocks.filter((b) => b.id.startsWith("resinQc"));
    graph.edges = graph.edges.filter(
      (e) => e.from.startsWith("resinQc") && e.to.startsWith("resinQc"),
    );
    // The recipe's sample transport uses elapsed time without a crew booking.
    graph.blocks.find((b) => b.id === "resinQcMove")!.people = 0;
    site.workflows = [{ id: "sample", name: "Resin sample", graph }];
    const run = () =>
      simulateWeek(site, plan, { ...standardWeek(), sampleStaff: true });
    const standard = run();
    first.process = {
      stage: "resin",
      modelId: "sample",
      releaseId: "resinQcReport",
    };
    const modeled = run();
    expect(modeled.issues).toEqual([]);
    const inspected = modeled.lots.filter((l) => l.orderId === first.id);
    expect(inspected).toHaveLength(first.batches);
    for (const lot of inspected) {
      expect(lot.processRuns).toHaveLength(1);
      expect(lot.process).toMatchObject({
        released: true,
        result: { duration: 65, personMinutes: 10 },
      });
    }
    expect(modeled.lots.map(physicalLot)).toEqual(standard.lots);
    const checks = (result: typeof modeled) =>
      result.events
        .filter((e) => e.kind === "lab")
        .map((e) => [e.start, e.end, e.resource]);
    expect(checks(modeled)).toEqual(checks(standard));
    expect(modeled.onTime).toBe(standard.onTime);
    expect(modeled.area).toBe(standard.area);
    expect(modeled.setup).toBe(standard.setup);
  });

  it("an instantaneous, resource-free step on A01 preserves the full reference week", () => {
    const site = werkSite();
    const plan = weekPlan(planningRoutes(site).routes);
    const run = () => simulateWeek(site, plan, standardWeek());
    const standard = run();
    site.workflows!.push({
      id: "record",
      name: "Record arrival",
      graph: {
        groups: [],
        edges: [],
        blocks: [{ id: "record", name: "Record", kind: "event" }],
      },
    });
    plan.orders.find((o) => o.id === "A01")!.process = {
      stage: "mixing",
      modelId: "record",
      releaseId: "record",
    };
    const modeled = run();
    expect(modeled.issues).toEqual([]);
    expect(
      modeled.lots.find((l) => l.orderId === "A01")!.process,
    ).toMatchObject({
      released: true,
      result: { duration: 0, personMinutes: 0 },
    });
    expect({ ...modeled, lots: modeled.lots.map(physicalLot) }).toEqual(
      standard,
    );
  });
});
