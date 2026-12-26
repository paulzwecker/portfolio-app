import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { groupTrial } from "./group-trial";
import { simulateProcess, type ProcessGraph } from "./process-v7";
import { startProduct } from "./product-starter";
import { receivingExample, insertShared } from "./shared-process";
import { weekRoutes } from "./week-routes";
import { werkSite } from "./werk-v7";

describe("Isolated group trials", () => {
  it("runs just one nested incoming inspection of a prepreg product", () => {
    const plant = werkSite();
    const route = weekRoutes(plant).routes[0];
    const work = startProduct(plant, "Jade", {
      kind: "prepreg",
      productId: route.upper.product.id,
      routeId: route.id,
    });
    if (typeof work === "string") throw Error(work);
    const original = work.site.workflows!.find(
      (w) => w.id === work.modelId,
    )!.graph;
    const group = original.groups.find((g) => g.id === "inspection0")!;
    const before = structuredClone(original);
    const trial = groupTrial(original, group);
    expect(trial.inputs).toHaveLength(1);
    expect(trial.outputs).toHaveLength(1);
    expect(trial.graph.groups).toEqual([{ id: group.id, name: group.name }]);
    expect(trial.graph.blocks).toHaveLength(8);
    const run = simulateProcess(work.site, trial.graph, {
      productId: work.productId,
    });
    expect(run.issues).toEqual([]);
    expect(run.steps.find((s) => s.blockId === trial.inputs[0].id)?.end).toBe(
      0,
    );
    expect(run.steps.find((s) => s.blockId === trial.outputs[0].id)?.end).toBe(
      run.duration,
    );
    const receipt = groupTrial(original, "incoming");
    expect(receipt.graph.groups).toContainEqual(group);
    const held = simulateProcess(work.site, receipt.graph, {
      signals: ["incoming-hold"],
    });
    expect(held.complete).toBe(true);
    expect(
      held.steps.find((s) => s.blockId === receipt.outputs[0].id)?.state,
    ).toBe("skipped");
    expect(original).toEqual(before);
  });

  it("uses the external test's result schema while charging only internal work", () => {
    const original: ProcessGraph = {
      groups: [{ id: "g", name: "Disposition" }],
      blocks: [
        {
          id: "test",
          name: "Incoming test",
          kind: "activity",
          minutes: 60,
          people: 3,
          outcomes: [
            { id: "a", name: "Passed", probability: 100 },
            { id: "b", name: "Rejected", probability: 0 },
          ],
        },
        { id: "check", name: "Disposition", kind: "decision", groupId: "g" },
        {
          id: "trial-port-1",
          name: "Release stock",
          kind: "activity",
          minutes: 120,
        },
        { id: "hold", name: "Isolate lot", kind: "activity", minutes: 90 },
      ],
      edges: [
        {
          from: "test",
          to: "check",
          kind: "information",
          minutes: 12,
          people: 1,
        },
        {
          from: "check",
          to: "trial-port-1",
          when: "a",
          minutes: 12,
          people: 1,
        },
        { from: "check", to: "hold", when: "b" },
      ],
    };
    const trial = groupTrial(original, "g");
    expect(trial.inputs[0].id).not.toBe("trial-port-1");
    expect(trial.outputs.map((o) => o.name)).toEqual([
      "Passed · Release stock",
      "Rejected · Isolate lot",
    ]);
    const run = simulateProcess(campusSite(), trial.graph, {
      crewLimit: 0,
      forcedOutcomes: { [trial.inputs[0].id]: "b" },
    });
    expect(run.issues).toEqual([]);
    expect(run.duration).toBe(0);
    expect(run.personMinutes).toBe(0);
    expect(
      trial.outputs.map(
        (o) => run.steps.find((s) => s.blockId === o.id)?.state,
      ),
    ).toEqual(["skipped", "done"]);
    delete original.blocks[0].outcomes;
    original.blocks[0].measurement = { name: "Weight", value: 25, unit: "kg" };
    original.blocks[1].compare = { operator: "gte", value: 25 };
    original.edges[1].when = "yes";
    original.edges[2].when = "no";
    const measured = groupTrial(original, "g");
    const result = simulateProcess(campusSite(), measured.graph);
    expect(result.issues).toEqual([]);
    expect(
      result.steps.find((s) => s.blockId === measured.outputs[0].id)?.state,
    ).toBe("done");
  });

  it("retains pickup, material, signal and local resource references across a group boundary", () => {
    const site = campusSite();
    const original: ProcessGraph = {
      groups: [{ id: "g", name: "Delivery" }],
      resources: [{ id: "dock", name: "Loading bay", capacity: 1 }],
      blocks: [
        {
          id: "pick",
          name: "Pickup",
          kind: "activity",
          minutes: 200,
          materialId: site.materials![0].id,
          assetId: "dock",
        },
        {
          id: "ready",
          name: "Authorized",
          kind: "message",
          signal: "ok",
          minutes: 120,
        },
        {
          id: "move",
          name: "Move",
          kind: "transport",
          to: "M1",
          inputRequired: true,
          groupId: "g",
          minutes: 10,
          people: 1,
        },
        {
          id: "wait",
          name: "Await release",
          kind: "wait",
          signal: "ok",
          groupId: "g",
        },
      ],
      edges: [
        { from: "pick", to: "move", kind: "material" },
        { from: "ready", to: "wait", kind: "information" },
        { from: "wait", to: "move", kind: "control", minutes: 3, people: 1 },
      ],
    };
    const trial = groupTrial(original, "g");
    expect(trial.graph.blocks[0]).toMatchObject({
      from: "dock",
      materialId: site.materials![0].id,
    });
    expect(trial.graph.resources).toEqual(original.resources);
    const run = simulateProcess(site, trial.graph);
    expect(run.issues).toEqual([]);
    expect(run.duration).toBe(13);
    expect(run.personMinutes).toBe(13);
    expect(original.blocks[2].from).toBeUndefined();
  });

  it("isolates one linked use without retaining members from its sibling", () => {
    const site = campusSite();
    const def = receivingExample(site);
    const a = insertShared({ blocks: [], edges: [], groups: [] }, def);
    if (typeof a === "string") throw Error(a);
    const b = insertShared(a.graph, def);
    if (typeof b === "string") throw Error(b);
    const trial = groupTrial(b.graph, b.root);
    expect(trial.graph.blocks).toHaveLength(def.graph.blocks.length);
    expect(trial.graph.groups.map((g) => g.name)).toEqual([
      "Receiving",
      "Inspection",
    ]);
    expect(trial.inputs).toEqual([]);
    expect(trial.outputs).toEqual([]);
    expect(simulateProcess(site, trial.graph).issues).toEqual([]);
    expect(
      trial.graph.blocks.some((x) => a.graph.blocks.some((y) => y.id === x.id)),
    ).toBe(false);
  });
});
