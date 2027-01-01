import { describe, expect, it } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { cargoStockAt } from "./cargo-stock";
import { createScheduledProcess } from "./process-v7-runtime";
import { processResources } from "./process-v7-resources";
import { simulateProcess, validateProcess } from "./process-v7";
import { emptySite } from "./example";
import { assistantTargets } from "./assistant-model";
import { processId } from "./assistant-process";
import {
  sharedTargets,
  previewChanges,
  acceptChanges,
} from "./assistant-review";
import { conversationStarters } from "./assistant-starters";
import { previewReply } from "./assistant-local";
import { parseProject } from "./storage";

function fixture() {
  const example = addTruckArrivals(
    emptySite(),
    { blocks: [], edges: [], groups: [] },
    undefined,
    undefined,
    "preparation",
  );
  if (typeof example === "string") throw Error(example);
  const { graph, site } = example;
  site.workflows = [{ id: "trial", name: "Material preparation", graph }];
  const block = (name: string) => graph.blocks.find((b) => b.name === name)!;
  const scale = block("Weigh ingredient A");
  const back = block("Return remaining A");
  const supply = block("Supply ingredient A");
  return {
    site,
    graph,
    block,
    scale,
    back,
    supply,
    run: () => simulateProcess(site, graph),
  };
}

describe("Physical weighing and return", () => {
  it("does not weigh when a completed hold is connected as a required approval", () => {
    const { graph, scale, run, block } = fixture();
    graph.blocks.push({
      id: "stop",
      kind: "message",
      name: "Batch on hold",
      hold: true,
    });
    graph.edges.push({ from: "stop", to: scale.id, kind: "control" });
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.steps.find((s) => s.blockId === "stop")?.state).toBe("done");
    for (const id of [
      scale.id,
      block("Weigh ingredient B").id,
      block("Mix batch").id,
    ])
      expect(result.steps.find((s) => s.blockId === id)?.state).toBe("skipped");
    expect(result.stock!.some((e) => e.weighed !== undefined)).toBe(false);
  });
  it("does not commit a partial weighing when the run stops while dispensing", () => {
    const { graph, site } = fixture();
    const engine = createScheduledProcess(site, graph, {});
    engine.advance(580);
    engine.stop(581);
    expect(engine.result.stock!.some((e) => e.weighed !== undefined)).toBe(
      false,
    );
    const packs = cargoStockAt(engine.result).filter(
      (row) => row.lot === "A-401",
    );
    expect(packs.map((p) => p.remaining)).toEqual([150, 150, 150, 150]);
    expect(packs.every((p) => !p.available)).toBe(true);
  });
  it("releases the destination on interruption but preserves the weighed quantity and held remainder", () => {
    const { graph, site, back, supply } = fixture();
    const pool = processResources(site, graph, {});
    const engine = createScheduledProcess(site, graph, {}, pool);
    engine.advance(585);
    engine.stop(586);
    const packs = cargoStockAt(engine.result).filter(
      (row) => row.lot === "A-401",
    );
    expect(packs.map((p) => p.remaining)).toEqual([0, 0, 45, 150]);
    expect(packs.every((p) => !p.available && !p.locationId)).toBe(true);
    expect(packs.filter((p) => p.state === "remaining")).toHaveLength(2);
    expect(
      pool.claimCargo(back.to!, [supply.materialId!, supply.materialId!]),
    ).toHaveLength(2);
    expect(engine.result.stock!.some((e) => e.returned !== undefined)).toBe(
      false,
    );
  });
  it("skips a return with no remainder without holding a lift or booking time", () => {
    const { run, back, supply } = fixture();
    supply.demandQuantity = 600;
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.steps.find((s) => s.blockId === back.id)).toMatchObject({
      start: 582,
      end: 582,
      crew: [],
      state: "done",
    });
    expect(cargoStockAt(result).every((p) => p.state === "consumed")).toBe(
      true,
    );
    expect(result.stock!.some((e) => e.returned !== undefined)).toBe(false);
  });
  it("does not reserve a slot for a floating point residue across two pack sizes", () => {
    const { site, graph, supply, back, run } = fixture();
    const item = site.materials!.find((m) => m.id === supply.materialId)!;
    item.quantity = 1;
    item.packVariants = [
      { container: "Sample", quantity: 0.001, twoSigmaPct: 0 },
    ];
    const manifest = graph.blocks.find(
      (b) => b.cargo?.[0].materialId === item.id,
    )!;
    const [a, b] = manifest.cargo!;
    manifest.cargo = [
      { ...a, expected: 1 },
      { ...b, expected: 0.001, container: "Sample", carrierId: "Small" },
    ];
    supply.demandQuantity = 1.001;
    const result = run();
    expect(result.issues).toEqual([]);
    expect(
      result.events.some(
        (e) => e.blockId === back.id && e.reason === "No remainder to return",
      ),
    ).toBe(true);
    expect(cargoStockAt(result).every((r) => r.remaining === 0)).toBe(true);
  });
  it("rejects a scale drawing its only slot from the staging area and a bypassed oven", () => {
    const { site, graph, block, supply } = fixture();
    const oven = block("Preheat ingredient A");
    oven.assetId = supply.to;
    expect(validateProcess(site, graph).join(" ")).toContain(
      "separate resource",
    );
    graph.blocks = graph.blocks.filter((b) => b.id !== oven.id);
    graph.edges = graph.edges.filter((e) => e.to !== oven.id);
    graph.edges.find((e) => e.from === oven.id)!.from = supply.id;
    expect(validateProcess(site, graph).join(" ")).toContain(
      "Add preheating before weighing",
    );
  });
  it("preserves the remainder while the store is full without delaying the batch", () => {
    const { graph, site, run, back, block, supply } = fixture();
    graph.resources!.push({ id: "full", name: "Return rack", capacity: 1 });
    back.to = "full";
    const pool = processResources(site, graph, {});
    const claim = pool.claimCargo("full", [supply.materialId!]);
    if ("wait" in claim) throw Error(claim.wait);
    const engine = createScheduledProcess(site, graph, {}, pool);
    engine.advance(610);
    expect(
      engine.result.steps.find((s) => s.blockId === block("Mix batch").id)
        ?.start,
    ).toBe(587);
    expect(
      engine.result.steps.find((s) => s.blockId === back.id)?.reason,
    ).toContain("Return rack");
    expect(
      cargoStockAt(engine.result)
        .filter((r) => r.state === "remaining")
        .map((r) => r.remaining),
    ).toEqual([45, 150]);
    claim[0].free();
    engine.advance(610);
    engine.advance(620);
    expect(
      cargoStockAt(engine.result).reduce((s, r) => s + r.available, 0),
    ).toBe(195);
    expect(run().issues).toEqual([]);
  });
  it("rejects duplicated returns, incompatible material, missing ovens and invalid supply references", () => {
    const { graph, site, scale, back, block } = fixture();
    const issues = () => validateProcess(site, graph).join(" ");
    expect(issues()).toBe("");
    graph.blocks.push({ ...back, id: "double" });
    graph.edges.push({ from: scale.id, to: "double", kind: "material" });
    expect(issues()).toContain("at most one return");
    graph.edges.pop();
    graph.blocks.pop();
    scale.materialId = block("Supply ingredient B").materialId;
    expect(issues()).toContain("same material");
    delete block("Preheat ingredient A").assetId;
    expect(issues()).toContain("oven resource");
    graph.edges.find((e) => e.to === back.id)!.kind = "information";
    expect(issues()).toContain("from one weighing step");
  });
  it("changes just the second lab check in a reviewed proposal and replays the delay after reopening", () => {
    const { site, graph, block } = fixture();
    const catalogue = assistantTargets(site, new Set([processId("trial")]));
    const targets = sharedTargets(catalogue, []);
    const suggestion = conversationStarters(
      site,
      targets,
      undefined,
      true,
      "Processes",
    ).find((s) => s.title === "Delay the second inspection")!;
    expect(suggestion.message).toMatch(/600 min for use 2/);
    const { changes } = previewReply({
      history: [],
      context: "Processes",
      message: suggestion.message,
      targets,
    });
    const draft = previewChanges(site, catalogue, changes);
    const saved = parseProject(JSON.stringify(acceptChanges(site, draft)));
    const start = (model = graph) =>
      simulateProcess(site, model).steps.find(
        (s) => s.blockId === block("Mix batch").id,
      )!.start;
    expect(start()).toBe(587);
    expect(start(draft[0].process!.graph)).toBe(698);
    expect(start(saved.workflows![0].graph)).toBe(698);
  });
});
