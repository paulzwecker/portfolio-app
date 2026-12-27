import { it, expect } from "vitest";
import {
  laboratory,
  linkBlocks,
  outputs,
  canConnect,
  resolveMaterial,
} from "./process-ports";
import {
  validateProcess,
  simulateProcess,
  type ProcessBlock,
  type ProcessGraph,
} from "./process-v7";
import { basicBlock, componentCatalog } from "./component-catalog";
import { addFragment } from "./process-library";
import { werkSite } from "./werk-v7";
import { groupTrial } from "./group-trial";
const site = werkSite();
function graph(...blocks: ProcessBlock[]): ProcessGraph {
  return { groups: [], blocks, edges: [] };
}
function connect(model: ProcessGraph, from: string, to: string, port?: string) {
  const next = linkBlocks(
    model,
    model.blocks.find((b) => b.id === from)!,
    to,
    port,
  );
  if (typeof next === "string") throw new Error(next);
  return next;
}
it("keeps branches intact when a user renames a result, and bounds a new request loop", () => {
  const lab = laboratory();
  const [pass, fail, retest] = lab.outcomes!;
  const gate = basicBlock("decision", "Decide").blocks[0];
  const create = (id: string): ProcessBlock => ({
    id,
    name: id,
    kind: "activity",
  });
  let model = graph(
    lab,
    gate,
    create("receipt"),
    create("release"),
    create("hold"),
    create("request"),
  );
  expect(outputs(model, gate)).toEqual([]);
  model = connect(model, "receipt", lab.id);
  model = connect(model, lab.id, gate.id);
  expect(outputs(model, gate).map((p) => p.name)).toEqual([
    "Passed",
    "Failed",
    "Inconclusive",
  ]);
  model = connect(model, gate.id, "request", retest.id);
  model = connect(model, gate.id, "hold", fail.id);
  model = connect(model, gate.id, "release", pass.id);
  model = connect(model, "request", lab.id);
  expect(model.edges.find((e) => e.when === retest.id)?.retryLimit).toBe(1);
  fail.name = "Out of spec";
  const roundtrip = JSON.parse(JSON.stringify(model));
  expect(outputs(roundtrip, gate)[1].name).toBe("Out of spec");
  const result = simulateProcess(site, roundtrip, {
    forcedOutcomes: { [lab.id]: fail.id },
  });
  expect(result.issues).toEqual([]);
  expect(result.steps.find((s) => s.blockId === "hold")?.state).toBe("done");
  expect(result.steps.find((s) => s.blockId === "release")?.state).toBe(
    "skipped",
  );
});
it("reconnects scheduling information and material independently on a required release event", () => {
  const plan: ProcessBlock = {
    id: "plan",
    kind: "event",
    name: "Scheduled",
    minutes: 12,
  };
  const stock: ProcessBlock = {
    id: "stock",
    kind: "activity",
    name: "Stored",
    minutes: 4,
    materialId: "base",
  };
  const release: ProcessBlock = {
    id: "release",
    kind: "event",
    name: "Released",
    inputRequired: true,
  };
  const pending = connect(graph(plan, stock, release), "stock", "release");
  const model = connect(pending, "plan", "release");
  expect(model.edges.map((e) => e.kind)).toEqual(["material", "information"]);
  const run = simulateProcess(site, model);
  expect(run.issues).toEqual([]);
  expect(run.steps.find((step) => step.blockId === "release")?.start).toBe(12);
});
it("only transports physical inputs and resolves the material and pickup dynamically", () => {
  const lot: ProcessBlock = {
    id: "lot",
    kind: "activity",
    name: "Lot",
    assetId: "M1",
    materialId: "paper",
  };
  const transport = basicBlock("transport", "Trip").blocks[0];
  const signal = basicBlock("message", "Ask").blocks[0];
  const model = graph(lot, transport, signal);
  expect(canConnect(model, signal, transport)).toBe(false);
  expect(validateProcess(site, model).join()).toContain("material input");
  const connected = connect(model, lot.id, transport.id);
  expect(resolveMaterial(connected, transport)).toEqual({
    from: "M1",
    materialId: "paper",
  });
  lot.assetId = "M2";
  lot.materialId = "resin";
  expect(resolveMaterial(connected, transport)).toEqual({
    from: "M2",
    materialId: "resin",
  });
});
it("offers editable numerical comparisons from the connected reading", () => {
  const test: ProcessBlock = {
    kind: "activity",
    id: "reading",
    name: "Measured",
    measurement: { name: "Viscosity", value: 8.5, unit: "Pa·s" },
  };
  const gate = basicBlock("decision", "Compare").blocks[0];
  const model = connect(graph(gate, test), test.id, gate.id);
  expect(model.blocks[0].compare).toEqual({ operator: "gte", value: 8.5 });
  expect(outputs(model, model.blocks[0]).map((o) => o.id)).toEqual([
    "yes",
    "no",
  ]);
});
it("runs the editable intake pattern with both release paths and as an isolated group", () => {
  const empty = graph();
  const item = componentCatalog(site, site.products[0], empty)
    .flatMap((s) => s.items)
    .find((i) => i.name === "Sample release and retest")!;
  const model = addFragment(empty, item.part())!.graph;
  const test = model.blocks.find((b) => b.outcomes)!;
  const release = model.blocks.find((b) => b.name === "Release stock")!;
  for (const [index, state] of ["done", "skipped"].entries()) {
    const options = { forcedOutcomes: { [test.id]: test.outcomes![index].id } };
    const run = simulateProcess(site, model, options);
    expect(run.issues).toEqual([]);
    expect(run.complete).toBe(true);
    expect(run.ownerMinutes?.Quality).toBe(3);
    expect(run.steps.find((s) => s.blockId === release.id)?.state).toBe(state);
    expect(
      simulateProcess(site, groupTrial(model, model.groups[0]).graph, options)
        .duration,
    ).toBe(run.duration);
  }
});
