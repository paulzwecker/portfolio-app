import { it, expect, describe } from "vitest";
import { addTruckArrivals } from "./arrival-module";
import { emptySite } from "./example";
import { simulateProcess } from "./process-v7";
import { stagedCharges } from "./staged-charges";
import { demoMix, mixerTrial, trialRecipes } from "./mixer-trial";
import { createAsset } from "./example";
import { mixingIssue, rescaleChecks } from "./mixing-program";
import { parseProject } from "./storage";

function fixture() {
  const demo = addTruckArrivals(
    emptySite(),
    { groups: [], edges: [], blocks: [] },
    undefined,
    undefined,
    "mixing",
  );
  if (typeof demo === "string") throw Error(demo);
  const { site, graph } = demo;
  site.workflows = [{ id: "in", name: "Staged mixing", graph }];
  const ports = stagedCharges(graph)!;
  const result = simulateProcess(site, graph);
  expect(result.issues).toEqual([]);
  const recipe = demoMix(site, ports, 0);
  return { site, graph, ports, recipe, result };
}
describe("Mixer trial with independent portions", () => {
  it("continues the actual preparation times, sharing a person only during the automatic phase", () => {
    const { site, graph, ports, result, recipe } = fixture();
    const run = mixerTrial(graph, result, ports, recipe)!;
    expect(run.lots.map((l) => [l.start, l.batchEnd])).toEqual([
      [582, 642],
      [592, 612],
    ]);
    expect(
      run.events.filter((e) => e.mix).map((e) => [e.mix!.kind, e.mix!.amount]),
    ).toEqual([
      ["charge", 405],
      ["charge", 80],
      ["check", 0],
    ]);
    expect(parseProject(JSON.stringify(site)).workflows![0].graph).toEqual(
      JSON.parse(JSON.stringify(graph)),
    );
    const other = mixerTrial(graph, result, ports, demoMix(site, ports, 2))!;
    expect(other.lots[0].batchEnd).toBe(651);
    expect(other.events.flatMap((e) => (e.mix ? [e.mix.amount] : []))).toEqual([
      405, 78, 2, 2, 0,
    ]);
    const attended = mixerTrial(
      graph,
      result,
      ports,
      demoMix(site, ports, 0, true),
    )!;
    expect(
      attended.events.find((e) => e.assetId === "M2" && e.kind === "work")!
        .start,
    ).toBeGreaterThanOrEqual(632);
  });
  it("does not grant a missing material or an extra dose", () => {
    const { site, graph, ports, recipe } = fixture();
    graph.blocks.find((b) => b.name === "Truck 2 · Arrival")!.minutes = 1000;
    const result = simulateProcess(site, graph);
    const run = mixerTrial(graph, result, ports, recipe)!;
    expect(run.events.find((e) => e.waitingForCharge)?.start).toBe(
      run.lots[0].start! + 50,
    );
    const second = ports.get(recipe.phases[2].charge!)!;
    result.steps.find((s) => s.blockId === second.exit)!.state = "skipped";
    expect(
      mixerTrial(graph, result, ports, recipe)!.lots[0].batchEnd,
    ).toBeUndefined();
    expect(
      mixerTrial(graph, result, ports, demoMix(site, ports, 80)),
    ).toBeUndefined();
  });
  it("respects a parallel hold even when both weighings finished", () => {
    const { graph, ports, site, recipe } = fixture();
    graph.blocks.push({
      id: "hold",
      kind: "event",
      name: "Order on hold",
      hold: true,
    });
    const result = simulateProcess(site, graph);
    expect(result.stock?.filter((e) => e.weighed)).not.toHaveLength(0);
    expect(mixerTrial(graph, result, ports, recipe)).toBeUndefined();
  });
  it("selects only matching recipes and rescales the withheld amount on a batch resize", () => {
    const { site, ports } = fixture();
    const r = demoMix(site, ports, 2);
    site.assets.push({ ...createAsset("mixer", [], "M1"), recipes: [r] });
    expect(trialRecipes(site, ports)).toHaveLength(1);
    const next = r.inputs.map((i) => ({ ...i, amount: i.amount / 2 }));
    expect(
      rescaleChecks(r.inputs, next, r.phases).at(-1)?.check?.shortfall,
    ).toBe(1);
    r.inputs[0].amount++;
    expect(trialRecipes(site, ports)).toHaveLength(0);
    expect(mixingIssue(r, false)).toBeTruthy();
    r.phases.reverse();
    expect(mixingIssue(r)).toContain("before");
  });
});
