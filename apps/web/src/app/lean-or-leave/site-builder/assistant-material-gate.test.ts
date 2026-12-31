import { describe, expect, it } from "vitest";
import { assistantReply } from "@/app/api/lean-or-leave/assistant-contract";
import { editProcess } from "./assistant-graph";
import { assistantTargets } from "./assistant-model";
import { processId, processTargets } from "./assistant-process";
import { acceptChanges, previewChanges } from "./assistant-review";
import { editProposal } from "./assistant-input";
import type { GraphOperation } from "./assistant-types";
import { componentCatalog } from "./component-catalog";
import { emptySite } from "./example";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { parseProject } from "./storage";

const op = (
  op: GraphOperation["op"],
  ref: string,
  fields: Record<string, string>,
): GraphOperation => ({
  op,
  ref,
  fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
});
const id = processId("test");
function fixture() {
  const graph: ProcessGraph = {
    blocks: [
      { kind: "activity", id: "physical", name: "Position tool", minutes: 12 },
      {
        kind: "message",
        id: "signal",
        name: "Permission",
        minutes: 18,
        signal: "OK",
      },
      { kind: "event", id: "next", name: "Begin work" },
    ],
    groups: [],
    edges: [{ from: "physical", to: "next", kind: "material" }],
  };
  const model = { id: "test", name: "Equipment setup", graph };
  const site = { ...emptySite(), workflows: [model] };
  const catalogue = assistantTargets(site, new Set([id]));
  const target = processTargets(site, new Set([id]))[0];
  function reply(
    operations: GraphOperation[],
    assumption = false,
    current = target.current,
  ) {
    return assistantReply(
      {
        reply: "Review the handover.",
        questions: [],
        changes: [
          { id, reason: "Wait for both inputs", assumption, operations },
        ],
      },
      [{ ...target, current }],
    ).changes;
  }
  return { site, model, graph, catalogue, reply, target };
}
describe("Material gates in assistant proposals", () => {
  it("uses the manual event, supports inline corrections and preserves the rule across reloads", () => {
    const { site, graph, catalogue, reply } = fixture();
    const operations = [
      op("insert", "B1", {
        kind: "event",
        name: "Tool ready",
        inputRequired: "yes",
        edge: "e1",
      }),
      op("edge", "E1", { from: "b2", to: "B1", kind: "information" }),
    ];
    const pending = previewChanges(site, catalogue, reply(operations));
    const draft = pending[0].process!;
    const event = draft.graph.blocks.at(-1)!;
    const manual = componentCatalog(site, undefined, graph)
      .flatMap((s) => s.items)
      .find((i) => i.name === "Material gate")!
      .part().blocks[0];
    expect(event).toMatchObject({
      kind: manual.kind,
      inputRequired: manual.inputRequired,
    });
    expect(graph.blocks).toHaveLength(3);
    const loose = editProposal(site, catalogue, pending, id, {
      "B1.inputRequired": "no",
    });
    expect(
      loose[0].process!.graph.blocks.at(-1)!.inputRequired,
    ).toBeUndefined();
    const corrected = editProposal(site, catalogue, loose, id, {
      "B1.inputRequired": "yes",
    });
    const saved = parseProject(JSON.stringify(acceptChanges(site, corrected)));
    const active = saved.workflows![0].graph;
    expect(active.blocks.at(-1)?.inputRequired).toBe(true);
    const current = JSON.parse(processTargets(saved, new Set([id]))[0].current);
    expect(current.blocks.at(-1)[4].inputRequired).toBe(true);
    expect(
      simulateProcess(saved, active).steps.find((s) => s.blockId === "next")
        ?.start,
    ).toBe(18);
    const changed = structuredClone(site);
    changed.workflows[0].graph.edges[0].kind = "information";
    expect(() => acceptChanges(changed, pending)).toThrow(/changed/);
  });
  it.each(["information", "control"])(
    "does not mistake a %s edge for a second delivery in either order",
    (kind) => {
      const { site } = fixture();
      const model = {
        id: "test",
        name: "Check",
        graph: { blocks: [], edges: [], groups: [] },
      };
      const blocks = [
        op("block", "B1", {
          kind: "activity",
          name: "Stage part",
          minutes: "5",
        }),
        op("block", "B2", { kind: "activity", name: "Approve", minutes: "10" }),
        op("block", "B3", {
          kind: "event",
          name: "Transfer",
          inputRequired: "yes",
        }),
      ];
      const material = op("edge", "E1", {
        from: "B1",
        to: "B3",
        kind: "material",
      });
      const signal = op("edge", "E2", { from: "B2", to: "B3", kind });
      for (const edges of [
        [material, signal],
        [signal, material],
      ]) {
        const draft = editProcess(site, model, [...blocks, ...edges]);
        expect(draft.edges.get("E2")?.kind).toBe(kind);
        expect(simulateProcess(site, draft.graph).duration).toBe(10);
      }
      expect(() =>
        editProcess(site, model, [
          ...blocks,
          material,
          op("edge", "E2", { from: "B2", to: "B3", kind: "material" }),
        ]),
      ).toThrow();
    },
  );
  it("can edit an existing event and rejects invalid settings before a draft is shown", () => {
    const { site, model, target, reply } = fixture();
    const change = op("block", "b3", { inputRequired: "yes" });
    expect(
      editProcess(site, model, [change]).graph.blocks[2].inputRequired,
    ).toBe(true);
    expect(() => reply([change])).not.toThrow();
    for (const opn of [
      op("block", "b2", { inputRequired: "yes" }),
      op("block", "b3", { inputRequired: "true" }),
      op("block", "B1", {
        name: "Start",
        kind: "event",
        role: "order",
        inputRequired: "no",
      }),
      op("block", "B1", { name: "Merge", kind: "join", inputRequired: "yes" }),
    ]) {
      expect(() => reply([opn])).toThrow();
      expect(() => editProcess(site, model, [opn])).toThrow();
    }
    for (const details of [
      { role: "order" },
      { locked: true },
      { inputRequired: "yes" },
    ]) {
      const context = JSON.parse(target.current);
      Object.assign(context.blocks[2][4], details);
      expect(() => reply([change], false, JSON.stringify(context))).toThrow();
    }
    expect(() =>
      reply([op("block", "b3", { inputRequired: "no" })], true),
    ).toThrow();
  });
  it("cannot turn a signal or a control path into a physical delivery", () => {
    const { site, model } = fixture();
    for (const kind of ["control", "information"] as const) {
      model.graph.edges[0].kind = kind;
      const insert = op("insert", "B1", {
        edge: "e1",
        kind: "event",
        name: "Gate",
        inputRequired: "yes",
      });
      expect(() => editProcess(site, model, [insert])).toThrow(
        /material connection/,
      );
      expect(() =>
        editProcess(site, model, [op("block", "b3", { inputRequired: "yes" })]),
      ).toThrow(/material input/);
    }
  });
});
