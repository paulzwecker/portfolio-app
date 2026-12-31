import { cargoStockAt } from "./cargo-stock";
import { processOutlook } from "./process-outlook";
import { addFragment, fragment } from "./process-library";
import { groupTrial } from "./group-trial";
import { reservationHistory } from "./reservation-history";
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
  it("stores all nine units on five carriers during QA, then changes availability without posting another receipt", () => {
    const { site, graph, local } = demo();
    const result = simulateProcess(site, graph);
    expect(result.issues).toEqual([]);
    const step = (i: number, key: string) =>
      result.steps.find((s) => s.blockId === local(i, key))!;
    const checked = step(0, "lab").end!;
    const full = Math.max(...[0, 1, 2].map((n) => step(n, "putaway").end!));
    expect(full).toBeLessThan(checked);
    expect(step(0, "lab").start).toBe(step(0, "unload").end);
    expect(step(0, "putaway").start).toBe(step(0, "lab").start);
    expect(step(0, "receipt").end).toBe(checked);
    const visit = visitsAt(site, graph, result, full)[0];
    expect(visit).toMatchObject({
      present: false,
      occupied: [],
      when: step(0, "unload").end,
    });
    const before = cargoStockAt(result, full);
    expect(before).toHaveLength(9);
    expect(
      before.every((row) => row.state === "stored" && !row.available),
    ).toBe(true);
    expect(new Set(before.map((row) => row.carrierId)).size).toBe(5);
    expect(before.reduce((sum, row) => sum + row.actual, 0)).toBe(3490);
    expect(
      before
        .filter((row) => row.lot === "R-101")
        .every((row) => row.quality === "testing"),
    ).toBe(true);
    const ready = (minute?: number) =>
      cargoStockAt(result, minute)
        .filter(
          (row) => minute === undefined || row.sourceId === local(0, "unload"),
        )
        .reduce((sum, row) => sum + row.available, 0);
    expect(ready(checked - 1)).toBe(0);
    expect(ready(checked)).toBe(2000);
    expect(ready()).toBe(3100);
    const after = cargoStockAt(result);
    expect(
      after.filter((r) => r.quality === "blocked").map((r) => r.actual),
    ).toEqual([200, 190]);
    const physical = (rows: typeof before) =>
      rows.map(({ sourceId, id, state, actual, locationId }) => [
        sourceId,
        id,
        state,
        actual,
        locationId,
      ]);
    expect(physical(after)).toEqual(physical(before));
    expect(cargoStockAt(result, 0)).toEqual([]);
  });
  it("keeps the first lot under test at minute 140 when the last arrival wins the forklift", () => {
    const { site, graph, local } = demo();
    // Latest possible first handover. Visit 3 reaches the forklift a
    // minute before visit 1 and both take their full unloading time.
    const run = simulateProcess(site, graph, {}, (b) =>
      b.id === local(2, "dock") ? 11 : b.maxMinutes,
    );
    expect(run.issues).toEqual([]);
    const store = run.cycles!.find((c) => c.carrierIds?.includes("IBC-01"))!;
    expect(store.start).toBe(72);
    expect(run.cycles!.at(-1)?.end).toBe(122);
    const ibc = (minute: number) =>
      cargoStockAt(run, minute).find((row) => row.id === "IBC-01")!;
    expect(ibc(140).quality).toBe("testing");
    expect(ibc(store.start + 105).available).toBe(1000);
    expect(
      cargoStockAt(run, 122).filter(
        (row) => row.state === "stored" && !row.available,
      ),
    ).toHaveLength(9);
  });
  it("reveals a rejection only on the lab clock, with no stock from refused vehicles", () => {
    const { site, graph, local } = demo();
    const lab = local(0, "lab");
    const options = {
      forcedOutcomes: {
        [lab]: "rejected",
        [local(1, "inspect")]: "refuse",
        [local(2, "papers")]: "denied",
      },
    };
    const run = simulateProcess(site, graph, options);
    const end = run.steps.find((s) => s.blockId === lab)!.end!;
    const at = (minute: number) =>
      processOutlook(site, graph, options, run, minute).rows.find(
        (r) => r.id === lab,
      )!.actual;
    expect(at(end - 1).outcome).toBeUndefined();
    expect(at(end).outcome).toBe("rejected");
    expect(
      cargoStockAt(run, end - 1).find((r) => r.id === "IBC-01")?.quality,
    ).toBe("testing");
    const rows = cargoStockAt(run);
    expect(rows).toHaveLength(4);
    expect(
      rows.every(
        (r) => r.state === "stored" && r.quality === "blocked" && !r.available,
      ),
    ).toBe(true);
  });
  it("remaps the manifest in copies and runs a saved local destination without changing other visits", () => {
    const { site, graph, def, groups, local } = demo();
    const alt = { id: "new-store", name: "Overflow", capacity: 1 };
    const draft = bindStep(
      { ...graph, resources: [...graph.resources!, alt] },
      groups[1],
      def,
      { key: "putaway", to: alt.id, minutes: 12 },
    );
    if (typeof draft === "string") throw Error(draft);
    const saved = parseProject(
      JSON.stringify({
        ...site,
        workflows: [{ ...site.workflows[0], graph: draft }],
      }),
    );
    const model = saved.workflows![0].graph;
    const trial = groupTrial(model, groups[1]);
    const result = simulateProcess(saved, trial.graph);
    expect(result.issues).toEqual([]);
    expect(cargoStockAt(result)).toMatchObject([
      { locationId: alt.id, sourceId: local(1, "unload"), available: 1000 },
    ]);
    expect(
      cargoStockAt(simulateProcess(saved, model)).filter(
        (r) => r.locationId === alt.id,
      ),
    ).toHaveLength(1);
    const copy = addFragment(
      { groups: [], blocks: [], edges: [] },
      fragment(model, "g:" + groups[1].id),
    )!.graph;
    const source = copy.blocks.find((b) => b.cargo)!.id;
    expect(source).not.toBe(local(1, "unload"));
    expect(
      copy.blocks.filter((b) => b.cargoAction).map((b) => b.cargoSource),
    ).toEqual([source, source]);
    expect(cargoStockAt(simulateProcess(saved, copy))).toMatchObject([
      { sourceId: source, locationId: alt.id },
    ]);
  });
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
    expect(step(1, "dock").start).toBe(step(0, "unload").end);
    expect(step(0, "dock").resourceId).toBe(def.graph.resources![1].id);
    expect(step(2, "dock").resourceId).toBe(def.graph.resources![2].id);
    expect(step(2, "dock").start).toBe(9);
    expect(step(2, "dock").start!).toBeLessThan(step(0, "dock").end!);
    const unload = [0, 1, 2]
      .map((n) => step(n, "unload"))
      .sort((a, b) => a.start! - b.start!);
    expect(
      unload.every(
        (s, i) =>
          s.resourceId === def.graph.resources![3].id &&
          (!i || s.start! >= unload[i - 1].end!),
      ),
    ).toBe(true);
    expect(run.ownerMinutes?.Warehouse).toBe(
      9 + 3 * 4 + 5 * 4 + unload.reduce((sum, s) => sum + s.end! - s.start!, 0),
    );
    const uses = reservationHistory(graph, run, run.duration);
    expect(uses).toHaveLength(3);
    for (const n of [0, 1, 2]) {
      expect(uses.find((u) => u.stepId === local(n, "dock"))).toMatchObject({
        start: step(n, "dock").start,
        end: step(n, "unload").end,
        cancelled: false,
      });
      expect(step(n, "complete").end).toBe(step(n, "unload").end);
    }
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
    // When the second truck is rejected and the first still needs paperwork,
    // the flexible third truck can take its preferred dock A.
    expect(step(0, "dock").ready).toBe(15);
    expect(step(0, "dock").start).toBe(step(2, "unload").end);
    expect(step(2, "dock").resourceId).toBe(step(0, "dock").resourceId);
    expect(step(2, "dock").start).toBe(9);
  });
  it("keeps the dock on the map while waiting for the forklift and shows the actual device during unloading", () => {
    const { site, graph, def, local } = demo();
    const fixed = structuredClone(def);
    for (const block of fixed.graph.blocks)
      if (block.maxMinutes) block.minutes = block.maxMinutes;
    const updated = updateShared(site, fixed);
    if (typeof updated === "string") throw Error(updated);
    const model = updated.workflows![0].graph;
    const run = simulateProcess(updated, model);
    expect(run.issues).toEqual([]);
    const [, a, b, lift] = def.graph.resources!;
    const at = (minute: number) => visitsAt(updated, model, run, minute);
    expect(reservationHistory(graph, run, 8)).toHaveLength(1);
    // The blocker changes from docking to a retained reservation. The
    // vehicle is still in the very same queue, waiting since minute 6.
    expect(at(30)[1]).toMatchObject({ waiting: true, when: 6 });
    expect(at(30)[0]).toMatchObject({
      occupied: [a.id, lift.id],
      location: a.name,
      equipment: lift.name,
    });
    expect(at(31)[2]).toMatchObject({
      occupied: [b.id],
      location: b.name,
      waiting: true,
      requested: lift.name,
    });
    expect(at(37)[0].cargo).toEqual({
      checked: 2,
      total: 4,
      id: "DRUM-01",
      lot: "A-201",
    });
    expect(at(43)[0].cargo).toEqual({
      checked: 3,
      total: 4,
      id: "DRUM-02",
      lot: "A-201",
    });
    expect(at(49)[0].cargo).toBeUndefined();
    expect(at(49)[2].occupied).toEqual([b.id, lift.id]);
    expect(at(49)[1].occupied).toEqual([a.id]);
    expect(at(49)[0]).toMatchObject({
      status: "Unloading complete",
      occupied: [],
      when: 49,
      present: false,
    });
    expect(run.steps.find((s) => s.blockId === local(2, "unload"))?.wait).toBe(
      18,
    );
    for (let i = 0; i <= run.duration; i++) {
      const occupied = at(i).flatMap((v) => v.occupied);
      expect(new Set(occupied).size).toBe(occupied.length);
    }
    expect(at(run.duration).flatMap((v) => v.occupied)).toEqual([]);
  });
  it("distinguishes pausing at a dock from cancelling before the forklift is taken", () => {
    const { site, graph, local } = demo();
    for (const outcome of ["delay", "refuse"]) {
      const run = simulateProcess(site, graph, {
        forcedOutcomes: { [local(0, "inspect")]: outcome },
      });
      expect(run.issues).toEqual([]);
      const step = (key: string, n = 0) =>
        run.steps.find((s) => s.blockId === local(n, key))!;
      const when = step("inspect").end!;
      const [first] = visitsAt(site, graph, run, when);
      if (outcome === "refuse") {
        expect(first).toMatchObject({
          status: "Unloading cancelled",
          occupied: [],
          present: false,
        });
        expect(step("dock", 1).start).toBe(when);
        expect(step("unload").state).toBe("skipped");
        expect(step("complete").state).toBe("skipped");
        expect(reservationHistory(graph, run, when)[0]).toMatchObject({
          cancelled: true,
          end: when,
        });
      } else {
        expect(first).toMatchObject({
          status: "Resolve discrepancy",
          occupied: [step("dock").resourceId],
          present: true,
        });
        expect(step("unload").start!).toBeGreaterThanOrEqual(when + 12);
        expect(step("dock", 1).start).toBe(step("unload").end);
      }
    }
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
    const operations = orders.map((order, i) => {
      const run = week.lots.find((l) => l.orderId === order.id)!.process!;
      expect(run.result.cargo).toHaveLength([4, 1, 4][i]);
      const rows = cargoStockAt(run.result);
      expect(rows).toHaveLength([4, 1, 4][i]);
      expect(rows.reduce((sum, row) => sum + row.available, 0)).toBe(
        [2000, 1000, 100][i],
      );
      expect(
        run.result.cargo?.every((u) => u.blockId === local(i, "unload")),
      ).toBe(true);
      const step = (key: string) =>
        run.result.steps.find((s) => s.blockId === local(i, key))!;
      const [held] = reservationHistory(
        site.workflows[0].graph,
        run.result,
        run.result.duration,
      );
      expect(held.end).toBe(step("unload").end);
      return {
        id: held.resourceId,
        at: run.started + held.start,
        end: run.started + held.end!,
      };
    });
    expect(operations[0].end).toBeGreaterThan(60);
    expect(operations[1].at).toBe(operations[0].end);
    expect(operations[1].id).toBe(operations[0].id);
    expect(operations[2].id).not.toBe(operations[0].id);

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
          withRejection.lots.find((l) => l.orderId === o.id)?.process?.result
            .cargo?.length ?? 0,
      ),
    ).toEqual([4, 0, 4]);
    expect(
      cases.map(
        (o) =>
          withRejection.lots.find((l) => l.orderId === o.id)?.process?.released,
      ),
    ).toEqual([true, false, true]);
  });
});
