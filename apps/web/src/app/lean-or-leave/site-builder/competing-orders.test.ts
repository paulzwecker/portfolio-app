import { describe, expect, it } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { previewReply } from "./assistant-local";
import { assistantTargets } from "./assistant-model";
import { processId } from "./assistant-process";
import {
  acceptChanges,
  previewChanges,
  sharedTargets,
} from "./assistant-review";
import { conversationStarters } from "./assistant-starters";
import { cargoStockAt } from "./cargo-stock";
import { emptySite } from "./example";
import { groupTrial } from "./group-trial";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { parseProject } from "./storage";

function example() {
  const sample = addTruckArrivals(
    emptySite(),
    { groups: [], blocks: [], edges: [] },
    undefined,
    undefined,
    "competing",
  );
  if (typeof sample === "string") throw Error(sample);
  const site = parseProject(
    JSON.stringify({
      ...sample.site,
      workflows: [{ id: "in", name: "Staging", graph: sample.graph }],
    }),
  );
  const graph = site.workflows![0].graph;
  const block = (name: string) => graph.blocks.find((b) => b.name === name)!;
  const a = block("Supply mixing order A");
  const b = block("Supply mixing order B");
  const run = (model: ProcessGraph = graph) => {
    const result = simulateProcess(site, model);
    expect(result.issues).toEqual([]);
    const step = (name: string) =>
      result.steps.find((s) => s.blockId === block(name).id)!;
    return { result, step };
  };
  return { graph, site, block, run, a, b, root: sample.root };
}

describe("Competing orders", () => {
  it("reopens with two separate material outputs and holds both staging slots until A starts", () => {
    const { graph, root, run, a, b } = example();
    expect(groupTrial(graph, root).outputs.map((o) => o.name)).toEqual([
      "Mix batch A",
      "Mix batch B",
    ]);
    expect(graph.resources?.find((r) => r.id === a.to)).toMatchObject({
      name: "Mixer staging",
      capacity: 2,
    });
    expect(b.to).toBe(a.to);
    const { result, step } = run();
    expect(result.complete).toBe(true);
    expect(step(a.name).end).toBe(92);
    expect(step("Mix batch A")).toMatchObject({ start: 140, end: 170 });
    expect(step(b.name)).toMatchObject({ start: 140, end: 150 });
    expect(step("Mix batch B").start).toBe(150);
    const staged = (at: number) =>
      cargoStockAt(result, at).filter((row) => row.deliveryPointId === a.to);
    expect(staged(139).map((row) => row.blockId)).toEqual(Array(4).fill(a.id));
    expect(staged(140).map((row) => row.blockId)).toEqual([b.id, b.id]);
    expect(staged(149)).toHaveLength(4);
    expect(staged(150)).toHaveLength(0);
    expect(result.events).toContainEqual(
      expect.objectContaining({
        blockId: b.id,
        state: "waiting",
        at: 123,
        reason: expect.stringContaining("Mixer staging"),
      }),
    );
  });

  it("reserves both eligible pallets for the first request even when B calls at minute 61", () => {
    const { run, block, a, b } = example();
    block("Scheduled call-off B").minutes = 61;
    const { result } = run();
    expect(result.complete).toBe(true);
    const first = (at: number) =>
      cargoStockAt(result, at).filter((r) => r.lot === "A-401" && r.reserved);
    expect(first(77)).toHaveLength(0);
    expect(first(78).map((r) => r.blockId)).toEqual(Array(4).fill(a.id));
    expect(first(78).filter((r) => r.awaitingPickup)).toHaveLength(2);
    expect(
      cargoStockAt(result, 123)
        .filter((r) => r.awaitingPickup)
        .map((r) => r.blockId),
    ).toEqual(Array(4).fill(b.id));
    for (const [id, lot] of [
      [a.id, "A-401"],
      [b.id, "A-402"],
    ]) {
      const issued = cargoStockAt(result).filter(
        (r) => r.blockId === id && r.state === "issued",
      );
      expect(issued.map((r) => r.lot)).toEqual(Array(4).fill(lot));
      expect(issued.reduce((total, r) => total + r.actual, 0)).toBe(800);
    }
  });

  it("advances only A's planned start through the assistant and reproduces the manual comparison", () => {
    const { site, graph, run, block } = example();
    const catalogue = assistantTargets(site, new Set([processId("in")]));
    const targets = sharedTargets(catalogue, []);
    const prompt = conversationStarters(
      site,
      targets,
      undefined,
      true,
      "Processes",
    ).find((s) => s.title === "Try an earlier start")!;
    expect(prompt.message).toContain("Planned mixing start A");
    const { changes } = previewReply({
      history: [],
      context: "Processes",
      message: prompt.message,
      targets,
    });
    const draft = previewChanges(site, catalogue, changes);
    const saved = parseProject(JSON.stringify(acceptChanges(site, draft)));
    const earlier = saved.workflows![0].graph;
    expect(block("Planned mixing start A").minutes).toBe(140);
    block("Planned mixing start A").minutes = 100;
    expect(earlier).toEqual(graph);
    const { step } = run(earlier);
    expect(step("Mix batch A").start).toBe(100);
    expect(step("Mix batch B").start).toBe(133);
  });
});
