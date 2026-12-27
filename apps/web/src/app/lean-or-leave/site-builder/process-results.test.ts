import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import {
  isProcessGraph,
  simulateProcess,
  validateProcess,
  type ProcessBlock,
  type ProcessGraph,
  type ProcessResult,
} from "./process-v7";

const site = campusSite();
const step = (result: ProcessResult, id: string) =>
  result.steps.find((s) => s.blockId === id)!;
const block = (
  id: string,
  attrs: Partial<ProcessBlock> = {},
): ProcessBlock => ({ id, name: id, kind: "activity", ...attrs });

function intake(): ProcessGraph {
  return {
    groups: [],
    blocks: [
      block("arrival", { kind: "event" }),
      block("store", { minutes: 1 }),
      block("test", {
        inputRequired: true,
        owner: "Lab",
        minutes: 45,
        people: 1,
        outcomes: [
          { id: "a", name: "Passed", probability: 95 },
          { id: "b", name: "Failed", probability: 3 },
          { id: "c", name: "Inconclusive", probability: 2 },
        ],
      }),
      block("decision", { kind: "decision" }),
      block("release", { minutes: 5 }),
      block("hold", { minutes: 10 }),
    ],
    edges: [
      { from: "arrival", to: "store", kind: "material" },
      { from: "arrival", to: "test", kind: "material" },
      { from: "store", to: "release", kind: "material" },
      {
        from: "test",
        to: "decision",
        kind: "information",
        minutes: 3,
        people: 1,
        owner: "Quality",
      },
      { from: "decision", to: "release", when: "a" },
      { from: "decision", to: "hold", when: "b" },
      { from: "decision", to: "test", when: "c", retryLimit: 1 },
    ],
  };
}
describe("Result-based routing and workload", () => {
  it("uses the input result exactly once and never releases a held lot on storage arrival", () => {
    const graph = intake();
    const before = structuredClone(graph);
    const held = simulateProcess(site, graph, {
      forcedOutcomes: { test: "b" },
    });
    expect(held.issues).toEqual([]);
    expect(held.complete).toBe(true);
    expect(held.duration).toBe(58);
    expect(step(held, "decision")).toMatchObject({
      outcome: "b",
      reason: "Failed",
    });
    expect(step(held, "release").state).toBe("skipped");
    expect(step(held, "hold").start).toBe(48);
    expect(held.ownerMinutes).toEqual({ Lab: 45, Quality: 3 });
    expect(held.personMinutes).toBe(48);
    expect(held.steps).toHaveLength(graph.blocks.length);
    expect(
      held.events.every((event) =>
        graph.blocks.some((b) => b.id === event.blockId),
      ),
    ).toBe(true);
    const passed = simulateProcess(site, graph, {
      forcedOutcomes: { test: "a" },
    });
    expect(passed.duration).toBe(53);
    expect(step(passed, "hold").state).toBe("skipped");
    expect(graph).toEqual(before);
  });

  it.each([false, true])(
    "repeats only the test and optional resampling path (%s), then follows the new result",
    (request) => {
      const g = intake();
      g.blocks[2].outcomes!.forEach(
        (o) => (o.probability = o.id === "a" ? 100 : 0),
      );
      if (request) {
        g.blocks.push(
          block("request", { minutes: 7, people: 1, owner: "Warehouse" }),
        );
        g.edges.at(-1)!.to = "request";
        g.edges.push({ from: "request", to: "test" });
      }
      const result = simulateProcess(site, g, {
        forcedOutcomes: { test: "c" },
      });
      expect(result.issues).toEqual([]);
      expect(result.complete).toBe(true);
      expect(result.duration).toBe(101 + (request ? 7 : 0));
      expect(result.personMinutes).toBe(96 + (request ? 7 : 0));
      expect(result.ownerMinutes).toEqual({
        Lab: 90,
        Quality: 6,
        ...(request ? { Warehouse: 7 } : {}),
      });
      expect(
        result.events
          .filter((e) => e.blockId === "decision" && e.outcome)
          .map((e) => e.outcome),
      ).toEqual(["c", "a"]);
      expect(
        result.events.filter(
          (e) => e.blockId === "arrival" && e.state === "done",
        ),
      ).toHaveLength(1);
      expect(result.criticalPath).toContain("release");
      expect(
        result.criticalPath.every((id) => g.blocks.some((b) => b.id === id)),
      ).toBe(true);
      if (request) {
        expect(result.criticalPath).toContain("request");
        const direct = simulateProcess(site, g);
        expect(direct.duration).toBe(53);
        expect(step(direct, "request").state).toBe("skipped");
      }
    },
  );

  it("holds the lot at a finite retry limit and rejects an unbounded or ambiguous cycle", () => {
    const g = intake();
    g.blocks[2].outcomes!.forEach(
      (o) => (o.probability = o.id === "c" ? 100 : 0),
    );
    const result = simulateProcess(site, g);
    expect(result.issues[0]).toContain("Retry limit reached");
    expect(result.complete).toBe(false);
    expect(step(result, "release").start).toBeUndefined();
    expect(result.duration).toBe(96);
    expect(result.personMinutes).toBe(96);
    delete g.edges.at(-1)!.retryLimit;
    expect(validateProcess(site, g).join()).toContain("contains a loop");
    g.edges.at(-1)!.retryLimit = 1;
    g.edges.push({ from: "test", to: "release" });
    expect(validateProcess(site, g).join()).toContain("one retry output");
  });

  it("draws distinct seeded results and integer durations independently of staffing trials", () => {
    const g = intake();
    g.blocks[2].maxMinutes = 60;
    const run = (seed: number) => simulateProcess(site, g, { seed });
    const results = Array.from({ length: 200 }, (_, i) => run(i + 1));
    expect(run(5)).toEqual(results[4]);
    const outcomes = results.map(
      (r) => r.events.find((e) => e.blockId === "test" && e.outcome)?.outcome,
    );
    expect(new Set(outcomes)).toEqual(new Set(["a", "b", "c"]));
    const ends = new Set(
      results.map(
        (r) =>
          r.events.find((e) => e.blockId === "test" && e.state === "done")!.at,
      ),
    );
    expect(ends.size).toBe(16);
    expect(Math.max(...ends)).toBe(60);
    expect(Math.min(...ends)).toBe(45);
    g.blocks.unshift(
      block("other", { owner: "Lab", people: 2, minutes: 120, priority: 1 }),
    );
    const delayed = simulateProcess(site, g, { seed: 5, crewLimit: 1 });
    expect(step(delayed, "test").start).toBe(120);
    expect(step(delayed, "test").outcome).toBe(
      step(results[4], "test").outcome,
    );
    expect(step(delayed, "test").end! - 120).toBe(step(results[4], "test").end);
  });

  it("uses a measured threshold and keeps model-defined decision probabilities independent", () => {
    const g = intake();
    const input = g.blocks[2],
      gate = g.blocks[3];
    delete input.outcomes;
    input.measurement = { name: "Viscosity", value: 55, unit: "mPa s" };
    gate.compare = { operator: "gte", value: 55 };
    g.edges.pop();
    g.edges[4].when = "yes";
    g.edges[5].when = "no";
    const run = () => simulateProcess(site, g);
    expect(step(run(), "decision").outcome).toBe("yes");
    gate.compare.operator = "gt";
    expect(step(run(), "decision").outcome).toBe("no");
    delete gate.compare;
    gate.outcomes = [
      { id: "yes", name: "Ship", probability: 100 },
      { id: "no", name: "Review", probability: 0 },
    ];
    expect(step(run(), "decision").reason).toBe("Ship");
    gate.outcomes.forEach((o) => (o.probability = 0));
    expect(run().issues.join()).toContain("total 100%");
  });

  it("reserves actual staff for each additional handover once, including contention", () => {
    const g: ProcessGraph = {
      groups: [],
      blocks: [block("start", { kind: "event" }), block("a"), block("b")],
      edges: [
        {
          from: "start",
          to: "a",
          kind: "information",
          owner: "Planning",
          minutes: 10,
          people: 1,
        },
        {
          from: "start",
          to: "b",
          kind: "material",
          owner: "Warehouse",
          minutes: 5,
          people: 1,
        },
      ],
    };
    const run = (crewLimit: number) => simulateProcess(site, g, { crewLimit });
    expect(run(0).issues).toEqual([]);
    expect(run(1).duration).toBe(10);
    expect(run(2).duration).toBe(10);
    expect(run(2).personMinutes).toBe(15);
    expect(run(1).ownerMinutes).toEqual({ Planning: 10, Warehouse: 5 });
    g.edges[1].owner = "Planning";
    expect(run(2).duration).toBe(15);
    g.edges[1].owner = "Warehouse";
    g.edges[0].people = 0;
    expect(run(1).personMinutes).toBe(5);
    expect(run(1).ownerMinutes).toEqual({ Warehouse: 5 });
  });

  it("uses an upstream pickup and material without charging the transport twice", () => {
    const material = site.materials![0];
    const g: ProcessGraph = {
      groups: [],
      blocks: [
        block("batch", { assetId: "M1", materialId: material.id }),
        block("collect", {
          kind: "transport",
          to: "F1",
          inputRequired: true,
          minutes: 10,
          people: 1,
          owner: "Warehouse",
        }),
      ],
      edges: [
        { from: "batch", to: "collect", kind: "material", owner: "Warehouse" },
      ],
    };
    const run = simulateProcess(site, g);
    expect(run.issues).toEqual([]);
    expect(run.personMinutes).toBe(10);
    expect(step(run, "collect").reason).toContain(material.name);
    expect(g.blocks[1].from).toBeUndefined();
    g.edges[0].kind = "information";
    expect(validateProcess(site, g).join()).toContain(
      "Connect a material input",
    );
  });

  it("keeps incomplete drafts editable and rejects broken references and out-of-range imports", () => {
    const g = intake();
    g.edges.splice(1, 1);
    g.edges.pop();
    expect(isProcessGraph(g)).toBe(true);
    expect(validateProcess(site, g).join()).toContain("Connect a sample");
    expect(validateProcess(site, g).join()).toContain("Inconclusive");
    expect(
      isProcessGraph({ ...g, edges: [{ ...g.edges[0], owner: "missing" }] }),
    ).toBe(false);
    expect(
      isProcessGraph({ ...g, edges: [{ ...g.edges[0], retryLimit: 11 }] }),
    ).toBe(false);
    g.blocks[2].outcomes![0].probability = NaN;
    expect(isProcessGraph(g)).toBe(false);
  });
  it("rejects forged material flows from a signal, result or measurement and ambiguous decision inputs", () => {
    const g = intake();
    for (const source of [
      block("arrival", { kind: "event", signal: "Approved" }),
      block("arrival", { kind: "message" }),
      block("arrival", { outcomes: g.blocks[2].outcomes }),
      block("arrival", {
        measurement: { name: "Viscosity", value: 5, unit: "mPa s" },
      }),
    ]) {
      g.blocks[0] = source;
      expect(validateProcess(site, g).join()).toContain(
        "cannot supply material",
      );
    }
    g.edges.push({ from: "arrival", to: "decision", kind: "information" });
    expect(validateProcess(site, g).join()).toContain(
      "Connect one test result",
    );
  });
});
