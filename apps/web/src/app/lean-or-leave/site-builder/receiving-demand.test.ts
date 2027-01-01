import { timingSteps } from "./week-review";
import { bindStep } from "./shared-process";
import type { Site } from "./model";

import { simulateWeek } from "./week-engine";
import { standardWeek } from "./week-defaults";
import { WEEK, type WeekPlan, type ProcessBinding } from "./week-model";
import { plannedPurchases } from "./material-needs";
import { it, expect, describe } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { createAsset, emptySite } from "./example";
import { defaultPlace } from "./places";
import { WeekCalendar } from "./week-calendar";
import { processJob } from "./week-process-runtime";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { cargoStockAt } from "./cargo-stock";
import { processOutlook } from "./process-outlook";
import { parseProject } from "./storage";
import { inspectProcess, compileProcesses } from "./week-process";
import { weekExample, weekRoutes } from "./week-routes";

function example(base = emptySite()) {
  const blank: ProcessGraph = { groups: [], blocks: [], edges: [] };
  const sample = addTruckArrivals(base, blank, undefined, undefined, "demand");
  if (typeof sample === "string") throw new Error(sample);
  const { graph, def, root } = sample;
  const groups = graph.groups.filter((g) => g.shared);
  const id = (truck: number, key: string) =>
    groups[truck].shared!.members.find((m) => m.key === key)!.id;
  const find = (name: string) => graph.blocks.find((b) => b.name === name)!;
  const site: Site = {
    ...sample.site,
    workflows: [{ id: "in", name: "Order", graph }],
  };
  const supply = find("Supply mixing order"),
    mix = find("Mix batch");
  return { id, supply, mix, graph, def, root, find, site, groups };
}

describe("Receiving to production", () => {
  it("replays both linked visits after reopening and waits for the last trip to the mixer", () => {
    const { site, id, supply, mix } = example();
    const saved = parseProject(JSON.stringify(site));
    const graph = saved.workflows![0].graph;
    const result = simulateProcess(saved, graph);
    expect(result.issues).toEqual([]);
    expect(result.complete).toBe(true);
    const step = (key: string) => result.steps.find((s) => s.blockId === key)!;
    expect(step(id(0, "unload"))).toMatchObject({ start: 17, end: 33 });
    expect(step(id(1, "unload"))).toMatchObject({ start: 47, end: 63 });
    expect(step(id(0, "lab"))).toMatchObject({ start: 33, end: 78 });
    expect(step(id(1, "lab"))).toMatchObject({ start: 78, end: 123, wait: 15 });
    expect(step(id(0, "putaway"))).toMatchObject({ start: 33, end: 41 });
    expect(step(id(1, "putaway"))).toMatchObject({
      start: 83,
      end: 96,
      wait: 25,
    });
    expect(result.cycles!.filter((c) => c.blockId === supply.id)).toMatchObject(
      [
        {
          start: 78,
          end: 83,
          sourceIds: [id(0, "unload")],
          carrierIds: ["PAL-1"],
        },
        {
          start: 87,
          end: 92,
          sourceIds: [id(0, "unload")],
          carrierIds: ["PAL-2"],
        },
        {
          start: 123,
          end: 128,
          sourceIds: [id(1, "unload")],
          carrierIds: ["PAL-1"],
        },
      ],
    );
    const kg = (at: number, state: string) =>
      cargoStockAt(result, at)
        .filter((r) => r.state === state)
        .reduce((n, r) => n + r.actual, 0);
    expect(kg(100, "issued")).toBe(800);
    expect(kg(127, "issued")).toBe(800);
    expect(kg(128, "issued")).toBe(1200);
    expect(kg(128, "stored")).toBe(400);
    expect(step(mix.id)).toMatchObject({ start: 128, end: 158 });
  });
  it("keeps the production slot even if an 800 kg request is ready early", () => {
    const { site, graph, supply, mix } = example();
    supply.demandQuantity = 800;
    const result = simulateProcess(site, graph);
    expect(result.steps.find((s) => s.blockId === supply.id)?.end).toBe(92);
    expect(result.steps.find((s) => s.blockId === mix.id)).toMatchObject({
      start: 100,
      end: 130,
    });
  });
  it("shifts production with a late second delivery without replanning", () => {
    const { site, graph, find, mix } = example();
    find("Truck 2 · Arrival").minutes = 120;
    const result = simulateProcess(site, graph);
    expect(result.steps.find((s) => s.blockId === mix.id)).toMatchObject({
      start: 203,
      end: 233,
    });
    expect(find("Planned mixing start").minutes).toBe(100);
  });
  it("leaves a damaged pallet in storage, delaying the last good pallet", () => {
    const { site, graph, id, mix } = example();
    graph.blocks.find((b) => b.id === id(0, "unload"))!.cargo![0].damaged =
      true;
    const result = simulateProcess(site, graph);
    expect(result.steps.find((s) => s.blockId === mix.id)?.start).toBe(137);
    expect(
      cargoStockAt(result).filter((r) => r.state === "stored"),
    ).toMatchObject([
      { quality: "blocked", available: 0 },
      { quality: "blocked", available: 0 },
    ]);
  });
  it("does not anticipate rejection or substitute a planned amount for missing stock", () => {
    const { site, graph, id, mix, supply } = example();
    const options = { forcedOutcomes: { [id(0, "lab")]: "rejected" } };
    const result = simulateProcess(site, graph, options);
    const outlook = (minute: number) =>
      processOutlook(site, graph, options, result, minute).rows;
    expect(outlook(77)).toEqual(
      processOutlook(site, graph, {}, simulateProcess(site, graph), 77).rows,
    );
    expect(outlook(78).find((r) => r.id === id(0, "lab"))?.actual.outcome).toBe(
      "rejected",
    );
    expect(result.complete).toBe(false);
    expect(result.steps.find((s) => s.blockId === supply.id)?.state).toBe(
      "blocked",
    );
    expect(
      result.steps.find((s) => s.blockId === mix.id)?.start,
    ).toBeUndefined();
    expect(
      cargoStockAt(result)
        .filter((r) => r.state === "issued")
        .map((r) => r.lot),
    ).toEqual(Array(4).fill("A-402"));
  });
  it("keeps the slots occupied until a delayed collection actually arrives", () => {
    const { site, graph, id, supply, mix } = example();
    graph.blocks.find((b) => b.id === id(0, "collect"))!.minutes = 80;
    supply.demandQuantity = 800;
    const result = simulateProcess(site, graph, {
      forcedOutcomes: { [id(0, "lab")]: "rejected" },
    });
    expect(
      cargoStockAt(result, 157)
        .filter((r) => r.state === "stored")
        .map((r) => r.quality),
    ).toEqual(Array(4).fill("blocked"));
    expect(
      result.steps.find((s) => s.blockId === id(1, "putaway"))!.start,
    ).toBeGreaterThanOrEqual(163);
    expect(
      result.steps.find((s) => s.blockId === mix.id)!.start,
    ).toBeGreaterThan(163);
  });
});

// Retarget both visits to the site's actual 405 kg input, with two drums
// per pallet. Each trip supplies 300 kg, so the second visit can finish later.
function orderExample(damagedSecond = false) {
  const { site, graph, id, supply, mix, root, groups, def } =
    example(weekExample());
  const route = weekRoutes(site).routes[0];
  const input = route.upper.mixRecipe.inputs[0];
  const base = site.materials!.find((m) => m.id === input.materialId)!;
  base.containersPerSlot = 2;
  supply.demandQuantity = input.amount;
  supply.materialId = mix.materialId = base.id;
  let draft = graph;
  for (const [index, group] of groups.entries()) {
    const cargo = graph.blocks
      .find((b) => b.id === id(index, "unload"))!
      .cargo!.map((row, i) => ({
        ...row,
        ...(damagedSecond &&
          index === 1 &&
          i === 0 && { damaged: true as const }),
        materialId: base.id,
        expected: base.quantity,
      }));
    const next = bindStep(draft, group, def, { key: "unload", cargo });
    if (typeof next === "string") throw new Error(next);
    draft = next;
  }
  site.workflows![0].graph = draft;
  const binding: ProcessBinding = {
    stage: "receiving",
    modelId: "in",
    releaseId: "",
    groupId: root,
  };
  const check = inspectProcess(site, binding, route);
  expect(check.issues).toEqual([]);
  expect(check.exits.filter((e) => !e.hold).map((e) => e.name)).toEqual([
    "Mix batch",
  ]);
  binding.releaseId = check.exits.find((e) => !e.hold)!.id;
  const plan: WeekPlan = {
    orders: [
      {
        id: "A",
        routeId: route.id,
        batches: 1,
        release: 0,
        priority: 1,
        due: WEEK,
        process: binding,
      },
    ],
    campaign: 1,
    commitments: [],
  };
  const block = (name: string) => draft.blocks.find((b) => b.name === name)!;
  return { site, plan, binding, block, base, draft };
}
describe("Physical supply in a production week", () => {
  it("replaces only that recipe purchase and hands off before the second inspection ends", () => {
    const { site, plan, base } = orderExample();
    const automatic = plannedPurchases(site, [
      {
        ...plan,
        orders: plan.orders.map((o) => ({ ...o, process: undefined })),
      },
    ]);
    const physical = plannedPurchases(site, [plan]);
    expect(automatic.lines.some((l) => l.material.id === base.id)).toBe(true);
    expect(physical.lines).toEqual(
      automatic.lines.filter((l) => l.material.id !== base.id),
    );
    const run = simulateWeek(
      parseProject(JSON.stringify(site)),
      plan,
      standardWeek(),
    );
    expect(run.issues).toEqual([]);
    const lot = run.lots[0];
    expect(lot.process).toMatchObject({
      released: true,
      releasedAt: 92,
      result: { duration: 123, complete: true },
    });
    expect(
      timingSteps(lot, run).rows.find((step) => step.title === "receiving"),
    ).toMatchObject({ at: 92, note: "Released" });
    expect(
      cargoStockAt(lot.process!.result)
        .filter((r) => r.state === "issued")
        .reduce((n, r) => n + r.actual, 0),
    ).toEqual(600);
  });
  it("lets a fulfilled order start without waiting for a later truck to pass security", () => {
    const { site, plan, block } = orderExample();
    block("Truck 2 · Arrival").minutes = 590;
    const week = simulateWeek(site, plan, standardWeek());
    expect(week.issues).toEqual([]);
    const lot = week.lots[0];
    expect(lot.process?.releasedAt).toBe(88);
    expect(lot.start).toBeLessThan(590);
    expect(lot.process?.result.duration).toBeGreaterThan(590);
  });
  it("respects an explicit order hold even if a different truck could supply the entire batch", () => {
    const { site, plan, block } = orderExample();
    block("Truck 2 · Arrival").minutes = 590;
    block("Truck 2 · Handover").hold = true;
    const week = simulateWeek(site, plan, standardWeek());
    expect(week.issues).toEqual([]);
    const lot = week.lots[0];
    expect(lot.start).toBeUndefined();
    expect(lot.process?.released).toBe(false);
    expect(lot.process?.result.issues.join(" ")).toContain("Lot held by");
  });
  it("delays the real mixer and retains the physical demand for a preparation read", () => {
    const { site, plan, block } = orderExample();
    block("Truck 1 · Arrival").minutes = 590;
    block("Truck 2 · Arrival").minutes = 596;
    site.workflows!.push({
      id: "check",
      name: "Prepare",
      graph: {
        blocks: [
          {
            id: "needed",
            kind: "activity",
            name: "Need",
            read: "demand",
            materialId: "base",
          },
          { id: "clear", name: "Ready", kind: "event" },
        ],
        edges: [{ from: "needed", to: "clear", kind: "information" }],
        groups: [],
      },
    });
    plan.orders[0].additionalProcesses = [
      { modelId: "check", stage: "preparation", releaseId: "clear" },
    ];
    const week = simulateWeek(site, plan, standardWeek());
    expect(week.issues).toEqual([]);
    const lot = week.lots[0];
    expect(lot.process?.releasedAt).toBe(682);
    expect(lot.start).toBe(682);
    expect(
      lot.processRuns!.find((r) => r.stage === "preparation")?.result.steps[0]
        .reason,
    ).toContain("405");
  });
  it("cannot reuse identified receipts across batches, claim them twice or bypass supply at a group input", () => {
    const { site, plan, binding, base, block, draft } = orderExample();
    const issues = () => compileProcesses(site, plan).issues.join(" ");
    plan.orders[0].batches = 2;
    expect(issues()).toContain("one batch");
    plan.orders[0].batches = 1;
    binding.deliveryId = "other";
    expect(issues()).toContain("without a shared delivery");
    delete binding.deliveryId;
    site.inventory = [
      {
        ...binding,
        groupId: binding.groupId!,
        locationId: "stock",
        materialId: base.id,
        opening: 0,
        confirmed: [],
      },
    ];
    expect(issues()).toContain("managed inventory");
    delete site.inventory;
    block("Supply mixing order").demandQuantity = 400;
    expect(issues()).toContain("405 kg");
    expect(
      plannedPurchases(site, [plan]).lines.some(
        (l) => l.material.id === base.id,
      ),
    ).toBe(true);
    draft.groups.push({ id: "short-cut", name: "Mixer only" });
    block("Mix batch").groupId = binding.groupId = "short-cut";
    expect(issues()).toContain("upstream material demand");
  });
  it("withholds production if the available receipts fall short", () => {
    const { site, plan, draft } = orderExample();
    for (const b of draft.blocks)
      for (const unit of b.cargo ?? []) unit.actual = 0;
    const week = simulateWeek(site, plan, standardWeek());
    expect(week.issues).toEqual([]);
    const lot = week.lots[0];
    expect(lot.start).toBeUndefined();
    expect(lot.process?.releasedAt).toBeUndefined();
    expect(lot.reason).toContain("Waiting for additional cargo");
    expect(lot.process?.released).not.toBe(true);
  });
});

function sharedOrders(damagedSecond = false) {
  const { site, plan, binding, block, draft } = orderExample(damagedSecond);
  const area = { id: "staging", name: "Mixer staging", capacity: 2 };
  draft.resources!.push(area);
  const a = block("Supply mixing order");
  const mix = block("Mix batch");
  a.to = area.id;
  const b = { ...a, id: "for-b", name: "Supply B" };
  draft.blocks.push(b, { ...mix, id: "mix-b", name: "Mix B" });
  draft.edges.push(
    { from: block("Scheduled call-off").id, to: b.id, kind: "control" },
    { from: b.id, to: "mix-b", kind: "material" },
  );
  binding.deliveryId = "L-01";
  const other = {
    ...binding,
    releaseId: inspectProcess(site, binding).exits.find(
      (x) => x.name === "Mix B",
    )!.id,
  };
  plan.orders.push({ ...plan.orders[0], id: "B", process: other });
  return {
    site,
    plan,
    binding,
    other,
    block,
    draft,
    a,
    b,
    area,
    run: () =>
      simulateWeek(parseProject(JSON.stringify(site)), plan, standardWeek()),
  };
}
describe("Independent production orders drawing from one physical delivery", () => {
  it("runs each arrival once, credits distinct pallets and hands off by order", () => {
    const { run, a, b } = sharedOrders();
    const week = run();
    expect(week.issues).toEqual([]);
    const [first, second] = week.lots.map((lot) => lot.process!);
    expect(first.releasedAt).toBe(92);
    expect(second.releasedAt).toBe(133);
    expect(second.sharedWith).toBe(week.lots[0].id);
    expect(second.result).toBe(first.result);
    expect(first.result.cargo).toHaveLength(8);
    const rows = cargoStockAt(first.result);
    for (const request of [a, b]) {
      const packs = rows.filter((r) => r.blockId === request.id);
      expect(packs.reduce((t, r) => t + r.actual, 0)).toBe(600);
      expect(
        packs.every((r) => r.state === "issued" && !r.deliveryPointId),
      ).toBe(true);
    }
    expect(week.lots.every((l) => l.start! >= l.process!.releasedAt!)).toBe(
      true,
    );
  });
  it("lets a second order reuse only the returned balance without claiming the first order on a control edge", () => {
    const { site, plan, run, draft, a, b, binding, other } = sharedOrders(true);
    const store = draft.blocks.find(
      (block) => block.cargoAction === "store",
    )!.to!;
    for (const [source, target] of [
      [a, binding],
      [b, other],
    ] as const) {
      const flow = draft.edges.find(
        (e) => e.from === source.id && e.kind === "material",
      )!;
      const weigh = "weigh-" + source.id;
      draft.blocks.push({
        id: weigh,
        kind: "activity",
        name: weigh,
        groupId: binding.groupId,
        cargoAction: "weigh",
        minutes: 10,
      });
      flow.from = weigh;
      draft.edges.push({ from: source.id, to: weigh, kind: "material" });
      const back = source === a ? "back" : "back-b";
      draft.blocks.push({
        id: back,
        name: source === a ? "Return A" : "Return B",
        groupId: binding.groupId,
        kind: "activity",
        minutes: 100,
        cargoAction: "return",
        to: store,
      });
      draft.edges.push({ from: weigh, to: back, kind: "material" });
      if (source === a)
        draft.edges.push({ from: weigh, to: b.id, kind: "control" });
      target.releaseId = inspectProcess(site, target).exits.find(
        (e) => e.name === (source === a ? "Mix batch" : "Mix B"),
      )!.id;
    }
    const week = run();
    expect(week.issues).toEqual([]);
    const [first, second] = week.lots.map((lot) => lot.process!);
    expect(first.releasedAt).toBe(102);
    const returned = first.result.steps.find((s) => s.blockId === "back")!.end!;
    expect(returned).toBeGreaterThan(first.releasedAt!);
    expect(second.releasedAt).toBeGreaterThan(returned);
    expect(second.result).toBe(first.result);
    expect(
      first.result.stock?.reduce((sum, r) => sum + (r.weighed ?? 0), 0),
    ).toBe(810);
    expect(
      cargoStockAt(first.result)
        .filter((row) => row.quality === "released")
        .reduce((sum, row) => sum + (row.remaining ?? row.actual), 0),
    ).toBe(90);
    const putBack = first.result.steps.find(
      (s) => s.blockId === "back-b",
    )!.end!;
    expect(putBack).toBeGreaterThan(second.releasedAt!);
    const available = (at: number) =>
      cargoStockAt(first.result, at).filter((r) => r.available > 0);
    expect(available(putBack - 1)).toEqual([]);
    expect(available(putBack)).toMatchObject([
      { available: 90, locationId: store },
    ]);
    expect(week.lots.every((l) => l.start !== undefined)).toBe(true);
    expect(
      compileProcesses(site, plan).models.get(plan.orders[1])!.get("receiving")!
        .requestIds,
    ).toEqual([b.id]);
  });
  it("does not reserve a carrier for a future order or inherit the other release", () => {
    const { plan, run, b } = sharedOrders();
    plan.orders[1].release = 300;
    const week = run();
    expect(week.issues).toEqual([]);
    const [first, second] = week.lots.map((l) => l.process!);
    expect(first.releasedAt).toBe(92);
    expect(second.releasedAt).toBe(310);
    expect(
      cargoStockAt(first.result, 299).some((r) => r.blockId === b.id),
    ).toBe(false);
    expect(
      cargoStockAt(first.result, 299).reduce((s, r) => s + r.available, 0),
    ).toBe(600);
  });
  it("uses the actual release to break ties when both call-offs precede the first inspection", () => {
    const { plan, run, a, b } = sharedOrders(true);
    plan.orders[0].release = 75;
    const week = run();
    expect(week.issues).toEqual([]);
    const steps = week.lots[0].process!.result.steps;
    expect(steps.find((s) => s.blockId === a.id)?.ready).toBe(75);
    expect(steps.find((s) => s.blockId === b.id)?.ready).toBe(60);
    expect(week.lots.find((l) => l.orderId === "B")?.process?.releasedAt).toBe(
      92,
    );
    expect(week.lots.find((l) => l.orderId === "A")?.start).toBeUndefined();
  });
  it("keeps a short order waiting while the fully supplied order proceeds", () => {
    const { run } = sharedOrders(true);
    const week = run();
    expect(week.issues).toEqual([]);
    expect(week.lots[0].process?.releasedAt).toBe(92);
    expect(week.lots[0].start).toBeDefined();
    expect(week.lots[1].process?.released).not.toBe(true);
    expect(week.lots[1].start).toBeUndefined();
  });
  it("does not mistake a parallel notification for a physical handover", () => {
    const { site, plan, binding, a, draft } = sharedOrders();
    draft.blocks.push({ id: "notify-a", name: "Notify A", kind: "event" });
    draft.edges.push({ from: a.id, to: "notify-a", kind: "information" });
    const check = inspectProcess(site, binding);
    expect(check.issues).toEqual([]);
    binding.releaseId = check.exits.find((e) => e.name === "Notify A")!.id;
    expect(compileProcesses(site, plan).issues.join(" ")).toContain(
      "Choose the material handover",
    );
  });
  it("rejects duplicated exits, missing assignments and incompatible seeds", () => {
    const { site, plan, other, binding } = sharedOrders();
    const issues = () => compileProcesses(site, plan).issues.join(" ");
    expect(issues()).toBe("");
    other.seed = 12;
    expect(issues()).toContain("same process");
    delete other.seed;
    other.releaseId = binding.releaseId;
    expect(issues()).toContain("already assigned");
    plan.orders.pop();
    expect(issues()).toContain("remaining material output");
    delete binding.deliveryId;
    expect(issues()).toContain("shared delivery ID");
  });
});

describe("Mapped delivery capacity in a production week", () => {
  function mapped() {
    const { site, draft, area, run } = sharedOrders();
    draft.resources = draft.resources!.filter((r) => r !== area);
    const point = createAsset("inbound", site.assets, area.id);
    point.place = { ...defaultPlace("inbound"), occupied: 1 };
    point.capacity = 3;
    site.assets.push(point);
    return { point, site, run };
  }
  it("counts opening stock, a slot per dispatched pallet and each actual consignee", () => {
    const { run, point } = mapped();
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.opening?.[point.id]).toBe(1);
    expect(result.peak[point.id]).toBe(3);
    const reservations = result.events.filter(
      (e) => e.assetId === point.id && e.kind === "storage",
    );
    expect(reservations.map((e) => [e.lotId, e.units, e.start, e.end])).toEqual(
      [
        ["A-1", 1, 78, 92],
        ["A-1", 1, 87, 92],
        ["B-1", 1, 123, 133],
        ["B-1", 1, 128, 133],
      ],
    );
  });
  it("shares capacity with route loads, preserves queue order and releases each claim once", () => {
    const { run, point, site } = mapped();
    const calendar = new WeekCalendar(site, standardWeek(), run(), 1);
    const storage = calendar.storage;
    const load = processJob("incoming", "incoming");
    const route = processJob("route", "route");
    const first = storage.tryDelivery(load, point, 3)!;
    expect(storage.free(point)).toBe(1);
    let release: (() => void) | undefined;
    storage.occupy(
      route,
      point,
      (done) => {
        release = done;
      },
      undefined,
      2,
    );
    expect(release).toBeUndefined();
    expect(storage.tryDelivery(load, point, 3)).toBeUndefined();
    first();
    expect(release).toBeDefined();
    first();
    expect(storage.free(point)).toBe(0);
    expect(storage.tryDelivery(load, point, 3)).toBeUndefined();
    release!();
    expect(storage.free(point)).toBe(2);
    const again = storage.tryDelivery(load, point, 3)!;
    expect(storage.free(point)).toBe(1);
    again();
  });
});
