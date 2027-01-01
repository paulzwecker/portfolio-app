import { describe, expect, it } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { cargoStockAt } from "./cargo-stock";
import { arrivalVariant } from "./component-catalog";
import { emptySite } from "./example";
import { groupTrial } from "./group-trial";
import { processOutlook } from "./process-outlook";
import {
  simulateProcess,
  validateProcess,
  type ProcessOptions,
} from "./process-v7";
import { bindStep } from "./shared-process";
import { parseProject } from "./storage";

function example() {
  const sample = addTruckArrivals(
    emptySite(),
    { groups: [], blocks: [], edges: [] },
    undefined,
    undefined,
    arrivalVariant("preparation"),
  );
  if (typeof sample === "string") throw Error(sample);
  const site = parseProject(
    JSON.stringify({
      ...sample.site,
      workflows: [
        { id: "mix", name: "Material preparation", graph: sample.graph },
      ],
    }),
  );
  const graph = site.workflows![0].graph;
  const visits = graph.groups.filter((g) => g.shared);
  const lab = (index: number) =>
    visits[index].shared!.members.find((m) => m.key === "lab")!.id;
  const block = (name: string) => graph.blocks.find((b) => b.name === name)!;
  const run = (options: ProcessOptions = {}, model = graph) => {
    const result = simulateProcess(site, model, options);
    const step = (name: string) =>
      result.steps.find((s) => s.blockId === block(name).id)!;
    return { result, step };
  };
  return {
    site,
    graph,
    visits,
    lab,
    block,
    run,
    root: sample.root,
    def: sample.def,
  };
}

describe("Material preparation", () => {
  it("reopens as a reusable receiving group and heats A while the second visit is still being inspected", () => {
    const { site, graph, lab, root, run } = example();
    const group = groupTrial(graph, root);
    expect(group.outputs.map((o) => o.name)).toEqual(["Mix batch"]);
    expect(validateProcess(site, group.graph)).toEqual([]);
    const { result, step } = run();
    expect(result.issues).toEqual([]);
    expect(result.complete).toBe(true);
    expect(result.steps.find((s) => s.blockId === lab(1))).toMatchObject({
      start: 78,
      end: 123,
    });
    expect(step("Supply ingredient A")).toMatchObject({ start: 78, end: 92 });
    expect(step("Preheat ingredient A")).toMatchObject({ start: 92, end: 572 });
    expect(step("Supply ingredient B")).toMatchObject({ start: 123, end: 128 });
    expect(step("Weigh ingredient A")).toMatchObject({ start: 572, end: 582 });
    expect(step("Weigh ingredient B")).toMatchObject({ start: 582, end: 587 });
    expect(step("Mix batch")).toMatchObject({ start: 587, end: 617 });
    expect(step("Return remaining A")).toMatchObject({ start: 582, end: 592 });
  });

  it("returns only the original resin pallet to its store after the forklift arrives", () => {
    const { run, block } = example();
    const { result } = run();
    const available = (minute: number) =>
      cargoStockAt(result, minute).filter((r) => r.available > 0);
    const weighed = result.stock!.filter(
      (e) => e.blockId === block("Weigh ingredient A").id,
    );
    expect(weighed.map((e) => e.weighed)).toEqual([150, 150, 105, 0]);
    expect(weighed.map((e) => e.remaining)).toEqual([0, 0, 45, 150]);
    expect(available(591)).toEqual([]);
    const stored = available(592);
    expect(stored.map((r) => r.available)).toEqual([45, 150]);
    for (const row of stored) {
      expect(row).toMatchObject({
        carrierId: "PAL-2",
        lot: "A-401",
        materialId: block("Supply ingredient A").materialId,
        state: "stored",
        locationId: block("Return remaining A").to,
        quality: "released",
      });
    }
  });

  it("allows exactly one new withdrawal from the partial pallet, even if requests are already waiting", () => {
    const { graph, block, run } = example();
    const { assetId, materialId } = block("Supply ingredient A");
    for (const id of ["next", "third"]) {
      graph.blocks.push({
        id,
        name: id,
        kind: "activity",
        cargoAction: "supply",
        materialId,
        demandQuantity: 195,
        minutes: 5,
        carriersPerTrip: 1,
        assetId,
      });
      graph.edges.push({
        from: block("Weigh ingredient A").id,
        to: id,
        kind: "control",
      });
    }
    const { result, step } = run();
    expect(step("next")).toMatchObject({ start: 592, end: 597, state: "done" });
    expect(step("third").start).toBeUndefined();
    expect(result.cycles?.filter((c) => c.blockId === "next")).toMatchObject([
      { carrierIds: ["PAL-2"] },
    ]);
    const issued = result.stock!.filter(
      (e) => e.blockId === "next" && e.delivered !== undefined,
    );
    expect(issued.map((e) => e.delivered)).toEqual([45, 150]);
    expect(cargoStockAt(result).some((r) => r.available > 0)).toBe(false);
  });

  it("can finish heating before the second inspection, but cannot weigh either material prematurely", () => {
    const { graph, visits, def, run } = example();
    const late = bindStep(graph, visits[1], def, { key: "lab", minutes: 600 });
    if (typeof late === "string") throw Error(late);
    const { result, step } = run({}, late);
    expect(result.issues).toEqual([]);
    expect(step("Preheat ingredient A").end).toBe(572);
    expect(step("Supply ingredient B").end).toBe(683);
    expect(step("Weigh ingredient A").start).toBe(683);
    expect(step("Mix batch").start).toBe(698);
  });

  it("withholds both weighings after a rejected second lot and cannot foresee the lab result", () => {
    const { site, graph, lab, run } = example();
    const options = { forcedOutcomes: { [lab(1)]: "rejected" } };
    const { result, step } = run(options);
    expect(result.complete).toBe(false);
    expect(step("Preheat ingredient A").end).toBe(572);
    for (const name of [
      "Weigh ingredient A",
      "Weigh ingredient B",
      "Mix batch",
      "Return remaining A",
    ])
      expect(step(name).start).toBeUndefined();
    const resin = cargoStockAt(result).filter((r) => r.lot === "A-401");
    expect(resin.reduce((sum, row) => sum + row.remaining!, 0)).toBe(600);
    expect(result.stock?.some((e) => e.weighed !== undefined)).toBe(false);
    const before = processOutlook(site, graph, options, result, 122);
    expect(before.rows).toEqual(
      processOutlook(site, graph, {}, run().result, 122).rows,
    );
    expect(
      processOutlook(site, graph, options, result, 123).rows.find(
        (r) => r.id === lab(1),
      )?.actual.outcome,
    ).toBe("rejected");
  });
});
