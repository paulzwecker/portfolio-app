import { describe, expect, it } from "vitest";
import { werkSite } from "./werk-v7";
import { departmentStaff } from "./department-staff";
import { signalChange } from "./process-ports";
import { componentCatalog } from "./component-catalog";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { SAT22, SUN22 } from "./week-calendar";
import { standardWeek, weekPlan } from "./week-defaults";
import { simulateWeek, simulatePeriod } from "./week-engine";
import {
  WEEK,
  type WeekOrder,
  type WeekPlan,
  type ProcessBinding,
} from "./week-model";
import { inspectProcess, processIssues } from "./week-process";
import { weekExample, weekRoutes } from "./week-routes";
import { insertShared, receivingExample, updateShared } from "./shared-process";
import { compareHorizon } from "./horizon";

const empty = (): ProcessGraph => ({ groups: [], blocks: [], edges: [] });
function check(minutes = 20): ProcessGraph {
  return {
    ...empty(),
    blocks: [
      {
        id: "test",
        name: "Inspection",
        kind: "activity",
        minutes,
        people: 1,
        owner: "Lab",
        assetId: "lab",
      },
    ],
  };
}
function setup(graph = check()) {
  const site = weekExample();
  const route = weekRoutes(site).routes[0];
  site.workflows = [{ id: "model", name: "Inspection", graph }];
  const binding: ProcessBinding = {
    stage: "delivery",
    modelId: "model",
    releaseId: "test",
    seed: 1,
  };
  const order: WeekOrder = {
    id: "A",
    routeId: "",
    batches: 1,
    priority: 2,
    release: 0,
    due: WEEK,
    process: binding,
  };
  const plan: WeekPlan = { campaign: 1, orders: [order], commitments: [] };
  const options = standardWeek();
  const run = () => simulateWeek(site, plan, options);
  return { site, route, binding, order, plan, options, run };
}

describe("Process orders on the plant clock", () => {
  it("runs the actual library example like the single trial, including report work and retest draws", () => {
    const { site, binding, order, run } = setup();
    const graph = componentCatalog(site, site.products[0], empty())
      .flatMap((s) => s.items)
      .find((i) => i.name === "Sample release and retest")!
      .part();
    site.workflows![0].graph = graph;
    order.release = 33;
    binding.releaseId = "release";
    const before = structuredClone(site);
    for (const seed of [1, 2, 5, 20, 81]) {
      binding.seed = seed;
      const trial = simulateProcess(site, graph, { seed });
      const result = run();
      expect(result.issues).toEqual([]);
      const lot = result.lots[0];
      expect(lot.process!.result).toEqual(trial);
      expect(lot.end).toBe(order.release + trial.duration);
      expect(lot.status === "complete").toBe(
        trial.steps.find((s) => s.blockId === "release")!.state === "done",
      );
      expect(
        result.events.reduce(
          (sum, e) => sum + (e.end - e.start) * (e.crew?.length ?? 0),
          0,
        ),
      ).toBe(trial.personMinutes);
      expect(result.area + result.saleKg).toBe(0);
    }
    expect(site).toEqual(before);
  });

  it("keeps quarantine out of release bindings, even when renamed or restored from old plans", () => {
    const { site, binding, order, run, plan } = setup();
    const graph = componentCatalog(site, site.products[0], empty())
      .flatMap((s) => s.items)
      .find((i) => i.name === "Sample release and retest")!
      .part();
    site.workflows![0].graph = graph;
    const test = graph.blocks.find((b) => b.id === "test")!;
    test.outcomes!.forEach((o, i) => {
      o.probability = i === 1 ? 100 : 0;
    });
    const hold = graph.blocks.find((b) => b.id === "hold")!;
    expect(hold.hold).toBe(true);
    hold.name = "Isolation";
    order.batches = 2;
    binding.releaseId = "release";
    expect(run().lots.map((l) => l.status)).toEqual(["blocked", "blocked"]);
    binding.releaseId = "hold";
    expect(processIssues(site, plan)[0]).toContain(
      "Isolation puts the lot on hold",
    );
    expect(run().issues[0]).toContain("Isolation");
    binding.groupId = "check";
    hold.signal = "Changed signal";
    expect(inspectProcess(site, binding).releaseBlock).toBeUndefined();
    delete hold.hold;
    hold.signal = "  Lot on hold ";
    expect(inspectProcess(site, binding).releaseBlock).toBeUndefined();
    Object.assign(hold, signalChange(hold, "New QA notice"));
    expect(hold.hold).toBe(true);
    expect(inspectProcess(site, binding).releaseBlock).toBeUndefined();
    expect(processIssues(site, plan)[0]).toContain(
      "Isolation puts the lot on hold",
    );
  });

  it("protects the group output leading to quarantine and accepts the release output", () => {
    const { site, binding, plan } = setup();
    site.workflows![0].graph = receivingExample(site).graph;
    binding.groupId = "inspection";
    binding.releaseId = 'out:["result","hold","yes"]';
    expect(processIssues(site, plan)[0]).toContain(
      "Quarantine lot puts the lot on hold",
    );
    binding.releaseId = 'out:["result","release","no"]';
    expect(processIssues(site, plan)).toEqual([]);
  });

  it("a custom hold overrides a concurrent release after parallel work", () => {
    const graph = check();
    graph.blocks.push(
      { id: "review", kind: "event", name: "Review", hold: true },
      { id: "done", kind: "event", name: "Released" },
    );
    graph.edges.push(
      { from: "test", to: "review" },
      { from: "test", to: "done" },
    );
    const { binding, run } = setup(graph);
    binding.releaseId = "done";
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.lots[0]).toMatchObject({
      status: "blocked",
      process: { released: false },
    });
    expect(result.lots[0].reason).toContain("Lot held by Review");
  });

  it("shares one station, releases it on quarantine and never releases the wrong lot", () => {
    const { site, order, binding, plan, options, run } = setup();
    const graph = site.workflows![0].graph;
    graph.blocks.push(
      {
        id: "test-result",
        kind: "decision",
        name: "Route",
        condition: "product",
        value: site.products[0].id,
      },
      { id: "pass", kind: "event", name: "Release" },
      { id: "hold", kind: "event", name: "Quarantine" },
    );
    graph.edges.push(
      { from: "test", to: "test-result" },
      { from: "test-result", to: "hold", when: "yes" },
      { from: "test-result", to: "pass", when: "no" },
    );
    binding.releaseId = "pass";
    site.workflows![0].productId = site.products[0].id;
    site.workflows!.push({
      id: "other",
      name: "Other",
      graph,
      productId: site.products[1].id,
    });
    plan.orders.push({
      ...order,
      id: "B",
      process: { ...binding, modelId: "other" },
    });
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.lots.map((l) => [l.status, l.end])).toEqual([
      ["blocked", 20],
      ["complete", 40],
    ]);
    expect(result.events.find((e) => e.kind === "wait")).toMatchObject({
      lotId: "B-1",
      start: 0,
      end: 20,
      label: "Inspection · Test station busy",
    });
    expect(result.lots[1].process!.result.steps[0].wait).toBe(20);
    expect(result.onTime).toBe(1);
    options.labSlots = 2;
    expect(run().lots[1].end).toBe(20);
  });

  it("holds only after exhausting the specified retries, with no duplicate handovers", () => {
    const graph = check(4);
    graph.blocks[0].outcomes = [
      { id: "again", name: "Again", probability: 100 },
      { id: "pass", name: "Passed", probability: 0 },
    ];
    graph.blocks.push(
      { id: "gate", kind: "decision", name: "Result" },
      { id: "exit", name: "Exit", kind: "event" },
    );
    graph.edges.push(
      {
        from: "test",
        to: "gate",
        kind: "information",
        minutes: 3,
        people: 1,
        owner: "Quality",
      },
      { from: "gate", to: "test", when: "again", retryLimit: 1 },
      { from: "gate", to: "exit", when: "pass" },
    );
    const { run, binding } = setup(graph);
    binding.releaseId = "exit";
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.lots[0]).toMatchObject({ status: "blocked", end: 14 });
    expect(result.lots[0].reason).toMatch(/Retry limit/);
    expect(result.lots[0].process!.result.ownerMinutes).toEqual({
      Lab: 8,
      Quality: 6,
    });
  });

  it("carries a busy lab into week two in a 52-week run, preserving work, order deadlines and staffing", () => {
    const { site, plan, options, order, run } = setup();
    order.release = WEEK - 5;
    expect(run().lots[0]).toMatchObject({
      status: "open",
      process: {
        started: WEEK - 5,
        result: { personMinutes: 5, complete: false },
      },
    });
    const year = simulatePeriod(
      site,
      [
        plan,
        { ...plan, orders: [{ ...order, release: 0 }] },
        ...Array<WeekPlan>(50).fill({ orders: [], campaign: 1 }),
      ],
      options,
    );
    expect(year.lots.map((l) => [l.id, l.status, l.end])).toEqual([
      ["W1-A-1", "complete", WEEK + 15],
      ["W2-A-1", "complete", WEEK + 35],
    ]);
    expect(year.lots[1].process!.result.steps[0].wait).toBe(15);
    expect(year.onTime).toBe(1);
    const baseline = { site, plan, options };
    expect(compareHorizon({ baseline, variant: baseline }, 52).a).toMatchObject(
      { orders: 1, open: 0, deliveries: 0, blocked: 0 },
    );
  });

  it("pauses at lab closure and changes staff without billing the shutdown", () => {
    const { order, run } = setup();
    order.release = SAT22 - 5;
    const result = run();
    const lot = result.lots[0];
    expect(lot.end).toBe(SUN22 + 15);
    expect(lot.process!.result.personMinutes).toBe(20);
    expect(result.events.filter((e) => e.kind === "closed")).toMatchObject([
      { start: SAT22, end: SUN22 },
    ]);
    order.release = 475;
    const crew = run()
      .events.filter((e) => e.kind === "lab")
      .map((e) => e.crew![0]);
    expect(new Set(crew).size).toBe(2);
  });

  it("keeps a lab worker exclusive even with two benches and interrupts when the next shift lacks lab staff", () => {
    const { site, order, run, options } = setup();
    site.departmentStaff = {
      ...departmentStaff(site),
      Lab: { Früh: 1, Spät: 0, Nacht: 0 },
    };
    options.labSlots = 2;
    order.batches = 2;
    order.release = 475;
    const result = run();
    expect(result.lots.map((l) => l.end)).toEqual([1455, 1475]);
    expect(result.lots.map((l) => l.process!.result.personMinutes)).toEqual([
      20, 20,
    ]);
    expect(
      result.events.some(
        (e) => e.kind === "staff" && e.start === 480 && e.end === 1440,
      ),
    ).toBe(true);
  });

  it("replaces the production sample and holds the mixer only until pickup or quarantine", () => {
    const { site, order, route, plan, run, binding } = setup(check(120));
    order.routeId = route.id;
    binding.stage = "resin";
    const result = run();
    expect(result.issues).toEqual([]);
    const [lot] = result.lots;
    expect(lot.labEnd).toBe(lot.batchEnd! + 120);
    expect(lot.area).toBeGreaterThan(0);
    expect(
      result.events
        .filter((e) => e.kind === "lab" && e.start < lot.ready!)
        .reduce((n, e) => n + e.end - e.start, 0),
    ).toBe(120);
    const graph = site.workflows![0].graph;
    graph.blocks.push(
      { id: "yes", name: "Held?", kind: "decision", condition: "suspect" },
      { id: "release", name: "Release", kind: "event" },
      { id: "hold", name: "Hold", kind: "event" },
    );
    graph.edges = [
      { from: "test", to: "yes" },
      { from: "yes", to: "release", when: "yes" },
      { from: "yes", to: "hold", when: "no" },
    ];
    binding.releaseId = "release";
    plan.orders.push({ ...order, id: "B", process: undefined });
    const held = run();
    expect(held.lots[0]).toMatchObject({ status: "blocked", area: 0 });
    expect(held.lots[1].status).toBe("complete");
    expect(held.events.filter((e) => e.kind === "loss")).toEqual([]);
  });

  it("books actual operators and the same lab as standard recipe work", () => {
    const { order, route, plan, run } = setup(check(1200));
    plan.orders.push({
      ...order,
      id: "B",
      routeId: route.id,
      process: undefined,
    });
    const result = run();
    const seen = new Map<string, number>();
    for (const e of result.events) {
      for (const id of [
        ...(e.crew ?? []),
        ...(e.resource ? [e.resource] : []),
      ]) {
        expect(e.start, id + " on " + e.lotId).toBeGreaterThanOrEqual(
          seen.get(id) ?? 0,
        );
        seen.set(id, e.end);
      }
    }
    expect(
      result.events.some(
        (e) =>
          e.lotId === "B-1" &&
          e.kind === "wait" &&
          e.label === "Test station busy",
      ),
    ).toBe(true);
  });

  it("changes two linked groups from a single definition and tests an explicitly shared input lot only once", () => {
    const { site, order, route, plan, run } = setup();
    const def = receivingExample(site);
    site.processComponents = [def];
    site.workflows = [];
    plan.orders = [];
    for (const id of ["A", "B"]) {
      const x = insertShared(empty(), def);
      if (typeof x === "string") throw Error(x);
      site.workflows.push({ id, name: id, graph: x.graph });
      const group = x.graph.groups.find((g) => g.id === x.root)!;
      const releaseId = group.shared!.members.find(
        (m) => m.key === "store",
      )!.id;
      plan.orders.push({
        ...order,
        id,
        routeId: route.id,
        process: {
          modelId: id,
          groupId: x.root,
          releaseId,
          stage: "receiving",
        },
      });
    }
    expect(run().lots.map((l) => l.process!.result.duration)).toEqual([25, 40]);
    const updated = structuredClone(def);
    updated.graph.blocks.find((b) => b.id === "check")!.minutes! += 20;
    const next = updateShared(site, updated);
    if (typeof next === "string") throw Error(next);
    Object.assign(site, next);
    const two = run();
    expect(two.lots.map((l) => l.process!.result.duration)).toEqual([45, 80]);
    for (const o of plan.orders) o.process!.deliveryId = "raw-7";
    const shared = run();
    expect(shared.issues).toEqual([]);
    expect(shared.lots[1].process!.sharedWith).toBe("A-1");
    expect(
      shared.events.filter((e) => e.kind === "lab" && e.blockId),
    ).toHaveLength(1);
    expect(shared.lots[0].process!.result.duration).toBe(45);
    expect(
      shared.events.find((e) => e.assetId === route.upper.mixer.id)?.start,
    ).toBe(45);
    plan.orders[1].process!.seed = 8;
    expect(run().issues[0]).toContain("raw-7");
  });

  it("books an approved Monday receipt before later orders enter their preparation window", () => {
    const site = werkSite();
    site.support!.oven.slots = 1;
    const { plan, order, binding, options } = setup();
    order.routeId = weekRoutes(site).routes[0].id;
    binding.stage = "receiving";
    site.workflows = [{ id: "model", name: "Receiving", graph: check() }];
    const monday = simulateWeek(site, plan, options);
    expect(monday.issues).toEqual([]);
    expect(monday.support?.ovenLoads).toBeGreaterThan(0);
    expect(monday.lots[0].start).toBeLessThan(1440);

    const later = { ...order, id: "B", release: 3 * 1440, process: undefined };
    plan.orders.unshift(later);
    const mixed = simulateWeek(site, plan, options);
    expect(mixed.issues).toEqual([]);
    const [thursday, early] = mixed.lots;
    expect(early.start).toBe(monday.lots[0].start);
    expect(thursday.start).toBeGreaterThanOrEqual(later.release);
    expect(
      mixed.support!.events.find((e) => e.resource.startsWith("Oven slot"))
        ?.lotId,
    ).toBe("A-1");

    const weekend = { ...order, release: WEEK - 10 };
    const next = simulatePeriod(
      site,
      [
        { ...plan, orders: [weekend] },
        { ...plan, orders: [later] },
      ],
      options,
    );
    expect(next.issues).toEqual([]);
    expect(next.lots[0].start).toBe(WEEK - 10 + monday.lots[0].start!);
    expect(next.lots[1].start).toBeGreaterThanOrEqual(WEEK + later.release);
  });

  it("retains the other six incoming checks when a recipe names only one input", () => {
    const site = werkSite();
    const route = weekRoutes(site).routes[0];
    const { plan, order, binding, options } = setup();
    order.routeId = route.id;
    binding.stage = "receiving";
    const graph = check();
    graph.blocks[0].materialId = "base";
    site.workflows = [{ id: "model", name: "Base check", graph }];
    const normal = simulateWeek(
      site,
      { ...plan, orders: [{ ...order, process: undefined }] },
      options,
    );
    const run = simulateWeek(site, plan, options);
    expect(run.issues).toEqual([]);
    expect(normal.support?.intakeTests).toBe(7);
    expect(run.support?.intakeTests).toBe(6);
    expect(run.lots[0].process?.released).toBe(true);
    delete graph.blocks[0].materialId;
    binding.deliveryId = "A7";
    const other = weekRoutes(site).routes.find((r) => r.resin !== route.resin)!;
    plan.orders.push({ ...order, id: "B", routeId: other.id });
    expect(processIssues(site, plan)[0]).toMatch(/same process, materials/);
  });

  it("uses the ordered product for a gate and compares variant checks against pinned demand", () => {
    const { plan, options, site, route, order, binding } = setup();
    const graph = site.workflows![0].graph;
    site.workflows![0].productId = site.products.find(
      (p) => p.id !== route.upper.product.id,
    )!.id;
    graph.blocks.push(
      {
        id: "decision",
        kind: "decision",
        name: "Product?",
        condition: "product",
        value: route.upper.product.id,
      },
      { id: "hold", kind: "event", name: "Hold" },
      { id: "pass", kind: "event", name: "Pass" },
    );
    graph.edges = [
      { from: "test", to: "decision" },
      { from: "decision", when: "yes", to: "hold" },
      { from: "decision", when: "no", to: "pass" },
    ];
    binding.stage = "receiving";
    binding.releaseId = "pass";
    order.routeId = route.id;
    const baseline = {
      site,
      options,
      plan: { ...plan, orders: [{ ...order, process: undefined }] },
    };
    const variant = { site, options, plan };
    for (const period of [1, 52] as const) {
      const { a, b } = compareHorizon({ baseline, variant }, period);
      expect(a.area).toBeGreaterThan(0);
      expect(b).toMatchObject({
        orders: 1,
        blocked: 1,
        area: 0,
        deliveries: 0,
      });
    }
  });

  it("charges partial work until resin expiry, without holding the station afterwards", () => {
    const { order, route, binding, run } = setup(check(150));
    order.routeId = route.id;
    binding.stage = "resin";
    route.upper.material.outtime = 0.5;
    const result = run();
    const lot = result.lots[0];
    expect(lot.status).toBe("expired");
    expect(lot.process?.result.personMinutes).toBe(30);
    expect(lot.process?.result.duration).toBe(30);
  });

  it("rejects stale and unsupported paths before scheduling any order, and leaves the reference week unchanged", () => {
    const { site, run, binding, plan, options } = setup();
    const original = structuredClone(site);
    delete original.workflows;
    const reference = weekPlan(weekRoutes(site).routes);
    expect(simulateWeek(site, reference, options)).toEqual(
      simulateWeek(original, reference, options),
    );
    binding.releaseId = "gone";
    expect(run().lots).toHaveLength(0);
    expect(processIssues(site, plan)[0]).toMatch(/release step/);
    binding.releaseId = "test";
    site.workflows![0].graph.blocks[0].assetId = "M2";
    binding.stage = "receiving";
    expect(inspectProcess(site, binding).issues[0]).toMatch(
      /production equipment/,
    );
  });
});
