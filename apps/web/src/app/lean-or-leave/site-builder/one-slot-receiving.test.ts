import { describe, it, expect } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { cargoStockAt } from "./cargo-stock";
import { emptySite } from "./example";
import { processOutlook } from "./process-outlook";
import {
  simulateProcess,
  isProcessGraph,
  validateProcess,
  type ProcessGraph,
} from "./process-v7";
import { visitsAt } from "./process-visits";
import { bindStep, validLinks, updateShared } from "./shared-process";
import { parseProject } from "./storage";
import { weekExample } from "./week-routes";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { inspectProcess } from "./week-process";
import { WEEK } from "./week-model";

function shuttle(base = emptySite()) {
  const res = addTruckArrivals(
    base,
    { groups: [], blocks: [], edges: [] },
    undefined,
    undefined,
    true,
  );
  if (typeof res === "string") throw Error(res);
  const { graph, def } = res;
  const group = graph.groups.find((g) => g.shared)!;
  const id = (key: string) =>
    group.shared!.members.find((m) => m.key === key)!.id;
  const site = {
    ...res.site,
    workflows: [{ id: "in", name: "One-slot receiving", graph }],
  };
  return { graph, def, group, id, site };
}
describe("One-slot receiving", () => {
  it.each(["released", "rejected"])(
    "moves three pallets through one slot with a %s lot",
    (quality) => {
      const { graph, id, site } = shuttle();
      const options = { forcedOutcomes: { [id("lab")]: quality } };
      const run = simulateProcess(site, graph, options);
      expect(run.issues).toEqual([]);
      expect(run.complete).toBe(true);
      const pickup = quality === "released" ? "issue" : "remove";
      expect(
        run.cycles?.map(({ blockId, ready, start, end, carrierIds }) => [
          blockId,
          ready,
          start,
          end,
          carrierIds,
        ]),
      ).toEqual([
        [id("putaway"), 33, 33, 37, ["PAL-1"]],
        [id("returns"), 33, 37, 40, undefined],
        [id("returns"), 40, 40, 43, undefined],
        [id(pickup), 51, 51, 56, ["PAL-1"]],
        [id("putaway"), 37, 56, 60, ["PAL-2"]],
        [id(pickup), 56, 60, 65, ["PAL-2"]],
        [id("putaway"), 60, 65, 69, ["PAL-3"]],
        [id(pickup), 65, 69, 74, ["PAL-3"]],
      ]);
      expect(run.duration).toBe(74);
      expect(run.steps.find((s) => s.blockId === id("receipt"))?.state).toBe(
        "done",
      );
      expect(run.steps.find((s) => s.blockId === id("rejected"))?.state).toBe(
        quality === "released" ? "skipped" : "done",
      );
      expect(visitsAt(site, graph, run, 40)[0]).toMatchObject({
        present: false,
        when: 33,
      });
      expect(new Set(run.cycles!.map((c) => c.resourceId)).size).toBe(1);
      const during = cargoStockAt(run, 40);
      expect(during.map((r) => r.state)).toEqual([
        "stored",
        "stored",
        "dock",
        "dock",
        "dock",
        "dock",
      ]);
      expect(during.every((r) => r.quality === "testing" && !r.available)).toBe(
        true,
      );
      for (let t = 33; t <= 74; t++) {
        const rows = cargoStockAt(run, t);
        expect(rows.reduce((sum, r) => sum + r.actual, 0)).toBe(1200);
        expect(rows.filter((r) => r.locationId)).toHaveLength(t === 74 ? 0 : 2);
        expect(rows.filter((r) => r.available)).toEqual([]);
      }
      expect(
        cargoStockAt(run).every(
          (row) =>
            row.state === (quality === "released" ? "issued" : "removed"),
        ),
      ).toBe(true);
      const outlook = (t: number) =>
        processOutlook(site, graph, options, run, t);
      expect(outlook(40).forecastEnd).toBe(74);
      expect(
        outlook(50).rows.find((r) => r.id === id("remove"))!.forecast.skipped,
      ).toBe(true);
      expect(
        outlook(51).rows.find((r) => r.id === id(pickup))!.forecast.end,
      ).toBe(74);
    },
  );
  it("shares the forklift and the one physical slot across independent deliveries on the weekly clock", () => {
    const { site, group, id, def } = shuttle(weekExample());
    const select = {
      stage: "delivery" as const,
      modelId: "in",
      groupId: group.id,
      releaseId: "",
      seed: 1,
    };
    const checked = inspectProcess(site, select);
    expect(checked.issues).toEqual([]);
    const releaseId = checked.exits.find((e) => !e.hold)!.id;
    const orders = [60, 62].map((release, i) => ({
      id: "Inbound" + i,
      routeId: "",
      batches: 1,
      priority: 1,
      release,
      due: WEEK,
      process: { ...select, releaseId },
    }));
    const week = simulateWeek(
      site,
      { campaign: 1, orders, commitments: [] },
      standardWeek(),
    );
    expect(week.issues).toEqual([]);
    const runs = week.lots.map((l) => l.process!);
    expect(runs).toHaveLength(2);
    const intervals = runs
      .flatMap(({ released, result, started }) => {
        expect(released).toBe(true);
        expect(result.cycles).toHaveLength(8);
        expect(cargoStockAt(result).map((row) => row.state)).toEqual(
          Array(6).fill("issued"),
        );
        const unload = result.steps.find((s) => s.blockId === id("unload"))!;
        return [...result.cycles!, unload].map((c) => ({
          start: started + c.start!,
          end: started + c.end!,
        }));
      })
      .sort((a, b) => a.start - b.start);
    for (let i = 1; i < intervals.length; i++)
      expect(intervals[i].start).toBeGreaterThanOrEqual(intervals[i - 1].end);
    for (let at = 60; at <= intervals.at(-1)!.end; at++) {
      const occupied = runs.flatMap((run) =>
        at < run.started
          ? []
          : cargoStockAt(run.result, at - run.started).filter(
              (row) => row.locationId,
            ),
      );
      expect(occupied.length).toBeLessThanOrEqual(2);
    }
    const rejected = structuredClone(def);
    for (const outcome of rejected.graph.blocks.find((b) => b.id === "lab")!
      .outcomes!)
      outcome.probability = outcome.id === "rejected" ? 100 : 0;
    const updated = updateShared(site, rejected);
    if (typeof updated === "string") throw Error(updated);
    const failed = simulateWeek(
      updated,
      { campaign: 1, orders, commitments: [] },
      standardWeek(),
    );
    expect(failed.lots.map((l) => l.process?.released)).toEqual([false, false]);
    for (const lot of failed.lots)
      expect(cargoStockAt(lot.process!.result).map((r) => r.state)).toEqual(
        Array(6).fill("removed"),
      );
  });
  it("does not start any trips when refused", () => {
    const { graph, site, id } = shuttle();
    const r = simulateProcess(site, graph, {
      forcedOutcomes: { [id("inspect")]: "refuse" },
    });
    expect(r.issues).toEqual([]);
    expect(r.cycles ?? []).toEqual([]);
    expect(cargoStockAt(r)).toEqual([]);
  });
  it("round trips per-use settings and keeps one-off overrides local", () => {
    const { graph, site, def, group, id } = shuttle();
    const first = bindStep(graph, group, def, {
      key: "returns",
      repeatCount: 1,
    });
    if (typeof first === "string") throw Error(first);
    const second = bindStep(
      first,
      first.groups.find((g) => g.id === group.id)!,
      def,
      { key: "putaway", carriersPerTrip: 2 },
    );
    if (typeof second === "string") throw Error(second);
    const saved = parseProject(
      JSON.stringify({
        ...site,
        workflows: [{ ...site.workflows[0], graph: second }],
      }),
    );
    const copy = saved.workflows![0].graph;
    expect(validLinks(copy, [def])).toBe(true);
    expect(
      copy.blocks.find((b) => b.id === id("returns"))?.repeatCount,
    ).toBeUndefined();
    expect(
      copy.blocks.find((b) => b.id === id("putaway"))?.carriersPerTrip,
    ).toBe(2);
    expect(graph.blocks.find((b) => b.id === id("returns"))?.repeatCount).toBe(
      2,
    );
    expect(simulateProcess(saved, copy).cycles?.length).toBe(6);
    const off = bindStep(graph, group, def, {
      key: "putaway",
      carriersPerTrip: 0,
    });
    if (typeof off === "string") throw Error(off);
    expect(
      off.blocks.find((b) => b.id === id("putaway"))?.carriersPerTrip,
    ).toBeUndefined();
    expect(simulateProcess(site, off).complete).toBe(false);
  });
  it("rejects unbounded settings on import and prevents incompatible trials", () => {
    const { site, graph, id } = shuttle();
    for (const patch of [
      { repeatCount: 1 },
      { repeatCount: 65 },
      { repeatCount: 1.5 },
      { repeatCount: true },
      { carriersPerTrip: 2 },
      { minutes: 0 },
      { kind: "event" },
      { holdUntil: id("lab") },
    ]) {
      const blocks = graph.blocks.map((b) =>
        b.id === id("returns") ? { ...b, ...patch } : b,
      );
      const trial = { ...graph, blocks };
      if (isProcessGraph(trial))
        expect(validateProcess(site, trial).join(" ")).toMatch(
          /cycles|carriers per trip/,
        );
    }
  });
  it("updates the plan only from elapsed work and observed completions", () => {
    const site = emptySite();
    const graph: ProcessGraph = {
      groups: [],
      edges: [],
      blocks: [
        {
          id: "run",
          kind: "activity",
          name: "Shuttle",
          minutes: 2,
          maxMinutes: 8,
          repeatCount: 3,
        },
      ],
    };
    const run = (durations: number[]) =>
      simulateProcess(site, graph, {}, (_, index) => durations[index]);
    const actual = run([3, 8, 2]);
    const at = (t: number, result = actual) =>
      processOutlook(site, graph, {}, result, t);
    expect(actual.duration).toBe(13);
    expect(at(0).planEnd).toBe(15);
    expect(at(3).forecastEnd).toBe(13);
    expect(at(3)).toEqual(at(3, run([3, 2, 7])));
    expect(at(10).forecastEnd).toBe(16);
    expect(at(11).forecastEnd).toBe(16);
    expect(at(13).forecastEnd).toBe(13);
  });
});
