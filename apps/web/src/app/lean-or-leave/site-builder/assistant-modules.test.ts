import { previewReply } from "./assistant-local";
import { conversationStarters } from "./assistant-starters";
import { describe, expect, it } from "vitest";
import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import { addTruckArrivals, arrivalModule } from "./arrival-module";
import { emptySite } from "./example";
import { processId, processTargets } from "./assistant-process";
import { assistantTargets } from "./assistant-model";
import {
  acceptChanges,
  previewChanges,
  sharedTargets,
} from "./assistant-review";
import { editProposal } from "./assistant-input";
import { editProcess } from "./assistant-graph";
import { moduleMember } from "./assistant-modules";
import { type GraphOperation } from "./assistant-types";
import { type ProcessGraph, simulateProcess } from "./process-v7";
import { parseProject } from "./storage";
import type { Site } from "./model";

const op = (
  op: GraphOperation["op"],
  ref: string,
  fields: Record<string, string>,
): GraphOperation => ({
  op,
  ref,
  fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
});
const id = processId("dispatch");
const blank: ProcessGraph = { groups: [], blocks: [], edges: [] };

function setup(site: Site, graph: ProcessGraph) {
  const model = { id: "dispatch", name: "Dispatch", graph };
  site = { ...site, workflows: [model] };
  const catalogue = assistantTargets(site, new Set([id]));
  const target = processTargets(site, new Set([id]))[0];
  const reply = (
    operations: GraphOperation[],
    assumption = false,
    current = target.current,
  ) =>
    assistantReply(
      {
        reply: "Review the linked module.",
        questions: [],
        changes: [
          { id, operations, assumption, reason: "Update this arrival only" },
        ],
      },
      [{ ...target, current }],
    ).changes;
  return { site, model, target, catalogue, reply };
}

describe("Shared module proposals", () => {
  it("resolves the selected step and explicit use in the offline assistant", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const { site, catalogue } = setup(sample.site, sample.graph);
    const group = sample.graph.groups.filter((g) => g.shared)[1];
    const targets = sharedTargets(catalogue, [], undefined, {
      modelId: "dispatch",
      blockId: moduleMember(group, "papers"),
    });
    const message = conversationStarters(
      site,
      targets,
      undefined,
      true,
      "Processes",
    ).find((s) => s.title === "Try a local duration")!.message;
    expect(message).toContain("use 2");
    const run = (message: string) =>
      previewReply({ history: [], context: "Processes", message, targets })
        .changes;
    const updated = acceptChanges(
      site,
      previewChanges(site, catalogue, run(message)),
    );
    expect(
      updated
        .workflows![0].graph.blocks.filter(
          (b) => b.name === "Check appointment and documents",
        )
        .map((b) => b.minutes),
    ).toEqual([3, 2, 3]);
    expect(() => run(message.replace("use 2", "use 9"))).toThrow();
    expect(() =>
      run(
        "Set “Call forward and dock” to 9 min for use 2 of “Gate to dock” only.",
      ),
    ).toThrow();
  });
  it("prioritises the linked definition even beyond the catalogue budget", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const library = Array.from({ length: 110 }, (_, i) =>
      arrivalModule("Unrelated " + i + "x".repeat(90)),
    );
    const { target, reply } = setup(
      { ...sample.site, processComponents: [...library, sample.def] },
      sample.graph,
    );
    const visible = JSON.parse(target.current).modules;
    expect(visible.length).toBeLessThan(111);
    expect(visible[0].ref).toBe("m111");
    expect(target.current.length).toBeLessThan(47965);
    const ref = Object.keys(visible[0].uses)[1];
    expect(() => reply([op("module", ref, { p2: "9" })])).not.toThrow();
    expect(() => reply([op("module", "M1", { module: "m110" })])).toThrow();
  });
  it("finds linked visits and updates only one truck using the reviewed interface", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const { site, catalogue, target, reply } = setup(sample.site, sample.graph);
    const entry = JSON.parse(target.current).modules[0];
    const refs = Object.keys(entry.uses);
    expect(target.current).toContain("Truck 2 · Gate to dock");
    expect(entry.ref).toBe("m1");
    expect(entry.name).toBe(sample.def.name);
    expect(entry.parameters[1]).toEqual([
      "p2",
      "Check appointment and documents",
      "minutes",
      "3",
    ]);
    expect(entry.parameters[4][3]).toBe("minimum 10 min (maximum 18 min)");
    expect(entry.ports[0]).toEqual([
      "v1",
      "Vehicle arrived",
      "in",
      "control",
      null,
    ]);
    expect(target.current).not.toContain(sample.def.id);
    expect(target.current).not.toContain(sample.def.graph.resources![1].id);
    expect(refs).toHaveLength(3);
    const group = sample.graph.groups.filter((g) => g.shared)[1];
    const key = moduleMember(group, "dock");
    const proposal = previewChanges(
      site,
      catalogue,
      reply([op("module", refs[1], { p4: "r3", p5: "14" })]),
    );
    expect(
      proposal[0].process?.graph.blocks.find((b) => b.id === key),
    ).toMatchObject({
      minutes: 14,
      assetId: sample.def.graph.resources![2].id,
    });
    const corrected = editProposal(site, catalogue, proposal, id, {
      [refs[1] + ".p5"]: "16",
    });
    const applied = parseProject(
      JSON.stringify(acceptChanges(site, corrected)),
    );
    const graph = applied.workflows![0].graph;
    expect(graph.edges).toEqual(sample.graph.edges);
    expect(
      graph.blocks
        .filter((b) => b.name === "Call forward and dock")
        .map((b) => b.minutes),
    ).toEqual([10, 16, 10]);
    expect(applied.processComponents).toEqual(site.processComponents);
    const restored = setup(applied, graph);
    const reset = previewChanges(
      applied,
      restored.catalogue,
      restored.reply([op("module", refs[1], { p4: "none", p5: "none" })]),
    );
    const original = acceptChanges(applied, reset).workflows![0].graph;
    expect(original.blocks.find((b) => b.id === key)).toEqual(
      sample.graph.blocks.find((b) => b.id === key),
    );
    const stale = structuredClone(site);
    stale.processComponents![0].parameters!.reverse();
    expect(() => acceptChanges(stale, proposal)).toThrow(/changed/);
  });
  it("inserts and wires a linked use via ports independent of operation order", () => {
    const def = arrivalModule();
    const graph: ProcessGraph = {
      ...blank,
      blocks: [{ id: "start", kind: "event", name: "Truck arrives" }],
    };
    const { site, catalogue, reply } = setup(
      { ...emptySite(), processComponents: [def] },
      graph,
    );
    const changes = reply([
      op("edge", "E1", { from: "b1", to: "M1.v1" }),
      op("edge", "E2", { from: "M1.v2", to: "B1" }),
      op("block", "B1", { kind: "event", name: "Begin unloading" }),
      op("module", "M1", { module: "m1", parent: "G1", p2: "5" }),
      op("group", "G1", { name: "Reception" }),
    ]);
    const preview = previewChanges(site, catalogue, changes);
    const applied = acceptChanges(site, preview);
    const saved = applied.workflows![0].graph;
    expect(saved).toEqual(preview[0].process!.graph);
    const root = saved.groups.find((g) => g.shared)!;
    expect(root.shared!.componentId).toBe(def.id);
    expect(saved.edges).toContainEqual(
      expect.objectContaining({
        from: "start",
        to: moduleMember(root, "papers"),
        kind: "control",
      }),
    );
    expect(saved.edges).toContainEqual(
      expect.objectContaining({
        from: moduleMember(root, "assigned"),
        kind: "information",
      }),
    );
    const run = simulateProcess(applied, saved);
    expect(run.issues).toEqual([]);
    expect(run.complete).toBe(true);
    expect(
      run.steps.find((s) => s.blockId === moduleMember(root, "papers"))?.end,
    ).toBe(5);
    expect(graph.groups).toEqual([]);
  });
  it("permits explicitly requested independent starts and rejects hidden or invalid parameters before staging", () => {
    const def = arrivalModule();
    const { site, model, catalogue, target, reply } = setup(
      { ...emptySite(), processComponents: [def] },
      {
        ...blank,
        blocks: [{ id: "x", name: "Existing arrival", kind: "event" }],
      },
    );
    const independent = op("module", "M1", {
      module: "m1",
      start: "independent",
    });
    const applied = acceptChanges(
      site,
      previewChanges(site, catalogue, reply([independent])),
    );
    expect(applied.workflows![0].graph.groups).toHaveLength(1);
    expect(() =>
      editProcess(site, model, [op("module", "M1", { module: "m1" })]),
    ).toThrow(/connect/i);
    expect(() => reply([independent], true)).toThrow();
    expect(() =>
      editProcess(
        site,
        model,
        [
          op("module", "M1", { module: "m1" }),
          op("edge", "E1", { from: "M1.v2", to: "b1" }),
        ],
        true,
      ),
    ).toThrow(/Connect an input/);
    for (const bad of [
      op("module", "M1", { module: "m2" }),
      op("module", "M1", { module: "m1", p1: "equipment:unshared" }),
      op("module", "M1", { module: "m1", p1: "r4" }),
      op("module", "M1", { module: "m1", p2: "r2" }),
      op("module", "M1", { module: "m1", p6: "0" }),
      op("module", "M1", { module: "m1", name: "Rename" }),
      op("module", "g1", { p2: "5" }),
    ]) {
      expect(() => reply([bad])).toThrow();
      expect(() => editProcess(site, model, [bad])).toThrow();
    }
    for (const bad of [
      op("edge", "E1", { from: "b1", to: "M1.v2" }),
      op("edge", "E1", { from: "b1", to: "M1.v1", kind: "material" }),
      op("edge", "E1", { from: "b1", to: "m1.v1" }),
    ])
      expect(() => reply([independent, bad])).toThrow();
    const broken = JSON.parse(target.current);
    broken.modules[0].parameters[0][2] = "name";
    expect(() => reply([independent], false, JSON.stringify(broken))).toThrow();
  });
});
