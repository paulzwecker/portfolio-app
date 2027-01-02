import { describe, expect, it } from "vitest";
import { emptySite } from "./example";
import { blankMaterial } from "./materials";
import type { CargoUnit } from "./process-cargo";
import { type ProcessGraph, simulateProcess } from "./process-v7";
import { processResources } from "./process-v7-resources";
import { createScheduledProcess } from "./process-v7-runtime";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekPlan } from "./week-model";
import { weekExample } from "./week-routes";

function delivery(site = emptySite()) {
  const material = {
    ...blankMaterial("incoming"),
    name: "Incoming resin",
    container: "Drum",
    quantity: 80,
    containersPerSlot: 2,
  };
  site.materials = [...(site.materials ?? []), material];
  const cargo: CargoUnit[] = [1, 2, 3].map((n) => ({
    id: "D" + n,
    lot: n < 3 ? "A" : "B",
    materialId: material.id,
    carrierId: n < 3 ? "P1" : "P2",
    container: material.container,
    unit: material.unit,
    expected: material.quantity,
  }));
  const graph: ProcessGraph = {
    groups: [],
    resources: [
      { id: "dock", name: "Dock", capacity: 1 },
      { id: "fork", name: "Forklift", capacity: 1 },
    ],
    blocks: [
      {
        id: "call",
        name: "Call",
        kind: "activity",
        assetId: "dock",
        holdUntil: "unload",
        minutes: 2,
      },
      {
        id: "unload",
        name: "Unload",
        kind: "activity",
        assetId: "fork",
        owner: "Warehouse",
        people: 1,
        minutes: 10,
        cargo,
      },
      {
        id: "check",
        name: "All checked?",
        kind: "decision",
        condition: "cargo",
      },
      { id: "ok", name: "Complete", kind: "event" },
      { id: "review", name: "Review", kind: "event", hold: true },
    ],
    edges: [
      { from: "call", to: "unload" },
      { from: "unload", to: "check", kind: "information", minutes: 1 },
      { from: "check", to: "ok", when: "yes" },
      { from: "check", to: "review", when: "no" },
    ],
  };
  return { site, graph, cargo };
}

describe("Individual cargo checks on the process clock", () => {
  it("reports only completed checks and keeps the remaining work reserved across snapshots", () => {
    const { site, graph } = delivery();
    const pool = processResources(site, graph, {});
    const run = createScheduledProcess(site, graph, {}, pool);
    expect(run.result.issues).toEqual([]);
    expect(run.advance(2)).toBe(6);
    run.snapshot(5);
    expect(run.result.cargo ?? []).toHaveLength(0);
    run.snapshot(6);
    run.snapshot(6);
    expect(run.result.cargo).toHaveLength(1);
    expect(run.result.cargo?.[0]).toMatchObject({
      blockId: "unload",
      id: "D1",
      lot: "A",
      carrierId: "P1",
      actual: 80,
      status: "matched",
      at: 6,
    });
    const [active] = pool.occupied.values();
    expect(run.continues(active, 9)).toBe(true);
    expect(run.continues(active, 12)).toBe(false);
    expect(run.advance(9)).toBe(12);
    expect(run.result.cargo?.map((row) => row.at)).toEqual([6, 9]);
    expect(run.result.events.filter((e) => e.releases)).toHaveLength(0);
    expect(run.result.steps[2].outcome).toBeUndefined();
    expect(run.advance(12)).toBe(13);
    expect(run.result.cargo?.map((row) => row.at)).toEqual([6, 9, 12]);
    expect(run.result.steps[2].outcome).toBeUndefined();
    expect(pool.occupied.size).toBe(0);
    run.advance(13);
    expect(run.result.steps[2].outcome).toBe("yes");
    expect(run.result.complete).toBe(true);
    expect(run.result.personMinutes).toBe(10);
  });

  it("applies the same sampled duration to all units, even with multiple checks in one minute", () => {
    const { site, graph } = delivery();
    const run = createScheduledProcess(site, graph, {}, undefined, (b) =>
      b.id === "unload" ? 2 : undefined,
    );
    run.advance(5);
    expect(run.result.issues).toEqual([]);
    expect(run.result.cargo?.map((row) => [row.id, row.at])).toEqual([
      ["D1", 3],
      ["D2", 4],
      ["D3", 4],
    ]);
    expect(run.result.steps[1]).toMatchObject({ start: 2, end: 4 });
    expect(run.result.personMinutes).toBe(2);
  });

  it.each([
    [{ damaged: true as const }, "damaged"],
    [{ actual: 75.5 }, "variance"],
    [{ actual: 81 }, "variance"],
    [{ actual: 0 }, "missing"],
  ] as const)(
    "sends %o for review, preserving the other units and the input model",
    (change, status) => {
      const { site, graph, cargo } = delivery();
      Object.assign(cargo[1], change);
      const before = structuredClone({ site, graph });
      const run = simulateProcess(site, graph);
      expect(run.issues).toEqual([]);
      expect(run.cargo?.map((row) => row.status)).toEqual([
        "matched",
        status,
        "matched",
      ]);
      expect(run.cargo?.[1]).toMatchObject({
        ...change,
        lot: "A",
        expected: 80,
      });
      expect(run.steps[2].outcome).toBe("no");
      expect(run.steps[3].state).toBe("skipped");
      expect(run.steps[4].state).toBe("done");
      expect({ site, graph }).toEqual(before);
    },
  );

  it("does not unload a refused consignment", () => {
    const { site, graph } = delivery();
    graph.blocks.push(
      { id: "admit", name: "Accept?", kind: "decision", condition: "suspect" },
      { id: "refuse", name: "Refused", kind: "event", hold: true },
    );
    graph.edges.push(
      { from: "admit", to: "call", when: "yes" },
      { from: "admit", to: "refuse", when: "no" },
    );
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(run.steps[1].state).toBe("skipped");
    expect(run.cargo ?? []).toHaveLength(0);
  });

  it("stops a partial unload once and returns the forklift, dock and crew to the next visit", () => {
    const { site, graph } = delivery();
    const pool = processResources(site, graph, {});
    const first = createScheduledProcess(site, graph, {}, pool);
    const second = createScheduledProcess(site, graph, {}, pool);
    first.advance(2);
    expect(second.advance(2)).toBe(Infinity);
    first.stop(8);
    first.stop(12);
    expect(first.result.personMinutes).toBe(6);
    expect(first.result.cargo?.map((r) => r.id)).toEqual(["D1"]);
    expect(first.result.steps[1].state).toBe("blocked");
    expect(first.result.steps[2].outcome).toBeUndefined();
    expect(pool.occupied.size).toBe(0);
    expect(second.advance(8)).toBe(10);
    second.advance(21);
    expect(second.result.complete).toBe(true);
    expect(second.result.cargo?.map((r) => r.at)).toEqual([14, 17, 20]);
  });

  it("extends pending checks across a technical stop in the week and retains the dock for the same order", () => {
    const { site, graph } = delivery(weekExample());
    graph.blocks[0].assetId = "M1";
    site.workflows = [{ id: "in", name: "Inbound", graph }];
    const orders: WeekPlan["orders"] = [0, 3].map((release, i) => ({
      id: "Order" + i,
      routeId: "",
      batches: 1,
      priority: 1,
      release,
      due: WEEK,
      process: { stage: "delivery", modelId: "in", releaseId: "ok", seed: 1 },
    }));
    const week = simulateWeek(
      site,
      { campaign: 1, orders, commitments: [] },
      {
        ...standardWeek(),
        outageAsset: "M1",
        outageStart: 7,
        outageMinutes: 5,
      },
    );
    expect(week.issues).toEqual([]);
    const [first, second] = week.lots.map((lot) => lot.process!);
    expect(first.released).toBe(true);
    expect(first.result.cargo?.map((r) => r.at)).toEqual([6, 14, 17]);
    expect(first.result.personMinutes).toBe(10);
    expect(first.result.steps[1]).toMatchObject({ start: 2, wait: 5, end: 17 });
    expect(second.result.steps[0]).toMatchObject({ start: 14, wait: 14 });
    expect(second.result.cargo?.map((r) => r.at)).toEqual([20, 23, 26]);
  });
});
