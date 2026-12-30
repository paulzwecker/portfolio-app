import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { assistantTargets, applyAssistant } from "./assistant-model";
import { processId, processTargets } from "./assistant-process";
import { previewReply, examples } from "./assistant-local";
import { editProposal } from "./assistant-input";
import {
  acceptChanges,
  reviseProposals,
  reviewProposals,
  sharedTargets,
  type Proposal,
} from "./assistant-review";
import { projectionId } from "./process-board";
import { simulateProcess } from "./process-v7";
import { reachedHold } from "./process-ports";
import { weekRoutes } from "./week-routes";
import { workflowProduct } from "./werk-process";
import { parseProject } from "./storage";
import type { ProcessChange } from "./assistant-types";

function setup(index = 4) {
  const { site } = baselineV7Study();
  const model = site.workflows![0];
  const id = processId(model.id);
  const catalogue = assistantTargets(site, new Set([id]));
  function propose(message: string, previous: Proposal[] = []) {
    const { changes } = previewReply({
      message,
      history: [],
      context: "Processes",
      targets: sharedTargets(catalogue, previous),
      focus: previous.length ? id : undefined,
    });
    return reviseProposals(site, catalogue, previous, changes);
  }
  const draft = propose(examples[index].message);
  const productId = workflowProduct(model, weekRoutes(site).routes);
  return { site, id, model, catalogue, propose, draft, productId };
}
describe("Review a process with the assistant", () => {
  it("a rejected lot cannot reach M2 through the parallel mixer preparation", () => {
    const { site, model, draft, productId } = setup();
    const proposed = draft[0].process!;
    const lab = proposed.blocks.get("B3")!;
    const options = { productId, seed: 1 };
    const run = (outcome: string) =>
      simulateProcess(site, proposed.graph, {
        ...options,
        forcedOutcomes: { [lab]: outcome },
      });
    const pass = run("passed");
    const fail = run("failed");
    const original = simulateProcess(site, model.graph, options);
    const start = (result: typeof pass) =>
      result.steps.find((s) => s.blockId === "mix")?.start;
    expect(start(original)).toBe(565);
    expect(start(pass)).toBe(710);
    expect(pass.duration - original.duration).toBe(145);
    expect(fail.duration).toBe(130);
    expect(reachedHold(proposed.graph, fail)?.name).toBe("Quarantine lot");
    expect(fail.steps.find((s) => s.blockId === "mix")?.state).toBe("skipped");
    expect(
      fail.steps.find((s) => s.blockId === proposed.blocks.get("B9"))?.state,
    ).toBe("skipped");
    expect(pass.steps.find((s) => s.blockId === "mix")?.state).toBe("done");
    expect(pass.complete).toBe(true);
    expect(pass.duration).toBeGreaterThan(original.duration);
    const accepted = acceptChanges(site, draft);
    expect(accepted.workflows![0].graph).toEqual(proposed.graph);
    expect(accepted.workflows![1]).toBe(site.workflows![1]);
    expect(model.graph.blocks).toHaveLength(66);
    expect(accepted.inventory).toBe(site.inventory);
    expect(
      parseProject(JSON.stringify(accepted)).workflows![0].graph.blocks,
    ).toHaveLength(77);
  });
  it("keeps typed corrections during discussion and prevents accepting invalid input", () => {
    const { site, id, draft, catalogue, propose } = setup();
    const edit = (previous: Proposal[], value: string) =>
      editProposal(site, catalogue, previous, id, { "B2.minutes": value });
    const incomplete = edit(draft, "");
    expect(() => acceptChanges(site, incomplete)).toThrow(/Correct/);
    expect(reviewProposals(catalogue, incomplete)[0].inputError).toBeTruthy();
    const valid = edit(incomplete, "9");
    const revised = propose("15 min", valid);
    const saved = acceptChanges(site, revised);
    const blocks = saved.workflows![0].graph.blocks;
    expect(blocks.find((b) => b.name === "Goods receipt")?.minutes).toBe(15);
    expect(
      blocks.find(
        (b) => b.name === "Take sample" && b.groupId === "assistant-G1",
      )?.minutes,
    ).toBe(9);
    expect(editProposal(site, catalogue, valid, id)[0].process?.graph).toEqual(
      draft[0].process?.graph,
    );
  });
  it("uses the same graph as the simulator and honours changes to a referenced machine or canvas", () => {
    const { site, id, model, draft, productId } = setup(5);
    const before = simulateProcess(site, model.graph, { productId, seed: 1 });
    const after = acceptChanges(site, draft);
    const trial = simulateProcess(after, after.workflows![0].graph, {
      productId,
      seed: 1,
    });
    expect(trial.duration).toBe(before.duration + 5);
    const changed = structuredClone(site);
    changed.workflows![0].graph.blocks.reverse();
    expect(() => acceptChanges(changed, draft)).toThrow(/changed/);
    const rename = structuredClone(site);
    rename.assets.find((a) => a.id === "M2")!.name = "Mixer Two";
    expect(() => acceptChanges(rename, draft)).toThrow(/changed/);
    const select = { modelId: model.id, blockId: "mix" };
    const targets = sharedTargets(
      assistantTargets(site),
      [],
      undefined,
      select,
    );
    expect(
      targets.filter((t) => t.kind === "process").map((t) => t.id),
    ).toEqual([id]);
    expect(JSON.parse(targets.find((t) => t.id === id)!.current).focus).toBe(
      "b12",
    );
  });
  it("keeps sources and local IDs private and creates a projection only on acceptance", () => {
    const { site } = baselineV7Study();
    const first = site.workflows![0].graph.blocks[0];
    first.mapSource = "Confidential VSM";
    const all = assistantTargets(site);
    const targets = sharedTargets(all, []);
    expect(JSON.stringify(targets)).not.toContain(first.mapSource);
    const product = site.products[0];
    const id = processId(projectionId(site, product.id));
    expect(processTargets(site, new Set([id]))).toHaveLength(1);
    const change: ProcessChange = {
      id,
      operations: [
        {
          op: "block",
          ref: "b1",
          fields: [{ key: "name", value: "New entry" }],
        },
      ],
      reason: "Schedule",
      assumption: false,
    };
    const pending = reviseProposals(site, all, [], [change]);
    const accepted = acceptChanges(site, pending);
    expect(accepted.workflows).toHaveLength(site.workflows!.length + 1);
    expect(accepted.workflows!.at(-1)?.graph.blocks[0].name).toBe("New entry");
    expect(() =>
      applyAssistant(site, [{ ...change, id: "process:unknown" }]),
    ).toThrow();
  });
});
