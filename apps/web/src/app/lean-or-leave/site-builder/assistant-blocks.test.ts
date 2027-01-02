import { describe, expect, it } from "vitest";
import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import { editProposal } from "./assistant-input";
import { assistantTargets } from "./assistant-model";
import { processId } from "./assistant-process";
import {
  acceptChanges,
  previewChanges,
  reviewProposals,
} from "./assistant-review";
import type { GraphOperation } from "./assistant-types";
import { basicBlock, componentCatalog } from "./component-catalog";
import { materialBlock, materialFlow } from "./material-flow";
import type { Site } from "./model";
import { addFragment } from "./process-library";
import { coverageExample } from "./process-data-palette";
import { linkBlocks } from "./process-ports";
import {
  simulateProcess,
  validateProcess,
  type ProcessBlock,
  type ProcessGraph,
  type ProcessKind,
} from "./process-v7";
import { parseProject } from "./storage";
import { kinds } from "./v7-editor-canvas";
import { weekExample } from "./week-routes";

const empty: ProcessGraph = { blocks: [], edges: [], groups: [] };
const plant = weekExample();
const product = plant.products[0];
const entries = [
  ...(Object.keys(kinds) as ProcessKind[]).map(
    (kind) => basicBlock(kind, kinds[kind][0]).blocks[0],
  ),
  ...componentCatalog(plant, product, empty)
    .filter(
      (s) =>
        ![
          "Starter processes",
          "Equipment & locations",
          "Reusable groups",
          "Product flows",
          "Existing blocks",
        ].includes(s.name),
    )
    .flatMap((s) => s.items.map((item) => item.part().blocks[0])),
];
const id = processId("trial");
function op(
  op: GraphOperation["op"],
  ref: string,
  fields: Record<string, string>,
): GraphOperation {
  return {
    op,
    ref,
    fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
  };
}
function experiment(graph: ProcessGraph) {
  const site: Site = {
    ...plant,
    workflows: [
      { id: "trial", name: "Material release", productId: product.id, graph },
    ],
  };
  const catalogue = assistantTargets(site, new Set([id]));
  const draft = (operations: GraphOperation[]) => {
    const reply = assistantReply(
      {
        reply: "Review this proposal.",
        questions: [],
        changes: [
          { id, operations, assumption: false, reason: "Test a plant step." },
        ],
      },
      catalogue,
    );
    return previewChanges(site, catalogue, reply.changes);
  };
  return { site, catalogue, draft };
}

// These two decisions only execute inside a complete purchase path. Remove
// just one step, then reconnect its incoming path and both result ports.
function purchasing(block: ProcessBlock) {
  const graph = materialFlow(plant, product);
  graph.resources = [];
  const edges = graph.edges.filter(
    (e) => e.from === block.id || e.to === block.id,
  );
  graph.blocks = graph.blocks.filter((b) => b.id !== block.id);
  graph.edges = graph.edges.filter((e) => !edges.includes(e));
  const ref = (key: string) =>
    key === block.id
      ? "B1"
      : "b" + (graph.blocks.findIndex((b) => b.id === key) + 1);
  const operations = [
    op("block", "B1", {
      kind: block.kind,
      role: block.flowRole!,
      name: block.name,
      group: "g1",
    }),
    ...edges.map((e, i) =>
      op("edge", "E" + (i + 1), {
        from: ref(e.from),
        to: ref(e.to),
        kind: e.kind!,
        ...(e.when && { when: e.when }),
      }),
    ),
  ];
  const manual = (key: string) => {
    const current = addFragment(
      graph,
      { ...empty, blocks: [block] },
      "flow",
    )!.graph;
    current.blocks.at(-1)!.id = key;
    const lookup = (id: string) => (id === block.id ? key : id);
    current.edges.push(
      ...edges.map((e) => ({ ...e, from: lookup(e.from), to: lookup(e.to) })),
    );
    return current;
  };
  return { ...experiment(graph), operations, manual };
}

function setup(item: ProcessBlock) {
  const block = structuredClone(item);
  if (block.flowRole === "available" || block.flowRole === "open")
    return purchasing(block);
  const fields: Record<string, string> = { name: block.name, kind: block.kind };
  const source: ProcessBlock =
    block.condition === "inventory"
      ? materialBlock("inventory", plant, product)
      : block.predicate
        ? { id: "elapsed", name: "Clock", kind: "activity", read: "elapsed" }
        : { id: "in", name: "Input", kind: "activity", minutes: 2 };
  const graph: ProcessGraph = {
    blocks: [source, { id: "done", kind: "event", name: "Accepted" }],
    edges: [],
    groups: [],
    resources: [
      { id: "dock", name: "Receipt", capacity: 1 },
      { id: "rack", name: "Storage", capacity: 1 },
    ],
  };
  if (block.flowRole) fields.role = block.flowRole;
  if (block.flowRole === "inventory") {
    fields.to = "location:" + block.to;
    fields.material = "material:" + block.materialId;
  }
  if (block.kind === "transport") {
    Object.assign(block, { from: "dock", to: "rack" });
    Object.assign(fields, { from: "a1", to: "a2" });
    if (block.minutes)
      Object.assign(fields, {
        minutes: String(block.minutes),
        people: String(block.people),
        owner: block.owner,
      });
  }
  if (block.kind === "event" && block.inputRequired)
    fields.inputRequired = "yes";
  if (block.kind === "activity" && block.inputRequired)
    fields.role = block.outcomes ? "laboratory" : "sample";
  // Laboratory result IDs are generated locally on the canvas, and are stable
  // within a proposal. These two scenarios use the same labels and probabilities.
  block.outcomes?.forEach((o) => {
    o.id = o.name.toLowerCase();
  });
  if (block.read) {
    fields.read = block.read;
    if (block.materialId) fields.material = "material:" + block.materialId;
  }
  const branch = block.kind === "decision";
  if (branch) {
    graph.blocks.push({ id: "hold", kind: "event", name: "Review" });
    if (block.predicate) {
      block.predicate.value = 1;
      Object.assign(fields, { operator: block.predicate.operator, limit: "1" });
    } else if (!block.condition) {
      fields.condition = block.condition = "warm";
    }
  }
  const { site, catalogue, draft } = experiment(graph);
  const operations = [
    op("block", "B1", fields),
    op("edge", "E1", { from: "b1", to: "B1" }),
    op("edge", "E2", { from: "B1", to: "b2", ...(branch && { when: "yes" }) }),
  ];
  if (branch)
    operations.push(op("edge", "E3", { from: "B1", to: "b3", when: "no" }));
  const manual = (key: string) => {
    let current = addFragment(graph, { ...empty, blocks: [block] })!.graph;
    const added = current.blocks.at(-1)!;
    // Align the generated canvas ID so the two event logs are directly comparable.
    added.id = key;
    const wire = (from: ProcessBlock, to: string, when?: string) => {
      const next = linkBlocks(current, from, to, when);
      if (typeof next === "string") throw new Error(next);
      current = next;
    };
    wire(source, key);
    wire(added, "done", branch ? "yes" : undefined);
    if (branch) wire(added, "hold", "no");
    return current;
  };
  return { site, catalogue, draft, manual, operations };
}

const options = {
  seed: 5,
  productId: product.id,
  warm: true,
  facts: {
    inventory: 800,
    demand: 405,
    reserved: 100,
    lotQuantity: 600,
    deliveryNumber: 1,
    supplierQualified: 1,
    orderRelease: 10,
    orderDue: 600,
    inspectionDue: 1,
    unit: "kg",
  },
};

describe("Editor and assistant use the same process blocks", () => {
  it("tracks the entire fixed single-block palette", () => {
    expect(entries).toHaveLength(42);
    expect(new Set(entries.map((b) => b.name)).size).toBe(entries.length);
  });
  it.each(entries)(
    "$name · create, correct, accept, reopen and run",
    (item) => {
      const { site, catalogue, draft, manual, operations } = setup(item);
      const before = JSON.stringify(site);
      const proposal = draft(operations);
      const preview = proposal[0].process!;
      const key = preview.blocks.get("B1")!;
      const expected = manual(key);
      expect(validateProcess(site, expected)).toEqual([]);
      expect(preview.graph).toEqual(expected);
      const orphan = structuredClone(expected);
      orphan.blocks.find((b) => b.id === key)!.groupId = "g99";
      expect(validateProcess(site, orphan).length).toBeGreaterThan(0);
      const invalid = editProposal(site, catalogue, proposal, id, {
        "B1.group": "g99",
      });
      expect(() => acceptChanges(site, invalid)).toThrow(/Correct/);
      const reset = editProposal(site, catalogue, invalid, id);
      expect(reset[0].process!.graph).toEqual(expected);
      const accepted = acceptChanges(site, reset);
      const saved = parseProject(JSON.stringify(accepted));
      const active = saved.workflows![0].graph;
      const hand = simulateProcess(site, expected, options);
      const result = simulateProcess(saved, active, options);
      expect(result.issues).toEqual([]);
      expect(result.steps.find((s) => s.blockId === key)?.state).toBe("done");
      expect(result).toEqual(hand);
      // Undo restores this exact retained object in the editor's history.
      expect(JSON.stringify(site)).toBe(before);
      expect(accepted.workflows![0].graph).not.toBe(site.workflows![0].graph);
    },
  );
  it("revises existing reads and compares real values without changing stock", () => {
    const graph = coverageExample("base");
    const { site, catalogue, draft } = experiment(graph);
    const pending = draft([
      op("block", "b1", { read: "reserved" }),
      op("block", "b3", { operator: "gt" }),
    ]);
    const simulate = (q: number) =>
      simulateProcess(site, pending[0].process!.graph, {
        ...options,
        facts: { ...options.facts, reserved: q },
      }).steps.find((s) => s.blockId === "compare")?.outcome;
    expect(simulate(405)).toBe("no");
    expect(simulate(406)).toBe("yes");
    const corrected = editProposal(site, catalogue, pending, id, {
      "b3.operator": "gte",
    });
    const edited = acceptChanges(site, corrected).workflows![0].graph;
    expect(edited.blocks[0]).toMatchObject({
      name: "Read reserved quantity",
      read: "reserved",
      materialId: "base",
    });
    expect(edited.blocks[2].predicate).toEqual({ operator: "gte" });
    expect(graph.blocks[0].read).toBe("inventory");
    for (const bad of [
      op("block", "b1", { read: "crew" }),
      op("block", "b1", { minutes: "2" }),
      op("block", "b3", { limit: "1" }),
      op("block", "b3", { operator: "=" }),
      op("block", "b3", { limit: "Infinity" }),
      op("block", "b4", { read: "crew" }),
    ])
      expect(() => draft([bad])).toThrow();
  });

  it("rejects foreign local handles and keeps existing routes editable", () => {
    const { site, draft } = experiment({
      ...empty,
      blocks: [
        {
          id: "notice",
          kind: "message",
          name: "Notify",
          from: "dock",
          to: "rack",
        },
      ],
      resources: [
        { id: "dock", name: "Ramp", capacity: 1 },
        { id: "rack", name: "Store", capacity: 1 },
      ],
    });
    expect(() => draft([op("block", "b1", { from: "a3" })])).toThrow();
    const update = draft([op("block", "b1", { from: "a2", to: "a1" })]);
    expect(
      acceptChanges(site, update).workflows![0].graph.blocks[0],
    ).toMatchObject({ from: "rack", to: "dock" });
  });

  it("invalidates even a timing-only suggestion if its destination was renamed", () => {
    const graph: ProcessGraph = {
      ...empty,
      blocks: [
        { id: "msg", kind: "message", name: "Notify", to: "M2", minutes: 1 },
      ],
    };
    const { site, draft } = experiment(graph);
    const pending = draft([op("block", "b1", { minutes: "2" })]);
    const renamed = structuredClone(site);
    renamed.assets.find((a) => a.id === "M2")!.name = "Mixer Two";
    expect(
      reviewProposals(assistantTargets(renamed), pending)[0].conflict,
    ).toBeTruthy();
    expect(() => acceptChanges(renamed, pending)).toThrow(/changed/);
  });
});
