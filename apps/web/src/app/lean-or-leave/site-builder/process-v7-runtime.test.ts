import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { processResources } from "./process-v7-resources";
import { createScheduledProcess, simulateProcess } from "./process-v7-runtime";
import type { ProcessBlock, ProcessGraph } from "./process-v7";

const site = campusSite();

function inspection(capacity = 1): ProcessGraph {
  return {
    groups: [],
    resources: [{ id: "bench", name: "Test bench", capacity }],
    blocks: [
      {
        id: "test",
        name: "Test",
        kind: "activity",
        assetId: "bench",
        minutes: 20,
        people: 1,
        owner: "Lab",
      },
    ],
    edges: [],
  };
}

describe("Process instances on the plant clock", () => {
  it("replays seeded draws, handovers and a bounded retry exactly as in a single trial", () => {
    const graph = inspection();
    graph.blocks[0].maxMinutes = 26;
    graph.blocks[0].outcomes = [
      { id: "pass", name: "Pass", probability: 100 },
      { id: "retry", name: "Inconclusive", probability: 0 },
    ];
    graph.blocks.push(
      { id: "gate", name: "Disposition", kind: "decision" },
      { id: "release", name: "Release", kind: "event" },
    );
    graph.edges.push(
      {
        from: "test",
        to: "gate",
        kind: "information",
        owner: "Quality",
        minutes: 3,
        people: 1,
      },
      { from: "gate", to: "test", when: "retry", retryLimit: 1 },
      { from: "gate", to: "release", when: "pass" },
    );
    const options = { seed: 28, forcedOutcomes: { test: "retry" } };
    const single = simulateProcess(site, graph, options);
    expect(single.complete).toBe(true);
    expect(single.ownerMinutes?.Quality).toBe(6);
    const run = createScheduledProcess(
      site,
      graph,
      options,
      processResources(site, graph, options),
    );
    const deadline = run.advance(0);
    expect(deadline).toBeGreaterThanOrEqual(20);
    expect(run.advance(14)).toBe(deadline);
    expect(run.advance(14)).toBe(deadline);
    expect(run.advance(100)).toBe(Infinity);
    expect(run.finished).toBe(true);
    expect(run.result).toEqual(single);
  });

  it("waits without failing and starts on a same-minute wakeup from another lot", () => {
    const graph = inspection();
    const pool = processResources(site, graph, {});
    const first = createScheduledProcess(site, graph, {}, pool);
    const second = createScheduledProcess(site, graph, {}, pool);
    expect(first.advance(0)).toBe(20);
    expect(second.advance(0)).toBe(Infinity);
    expect(second.finished).toBe(false);
    expect(second.result.issues).toEqual([]);
    expect(second.advance(20)).toBe(Infinity);
    expect(first.advance(20)).toBe(Infinity);
    expect(first.finished).toBe(true);
    expect(second.advance(20)).toBe(40);
    expect(second.result.steps[0]).toMatchObject({ wait: 20, start: 20 });
    second.advance(40);
    expect(second.result.complete).toBe(true);
    expect(second.result.personMinutes).toBe(20);
  });

  it("releases both reservations when the same model fills a two-slot bench", () => {
    const graph = inspection(2);
    const pool = processResources(site, graph, {});
    for (let round = 0; round < 2; round++) {
      const pair = [0, 1].map(() =>
        createScheduledProcess(site, graph, {}, pool),
      );
      for (const run of pair) expect(run.advance(0)).toBe(20);
      for (const run of pair) run.advance(20);
    }
  });

  it("keeps relative deadlines and work beyond a shift or week boundary", () => {
    const graph = inspection();
    graph.blocks[0].minutes = 505;
    graph.blocks.push({
      id: "follow",
      name: "Follow-up",
      kind: "activity",
      minutes: 9700,
    });
    graph.edges.push({ from: "test", to: "follow" });
    const run = createScheduledProcess(
      site,
      graph,
      {},
      processResources(site, graph, {}),
    );
    expect(run.advance(0)).toBe(505);
    expect(run.advance(480)).toBe(505);
    expect(run.advance(505)).toBe(10205);
    expect(run.advance(10080)).toBe(10205);
    expect(run.finished).toBe(false);
    expect(run.result.personMinutes).toBe(505);
    expect(run.advance(10205)).toBe(Infinity);
    expect(run.result.duration).toBe(10205);
    expect(run.result.steps[1]).toMatchObject({ start: 505, end: 10205 });
    expect(run.result.complete).toBe(true);
  });

  it("pauses just the reserved operation without charging its crew for downtime", () => {
    const graph = inspection();
    graph.blocks.push({
      id: "parallel",
      name: "Parallel",
      kind: "activity",
      minutes: 23,
      people: 1,
      owner: "Quality",
    });
    const pool = processResources(site, graph, {});
    const reserve = pool.reserve;
    let test: ProcessBlock | undefined;
    pool.reserve = (block) => {
      if (block.id === "test") test = block;
      return reserve(block);
    };
    const run = createScheduledProcess(site, graph, {}, pool);
    expect(run.advance(0)).toBe(20);
    expect(run.advance(5)).toBe(20);
    expect(run.delay(test!, 12)).toBe(23);
    expect(run.advance(17)).toBe(23);
    expect(run.advance(23)).toBe(32);
    expect(run.result.steps[1].end).toBe(23);
    expect(run.advance(32)).toBe(Infinity);
    expect(run.result.steps[0]).toMatchObject({ start: 0, end: 32, wait: 12 });
    expect(run.result.personMinutes).toBe(43);
    expect(run.result.ownerMinutes).toEqual({ Lab: 20, Quality: 23 });
  });

  it("reports partial work and waits without releasing a bench or duplicating minutes", () => {
    const graph = inspection();
    const pool = processResources(site, graph, {});
    const first = createScheduledProcess(site, graph, {}, pool);
    const second = createScheduledProcess(site, graph, {}, pool);
    const result = first.result;
    first.advance(0);
    second.advance(0);
    first.advance(10);
    first.snapshot(10);
    first.snapshot(10);
    second.snapshot(10);
    expect(result.ownerMinutes).toEqual({ Lab: 10 });
    expect(result.personMinutes).toBe(10);
    expect(result.steps[0].state).toBe("active");
    expect(second.result.steps[0]).toMatchObject({
      state: "waiting",
      wait: 10,
    });
    expect(first.advance(20)).toBe(Infinity);
    expect(result.complete).toBe(true);
    expect(result.personMinutes).toBe(20);
    expect(second.advance(20)).toBe(40);
    expect(second.result.steps[0].wait).toBe(20);
  });

  it("can close an unstarted or interrupted instance just once without completing work", () => {
    const graph = inspection();
    const pool = processResources(site, graph, {});
    const idle = createScheduledProcess(site, graph, {}, pool);
    idle.stop();
    expect(idle.advance(0)).toBe(Infinity);
    expect(idle.result.complete).toBe(false);
    expect(idle.result.personMinutes).toBe(0);
    const active = createScheduledProcess(site, graph, {}, pool);
    active.advance(0);
    active.advance(7);
    expect(() => active.advance(6)).toThrow(RangeError);
    active.snapshot(7);
    active.stop(15);
    active.stop();
    expect(active.result.complete).toBe(false);
    expect(active.result.duration).toBe(15);
    expect(active.result.personMinutes).toBe(15);
    expect(active.result.ownerMinutes).toEqual({ Lab: 15 });
    expect(active.result.steps[0].end).toBeUndefined();
    expect(createScheduledProcess(site, graph, {}, pool).advance(0)).toBe(20);
  });
});
