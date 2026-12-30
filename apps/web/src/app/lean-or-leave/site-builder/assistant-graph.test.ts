import { describe, expect, it } from "vitest";
import { editProcess, graphLocks } from "./assistant-graph";
import { targetId, type GraphOperation } from "./assistant-types";
import { baselineV7Study } from "./baseline-v7";
import { materialFlow } from "./material-flow";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { definitionOf, linkSource } from "./shared-process";
import { inspectProcess } from "./week-process";
import { simulateWeek } from "./week-engine";
import type { Workflow } from "./werk-process";

const change = (
  op: GraphOperation["op"],
  ref: string,
  fields: Record<string, string>,
): GraphOperation => ({
  op,
  ref,
  fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
});
const edge = (ref: string, from: string, to: string, when?: string) =>
  change("edge", ref, { from, to, ...(when && { when }) });
const block = (ref: string, name: string, opts: Record<string, string> = {}) =>
  change("block", ref, { kind: "activity", name, ...opts });
function model(graph: ProcessGraph): Workflow {
  return { id: "test", name: "Intake", graph };
}
function linear(): Workflow {
  return model({
    groups: [],
    blocks: [
      {
        id: "receive",
        kind: "activity",
        name: "Goods receipt",
        minutes: 5,
        owner: "Warehouse",
        people: 1,
      },
      { id: "store", kind: "activity", name: "Stock", minutes: 10 },
    ],
    edges: [
      {
        from: "receive",
        to: "store",
        kind: "material",
        minutes: 3,
        people: 1,
        owner: "Warehouse",
        name: "Handover",
      },
    ],
  });
}
const site = baselineV7Study().site;
describe("Assistant operations in the process editor", () => {
  it("creates reproducible receipt, lab and quarantine paths with forward references and executable results", () => {
    const base = model({ blocks: [], edges: [], groups: [] });
    const operations = [
      edge("E3", "B3", "B4", "passed"),
      edge("E4", "B3", "B5", "failed"),
      edge("E5", "B3", "B2", "inconclusive"),
      edge("E1", "B1", "B2"),
      edge("E2", "B2", "B3"),
      block("B1", "Goods receipt", {
        group: "G2",
        role: "receipt",
        minutes: "8",
      }),
      block("B2", "Laboratory", {
        group: "G2",
        role: "laboratory",
        minutes: "67",
      }),
      block("B3", "Result", { group: "G2", kind: "decision" }),
      block("B4", "Approved", {
        group: "G1",
        kind: "message",
        role: "release",
      }),
      block("B5", "On hold", {
        group: "G1",
        kind: "message",
        role: "quarantine",
      }),
      change("group", "G2", { name: "Inspection", parent: "G1" }),
      change("group", "G1", { name: "Intake" }),
    ];
    const result = editProcess(site, base, operations);
    expect(result).toEqual(editProcess(site, base, operations));
    expect(result.graph.groups[0].parentId).toBe(result.groups.get("G1"));
    expect(result.edges.get("E5")).toMatchObject({
      retryLimit: 1,
      kind: "control",
    });
    expect(result.edges.get("E1")).toBe(result.graph.edges[3]);
    expect(result.edges.get("E1")!.kind).toBe("material");
    expect(result.edges.get("E2")!.kind).toBe("information");
    const run = (outcome: string) =>
      simulateProcess(site, result.graph, {
        forcedOutcomes: { [result.blocks.get("B2")!]: outcome },
      });
    const passed = run("passed");
    expect(passed.issues).toEqual([]);
    expect(passed.ownerMinutes).toMatchObject({ Warehouse: 8, Lab: 67 });
    expect(
      passed.steps.find((s) => s.blockId === result.blocks.get("B4"))?.state,
    ).toBe("done");
    const failed = run("failed");
    expect(
      failed.steps.find((s) => s.blockId === result.blocks.get("B4"))?.state,
    ).toBe("skipped");
    expect(
      failed.steps.find((s) => s.blockId === result.blocks.get("B5"))?.state,
    ).toBe("done");
    expect(base.graph.blocks).toHaveLength(0);
  });
  it("uses the same signal-derived decision as a hand-wired canvas, even when result paths are listed first", () => {
    const result = editProcess(
      site,
      model({ blocks: [], edges: [], groups: [] }),
      [
        block("B1", "Notify", { kind: "message", signal: "Checked" }),
        block("B2", "Is it checked?", { kind: "decision" }),
        block("B3", "Ready"),
        block("B4", "Hold"),
        edge("E1", "B2", "B3", "yes"),
        edge("E2", "B2", "B4", "no"),
        edge("E3", "B1", "B2"),
      ],
    );
    expect(result.graph.blocks[1]).toMatchObject({
      condition: "signal",
      value: "Checked",
    });
    const run = simulateProcess(site, result.graph);
    expect(
      run.steps.find((s) => s.blockId === result.blocks.get("B3"))?.state,
    ).toBe("done");
    expect(
      run.steps.find((s) => s.blockId === result.blocks.get("B4"))?.state,
    ).toBe("skipped");
  });
  it("inserts a sample between steps, keeping material and charging the handover once", () => {
    const base = linear();
    const copy = structuredClone(base);
    const patch = editProcess(site, base, [
      change("insert", "B1", {
        kind: "activity",
        role: "sample",
        name: "Sample",
        edge: "e1",
        minutes: "9",
      }),
    ]);
    expect(patch.edges.get("e1")).toMatchObject({
      from: "receive",
      to: patch.blocks.get("B1"),
      minutes: 3,
      owner: "Warehouse",
      kind: "material",
    });
    expect(patch.graph.edges.at(-1)).toMatchObject({
      from: patch.blocks.get("B1"),
      to: "store",
      kind: "material",
    });
    const run = simulateProcess(site, patch.graph);
    expect(run.duration).toBe(27);
    expect(run.ownerMinutes).toMatchObject({ Warehouse: 8, Lab: 9 });
    expect(base).toEqual(copy);
  });
  it("can edit and rewire an existing connection, then expand the next proposal without reusing IDs", () => {
    const first = editProcess(site, linear(), [
      change("edge", "e1", { to: "B1", owner: "Lab", minutes: "7" }),
      edge("E1", "B1", "b2"),
      block("B1", "Inspect", { minutes: "4" }),
      change("block", "b1", { name: "Receive", group: "G1" }),
      change("group", "G1", { name: "New group" }),
    ]);
    expect(first.edges.get("e1")).toMatchObject({
      owner: "Lab",
      minutes: 7,
      to: first.blocks.get("B1"),
    });
    const second = editProcess(site, model(first.graph), [
      change("insert", "B1", { name: "Compare", kind: "activity", edge: "e1" }),
      change("group", "g1", { name: "Received lot" }),
    ]);
    expect(second.blocks.get("B1")).not.toBe(first.blocks.get("B1"));
    expect(second.graph.blocks[0].name).toBe("Receive");
    expect(second.graph.groups[0].name).toBe("Received lot");
    expect(first.graph.groups[0].name).toBe("New group");
  });
  it("resolves resources by encoded ID and rejects implicit qualifications in other departments", () => {
    const mixer = site.assets.find((a) => a.id === "M2")!;
    const local = {
      ...site,
      assets: [...site.assets, { ...mixer, id: "obj:a,%" }],
    };
    const ops = [
      change("block", "b1", {
        owner: "Production",
        skill: "equipment:M2",
        asset: targetId("equipment", "obj:a,%"),
      }),
    ];
    expect(editProcess(local, linear(), ops).graph.blocks[0]).toMatchObject({
      owner: "Production",
      skillId: "M2",
      assetId: "obj:a,%",
    });
    expect(() =>
      editProcess(site, linear(), [
        change("block", "b1", { skill: "equipment:M2" }),
      ]),
    ).toThrow(/Production/);
    expect(() =>
      editProcess(site, linear(), [
        change("block", "b1", { asset: "equipment:missing" }),
      ]),
    ).toThrow();
    expect(() =>
      editProcess(site, linear(), [
        change("block", "b1", { asset: "create:equipment:1" }),
      ]),
    ).toThrow();
  });
  it("protects the confirmed routing, state durations, timing matrices and source evidence", () => {
    const route = site.workflows![0];
    const ref = (id: string) =>
      "b" + (1 + route.graph.blocks.findIndex((b) => b.id === id));
    expect(() =>
      editProcess(site, route, [change("block", ref("mix"), { minutes: "1" })]),
    ).toThrow(/phases/);
    expect(() =>
      editProcess(site, route, [
        change("block", ref("mix"), { asset: "equipment:M1" }),
      ]),
    ).toThrow(/phases/);
    expect(() =>
      editProcess(site, route, [
        change("block", ref("clean"), { people: "2" }),
      ]),
    ).toThrow(/staffing matrix/);
    const base = linear();
    base.graph.blocks[0].durationDistribution = {
      kind: "empirical",
      params: [7],
      origin: "measured",
      note: "Receipt log",
    };
    expect(() =>
      editProcess(site, base, [change("block", "b1", { minutes: "0" })]),
    ).toThrow(/distribution/);
    expect(
      editProcess(site, base, [change("block", "b1", { minutes: "8" })]).graph
        .blocks[0].durationDistribution,
    ).toEqual(base.graph.blocks[0].durationDistribution);
  });
  it("locks shared internals and allows ordinary work at a boundary", () => {
    const source = linear().graph;
    source.groups.push({ id: "shared", name: "Reusable" });
    for (const b of source.blocks) b.groupId = "shared";
    const def = definitionOf(source, source.groups[0]);
    if (typeof def === "string") throw Error(def);
    const shared = linkSource(source, source.groups[0], def);
    const local = { ...site, processComponents: [def] };
    expect([...graphLocks(shared).values()]).toEqual([true, true, true, true]);
    for (const operation of [
      change("block", "b1", { minutes: "7" }),
      change("edge", "e1", { minutes: "7" }),
      change("group", "g1", { name: "Changed" }),
      change("insert", "B1", { kind: "wait", name: "Delay", edge: "e1" }),
    ])
      expect(() => editProcess(local, model(shared), [operation])).toThrow();
    expect(
      editProcess(local, model(shared), [
        block("B1", "Deliver"),
        edge("E1", "b2", "B1"),
      ]).graph.blocks,
    ).toHaveLength(3);
  });
  it("retains a live receiving policy and rejects detaching its release", () => {
    const local = structuredClone(site);
    const graph = materialFlow(local, local.products[0]);
    const stock = graph.blocks.find((b) => b.flowRole === "inventory")!;
    stock.materialId = "base";
    stock.to = "stock";
    const lab = graph.blocks.find((b) => b.outcomes)!;
    lab.minutes = 30;
    lab.maxMinutes = 30;
    lab.outcomes!.forEach((o, i) => (o.probability = i ? 0 : 100));
    const base = model(graph);
    local.workflows!.push(base);
    const binding = {
      stage: "receiving" as const,
      modelId: base.id,
      groupId: "receiving",
      releaseId: "",
    };
    const exit = inspectProcess(local, binding).exits.find((e) => !e.hold)!;
    local.inventory = [
      {
        ...binding,
        releaseId: exit.id,
        locationId: "stock",
        materialId: "base",
        inventoryId: stock.id,
      },
    ];
    const ref = (id: string) =>
      "b" + (1 + graph.blocks.findIndex((b) => b.id === id));
    const edited = editProcess(local, base, [
      change("block", ref("receipt"), { minutes: "12" }),
    ]);
    expect(edited.graph.blocks.find((b) => b.id === "receipt")?.minutes).toBe(
      12,
    );
    const { plan, options } = baselineV7Study(local);
    plan.orders = plan.orders.slice(0, 2);
    function receivingMinutes() {
      const run = simulateWeek(local, plan, options);
      expect(run.issues).toEqual([]);
      const [row] = run.inventory!;
      return row.readyAt! - row.arrival;
    }
    expect(receivingMinutes()).toBe(50);
    expect(() =>
      editProcess(local, base, [
        change("block", ref("putaway"), { group: "none" }),
      ]),
    ).toThrow();
    base.graph = edited.graph;
    expect(receivingMinutes()).toBe(57);
  });
  it("never detaches steps, creates invalid material signals or accepts malformed private fields", () => {
    const source = linear();
    const original = structuredClone(source);
    for (const operations of [
      [block("B1", "Detached")],
      [edge("E1", "b2", "b1")],
      [edge("E1", "b1", "b2")],
      [block("B1", "A"), block("B2", "B"), edge("E1", "B1", "B2")],
      [change("group", "G1", { name: "Empty" })],
      [
        block("B1", "Notify", { kind: "message" }),
        change("edge", "E1", { from: "B1", to: "b1", kind: "material" }),
      ],
      [change("block", "b1", { minutes: "3.5" })],
      [change("block", "b1", { mapSource: "Should not pass" })],
      [change("block", "b1", { kind: "wait" })],
      [
        change("insert", "B1", {
          edge: "e1",
          kind: "activity",
          role: "ready",
          name: "Bad role",
        }),
      ],
      [
        edge("E1", "b1", "B1"),
        block("B1", "Test", { kind: "decision", condition: "suspect" }),
      ],
      [
        change("group", "G1", { name: "A", parent: "G2" }),
        change("group", "G2", { name: "B", parent: "G1" }),
      ],
    ])
      expect(() => editProcess(site, source, operations)).toThrow();
    expect(source).toEqual(original);
  });
});
