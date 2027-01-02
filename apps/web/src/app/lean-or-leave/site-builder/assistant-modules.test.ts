import { bindStep } from "./shared-process";
import { cargoStockAt } from "./cargo-stock";
import { cargoValue, describeCargo } from "./assistant-cargo";
import { previewReply } from "./assistant-local";
import { conversationStarters } from "./assistant-starters";
import { describe, expect, it } from "vitest";
import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import { addTruckArrivals, arrivalModule } from "./arrival-module";
import { createAsset, emptySite } from "./example";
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
import { targetId, type GraphOperation } from "./assistant-types";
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
  it("reviews linked preparation times, a new destination and the exact source on reopening", () => {
    const sample = addTruckArrivals(
      emptySite(),
      blank,
      undefined,
      undefined,
      "preparation",
    );
    if (typeof sample === "string") throw Error(sample);
    const { graph } = sample;
    const steps = ["preheat", "weigh", "return"].map((action) =>
      graph.blocks.findIndex((b) => b.cargoAction === action),
    );
    const [heat, weigh, back] = steps.map((index) => "b" + (index + 1));
    const local = { id: "another-store", name: "Return store", capacity: 2 };
    graph.resources!.push(local);
    const to = "a" + graph.resources!.length;
    const { site, catalogue, reply, model } = setup(sample.site, graph);
    const proposed = reply([
      op("block", heat, { minutes: "420" }),
      op("block", weigh, { minutes: "12" }),
      op("block", back, { to }),
    ]);
    const applied = parseProject(
      JSON.stringify(
        acceptChanges(site, previewChanges(site, catalogue, proposed)),
      ),
    );
    const after = applied.workflows![0].graph;
    expect(after.blocks[steps[0]].minutes).toBe(420);
    expect(after.blocks[steps[1]].minutes).toBe(12);
    expect(after.blocks[steps[2]].to).toBe(local.id);
    expect(after.edges).toEqual(graph.edges);
    expect(
      after.blocks.find((b) => b.name === "Supply ingredient A")
        ?.demandQuantity,
    ).toBe(405);
    expect(graph.blocks[steps[0]].minutes).toBe(480);
    for (const invalid of [
      op("block", heat, { asset: "none" }),
      op("block", heat, { minutes: "0" }),
      op("block", weigh, { demandQuantity: "400" }),
      op("block", weigh, { cargoSource: "b1" }),
      op("block", weigh, { carriersPerTrip: "1" }),
      op("block", back, { to: "none" }),
      op("block", back, { to: "a999" }),
    ])
      expect(() => reply([invalid])).toThrow();
    const other = graph.blocks.find(
      (b) => b.name === "Supply ingredient B",
    )!.materialId!;
    expect(() =>
      editProcess(site, model, [
        op("block", heat, { material: targetId("material", other) }),
      ]),
    ).toThrow(/same material/);
  });
  it("adds a preheat and a weighing step with no manifest or quantity override", () => {
    const sample = addTruckArrivals(
      emptySite(),
      blank,
      undefined,
      undefined,
      "demand",
    );
    if (typeof sample === "string") throw Error(sample);
    const { graph } = sample;
    const supply = graph.blocks.find((b) => b.cargoAction === "supply")!;
    graph.resources!.push({ id: "oven", name: "Oven", capacity: 1 });
    const asset = "a" + graph.resources!.length;
    const { site, catalogue, reply } = setup(sample.site, graph);
    const edge = "e" + (graph.edges.findIndex((e) => e.from === supply.id) + 1);
    const request = reply([
      op("insert", "B1", {
        edge,
        name: "Oven",
        kind: "activity",
        asset,
        minutes: "480",
        cargoAction: "preheat",
      }),
    ]);
    const next = acceptChanges(site, previewChanges(site, catalogue, request));
    const model = next.workflows![0].graph;
    const heat = model.blocks.find((b) => b.cargoAction === "preheat")!;
    expect(heat).toMatchObject({ minutes: 480, assetId: "oven" });
    const after = setup(next, model);
    const weighEdge =
      "e" + (model.edges.findIndex((e) => e.from === heat.id) + 1);
    const weigh = after.reply([
      op("insert", "B1", {
        edge: weighEdge,
        name: "Scale",
        kind: "activity",
        minutes: "8",
        cargoAction: "weigh",
      }),
    ]);
    const updated = acceptChanges(
      after.site,
      previewChanges(after.site, after.catalogue, weigh),
    );
    const scale = updated.workflows![0].graph.blocks.find(
      (b) => b.cargoAction === "weigh",
    )!;
    expect(scale.minutes).toBe(8);
    expect(scale.materialId).toBeUndefined();
    expect(scale.cargoSource).toBeUndefined();
    expect(scale.demandQuantity).toBeUndefined();
  });
  it("switches between direct and staged delivery for one order through a reviewed resource reference", () => {
    const sample = addTruckArrivals(
      emptySite(),
      blank,
      undefined,
      undefined,
      "competing",
    );
    if (typeof sample === "string") throw Error(sample);
    const { graph } = sample;
    const i = graph.blocks.findIndex((b) => b.name === "Supply mixing order A");
    const point = graph.blocks[i].to!;
    const local = "a" + (graph.resources!.findIndex((r) => r.id === point) + 1);
    const change = (source: Site, model: ProcessGraph, to: string) => {
      const { site, catalogue, reply } = setup(source, model);
      const changes = reply([op("block", "b" + (i + 1), { to })]);
      return parseProject(
        JSON.stringify(
          acceptChanges(site, previewChanges(site, catalogue, changes)),
        ),
      );
    };
    expect(() => change(sample.site, graph, "a999")).toThrow();
    const direct = change(sample.site, graph, "none");
    const model = direct.workflows![0].graph;
    expect(model.blocks[i].to).toBeUndefined();
    expect(
      model.blocks.find((b) => b.name === "Supply mixing order B")!.to,
    ).toBe(point);
    const staged = change(direct, model, local);
    const applied = staged.workflows![0].graph;
    expect(applied.blocks[i].to).toBe(point);
    expect(simulateProcess(staged, applied).stock).toEqual(
      simulateProcess(sample.site, graph).stock,
    );
  });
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
      op("block", "B1", { kind: "event", name: "Begin receiving" }),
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
        from: moduleMember(root, "complete"),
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
      op("module", "M1", { module: "m1", p1: "r5" }),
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

describe("Resource reservations in assistant drafts", () => {
  function reserved() {
    const graph: ProcessGraph = {
      groups: [],
      resources: [
        { id: "private-1", name: "North", capacity: 1 },
        { id: "private-2", name: "South", capacity: 1 },
      ],
      blocks: [
        { id: "start", kind: "activity", name: "Approach", minutes: 2 },
        { id: "end", kind: "activity", name: "Unloading", minutes: 5 },
        {
          id: "next",
          kind: "activity",
          name: "Next truck",
          assetId: "private-1",
          minutes: 5,
        },
        { id: "arrival", kind: "event", name: "Notify" },
      ],
      edges: [
        { from: "start", to: "end" },
        { from: "end", to: "arrival" },
      ],
    };
    return setup(emptySite(), graph);
  }
  it("uses only scoped handles for resources, keeps them until the downstream step, and lets the user correct the draft", () => {
    const { site, catalogue, target, reply } = reserved();
    expect(target.current).not.toContain("private-");
    const proposal = previewChanges(
      site,
      catalogue,
      reply([
        op("block", "b1", { asset: "a1", alternatives: "a2", holdUntil: "b2" }),
      ]),
    );
    const edited = editProposal(site, catalogue, proposal, id, {
      "b1.alternatives": "none",
    });
    const applied = acceptChanges(site, edited);
    const graph = applied.workflows![0].graph;
    expect(graph.blocks[0]).toMatchObject({
      assetId: "private-1",
      holdUntil: "end",
    });
    expect(graph.blocks[0].alternatives).toBeUndefined();
    const run = simulateProcess(applied, graph);
    expect(run.issues).toEqual([]);
    expect(run.steps.find((s) => s.blockId === "next")!.start).toBe(7);
    const revision = setup(applied, graph);
    expect(JSON.parse(revision.target.current).blocks[0][4]).toMatchObject({
      holdUntil: "b2",
      asset: "a1",
    });
    const remove = previewChanges(
      applied,
      revision.catalogue,
      revision.reply([op("block", "b1", { holdUntil: "none" })]),
    );
    expect(
      acceptChanges(applied, remove).workflows![0].graph.blocks[0].holdUntil,
    ).toBeUndefined();
    const stale = structuredClone(site);
    stale.workflows![0].graph.resources!.reverse();
    expect(() => acceptChanges(stale, proposal)).toThrow(/changed/);
    const invalid = editProposal(site, catalogue, proposal, id, {
      "b1.holdUntil": "b3",
    });
    expect(() => acceptChanges(site, invalid)).toThrow(/Correct/);
  });
  it("keeps the full local preference order within the overall proposal budget", () => {
    const { model } = reserved();
    const resources = Array.from({ length: 128 }, (_, i) => ({
      id: "private-" + (i + 1),
      name: "Door " + (i + 1),
      capacity: 1,
    }));
    const { site, catalogue, reply } = setup(emptySite(), {
      ...model.graph,
      resources,
    });
    const alternatives = resources
      .slice(1)
      .map((_, i) => "a" + (i + 2))
      .join(",");
    const proposal = previewChanges(
      site,
      catalogue,
      reply([op("block", "b1", { asset: "a1", alternatives })]),
    );
    expect(
      acceptChanges(site, proposal).workflows![0].graph.blocks[0].alternatives,
    ).toEqual(resources.slice(1).map((r) => r.id));
    const oversized = Array.from({ length: 60 }, (_, i) =>
      op("block", "B" + (i + 1), {
        kind: "activity",
        name: "Hold",
        asset: "a1",
        alternatives,
      }),
    );
    expect(() => reply(oversized)).toThrow(/32,000/);
    expect(() =>
      reply([op("block", "b1", { name: "x".repeat(361) })]),
    ).toThrow();
  });
  it("rejects duplicate, invented and cross-scope alternatives and non-downstream releases", () => {
    const { site, model, reply } = reserved();
    for (const bad of [
      op("block", "b1", { holdUntil: "b2" }),
      op("block", "b1", { asset: "a1", holdUntil: "b1" }),
      op("block", "b1", { asset: "a1", holdUntil: "b9" }),
      op("block", "b4", { asset: "a1", holdUntil: "b3" }),
      op("block", "b1", { asset: "a1", alternatives: "a1" }),
      op("block", "b1", { asset: "a1", alternatives: "a2,a2" }),
      op("block", "b1", { asset: "a1", alternatives: "a2,location:unknown" }),
      op("block", "b1", { asset: "a1", alternatives: "r2" }),
      op("block", "b1", { asset: "a1", alternatives: "a8" }),
    ]) {
      expect(() => reply([bad])).toThrow();
      expect(() => editProcess(site, model, [bad])).toThrow();
    }
    expect(() =>
      editProcess(site, model, [
        op("block", "b2", { asset: "a1", holdUntil: "b1" }),
      ]),
    ).toThrow(/downstream/i);
    const inserted = editProcess(site, model, [
      op("block", "b1", { asset: "a1", holdUntil: "B1" }),
      op("insert", "B1", {
        edge: "e1",
        kind: "activity",
        name: "Verify",
        minutes: "2",
      }),
    ]);
    expect(inserted.graph.blocks[0].holdUntil).toBe(inserted.blocks.get("B1"));
  });
  it("offers a demo comparison on the flexible visit without guessing compatibility for any other visit", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const { site, catalogue, target, reply } = setup(sample.site, sample.graph);
    const groups = sample.graph.groups.filter((g) => g.shared);
    const states = JSON.parse(target.current);
    const refs = Object.keys(states.modules[0].uses);
    const dock = moduleMember(groups[2], "dock");
    const targets = sharedTargets(catalogue, [], undefined, {
      modelId: "dispatch",
      blockId: dock,
    });
    const message = conversationStarters(
      site,
      targets,
      undefined,
      true,
      "Processes",
    ).find((s) => s.title === "Try the preferred resource only")!.message;
    expect(message).toContain("use 3");
    const changes = previewReply({
      history: [],
      context: "Processes",
      message,
      targets,
    }).changes;
    const draft = previewChanges(site, catalogue, changes);
    const changed = acceptChanges(site, draft);
    const setting = (s: Site) =>
      s.workflows![0].graph.blocks.find((b) => b.id === dock)!;
    expect(setting(site).alternatives).toHaveLength(1);
    expect(setting(changed).alternatives).toEqual([]);
    expect(setting(changed).holdUntil).toBe(moduleMember(groups[2], "unload"));
    const trial = (plant: Site) => {
      const result = simulateProcess(plant, plant.workflows![0].graph, {
        seed: 1,
      });
      expect(result.complete).toBe(true);
      return result.steps.find((s) => s.blockId === dock)!;
    };
    const original = trial(site),
      proposed = trial(changed);
    expect(original.resourceId).toBe(setting(site).alternatives![0]);
    expect(proposed.resourceId).toBe(setting(site).assetId);
    expect(proposed.start).toBeGreaterThan(original.start!);
    expect(changed.processComponents).toEqual(site.processComponents);
    for (const invalid of ["a2", "r7", "r3,r3", "equipment:unknown", "r3,"]) {
      expect(() => reply([op("module", refs[2], { p6: invalid })])).toThrow();
    }
    const back = editProposal(site, catalogue, draft, id, {
      [refs[2] + ".p6"]: "none",
    });
    expect(
      acceptChanges(site, back)
        .workflows![0].graph.groups.find((g) => g.id === groups[2].id)
        ?.shared?.bindings?.some((b) => b.alternatives !== undefined),
    ).toBe(false);
  });
  it("requires another review when a previously bound resource was changed while proposing a hold", () => {
    const { model } = reserved();
    const graph = structuredClone(model.graph);
    graph.blocks[0].assetId = "north";
    const { site, catalogue, reply } = setup(
      { ...emptySite(), assets: [createAsset("hall", [], "north")] },
      graph,
    );
    const proposal = previewChanges(
      site,
      catalogue,
      reply([op("block", "b1", { holdUntil: "b2" })]),
    );
    expect(
      acceptChanges(site, proposal).workflows![0].graph.blocks[0].holdUntil,
    ).toBe("end");
    const stale = structuredClone(site);
    stale.assets[0].name = "Changed";
    expect(() => acceptChanges(stale, proposal)).toThrow(/changed/);
  });
  it("preserves ordered local and mapped alternatives and rejects a stale map reference", () => {
    const sample = addTruckArrivals(
      { ...emptySite(), assets: [createAsset("hall", [], "north")] },
      blank,
    );
    if (typeof sample === "string") throw Error(sample);
    const { site, catalogue, target } = setup(sample.site, sample.graph);
    const def = JSON.parse(target.current).modules[0];
    const ref = Object.keys(def.uses)[0];
    const changes = assistantReply(
      {
        reply: "Try these doors.",
        questions: [],
        changes: [
          {
            id,
            operations: [op("module", ref, { p6: "r3, location:north" })],
            assumption: false,
            reason: "Try the next eligible door.",
          },
        ],
      },
      [target, ...catalogue.filter((t) => t.id === "location:north")],
    ).changes;
    const proposal = previewChanges(site, catalogue, changes);
    const graph = acceptChanges(site, proposal).workflows![0].graph;
    expect(
      graph.blocks.find((b) => b.name === "Call forward and dock")
        ?.alternatives,
    ).toEqual([sample.def.graph.resources![2].id, "north"]);
    const stale = structuredClone(site);
    stale.assets[0].name = "Changed";
    expect(() => acceptChanges(stale, proposal)).toThrow(/changed/);
  });
});

describe("Unloading proposals", () => {
  it("does not export lots from unrelated templates or suggest a correction outside the visible material scope", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const empty = setup(sample.site, blank);
    expect(empty.target.current).toContain(sample.def.name);
    expect(empty.target.current).not.toContain("R-102");
    expect(empty.target.links).not.toContain(
      "material:" + sample.site.materials![0].id,
    );
    const { site, catalogue } = setup(sample.site, sample.graph);
    const withoutMaterial = sharedTargets(catalogue, []).filter(
      (t) => !t.id.startsWith("material:"),
    );
    expect(
      conversationStarters(
        site,
        withoutMaterial,
        undefined,
        true,
        "Processes",
      ).map((v) => v.title),
    ).not.toContain("Correct a short delivery");
  });
  it("corrects a short delivery on one linked truck without clearing a damaged neighbour", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const { site, catalogue, target } = setup(sample.site, sample.graph);
    const group = sample.graph.groups.find((g) => g.shared)!;
    const block = moduleMember(group, "unload")!;
    const focus = { modelId: "dispatch", blockId: block };
    const targets = sharedTargets(catalogue, [], undefined, focus);
    const message = conversationStarters(
      site,
      targets,
      undefined,
      true,
      "Processes",
    ).find((s) => s.title === "Correct a short delivery")!.message;
    expect(message).toContain("DRUM-02");
    const result = previewReply({
      history: [],
      context: "Processes",
      message,
      targets,
    });
    const scoped = sharedTargets(
      catalogue,
      [],
      undefined,
      focus,
      undefined,
      message,
      "Processes",
    );
    const german =
      "Setze die Istmenge von „DRUM-02“ auf die Sollmenge für „Unload shipment“ in Verwendung 1 von „Gate to dock“.";
    const germanTargets = sharedTargets(
      catalogue,
      [],
      undefined,
      focus,
      undefined,
      german,
      "Processes",
    );
    expect(
      previewReply({
        history: [],
        context: "Processes",
        message: german,
        targets: germanTargets,
      }).changes,
    ).toEqual(result.changes);
    const changes = assistantReply(result, scoped).changes;
    const proposal = previewChanges(site, catalogue, changes);
    const active = proposal[0].process!;
    const item = active.graph.blocks.find((b) => b.id === block)!;
    expect(item.cargo?.map((u) => [u.id, u.actual, u.damaged])).toEqual([
      ["IBC-01", undefined, undefined],
      ["IBC-02", undefined, undefined],
      ["DRUM-01", undefined, true],
      ["DRUM-02", 200, undefined],
    ]);
    const applied = parseProject(JSON.stringify(acceptChanges(site, proposal)));
    expect(applied.processComponents).toEqual(site.processComponents);
    const manifest = (s: Site) =>
      s.workflows![0].graph.blocks.filter((b) => b.cargo).map((b) => b.cargo!);
    expect(manifest(site)[0][3].actual).toBe(190);
    expect(manifest(applied).slice(1)).toEqual(manifest(site).slice(1));
    expect(target.current).toContain("material:");
    expect(
      simulateProcess(applied, applied.workflows![0].graph)
        .cargo?.filter((u) => u.status !== "matched")
        .map((u) => u.id),
    ).toEqual(["DRUM-01"]);
    const op = active.operations[0];
    const key = op.ref + "." + op.fields[0].key;
    const corrected = editProposal(site, catalogue, proposal, id, {
      [key]: cargoValue(
        item.cargo!.map((u) =>
          u.id === "DRUM-02" ? { ...u, actual: 195 } : u,
        ),
      ),
    });
    expect(manifest(acceptChanges(site, corrected))[0][3].actual).toBe(195);
    const reset = editProposal(site, catalogue, proposal, id, {
      [key]: "none",
    });
    expect(manifest(acceptChanges(site, reset))[0]).toEqual(
      sample.def.graph.blocks.find((b) => b.id === "unload")!.cargo,
    );
    const stale = structuredClone(site);
    stale.materials![0].name = "Edited while under review";
    expect(() => acceptChanges(stale, proposal)).toThrow(/changed/);
  });
  it("enforces scoped material references, unit IDs and catalogue packs on ordinary activities", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const unload = sample.graph.blocks.find(
      (b) => b.cargo?.length === 4 && b.cargo[0].container === "IBC",
    )!;
    const units = unload.cargo!.map((u) => ({
      ...u,
      lot: "Batch 1, incoming",
    }));
    const graph: ProcessGraph = {
      ...blank,
      blocks: [{ kind: "activity", name: "Unload", minutes: 12, id: "drop" }],
    };
    const { site, catalogue } = setup(sample.site, graph);
    const targets = sharedTargets(catalogue, []);
    const check = (cargo: string, scope = targets) =>
      assistantReply(
        {
          reply: "Review units",
          questions: [],
          changes: [
            {
              id,
              reason: "Change quantity",
              assumption: false,
              operations: [op("block", "b1", { cargo })],
            },
          ],
        },
        scope,
      ).changes;
    const wire = describeCargo(units);
    const route = editProcess(site, site.workflows![0], [
      op("block", "b1", { cargo: cargoValue(units) }),
      op("block", "B1", {
        kind: "decision",
        name: "Matched?",
        condition: "cargo",
      }),
      op("block", "B2", { kind: "event", name: "Matched" }),
      op("block", "B3", { kind: "event", name: "Review" }),
      op("edge", "E1", { from: "b1", to: "B1", kind: "information" }),
      op("edge", "E2", { from: "B1", to: "B2", when: "yes" }),
      op("edge", "E3", { from: "B1", to: "B3", when: "no" }),
    ]);
    const result = simulateProcess(site, route.graph);
    expect(result.issues).toEqual([]);
    expect(
      result.steps.find((step) => step.blockId === route.blocks.get("B3"))
        ?.state,
    ).toBe("done");
    const change = check(cargoValue(units));
    const proposed = previewChanges(site, catalogue, change);
    const saved = acceptChanges(site, proposed);
    expect(saved.workflows![0].graph.blocks[0].cargo).toEqual(units);
    const revised = setup(saved, saved.workflows![0].graph);
    const reset = previewChanges(
      saved,
      revised.catalogue,
      check("none", sharedTargets(revised.catalogue, [])),
    );
    expect(
      acceptChanges(saved, reset).workflows![0].graph.blocks[0].cargo,
    ).toBeUndefined();
    expect(() =>
      check(
        cargoValue(units),
        targets.filter((t) => t.id !== wire[0].materialId),
      ),
    ).toThrow();
    for (const bad of [
      [],
      [wire[0], wire[0]],
      [{ ...wire[0], actual: -1 }],
      [{ ...wire[0], damaged: "yes" }],
      [{ ...wire[0], private: "secret" }],
      [{ ...wire[0], materialId: "create:material:1" }],
    ])
      expect(() => check(JSON.stringify(bad))).toThrow();
    for (const bad of [
      [{ ...wire[0], expected: 999 }],
      [{ ...wire[0], unit: "m" }],
      [{ ...wire[0], container: "Bag" }],
    ]) {
      expect(() =>
        previewChanges(site, catalogue, check(JSON.stringify(bad))),
      ).toThrow();
    }
  });
});

describe("Scoped cycle and trip proposals", () => {
  it.each(["blocked", "partial", "late pickup"])(
    "keeps physical withdrawals identical after manual and assistant edits with %s cargo",
    (scenario) => {
      const sample = addTruckArrivals(
        emptySite(),
        blank,
        undefined,
        undefined,
        "demand",
      );
      if (typeof sample === "string") throw Error(sample);
      const { graph, def } = sample;
      const group = graph.groups.find((g) => g.shared)!;
      const unload = moduleMember(group, "unload")!;
      const manifest = graph.blocks.find((b) => b.id === unload)!.cargo!;
      const start = bindStep(
        graph,
        group,
        def,
        scenario === "late pickup"
          ? { key: "collect", minutes: 80 }
          : {
              key: "unload",
              cargo: manifest.map((u, i) =>
                i === 0 ? { ...u, damaged: true } : u,
              ),
            },
      );
      if (typeof start === "string") throw Error(start);
      const { site, catalogue, reply } = setup(sample.site, start);
      const amount = scenario === "blocked" ? 1500 : 800;
      const index = start.blocks.findIndex((b) => b.cargoAction === "supply");
      const manual = structuredClone(start);
      manual.blocks[index].demandQuantity = amount;
      const changes = reply([
        op("block", "b" + (index + 1), { demandQuantity: String(amount) }),
      ]);
      const updated = parseProject(
        JSON.stringify(
          acceptChanges(site, previewChanges(site, catalogue, changes)),
        ),
      );
      const options =
        scenario === "late pickup"
          ? { forcedOutcomes: { [moduleMember(group, "lab")!]: "rejected" } }
          : {};
      const run = simulateProcess(
        updated,
        updated.workflows![0].graph,
        options,
      );
      expect(run).toEqual(simulateProcess(site, manual, options));
      expect(run.complete).toBe(scenario !== "blocked");
      const stock = cargoStockAt(run);
      expect(
        stock
          .filter((r) => r.state === "issued")
          .reduce((n, r) => n + r.actual, 0),
      ).toBe(scenario === "blocked" ? 1200 : 800);
      expect(
        new Set(stock.map((r) => JSON.stringify([r.sourceId, r.unitId]))).size,
      ).toBe(8);
      if (scenario === "late pickup") expect(run.duration).toBeGreaterThan(193);
    },
  );

  it("edits a material call-off through an offline proposal without moving either delivery", () => {
    const sample = addTruckArrivals(
      emptySite(),
      blank,
      undefined,
      undefined,
      "demand",
    );
    if (typeof sample === "string") throw Error(sample);
    const { graph } = sample;
    const { site, catalogue, target, reply } = setup(sample.site, graph);
    const targets = sharedTargets(catalogue, []);
    const original = graph.blocks.find((b) => b.cargoAction === "supply")!;
    const scoped = JSON.parse(target.current).blocks.find(
      (row: string[]) => row[1] === original.name,
    );
    const ref = scoped[0];
    expect(scoped[4]).toMatchObject({
      cargoAction: "supply",
      material: targetId("material", original.materialId!),
      demandQuantity: 1200,
    });
    expect(scoped[4]).not.toHaveProperty("cargoSource");
    const message = conversationStarters(
      site,
      targets,
      undefined,
      true,
      "Processes",
    ).find((v) => v.title === "Try a smaller order")!.message;
    expect(message).toContain("800 kg");
    const changes = assistantReply(
      previewReply({ history: [], context: "Processes", message, targets }),
      targets,
    ).changes;
    const draft = previewChanges(site, catalogue, changes);
    const after = draft[0].process!.graph;
    expect(after).toEqual({
      ...graph,
      blocks: graph.blocks.map((b) =>
        b.id === original.id ? { ...b, demandQuantity: 800 } : b,
      ),
    });
    const compare = (trial: ProcessGraph) => {
      const run = simulateProcess(site, trial);
      expect(run.issues).toEqual([]);
      const mix = trial.blocks.find((b) => b.name === "Mix batch")!;
      return {
        trips: run.cycles!.filter((c) => c.blockId === original.id).length,
        delivered: cargoStockAt(run)
          .filter((row) => row.state === "issued")
          .reduce((sum, r) => sum + r.actual, 0),
        start: run.steps.find((s) => s.blockId === mix.id)!.start,
      };
    };
    expect(compare(graph)).toEqual({ trips: 3, delivered: 1200, start: 128 });
    expect(compare(after)).toEqual({ trips: 2, delivered: 800, start: 100 });
    const saved = parseProject(JSON.stringify(acceptChanges(site, draft)));
    expect(saved.workflows![0].graph).toEqual(after);
    expect(saved.processComponents).toEqual(site.processComponents);
    const adjust = (quantity: string) =>
      editProposal(site, catalogue, draft, id, {
        [ref + ".demandQuantity"]: quantity,
      })[0];
    expect(compare(adjust("799.5").process!.graph).delivered).toBe(800);
    expect(adjust("0").draft?.error).toBeTruthy();
    const stale = structuredClone(site);
    stale.materials!.find((m) => m.id === original.materialId)!.name =
      "Edited while under review";
    expect(() => acceptChanges(stale, draft)).toThrow(/changed/);
    const changesToReject: Record<string, string>[] = [
      { demandQuantity: "0" },
      { demandQuantity: "-1" },
      { demandQuantity: "Infinity" },
      { demandQuantity: "1e11" },
      { demandQuantity: "800 kg" },
      { demandQuantity: "none" },
      { minutes: "0" },
      { carriersPerTrip: "none" },
      { material: "none" },
      { cargoSource: "b1" },
      { repeatCount: "3" },
      { releasePercent: "100" },
    ];
    for (const patch of changesToReject)
      expect(() => reply([op("block", ref, patch)])).toThrow();
    const malformed = JSON.parse(target.current);
    malformed.blocks.find((row: string[]) => row[0] === ref)[4].demandQuantity =
      true;
    expect(() =>
      reply(
        [op("block", ref, { demandQuantity: "600" })],
        false,
        JSON.stringify(malformed),
      ),
    ).toThrow();
  });

  it("can request supply from a scheduled branch and detach it without leaving a stale demand", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const { site, catalogue } = setup(sample.site, sample.graph);
    const material = sample.graph.blocks.find((b) => b.cargo?.length === 1)!
      .cargo![0].materialId;
    const block = op("block", "B1", {
      kind: "activity",
      name: "Feed",
      minutes: "4",
      cargoAction: "supply",
      material: targetId("material", material),
      carriersPerTrip: "1",
      demandQuantity: "2200.5",
    });
    const call = op("block", "B2", {
      kind: "activity",
      name: "Scheduled",
      minutes: "100",
    });
    const request = op("edge", "E1", { from: "B2", to: "B1", kind: "control" });
    const propose = (operations: GraphOperation[]) =>
      assistantReply(
        {
          reply: "Review this request.",
          questions: [],
          changes: [
            { id, operations, assumption: false, reason: "Try supply" },
          ],
        },
        sharedTargets(catalogue, []),
      ).changes;
    const draft = previewChanges(
      site,
      catalogue,
      propose([block, call, request]),
    );
    const edited = draft[0].process!.graph;
    const feed = edited.blocks.find((b) => b.name === "Feed")!;
    const ref = "b" + (edited.blocks.indexOf(feed) + 1);
    expect(feed).toMatchObject({
      materialId: material,
      demandQuantity: 2200.5,
      carriersPerTrip: 1,
    });
    expect(feed.cargoSource).toBeUndefined();
    const run = simulateProcess(site, edited);
    expect(run.complete).toBe(true);
    expect(
      cargoStockAt(run).filter((row) => row.blockId === feed.id),
    ).toHaveLength(3);
    const next = setup(site, edited);
    const detached = previewChanges(
      next.site,
      next.catalogue,
      next.reply([
        op("block", ref, { cargoAction: "none", carriersPerTrip: "none" }),
      ]),
    )[0].process!.graph;
    const plain = detached.blocks.find((b) => b.id === feed.id)!;
    for (const key of [
      "materialId",
      "cargoAction",
      "carriersPerTrip",
      "demandQuantity",
    ])
      expect(plain).not.toHaveProperty(key);
    expect(() =>
      previewChanges(site, catalogue, propose([block, call])),
    ).toThrow(/Connect/);
    expect(() =>
      propose([
        op("block", "B1", {
          kind: "activity",
          name: "Feed",
          minutes: "3",
          cargoAction: "supply",
          material: "material:unknown",
          demandQuantity: "3",
          carriersPerTrip: "1",
        }),
      ]),
    ).toThrow();
  });

  it("overrides a linked minimum locally and restores the inherited quantity", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const def = structuredClone(sample.def);
    const material = def.graph.blocks.find((b) => b.cargo)!.cargo![0];
    def.graph.blocks.push({
      id: "supply",
      kind: "activity",
      name: "Feed",
      cargoAction: "supply",
      minutes: 3,
      carriersPerTrip: 1,
      demandQuantity: 500,
      materialId: material.materialId,
    });
    def.graph.edges.push({ from: "receipt", to: "supply", kind: "control" });
    def.parameters = [{ key: "supply", field: "demandQuantity" }];
    const { site, catalogue, reply, target } = setup(
      { ...sample.site, processComponents: [def] },
      blank,
    );
    const run = (p1: string) =>
      previewChanges(
        site,
        catalogue,
        reply([op("module", "M1", { module: "m1", p1 })]),
      )[0].process!.graph.blocks.find((b) => b.cargoAction === "supply")!
        .demandQuantity;
    expect(run("800.5")).toBe(800.5);
    expect(run("none")).toBe(500);
    expect(() => run("0")).toThrow();
    expect(() => run("1e13")).toThrow();
    expect(def.graph.blocks.at(-1)!.demandQuantity).toBe(500);
    const broken = JSON.parse(target.current);
    broken.modules[0].parameters[0][3] = null;
    expect(() =>
      reply(
        [op("module", "M1", { module: "m1" })],
        false,
        JSON.stringify(broken),
      ),
    ).toThrow();
  });

  it("tries two carriers per trip on the first arrival and compares the same stock", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const { site, catalogue, reply, target } = setup(sample.site, sample.graph);
    const group = sample.graph.groups.find((g) => g.shared)!;
    const unload = moduleMember(group, "unload")!;
    const putaway = moduleMember(group, "putaway")!;
    const targets = sharedTargets(catalogue, []);
    const message = conversationStarters(
      site,
      targets,
      undefined,
      true,
      "Processes",
    ).find((s) => s.title === "Try larger trips")!.message;
    expect(message).toContain(
      "2 carriers per trip for “Store received carriers” in use 1",
    );
    const proposal = previewChanges(
      site,
      catalogue,
      assistantReply(
        previewReply({ history: [], context: "Processes", message, targets }),
        targets,
      ).changes,
    );
    const after = proposal[0].process!.graph;
    const sizes = (graph: ProcessGraph) =>
      graph.blocks
        .filter((b) => b.cargoAction === "store")
        .map((b) => b.carriersPerTrip);
    expect(sizes(sample.graph)).toEqual([1, 1, 1]);
    expect(sizes(after)).toEqual([2, 1, 1]);
    const before = simulateProcess(site, sample.graph);
    const draft = simulateProcess(site, after);
    const trips = (run: typeof before) =>
      run.cycles!.filter((c) => c.blockId === putaway);
    expect(trips(before).map((c) => c.carrierIds!.length)).toEqual([1, 1, 1]);
    expect(trips(draft).map((c) => c.carrierIds!.length)).toEqual([2, 1]);
    expect(trips(draft).flatMap((c) => c.carrierIds)).toEqual(
      trips(before).flatMap((c) => c.carrierIds),
    );
    const at = trips(draft)[0].end!;
    const stored = (run: typeof before) =>
      new Set(
        cargoStockAt(run, at)
          .filter(
            (u) =>
              u.sourceId === unload &&
              u.state === "stored" &&
              u.quality === "testing" &&
              u.available === 0,
          )
          .map((u) => u.carrierId),
      );
    expect(stored(before).size).toBe(1);
    expect(stored(draft).size).toBe(2);
    const totals = (run: typeof before) =>
      cargoStockAt(run).map((u) => [u.id, u.actual, u.available]);
    expect(totals(draft)).toEqual(totals(before));
    const saved = parseProject(JSON.stringify(acceptChanges(site, proposal)));
    expect(saved.workflows![0].graph).toEqual(
      bindStep(sample.graph, group, sample.def, {
        key: "putaway",
        carriersPerTrip: 2,
      }),
    );
    expect(saved.processComponents).toEqual(site.processComponents);

    const descriptor = JSON.parse(target.current).modules[0];
    const ref = Object.keys(descriptor.uses)[0];
    const [param] = descriptor.parameters.find(
      (p: string[]) => p[2] === "carriersPerTrip",
    );
    const changed = (count: string) =>
      editProposal(site, catalogue, proposal, id, {
        [ref + "." + param]: count,
      })[0].process!.graph;
    expect(sizes(changed("0"))).toEqual([undefined, 1, 1]);
    const committed = setup(saved, saved.workflows![0].graph);
    const inherited = previewChanges(
      saved,
      committed.catalogue,
      committed.reply([op("module", ref, { [param]: "none" })]),
    );
    expect(sizes(inherited[0].process!.graph)).toEqual([1, 1, 1]);
    expect(() => reply([op("module", ref, { [param]: "65" })])).toThrow();
    expect(() => reply([op("module", ref, { [param]: "0.5" })])).toThrow();
    descriptor.parameters.find((p: string[]) => p[2] === "carriersPerTrip")[3] =
      "0";
    expect(() =>
      reply(
        [op("module", ref, { [param]: "2" })],
        false,
        JSON.stringify({
          ...JSON.parse(target.current),
          modules: [descriptor],
        }),
      ),
    ).toThrow();
  });

  it("distinguishes a one-off override from inheriting three cycles", () => {
    const def = arrivalModule();
    def.graph.blocks.find((b) => b.id === "clarify")!.repeatCount = 3;
    def.parameters = [{ key: "clarify", field: "repeatCount" }];
    const { site, catalogue, reply } = setup(
      { ...emptySite(), processComponents: [def] },
      blank,
    );
    const instantiate = (value: string) =>
      previewChanges(
        site,
        catalogue,
        reply([op("module", "M1", { module: "m1", p1: value })]),
      )[0].process!.graph;
    const count = (input: string) => {
      const graph = instantiate(input);
      const step = moduleMember(graph.groups[0], "clarify");
      return graph.blocks.find((b) => b.id === step)?.repeatCount;
    };
    expect(count("none")).toBe(3);
    expect(count("1")).toBeUndefined();
    expect(count("4")).toBe(4);
    expect(() => instantiate("0")).toThrow();
  });

  it("can edit and clear a fixed cycle count without retaining an invalid duration", () => {
    const source = {
      ...blank,
      blocks: [
        { id: "work", name: "Wrap", kind: "activity" as const, minutes: 2 },
      ],
    };
    const { site, catalogue, reply } = setup(emptySite(), source);
    const proposal = previewChanges(
      site,
      catalogue,
      reply([op("block", "b1", { minutes: "3", repeatCount: "3" })]),
    );
    const work = proposal[0].process!.graph;
    expect(simulateProcess(site, work).duration).toBe(9);
    const change = (repeatCount: string) =>
      editProposal(site, catalogue, proposal, id, {
        "b1.repeatCount": repeatCount,
      })[0].process!.graph;
    expect(change("4").blocks[0].repeatCount).toBe(4);
    expect(change("none").blocks[0].repeatCount).toBeUndefined();
    const updated = setup(site, work);
    const invalid: Record<string, string>[] = [
      { repeatCount: "1" },
      { repeatCount: "65" },
      { repeatCount: "3.5" },
      { carriersPerTrip: "2" },
      { minutes: "0" },
      { minutes: "1", repeatCount: "2", carriersPerTrip: "2" },
    ];
    for (const fields of invalid)
      expect(() => updated.reply([op("block", "b1", fields)])).toThrow();
    expect(() =>
      updated.reply([op("block", "b1", { repeatCount: "none", minutes: "0" })]),
    ).not.toThrow();
    const graph = JSON.parse(updated.target.current);
    for (const fields of [
      { repeatCount: true },
      { repeatCount: "2" },
      { repeatCount: 1 },
      { repeatCount: null },
      { minutes: 0 },
      { phases: true },
      { singleRun: true },
    ]) {
      graph.blocks[0][4] = { minutes: 3, repeatCount: 3, ...fields };
      expect(() =>
        updated.reply(
          [op("block", "b1", { minutes: "4" })],
          false,
          JSON.stringify(graph),
        ),
      ).toThrow();
    }
  });
});

describe("Stock proposals during quality control", () => {
  it("can extend a single trial inspection without changing the model or the other trucks", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const { site, catalogue, target } = setup(sample.site, sample.graph);
    const group = sample.graph.groups.filter((g) => g.shared)[1];
    const lab = moduleMember(group, "lab")!;
    const unload = moduleMember(group, "unload")!;
    const targets = sharedTargets(catalogue, [], undefined, {
      modelId: "dispatch",
      blockId: lab,
    });
    const message = conversationStarters(
      site,
      targets,
      undefined,
      true,
      "Processes",
    ).find((s) => s.title === "Try a longer lab check")!.message;
    expect(message).toContain("120 min for use 2");
    expect(target.current).not.toContain(unload);
    const proposal = previewChanges(
      site,
      catalogue,
      assistantReply(
        previewReply({ history: [], context: "Processes", message, targets }),
        targets,
      ).changes,
    );
    const after = proposal[0].process!.graph;
    const checks = (g: ProcessGraph) =>
      g.blocks.filter((b) => b.cargoAction === "inspect").map((b) => b.minutes);
    expect(checks(sample.graph)).toEqual([90, 90, 90]);
    expect(checks(after)).toEqual([90, 120, 90]);
    expect(after.blocks.find((b) => b.id === lab)?.cargoSource).toBe(unload);
    const before = simulateProcess(site, sample.graph);
    const time = before.stock!.find(
      (e) => e.sourceId === unload && e.quality === "released",
    )!.at;
    const draft = simulateProcess(site, after);
    const row = (result: typeof draft) =>
      cargoStockAt(result, time).find((u) => u.sourceId === unload)!;
    expect(row(before).available).toBe(row(before).actual);
    expect(row(draft)).toMatchObject({
      state: "stored",
      quality: "testing",
      actual: row(before).actual,
      available: 0,
    });
    const saved = parseProject(JSON.stringify(acceptChanges(site, proposal)));
    expect(saved.processComponents).toEqual(site.processComponents);
    expect(checks(saved.workflows![0].graph)).toEqual([90, 120, 90]);
    const manual = bindStep(sample.graph, group, sample.def, {
      key: "lab",
      minutes: 120,
    });
    if (typeof manual === "string") throw Error(manual);
    expect(saved.workflows![0].graph).toEqual(manual);
    expect(cargoStockAt(simulateProcess(saved, manual), time)).toEqual(
      cargoStockAt(draft, time),
    );
  });

  it("overrides storage on one use with a process-local destination outside the definition", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const graph = {
      ...sample.graph,
      resources: [
        ...sample.graph.resources!,
        { id: "annex", name: "Annex", capacity: 1 },
      ],
    };
    const { site, catalogue, reply, target } = setup(sample.site, graph);
    const definition = JSON.parse(target.current).modules[0];
    const ref = Object.keys(definition.uses)[1];
    const [param] = definition.parameters.find((p: string[]) => p[2] === "to");
    const proposal = previewChanges(
      site,
      catalogue,
      reply([op("module", ref, { [param]: "a" + graph.resources.length })]),
    );
    const saved = acceptChanges(site, proposal);
    const result = simulateProcess(saved, saved.workflows![0].graph);
    expect(result.complete).toBe(true);
    expect(
      cargoStockAt(result)
        .filter((u) => u.locationId === "annex")
        .map((u) => u.id),
    ).toEqual(["IBC-03"]);
    expect(() => reply([op("module", ref, { [param]: "a999" })])).toThrow();
  });

  it("builds parallel storage and quality steps, edits the release chance and validates source scope", () => {
    const sample = addTruckArrivals(emptySite(), blank);
    if (typeof sample === "string") throw Error(sample);
    const unit = sample.graph.blocks.find((b) => b.cargo?.length === 1)!
      .cargo![0];
    const { site, catalogue, reply } = setup(sample.site, {
      ...blank,
      resources: [{ id: "store", name: "Storage", capacity: 1 }],
      blocks: [
        {
          id: "drop",
          kind: "activity",
          name: "Drop",
          minutes: 1,
          cargo: [unit],
        },
      ],
    });
    const store = op("block", "B1", {
      kind: "activity",
      name: "Store",
      minutes: "5",
      carriersPerTrip: "2",
      cargoAction: "store",
      cargoSource: "b1",
      to: "a1",
    });
    const inspect = op("block", "B2", {
      kind: "activity",
      name: "Inspect",
      minutes: "30",
      cargoAction: "inspect",
      cargoSource: "b1",
      releasePercent: "100",
    });
    const proposal = previewChanges(
      site,
      catalogue,
      reply([
        store,
        inspect,
        op("edge", "E1", { from: "b1", to: "B1" }),
        op("edge", "E2", { from: "b1", to: "B2" }),
      ]),
    );
    const graph = proposal[0].process!.graph;
    expect(graph.blocks[1]).toMatchObject({
      cargoSource: "drop",
      to: "store",
      carriersPerTrip: 2,
    });
    expect(
      editProposal(site, catalogue, proposal, id, {
        "B1.carriersPerTrip": "none",
      })[0].process!.graph.blocks[1].carriersPerTrip,
    ).toBeUndefined();
    expect(
      editProposal(site, catalogue, proposal, id, {
        "B1.carriersPerTrip": "0",
      })[0].draft?.error,
    ).toBeTruthy();
    expect(
      editProposal(site, catalogue, proposal, id, {
        "B2.carriersPerTrip": "1",
      })[0].draft?.error,
    ).toBeTruthy();
    expect(() => reply([op("block", "b1", { repeatCount: "2" })])).toThrow();
    expect(cargoStockAt(simulateProcess(site, graph), 10)[0]).toMatchObject({
      state: "stored",
      quality: "testing",
      available: 0,
    });
    expect(cargoStockAt(simulateProcess(site, graph))[0].available).toBe(
      unit.expected,
    );
    const updated = editProposal(site, catalogue, proposal, id, {
      "B2.releasePercent": "0",
    });
    const saved = acceptChanges(site, updated);
    const committed = saved.workflows![0].graph;
    expect(cargoStockAt(simulateProcess(saved, committed))[0]).toMatchObject({
      state: "stored",
      quality: "blocked",
      available: 0,
    });
    const revision = setup(saved, committed);
    const withdrawal = (cargoAction: string) => {
      const ops = revision.reply([
        op("block", "B1", {
          kind: "activity",
          name: "Withdraw",
          minutes: "3",
          cargoAction,
          cargoSource: "b1",
        }),
        op("edge", "E1", { from: "b3", to: "B1" }),
      ]);
      const change = previewChanges(saved, revision.catalogue, ops);
      return cargoStockAt(simulateProcess(saved, change[0].process!.graph))[0];
    };
    expect(withdrawal("issue")).toMatchObject({
      state: "stored",
      quality: "blocked",
    });
    expect(withdrawal("remove")).toMatchObject({
      state: "removed",
      available: 0,
    });
    const filtered = setup(saved, {
      ...committed,
      blocks: [
        ...committed.blocks,
        {
          kind: "activity",
          id: "withdraw",
          name: "Withdraw",
          minutes: 3,
          cargoAction: "issue",
          cargoSource: "drop",
          materialId: unit.materialId,
        },
      ],
      edges: [
        ...committed.edges,
        { from: committed.blocks[2].id, to: "withdraw" },
      ],
    });
    expect(
      editProcess(filtered.site, filtered.model, [
        op("block", "b4", { cargoAction: "remove" }),
      ]).graph.blocks[3].materialId,
    ).toBe(unit.materialId);
    for (const bad of [
      op("block", "b3", { releasePercent: "-0.1" }),
      op("block", "b3", { releasePercent: "101" }),
      op("block", "b2", { releasePercent: "50" }),
      op("block", "b2", { to: "a2" }),
      op("block", "b2", { cargoSource: "b3" }),
      op("block", "b2", { cargoAction: "release" }),
      op("block", "b1", { cargo: "none" }),
    ])
      expect(() => revision.reply([bad])).toThrow();
  });
});
