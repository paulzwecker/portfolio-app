import { visitsAt } from "./process-visits";
import { describe, it, expect } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { emptySite } from "./example";
import { parseProject } from "./storage";
import { bindStep, updateShared, validLinks } from "./shared-process";
import { weekExample } from "./week-routes";
import { simulateWeek } from "./week-engine";
import { standardWeek } from "./week-defaults";
import { percentile } from "./process-results";
import { inspectProcess } from "./week-process";
import { WEEK } from "./week-model";

function demo(base = emptySite()) {
  const original: ProcessGraph = { groups: [], blocks: [], edges: [] };
  const res = addTruckArrivals(base, original);
  if (typeof res === "string") throw Error(res);
  expect(original.blocks).toEqual([]);
  const { graph, def } = res;
  const site = {
    ...res.site,
    workflows: [{ id: "yard", name: "Dispatch", graph }],
  };
  const groups = graph.groups.filter((g) => g.shared);
  const local = (n: number, key: string) =>
    groups[n].shared!.members.find((m) => m.key === key)!.id;
  return { site, def, graph, groups, local };
}
describe("Linked arrivals", () => {
  it("keeps the replay local to the arrival and exposes no future outcome", () => {
    const { site, graph, local } = demo();
    const run = simulateProcess(site, graph, {
      forcedOutcomes: { [local(2, "papers")]: "denied" },
    });
    const at = (t: number) => visitsAt(site, graph, run, t);
    expect(at(0).map((v) => v.present)).toEqual([true, false, false]);
    expect(at(2)[1]).toMatchObject({ waiting: true, occupied: [] });
    expect(at(6)[1].status).toContain("Dock A");
    expect(at(7)[2].status).toContain("Check appointment");
    expect(at(9)[2]).toMatchObject({
      present: false,
      status: "Entry denied",
      when: 9,
    });
    expect(at(run.duration).every((v) => !v.present)).toBe(true);
    expect(site.vehicles).toBeUndefined();
  });
  it("takes one gate and only queues the two liquid trucks at the same dock", () => {
    const { site, def, graph, local } = demo();
    expect(parseProject(JSON.stringify(site)).processComponents).toEqual([def]);
    const run = simulateProcess(site, graph);
    expect(run.issues).toEqual([]);
    expect(run.complete).toBe(true);
    const step = (i: number, key: string) =>
      run.steps.find((s) => s.blockId === local(i, key))!;
    expect(step(0, "papers")).toMatchObject({ start: 0, end: 3 });
    expect(step(1, "papers")).toMatchObject({
      ready: 2,
      start: 3,
      end: 6,
      wait: 1,
    });
    expect(step(0, "dock").start).toBe(3);
    expect(step(1, "dock").start).toBe(step(0, "dock").end);
    expect(step(2, "dock").start).toBe(9);
    expect(step(2, "dock").start!).toBeLessThan(step(0, "dock").end!);
    expect(run.ownerMinutes?.Warehouse).toBe(9);
  });
  it("releases the gate during clarification and never allocates a dock to a rejected visit", () => {
    const { site, graph, local } = demo();
    const run = simulateProcess(site, graph, {
      forcedOutcomes: {
        [local(0, "papers")]: "missing",
        [local(1, "papers")]: "denied",
      },
    });
    expect(run.issues).toEqual([]);
    const step = (i: number, key: string) =>
      run.steps.find((s) => s.blockId === local(i, key))!;
    expect(step(0, "clarify")).toMatchObject({ start: 3, end: 15 });
    expect(step(1, "declined")).toMatchObject({ state: "done", end: 6 });
    expect(step(1, "dock").state).toBe("skipped");
    expect(step(0, "dock").start).toBe(15);
    expect(step(2, "dock").start).toBe(9);
  });
  it("reroutes one visit, then propagates a shared edit without losing the booking or named ports", () => {
    const { site, graph, groups, def, local } = demo();
    const next = bindStep(graph, groups[1], def, {
      key: "dock",
      assetId: def.graph.resources![2].id,
    });
    if (typeof next === "string") throw Error(next);
    const edited = structuredClone(def);
    edited.graph.blocks.find((b) => b.id === "papers")!.minutes = 4;
    const update = updateShared(
      { ...site, workflows: [{ ...site.workflows[0], graph: next }] },
      edited,
    );
    if (typeof update === "string") throw Error(update);
    const saved = parseProject(JSON.stringify(update)).workflows![0].graph;
    expect(validLinks(saved, [edited])).toBe(true);
    expect(
      saved.blocks
        .filter((b) => b.name === "Check appointment and documents")
        .map((b) => b.minutes),
    ).toEqual([4, 4, 4]);
    expect(saved.blocks.find((b) => b.id === local(1, "dock"))!.assetId).toBe(
      edited.graph.resources![2].id,
    );
    expect(saved.edges).toEqual(graph.edges);
    const run = simulateProcess(update, saved);
    expect(run.steps.find((s) => s.blockId === local(1, "dock"))!.start).toBe(
      8,
    );
  });
  it("assigns each independent visit to its own order on the plant clock", () => {
    const { site, groups, def, local } = demo(weekExample());
    const select = {
      stage: "delivery" as const,
      modelId: "yard",
      releaseId: "",
      seed: 1,
    };
    expect(inspectProcess(site, select).issues).toContainEqual(
      expect.stringContaining("single visit"),
    );
    const orders = groups.map((g, i) => {
      const process = { ...select, groupId: g.id };
      const checked = inspectProcess(site, process);
      expect(checked.issues).toEqual([]);
      const releaseId = checked.exits.find((e) => !e.hold)!.id;
      return {
        id: "Inbound" + i,
        routeId: "",
        batches: 1,
        priority: 1,
        release: [60, 62, 66][i],
        due: WEEK,
        process: { ...process, releaseId },
      };
    });
    const week = simulateWeek(
      site,
      { campaign: 1, orders, commitments: [] },
      standardWeek(),
    );
    expect(week.issues).toEqual([]);
    expect(week.lots.map((l) => l.process?.released)).toEqual([
      true,
      true,
      true,
    ]);
    expect(week.lots[0].end).toBeGreaterThan(60);

    // All uses still share one rule. Choose reproducible draws against their
    // generated member IDs so only the second vehicle is turned away.
    const edited = structuredClone(def);
    const outcomes = edited.graph.blocks.find(
      (b) => b.id === "papers",
    )!.outcomes!;
    outcomes[0].probability = 50;
    outcomes[2].probability = 50;
    const updated = updateShared(site, edited);
    if (typeof updated === "string") throw Error(updated);
    const cases = orders.map((order, i) => {
      const offset =
        week.lots.find((l) => l.orderId === order.id)!.process!.seed - 1;
      const seed = Array.from({ length: 128 }, (_, j) => j + 1).find(
        (n) =>
          percentile(n + offset, local(i, "papers"), 0) >= 50 === (i === 1),
      );
      expect(seed).toBeDefined();
      return { ...order, process: { ...order.process, seed } };
    });
    const withRejection = simulateWeek(
      updated,
      { campaign: 1, orders: cases, commitments: [] },
      standardWeek(),
    );
    expect(withRejection.issues).toEqual([]);
    expect(
      cases.map(
        (o) =>
          withRejection.lots.find((l) => l.orderId === o.id)?.process?.released,
      ),
    ).toEqual([true, false, true]);
  });
});
