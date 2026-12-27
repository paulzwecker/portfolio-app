import { describe, expect, it } from "vitest";
import { departmentStaff } from "./department-staff";
import type { ProcessGraph } from "./process-v7";
import { productionModel } from "./werk-process";
import { werkSite } from "./werk-v7";
import { standardWeek } from "./week-defaults";
import { simulatePeriod, simulateWeek } from "./week-engine";
import {
  WEEK,
  MAX_PROCESS_SEED,
  orderProcesses,
  processStages,
  productionProcessStages,
  type ProcessStage,
  type WeekPlan,
  type WeekOrder,
  type WeekProcessRun,
} from "./week-model";
import { processIssues, usesRollingPreparation } from "./week-process";
import { weekRoutes } from "./week-routes";

function fixture(stages: ProcessStage[], sale = false) {
  const site = werkSite();
  site.support!.rework.enabled = false;
  const routes = weekRoutes(site);
  const route = sale ? routes.sales[0] : routes.routes[0];
  const graph: ProcessGraph = {
    groups: [],
    blocks: [
      {
        id: "test",
        name: "Inspection",
        kind: "activity",
        minutes: 20,
        people: 1,
        assetId: "lab",
        owner: "Lab",
      },
    ],
    edges: [],
  };
  site.workflows = [{ id: "gate", name: "Release check", graph }];
  const [process, ...additionalProcesses] = stages.map((stage) => ({
    stage,
    modelId: "gate",
    releaseId: "test",
  }));
  const order: WeekOrder = {
    id: "A",
    routeId: route.id,
    priority: 1,
    batches: 1,
    release: 0,
    due: WEEK,
    process,
    additionalProcesses,
  };
  const options = standardWeek();
  const plan: WeekPlan = { orders: [order], campaign: 1 };
  const run = () => simulateWeek(site, plan, options);
  function decision(stage: ProcessStage, pass = 0) {
    const b = orderProcesses(order).find((b) => b.stage === stage)!;
    b.modelId = "decide";
    b.releaseId = "pass";
    site.workflows!.push({
      id: b.modelId,
      name: "Disposition",
      graph: {
        groups: [],
        blocks: [
          {
            ...graph.blocks[0],
            outcomes: [
              { id: "p", name: "Pass", probability: pass },
              { id: "h", name: "Hold", probability: 100 - pass },
            ],
          },
          { id: "decision", kind: "decision", name: "Disposition" },
          { id: "pass", kind: "event", name: "Released" },
          { id: "hold", kind: "event", name: "Quarantine" },
        ],
        edges: [
          { from: "test", to: "decision", kind: "information" },
          { from: "decision", to: "pass", when: "p" },
          { from: "decision", to: "hold", when: "h" },
        ],
      },
    });
  }
  return { site, routes, route, graph, order, options, plan, run, decision };
}

const stages = processStages.slice(1);
const end = (run: WeekProcessRun) => run.started + run.result.duration;

describe("Multiple modeled stages on one production route", () => {
  it("uses physical route order, keeps heating and production and replaces each check once", () => {
    const { site, plan, run, route } = fixture([...stages].reverse());
    const before = structuredClone({ site, plan });
    const result = run();
    expect(result.issues).toEqual([]);
    expect({ site, plan }).toEqual(before);
    expect(result).toMatchObject({
      onTime: 1,
      area: 2000,
      support: { intakeTests: 0, ovenLoads: 1 },
    });
    const [lot] = result.lots;
    const checks = lot.processRuns!;
    expect(lot.process).toBe(checks[0]);
    expect(checks).toHaveLength(18);
    expect(checks.slice(0, 5).map((p) => [p.stage, p.started, end(p)])).toEqual(
      [
        ["receiving", 0, 20],
        ["preparation", 20, 40],
        ["tempering", 540, 560],
        ["mixing", 620, 640],
        ["resin", 1085, 1105],
      ],
    );
    const [oven, supply] = result.support!.events;
    expect(oven).toMatchObject({ start: 40, end: 540 });
    expect(supply).toMatchObject({ start: 560, end: 620 });
    expect(lot).toMatchObject({
      start: 640,
      batchEnd: 1085,
      labEnd: 1105,
      status: "complete",
      end: 2961,
    });
    expect(
      result.events.find(
        (e) => e.assetId === route.upper.mixer.id && e.kind === "work",
      )!.start,
    ).toBe(640);
    expect(checks.at(-1)).toMatchObject({
      stage: "shipping",
      started: 2941,
      released: true,
    });
    expect(checks.reduce((n, p) => n + p.result.personMinutes, 0)).toBe(360);
    expect(
      result.events.filter(
        (e) => e.kind === "sample" || (e.kind === "lab" && !e.processStage),
      ),
    ).toEqual([]);
    for (const item of lot.items) {
      const expected =
        item.kind === "upper" || item.kind === "lower" ? "film" : item.kind;
      const match = checks.filter((c) => c.itemId === item.id);
      expect(match).toHaveLength(1);
      expect(match[0]).toMatchObject({
        stage: expected,
        started: item.at,
        released: true,
      });
      expect(item.release).toBe(end(match[0]));
      expect(
        result.events.some(
          (e) =>
            e.itemId === item.id &&
            e.processStage === expected &&
            e.kind === "lab",
        ),
      ).toBe(true);
      if (item.kind === "tape")
        expect(
          result.events.some(
            (e) =>
              e.itemId === item.workId &&
              e.assetId === item.assetId &&
              e.kind === "work",
          ),
        ).toBe(true);
    }
    expect(
      result.events
        .filter((e) => e.processStage)
        .every((e) => e.processOwner === "Lab"),
    ).toBe(true);
    const lab = result.events.filter((e) => e.kind === "lab");
    for (let i = 1; i < lab.length; i++)
      expect(lab[i].start).toBeGreaterThanOrEqual(lab[i - 1].end);
    expect(
      result.events.some(
        (e) => e.kind === "wait" && e.processStage === "tape" && !!e.itemId,
      ),
    ).toBe(true);
  });

  it.each(["event", "activity"] as const)(
    "records a zero-work %s without delaying preheated inputs",
    (kind) => {
      const { site, plan, order, options, graph, run } = fixture([
        "preparation",
        "tempering",
      ]);
      graph.blocks = [{ id: "test", name: "Recorded", kind, minutes: 0 }];
      plan.orders.push({ ...order, id: "B", release: 3200 });
      const standard = simulateWeek(
        site,
        {
          ...plan,
          orders: plan.orders.map((o) => ({
            ...o,
            process: undefined,
            additionalProcesses: undefined,
          })),
        },
        options,
      );
      expect(usesRollingPreparation(site, plan)).toBe(false);
      const result = run();
      const [monday, later] = result.lots;
      expect(monday.processRuns).toMatchObject([
        {
          stage: "preparation",
          started: 0,
          preparedInAdvance: true,
          released: true,
        },
        {
          stage: "tempering",
          started: 0,
          preparedInAdvance: true,
          released: true,
        },
      ]);
      const oven = result.support!.events.find(
        (e) => e.lotId === later.id && e.resource.startsWith("Oven"),
      )!;
      expect(later.processRuns).toMatchObject([
        { stage: "preparation", started: oven.start, released: true },
        { stage: "tempering", started: oven.end, released: true },
      ]);
      for (const lot of result.lots) {
        delete lot.process;
        delete lot.processRuns;
      }
      expect(result).toEqual(standard);
      graph.blocks[0].people = 1;
      expect(usesRollingPreparation(site, plan)).toBe(true);
    },
  );

  it("applies one shared receipt and separate checks to every subsequent batch", () => {
    const { order, run } = fixture(["mixing", "receiving", "resin"]);
    order.batches = 2;
    order.additionalProcesses![0].deliveryId = "IN-01";
    const result = run();
    const [a, b] = result.lots;
    expect(result.issues).toEqual([]);
    expect(b.processRuns![0]).toMatchObject({
      stage: "receiving",
      sharedWith: a.id,
      released: true,
    });
    expect(b.processRuns![0].result).toBe(a.processRuns![0].result);
    for (const lot of result.lots) {
      expect(lot.processRuns!.map((t) => t.stage)).toEqual([
        "receiving",
        "mixing",
        "resin",
      ]);
      expect(lot.status).toBe("complete");
    }
    for (const stage of ["receiving", "mixing", "resin"])
      expect(
        result.events
          .filter((e) => e.kind === "lab" && e.processStage === stage)
          .reduce((sum, e) => sum + e.end - e.start, 0),
      ).toBe(stage === "receiving" ? 20 : 40);
  });

  it("respects earlier recipe samples waiting for a shared lab", () => {
    const { site, order, routes, options, graph, run, plan } = fixture([]);
    delete order.additionalProcesses;
    options.sampleStaff = true;
    Object.assign(graph.blocks[0], { minutes: 1900, people: 0 });
    const second = { ...order, id: "B" };
    order.due = 2490;
    plan.orders.push(second, {
      ...order,
      id: "Delivery",
      routeId: "",
      process: { modelId: "gate", stage: "delivery", releaseId: "test" },
    });
    const resin = productionModel(site, routes.routes[0]);
    resin.blocks = resin.blocks.filter((b) => b.id.startsWith("resinQc"));
    resin.edges = resin.edges.filter(
      (e) => e.from.startsWith("resinQc") && e.to.startsWith("resinQc"),
    );
    resin.blocks.find((b) => b.id === "resinQcMove")!.people = 0;
    site.workflows!.push({ id: "sample", name: "Sample", graph: resin });
    const standard = run();
    expect(standard.lots.map((l) => l.labEnd)).toEqual([1935, 1965, undefined]);
    second.process = {
      modelId: "sample",
      stage: "resin",
      releaseId: "resinQcReport",
    };
    const custom = run();
    expect(custom.lots.map((l) => l.labEnd)).toEqual(
      standard.lots.map((l) => l.labEnd),
    );
    expect(custom.lots[0].end).toBe(standard.lots[0].end);
    expect(custom.onTime).toBe(standard.onTime);
    expect(
      custom.events
        .filter((e) => e.service === "lab" && !e.itemId)
        .map((e) => [e.lotId, e.start, e.end]),
    ).toEqual([
      ["A-1", 475, 1900],
      ["B-1", 935, 1930],
    ]);
  });

  it("queues modeled work by lab arrival and skips ineligible requests", () => {
    const { site, plan, run } = fixture([]);
    site.departmentStaff = {
      ...departmentStaff(site),
      Lab: { Früh: 0, Spät: 0, Nacht: 0 },
    };
    site.workflows = [];
    plan.orders = [];
    const submit = (
      id: string,
      release: number,
      prepare: number,
      minutes: number,
    ) => {
      const graph: ProcessGraph = {
        groups: [],
        blocks: [
          { id: "prep", name: "Prepare", kind: "activity", minutes: prepare },
          {
            id: "test",
            name: "Test",
            kind: "activity",
            assetId: "lab",
            minutes,
          },
        ],
        edges: [{ from: "prep", to: "test" }],
      };
      site.workflows!.push({ id, name: id, graph });
      plan.orders.push({
        id,
        release,
        priority: 1,
        routeId: "",
        batches: 1,
        due: 140,
        process: { stage: "delivery", modelId: id, releaseId: "test" },
      });
      return graph.blocks[1];
    };
    submit("D", 0, 0, 120);
    submit("A", 0, 100, 20);
    const early = submit("B", 10, 0, 20);
    expect(run().lots.map((l) => l.end)).toEqual([120, 160, 140]);
    early.people = 1;
    expect(run().lots.map((l) => l.end)).toEqual([120, 140, undefined]);
  });

  it("keeps draws paired to physical items across contention and wraps the configured seed", () => {
    const { order, options, run } = fixture(["film", "tape", "slit"]);
    order.batches = 2;
    for (const b of orderProcesses(order)) b.seed = MAX_PROCESS_SEED;
    const draws = () =>
      run()
        .lots.flatMap((l) =>
          l.processRuns!.map((c) => [c.stage, c.itemId, c.seed]),
        )
        .sort();
    const first = draws();
    options.labSlots = 2;
    expect(draws()).toEqual(first);
    for (const stage of ["film", "tape", "slit"]) {
      const seeds = first.filter((c) => c[0] === stage).map((c) => c[2]);
      expect(seeds).toHaveLength(8);
      expect(new Set(seeds)).toEqual(
        new Set([MAX_PROCESS_SEED, 1, 2, 3, 4, 5, 6, 7]),
      );
    }
  });

  it.each(["preparation", "tempering", "mixing"] as const)(
    "stops at a failed %s check before any mixer work",
    (stage) => {
      const { run, decision } = fixture([
        "receiving",
        "preparation",
        "tempering",
        "mixing",
        "resin",
      ]);
      decision(stage);
      const result = run();
      const [lot] = result.lots;
      expect(lot).toMatchObject({ status: "blocked", area: 0 });
      expect(lot.start).toBeUndefined();
      expect(lot.processRuns!.at(-1)).toMatchObject({ stage, released: false });
      expect(result.support!.ovenLoads).toBe(stage === "preparation" ? 0 : 1);
      expect(result.support!.events.some((e) => e.resource === "Supply")).toBe(
        stage === "mixing",
      );
    },
  );

  it.each(["film", "tape"] as const)(
    "cleans up sibling %s checks on hold and admits a second order",
    (stage) => {
      const { order, plan, decision, run } = fixture([
        "resin",
        "film",
        "tape",
        "slit",
        "shipping",
      ]);
      decision(stage);
      const other = structuredClone(order);
      other.id = "B";
      Object.assign(
        orderProcesses(other).find((b) => b.stage === stage)!,
        { modelId: "gate", releaseId: "test" },
      );
      plan.orders.push(other);
      const result = run();
      const [held, next] = result.lots;
      expect(held.status).toBe("blocked");
      expect(
        held.processRuns!.some((p) => p.stage === stage && !p.released),
      ).toBe(true);
      expect(
        held.items.some((t) => t.kind === (stage === "film" ? "tape" : "slit")),
      ).toBe(false);
      expect(
        result.events.some(
          (e) => e.lotId === held.id && e.processStage && e.end > held.end!,
        ),
      ).toBe(false);
      expect(next.status).toBe("complete");
      expect(result.onTime).toBe(1);
    },
  );

  it("replaces a per-order recipe sample interrupted by a held sibling roll", () => {
    const { order, run, routes, decision, graph } = fixture(["tape"]);
    order.batches = 2;
    order.process!.seed = 13;
    graph.blocks[0].assetId = undefined;
    decision("tape", 70);
    Object.assign(routes.routes[0].slitMaterial.inspection!, {
      frequency: "order",
      measurement: 300,
    });
    const result = run();
    const [held, next] = result.lots;
    expect(held.status).toBe("blocked");
    expect(held.items.some((i) => i.kind === "slit" && !i.release)).toBe(true);
    expect(next.status).toBe("complete");
    const checked = result.events.filter(
      (e) => e.kind === "lab" && e.itemId?.endsWith("-S"),
    );
    expect(checked.map((e) => e.lotId)).toEqual([next.id]);
  });

  it("keeps good area from earlier slit bundles when a later one is held", () => {
    const { run, decision } = fixture(["slit", "shipping"]);
    decision("slit", 50);
    const result = run();
    const [lot] = result.lots;
    expect(lot.processRuns!.map((p) => p.released)).toEqual([
      true,
      true,
      false,
    ]);
    expect(lot.status).toBe("blocked");
    expect(result.area).toBe(1000);
    expect(result.onTime).toBe(0);
  });

  it.each([true, false])(
    "retains output accounting while the shipping gate blocks handover (resin=%s)",
    (sale) => {
      const { run, decision } = fixture(["resin", "shipping"], sale);
      const normal = run();
      const lot = normal.lots[0];
      const shipping = lot.processRuns!.at(-1)!;
      const ready = sale
        ? Math.max(...lot.units.map((u) => u.arrived!))
        : Math.max(
            ...lot.items
              .filter((t) => t.kind === "slit")
              .map((t) => t.release!),
          );
      expect(shipping.started).toBe(ready);
      expect(lot.end).toBe(ready + 20);
      expect(normal.saleKg).toBe(sale ? 1000 : 0);
      decision("shipping");
      const result = run();
      expect(result.onTime).toBe(0);
      expect(result.saleKg).toBe(0);
      expect(result.area).toBe(sale ? 0 : normal.area);
      expect(result.lots[0].status).toBe("blocked");
      if (sale)
        expect(
          result.lots[0].units.every((u) => u.consumed === undefined),
        ).toBe(true);
    },
  );

  it("accepts shipment approval at expiry but interrupts it one minute later", () => {
    const { routes, run } = fixture(["shipping"]);
    const normal = run().lots[0];
    const first = normal.items.find((t) => t.kind === "slit")!;
    const budget = normal.end! - first.at;
    routes.routes[0].slitMaterial.outtime = budget / 60;
    expect(run().lots[0].status).toBe("complete");
    routes.routes[0].slitMaterial.outtime = (budget - 1) / 60;
    const expired = run().lots[0];
    expect(expired).toMatchObject({
      status: "expired",
      reason: "Outtime · " + first.id,
      end: normal.end! - 1,
      process: {
        stage: "shipping",
        result: { personMinutes: 19, complete: false },
      },
    });
    expect(expired.process!.released).toBeUndefined();
  });

  it("retains an open shipment into the next week and counts it late after approval", () => {
    const { site, plan, options, run, graph } = fixture(["shipping"]);
    graph.blocks[0].minutes = 180;
    graph.blocks[0].assetId = undefined;
    graph.blocks[0].owner = undefined;
    options.production24 = options.lab24 = options.logistics24 = true;
    const normal = run().lots[0];
    const at = normal.process!.started;
    graph.blocks[0].minutes = WEEK - at + 10;
    site.materials!.forEach((m) => (m.outtime = 500));
    const partial = run().lots[0];
    expect(partial.status).toBe("open");
    expect(partial.process!.result.personMinutes).toBe(WEEK - at);
    const period = simulatePeriod(
      site,
      [plan, { orders: [], campaign: 1 }],
      options,
    );
    expect(period.lots[0].end).toBe(WEEK + 10);
    expect(period.onTime).toBe(0);
  });

  it("rejects duplicated, exclusive, stale, and route-incompatible stages before any work", () => {
    const { site, plan, order, run, route } = fixture(
      ["receiving", "shipping"],
      true,
    );
    expect(productionProcessStages(route)).toEqual([
      "receiving",
      "preparation",
      "tempering",
      "mixing",
      "resin",
      "shipping",
    ]);
    expect(usesRollingPreparation(site, plan)).toBe(true);
    const extra = order.additionalProcesses![0];
    for (const stage of [
      "delivery",
      "receiving",
      "slit",
      "film",
      "tape",
    ] as const) {
      extra.stage = stage;
      expect(processIssues(site, plan)).not.toHaveLength(0);
      expect(run().lots).toEqual([]);
    }
    extra.stage = "shipping";
    extra.modelId = "deleted";
    expect(processIssues(site, plan)[0]).toMatch(
      /A · shipping · Process model missing/,
    );
    delete order.process;
    expect(run().issues[0]).toMatch(/first process/);
  });
});
