import { describe, expect, it } from "vitest";
import { cargoStockAt, inspectionOutcomes } from "./cargo-stock";
import { departmentStaff } from "./department-staff";
import { emptySite } from "./example";
import { bindDraws } from "./event-draws";
import { processKey } from "./distribution-keys";
import { blankMaterial } from "./materials";
import type { Site } from "./model";
import type { CargoUnit } from "./process-cargo";
import {
  simulateProcess,
  type ProcessBlock,
  type ProcessGraph,
} from "./process-v7";
import { processResources } from "./process-v7-resources";
import { createScheduledProcess } from "./process-v7-runtime";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekPlan } from "./week-model";
import { weekExample } from "./week-routes";

function activity(id: string, minutes: number): ProcessBlock {
  return { id, name: id, kind: "activity", minutes };
}

function shipment(capacity = 3, site = emptySite()) {
  const material = {
    ...blankMaterial("incoming"),
    name: "Resin",
    container: "Drum",
    quantity: 80,
    containersPerSlot: 2,
  };
  site.materials = [...(site.materials ?? []), material];
  const cargo: CargoUnit[] = ["P1", "P1", "P2", "P3"].map((carrierId, i) => ({
    id: "D" + (i + 1),
    carrierId,
    materialId: material.id,
    expected: material.quantity,
    container: material.container,
    unit: material.unit,
    lot: "L1",
  }));
  const store: ProcessBlock = {
    ...activity("put", 3),
    cargoSource: "in",
    cargoAction: "store",
    carriersPerTrip: 1,
    owner: "Warehouse",
    people: 1,
    assetId: "lift",
    to: "area",
  };
  const lab: ProcessBlock = {
    ...activity("lab", 9),
    cargoSource: "in",
    cargoAction: "inspect",
    outcomes: inspectionOutcomes(),
  };
  const graph: ProcessGraph = {
    groups: [],
    resources: [
      { id: "area", name: "Storage", capacity },
      { id: "lift", name: "Forklift", capacity: 1 },
    ],
    blocks: [{ ...activity("in", 2), cargo }, store, lab],
    edges: [
      { from: "in", to: "put" },
      { from: "in", to: "lab" },
    ],
  };
  function withdraw(action: "issue" | "remove", limit = 1) {
    const block: ProcessBlock = {
      ...activity(action, 4),
      cargoSource: "in",
      cargoAction: action,
      carriersPerTrip: limit,
    };
    graph.blocks.push(block);
    graph.edges.push({ from: "in", to: action });
    return block;
  }
  return { site, graph, store, cargo, lab, withdraw };
}

describe("Repeated activity visits", () => {
  it("releases capacity and personnel between visits, reselects an alternative and propagates only at the end", () => {
    const site = emptySite();
    const graph: ProcessGraph = {
      groups: [],
      resources: [
        { id: "a", name: "Line A", capacity: 1 },
        { id: "b", name: "Line B", capacity: 1 },
      ],
      blocks: [
        {
          ...activity("cycle", 3),
          repeatCount: 3,
          people: 1,
          owner: "Warehouse",
          assetId: "a",
          alternatives: ["b"],
        },
        { ...activity("peer", 4), assetId: "a" },
        activity("after", 1),
      ],
      edges: [{ from: "cycle", to: "after" }],
    };
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    expect(result.cycles).toMatchObject([
      { index: 1, ready: 0, start: 0, end: 3, resourceId: "a" },
      { index: 2, ready: 3, start: 3, end: 6, resourceId: "b" },
      { index: 3, ready: 6, start: 6, end: 9, resourceId: "b" },
    ]);
    expect(result.cycles!.every((c) => c.crew.length === 1)).toBe(true);
    expect(result.steps).toMatchObject([
      { start: 0, end: 9, wait: 0 },
      { start: 3, end: 7, wait: 3 },
      { start: 9, end: 10 },
    ]);
    expect(
      result.events.filter((e) => e.blockId === "cycle" && e.state === "done"),
    ).toMatchObject([{ at: 9 }]);
    expect(result.personMinutes).toBe(9);
  });

  it("traces an intermediate release through that cycle's own blockers", () => {
    const site = emptySite();
    site.departmentStaff = {
      ...departmentStaff(site),
      Warehouse: { Früh: 1, Spät: 0, Nacht: 0 },
    };
    const graph: ProcessGraph = {
      groups: [],
      resources: [
        { id: "a", name: "Line A", capacity: 1 },
        { id: "b", name: "Line B", capacity: 1 },
      ],
      blocks: [
        { ...activity("prime", 2), owner: "Warehouse", people: 1 },
        {
          ...activity("cycle", 3),
          owner: "Warehouse",
          people: 1,
          repeatCount: 3,
          assetId: "a",
          alternatives: ["b"],
        },
        activity("delay", 3),
        { ...activity("peer", 20), assetId: "a" },
        { ...activity("later", 5), assetId: "b" },
      ],
      edges: [
        { from: "delay", to: "peer" },
        { from: "delay", to: "later" },
      ],
    };
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    expect(result.cycles).toMatchObject([
      { start: 2, end: 5 },
      { start: 8, end: 11 },
      { start: 11, end: 14 },
    ]);
    expect(result.steps[3]).toMatchObject({
      start: 5,
      end: 25,
      blockedBy: ["cycle"],
    });
    expect(result.steps[1].blockedBy).toContain("later");
    expect(result.criticalPath).toEqual(["prime", "cycle", "peer"]);
  });

  it("resamples exactly once per started cycle, accounts snapshots and cancellation without phantom work", () => {
    const site = emptySite();
    const repeated = {
      ...activity("cycle", 2),
      people: 1,
      owner: "Warehouse" as const,
      repeatCount: 4,
      maxMinutes: 15,
    };
    const graph: ProcessGraph = { groups: [], blocks: [repeated], edges: [] };
    const draws: number[] = [];
    const pool = processResources(site, graph, {});
    const engine = createScheduledProcess(
      site,
      graph,
      {},
      pool,
      (_, attempt) => {
        draws.push(attempt);
        return 2 + attempt;
      },
    );
    expect(draws).toEqual([]);
    engine.snapshot(3);
    engine.snapshot(3);
    expect(draws).toEqual([0, 1]);
    expect(engine.result.personMinutes).toBe(3);
    expect(engine.result.cycles).toMatchObject([
      { index: 1, end: 2 },
      { index: 2, start: 2 },
    ]);
    expect(engine.result.cycles![1].end).toBeUndefined();
    engine.advance(5);
    engine.stop(6);
    expect(draws).toEqual([0, 1, 2]);
    expect(engine.result.cycles?.at(-1)).toMatchObject({
      index: 3,
      start: 5,
      cancelledAt: 6,
    });
    expect(engine.result.steps[0].end).toBeUndefined();
    expect(engine.result.personMinutes).toBe(6);
    expect(pool.occupied.size).toBe(0);
    const sampled = simulateProcess(site, graph, { seed: 31 });
    expect(sampled.cycles).toHaveLength(4);
    expect(
      new Set(sampled.cycles!.map((c) => c.end! - c.start)).size,
    ).toBeGreaterThan(1);
    expect(simulateProcess(site, graph, { seed: 31 })).toEqual(sampled);
  });
});

describe("Repeated physical trips", () => {
  it.each(["issue", "remove"] as const)(
    "completes parallel %s requests when one takes the last carrier",
    (action) => {
      const { site, graph, withdraw } = shipment();
      const first = withdraw(action);
      const second = { ...first, id: "second" };
      graph.blocks.push(second, activity("after", 1));
      graph.edges.push(
        { from: "in", to: "second" },
        { from: "second", to: "after" },
      );
      const result = simulateProcess(
        site,
        graph,
        action === "remove" ? { forcedOutcomes: { lab: "rejected" } } : {},
      );
      expect(result.issues).toEqual([]);
      expect(result.cycles?.filter((c) => c.blockId !== "put")).toMatchObject([
        { blockId: action, index: 1, start: 11, end: 15, carrierIds: ["P1"] },
        { blockId: "second", index: 1, start: 11, end: 15, carrierIds: ["P2"] },
        { blockId: action, index: 2, start: 15, end: 19, carrierIds: ["P3"] },
      ]);
      expect(result.steps.slice(-2)).toMatchObject([
        { state: "done", end: 15 },
        { start: 15, end: 16 },
      ]);
      expect(
        result.events.filter(
          (e) => e.blockId === "second" && e.state === "done",
        ),
      ).toHaveLength(1);
      expect(
        cargoStockAt(result).every(
          (c) => c.state === (action === "remove" ? "removed" : "issued"),
        ),
      ).toBe(true);
    },
  );

  it("retires a queued trip when another issue claims the remainder while its worker is busy", () => {
    const { site, graph, withdraw } = shipment(3, weekExample());
    site.departmentStaff = {
      ...departmentStaff(site),
      Warehouse: { Früh: 1, Spät: 0, Nacht: 0 },
    };
    const issue = withdraw("issue");
    issue.owner = "Warehouse";
    issue.people = 1;
    graph.blocks.push(
      { ...issue, id: "other", people: 0 },
      activity("delay", 15),
      { ...activity("peer", 10), owner: "Warehouse", people: 1, priority: 1 },
    );
    graph.edges.push(
      { from: "in", to: "other" },
      { from: "delay", to: "peer" },
    );
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    expect(result.steps.find((s) => s.blockId === "issue")).toMatchObject({
      state: "done",
      start: 11,
      end: 15,
      wait: 9,
    });
    expect(result.cycles?.filter((c) => c.blockId === "issue")).toHaveLength(1);
    expect(result.steps.at(-1)).toMatchObject({ start: 15, end: 25 });
    expect(result.personMinutes).toBe(23);
    const week = runDelivery(site, graph, "issue", 1, 0);
    expect(week.issues).toEqual([]);
    expect(week.lots[0].process!.result.complete).toBe(true);
    expect(
      week.events.filter((e) => e.blockId === "issue" && e.end > 15),
    ).toEqual([]);
  });

  it("admits a partial load and recycles its slots only on withdrawal, while quality control finishes", () => {
    const { site, graph, store, withdraw } = shipment(2);
    store.carriersPerTrip = 3;
    withdraw("issue", 2);
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    expect(result.cycles).toMatchObject([
      { blockId: "put", index: 1, start: 2, end: 5, carrierIds: ["P1", "P2"] },
      {
        blockId: "issue",
        index: 1,
        start: 11,
        end: 15,
        carrierIds: ["P1", "P2"],
      },
      {
        blockId: "put",
        index: 2,
        ready: 5,
        start: 15,
        end: 18,
        carrierIds: ["P3"],
      },
      {
        blockId: "issue",
        index: 2,
        ready: 15,
        start: 18,
        end: 22,
        carrierIds: ["P3"],
      },
    ]);
    expect(result.steps[1]).toMatchObject({ start: 2, end: 18, wait: 10 });
    expect(result.steps[3]).toMatchObject({ start: 11, end: 22, wait: 12 });
    expect(result.ownerMinutes?.Warehouse).toBe(6);
    expect(cargoStockAt(result, 6).map((c) => c.state)).toEqual([
      "stored",
      "stored",
      "stored",
      "dock",
    ]);
    expect(cargoStockAt(result, 14).every((c) => c.available === 0)).toBe(true);
    expect(cargoStockAt(result).map((c) => c.state)).toEqual(
      Array(4).fill("issued"),
    );
  });

  it("keeps all packs of a damaged carrier together and waits for later eligible carriers", () => {
    const { site, graph, lab, cargo, withdraw } = shipment(1);
    lab.minutes = 1;
    cargo[1].damaged = true;
    cargo[3].damaged = true;
    withdraw("issue");
    withdraw("remove");
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    expect(result.cycles?.map((c) => [c.blockId, c.carrierIds])).toEqual([
      ["put", ["P1"]],
      ["remove", ["P1"]],
      ["put", ["P2"]],
      ["issue", ["P2"]],
      ["put", ["P3"]],
      ["remove", ["P3"]],
    ]);
    expect(cargoStockAt(result).map((c) => c.state)).toEqual([
      "removed",
      "removed",
      "issued",
      "removed",
    ]);
  });

  it("does not grant release for rejected cargo and never invents a trip for missing carriers", () => {
    const { site, graph, cargo, withdraw } = shipment();
    withdraw("issue");
    const blocked = simulateProcess(site, graph, {
      forcedOutcomes: { lab: "rejected" },
    });
    expect(blocked.complete).toBe(false);
    expect(blocked.issues.join(" ")).toContain("blocked by quality");
    expect(blocked.cycles?.every((c) => c.blockId === "put")).toBe(true);
    for (const drum of cargo) drum.actual = 0;
    const missing = simulateProcess(site, graph);
    expect(missing.steps[1]).toMatchObject({ state: "done", start: 2, end: 2 });
    expect(missing.complete).toBe(false);
    expect(missing.cycles).toBeUndefined();
    expect(missing.personMinutes).toBe(0);
    expect(cargoStockAt(missing)).toEqual([]);
  });

  it("blocks partial putaway at capacity without holding the worker or releasing downstream work", () => {
    const { site, graph } = shipment(1);
    graph.blocks.push(activity("after", 1));
    graph.edges.push({ from: "put", to: "after" });
    const result = simulateProcess(site, graph);
    expect(result.complete).toBe(false);
    expect(result.cycles).toMatchObject([{ index: 1, end: 5 }]);
    expect(result.steps[1]).toMatchObject({
      state: "blocked",
      start: 2,
      wait: 6,
      crew: [],
    });
    expect(result.steps[1].end).toBeUndefined();
    expect(result.steps.at(-1)?.start).toBeUndefined();
    expect(result.personMinutes).toBe(3);
    expect(result.issues.join(" ")).toContain("No compatible slot");
  });

  it("cancels the active withdrawal without returning earlier issues or freeing an occupied place", () => {
    const { site, graph, withdraw } = shipment();
    const issue = withdraw("issue");
    issue.assetId = "lift";
    const pool = processResources(site, graph, {});
    const run = createScheduledProcess(site, graph, {}, pool);
    run.advance(16);
    run.stop(17);
    expect(run.result.cycles?.slice(-2)).toMatchObject([
      { blockId: "issue", index: 1, end: 15 },
      { blockId: "issue", index: 2, cancelledAt: 17 },
    ]);
    expect(cargoStockAt(run.result).map((c) => c.available)).toEqual([
      0, 0, 80, 80,
    ]);
    expect(
      pool.reserve({ ...activity("one", 2), assetId: "area" }),
    ).toHaveProperty("crew");
    expect(
      pool.reserve({ ...activity("two", 2), assetId: "area" }),
    ).toHaveProperty("wait");
    expect(
      pool.reserve({ ...activity("lift-other", 2), assetId: "lift" }),
    ).toHaveProperty("crew");
  });

  it("retains completed stock when cancelling a later trip, releasing only that reservation", () => {
    const { site, graph } = shipment(2);
    const pool = processResources(site, graph, {});
    const run = createScheduledProcess(site, graph, {}, pool);
    run.advance(6);
    run.stop(7);
    expect(run.result.cycles).toMatchObject([
      { index: 1, end: 5 },
      { index: 2, cancelledAt: 7 },
    ]);
    expect(cargoStockAt(run.result).map((c) => c.state)).toEqual([
      "stored",
      "stored",
      "dock",
      "dock",
    ]);
    expect(
      cargoStockAt(run.result).every((c) => c.quality === "unchecked"),
    ).toBe(true);
    expect(pool.occupied.size).toBe(0);
    expect(
      pool.reserve({ ...activity("one", 2), assetId: "area" }),
    ).toHaveProperty("crew");
    expect(
      pool.reserve({ ...activity("two", 2), assetId: "area" }),
    ).toHaveProperty("wait");
    expect(run.result.personMinutes).toBe(5);
  });
});

function weekly(
  batches: number,
  release: number,
  observations?: Map<string, number>,
) {
  const site = weekExample();
  const graph: ProcessGraph = {
    groups: [],
    edges: [],
    blocks: [
      {
        ...activity("cycle", 4),
        owner: "Warehouse",
        people: 1,
        repeatCount: 3,
      },
    ],
  };
  site.departmentStaff = {
    ...departmentStaff(site),
    Warehouse: { Früh: 1, Spät: 0, Nacht: 0 },
  };
  if (observations)
    bindDraws(
      site,
      42,
      {
        [processKey("model", "cycle")]: {
          kind: "empirical",
          params: [8, 10, 12],
          origin: "measured",
        },
      },
      undefined,
      { record: (_, event, value) => observations.set(event, value) },
    );
  return runDelivery(site, graph, "cycle", batches, release);
}

function runDelivery(
  site: Site,
  graph: ProcessGraph,
  releaseId: string,
  batches: number,
  release: number,
) {
  site.workflows = [{ id: "model", name: "Repeated lifts", graph }];
  const plan: WeekPlan = {
    campaign: 1,
    commitments: [],
    orders: [
      {
        id: "A",
        routeId: "",
        batches,
        priority: 2,
        release,
        due: WEEK,
        process: {
          modelId: "model",
          stage: "delivery",
          releaseId,
          seed: 1,
        },
      },
    ],
  };
  return simulateWeek(site, plan, standardWeek());
}

describe("Cycles on the production calendar", () => {
  it("pauses only the interrupted cycle, resumes it and releases the lot after all cycles", () => {
    const week = weekly(1, 475);
    expect(week.issues).toEqual([]);
    const lot = week.lots[0];
    const result = lot.process!.result;
    expect(result.cycles).toMatchObject([
      { start: 0, end: 4 },
      { start: 4, end: 968, paused: 960 },
      { start: 968, end: 972 },
    ]);
    expect(result.steps[0]).toMatchObject({ start: 0, end: 972, wait: 960 });
    expect(result.personMinutes).toBe(12);
    expect(lot.end).toBe(1447);
    expect(
      week.events.some(
        (e) => e.kind === "staff" && e.start === 480 && e.end === 1440,
      ),
    ).toBe(true);
  });

  it("keys duration draws by physical visit even when the plant clock delays a start", () => {
    const observations = new Map<string, number>();
    const week = weekly(2, 0, observations);
    expect(week.issues).toEqual([]);
    expect(observations.size).toBe(6);
    const visits = week.lots
      .flatMap((l) => l.process!.result.cycles!)
      .sort((a, b) => a.start - b.start);
    expect(visits.map((c) => c.end! - c.start)).toEqual([
      ...observations.values(),
    ]);
  });

  it("lets all waiting lots claim the same worker before the next cycle", () => {
    const week = weekly(3, 0);
    expect(week.issues).toEqual([]);
    expect(
      week.lots.map((l) => l.process!.result.cycles?.map((c) => c.start)),
    ).toEqual([
      [0, 12, 24],
      [4, 16, 28],
      [8, 20, 32],
    ]);
    expect(week.lots.map((l) => l.process!.result.personMinutes)).toEqual([
      12, 12, 12,
    ]);
  });
});
