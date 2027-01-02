import { describe, expect, it } from "vitest";
import { arrivalCargo } from "./arrival-cargo";
import { addTruckArrivals } from "./arrival-module";
import { emptySite } from "./example";
import { materialUses, removeMaterial, saveMaterial } from "./materials";
import { cargoIssue, isCargo } from "./process-cargo";
import {
  simulateProcess,
  validateProcess,
  type ProcessGraph,
} from "./process-v7";
import { processOutlook } from "./process-outlook";
import { parseProject } from "./storage";
import { bindStep, updateShared } from "./shared-process";

const blank: ProcessGraph = { groups: [], blocks: [], edges: [] };

function sample() {
  const result = addTruckArrivals(emptySite(), blank);
  if (typeof result === "string") throw Error(result);
  const { graph, def } = result;
  const site = {
    ...result.site,
    workflows: [{ id: "in", name: "Inbound", graph }],
  };
  const groups = graph.groups.filter((g) => g.shared);
  const local = (i: number, key: string) =>
    groups[i].shared!.members.find((m) => m.key === key)!.id;
  return { site, graph, def, groups, local };
}
describe("Cargo checks in the receiving process", () => {
  it("preserves container, pallet, material and lot across three linked visits without booking stock", () => {
    const { site, graph, local } = sample();
    const before = structuredClone(site);
    const run = simulateProcess(site, graph);
    expect(run.complete).toBe(true);
    expect(site).toEqual(before);
    expect(run.cargo).toHaveLength(9);
    const first = run.cargo!.filter((u) => u.blockId === local(0, "unload"));
    expect(first.map((u) => u.id)).toEqual([
      "IBC-01",
      "IBC-02",
      "DRUM-01",
      "DRUM-02",
    ]);
    expect(first.map((u) => u.status)).toEqual([
      "matched",
      "matched",
      "damaged",
      "variance",
    ]);
    expect(
      first.slice(0, 2).every((u) => u.lot === "R-101" && u.actual === 1000),
    ).toBe(true);
    expect(
      first
        .slice(2)
        .every((u) => u.carrierId === "EUR-01" && u.lot === "A-201"),
    ).toBe(true);
    expect(first.slice(2).reduce((n, u) => n + u.actual, 0)).toBe(390);
    expect(first[0].materialId).not.toEqual(first[2].materialId);
    expect(
      [0, 1, 2].map(
        (i) => run.steps.find((s) => s.blockId === local(i, "flag"))?.state,
      ),
    ).toEqual(["done", "skipped", "skipped"]);
    for (const [key, value] of [
      ["papers", "denied"],
      ["inspect", "refuse"],
    ]) {
      const skip = simulateProcess(site, graph, {
        forcedOutcomes: { [local(0, key)]: value },
      });
      expect(skip.cargo).toHaveLength(5);
      expect(skip.cargo!.some((u) => u.blockId === local(0, "unload"))).toBe(
        false,
      );
      expect(
        skip.steps.find((s) => s.blockId === local(0, "flag"))?.state,
      ).toBe("skipped");
    }
  });
  it("validates pack references, pallet limits and imported rows without silently recasting a unit", () => {
    const { site, graph, local } = sample();
    const [a, b, c, d] = graph.blocks.find(
      (x) => x.id === local(0, "unload"),
    )!.cargo!;
    expect(isCargo([])).toBe(false);
    expect(isCargo([a, { ...b, id: " " + a.id }])).toBe(false);
    expect(isCargo([a, { ...b, actual: NaN }])).toBe(false);
    expect(isCargo([{ ...a, status: "matched" }])).toBe(false);
    expect(isCargo([{ ...a, actual: 0 }])).toBe(true);
    expect(cargoIssue(site, [a, { ...b, carrierId: a.carrierId }])).toContain(
      "Too many",
    );
    expect(cargoIssue(site, [c, d, { ...c, id: "overflow" }])).toContain(
      "Too many",
    );
    expect(cargoIssue(site, [c, { ...b, carrierId: c.carrierId }])).toContain(
      "separate",
    );
    expect(cargoIssue(site, [{ ...c, unit: "m" }])).toContain("nominal");
    expect(cargoIssue(site, [{ ...c, expected: 500 }])).toContain("nominal");
    const resin = site.materials!.find((m) => m.id === a.materialId)!;
    expect(materialUses(site, resin.id).length).toBeGreaterThan(0);
    expect(removeMaterial(site, resin.id)).toBe(site);
    expect(() => saveMaterial(site, { ...resin, unit: "m" })).toThrow(
      /cargo manifest/,
    );
    const variant = { container: "Pail", quantity: 25 };
    expect(() =>
      saveMaterial(site, {
        ...resin,
        packVariants: [
          {
            container: resin.container,
            quantity: resin.quantity,
            containersPerSlot: 2,
          },
        ],
      }),
    ).toThrow(/distinct names/);
    const revised = saveMaterial(site, { ...resin, packVariants: [variant] });
    expect(
      cargoIssue(revised, [{ ...a, container: "Pail", expected: 25 }]),
    ).toBeUndefined();
    expect(arrivalCargo(site).materials).toEqual(site.materials);
    const saved = parseProject(JSON.stringify(revised));
    expect(saved.workflows![0].graph).toEqual(graph);
    const broken = structuredClone(site);
    broken.materials = broken.materials!.filter((m) => m.id !== c.materialId);
    expect(() => parseProject(JSON.stringify(broken))).toThrow();
  });
  it("preserves a corrected local value across a shared edit and reopens the same manifest", () => {
    const { site, groups, graph, def, local } = sample();
    const original = graph.blocks.find(
      (b) => b.id === local(0, "unload"),
    )!.cargo!;
    const cargo = original.map((u) =>
      u.id === "DRUM-02" ? { ...u, actual: 200 } : u,
    );
    const changed = bindStep(graph, groups[0], def, { key: "unload", cargo });
    if (typeof changed === "string") throw Error(changed);
    const definition = structuredClone(def);
    definition.graph.blocks.find((b) => b.id === "unload")!.minutes = 20;
    const updated = updateShared(
      { ...site, workflows: [{ ...site.workflows[0], graph: changed }] },
      definition,
    );
    if (typeof updated === "string") throw Error(updated);
    const next = parseProject(JSON.stringify(updated));
    const model = next.workflows![0].graph;
    const run = simulateProcess(next, model);
    expect(
      run.cargo?.filter((u) => u.status !== "matched").map((u) => u.id),
    ).toEqual(["DRUM-01"]);
    expect(run.cargo?.find((u) => u.id === "DRUM-02")?.actual).toBe(200);
    expect(original[3].actual).toBe(190);
    expect(
      model.blocks.filter((b) => b.cargo).map((b) => b.cargo!.length),
    ).toEqual([4, 1, 4]);
  });
  it("rejects cargo on the wrong kind of step and decisions without their own manifest", () => {
    const { site, graph, local } = sample();
    const first = graph.blocks.find((b) => b.id === local(0, "unload"))!;
    first.minutes = 0;
    expect(validateProcess(site, graph).join()).toContain("timed activity");
    first.minutes = 20;
    first.materialId = first.cargo![0].materialId;
    expect(validateProcess(site, graph).join()).toContain("single material");
    delete first.materialId;
    delete first.cargo;
    expect(validateProcess(site, graph).join()).toContain("one cargo activity");
  });
  it("narrows the forecast from observed checks alone and defers exceptions until their own check", () => {
    const { site, graph, local } = sample();
    const units = graph.blocks.find((b) => b.id === local(0, "unload"))!.cargo!;
    const model: ProcessGraph = {
      groups: [],
      blocks: [
        {
          id: "in",
          name: "Unload",
          kind: "activity",
          minutes: 16,
          maxMinutes: 24,
          cargo: units,
        },
        { id: "all", name: "Matched?", kind: "decision", condition: "cargo" },
        { id: "done", name: "Confirm", kind: "event" },
        { id: "hold", name: "Review", kind: "activity", minutes: 7 },
      ],
      edges: [
        { from: "in", to: "all", kind: "information" },
        { from: "all", to: "done", when: "yes" },
        { from: "all", to: "hold", when: "no" },
      ],
    };
    const run = simulateProcess(site, {
      ...model,
      blocks: model.blocks.map((b) =>
        b.id === "in" ? { ...b, minutes: 24 } : b,
      ),
    });
    const at = (minute: number) => processOutlook(site, model, {}, run, minute);
    expect(run.cargo?.map((u) => u.at)).toEqual([6, 12, 18, 24]);
    expect(at(0)).toMatchObject({ planEnd: 20, forecastEnd: 20 });
    expect(at(5).forecastEnd).toBe(23);
    expect(at(17).rows[3].forecast.skipped).toBe(true);
    expect(at(18).forecastEnd).toBe(31);
    expect(at(18).rows[3].actual).toEqual({});
    expect(at(24).rows[3].actual.start).toBe(24);
    expect(at(31)).toMatchObject({ planEnd: 20, forecastEnd: 31 });
    for (let i = 0; i <= 31; i++) expect(at(i).notice).toBeUndefined();
  });
});
