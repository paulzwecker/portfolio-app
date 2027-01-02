import { describe, expect, it } from "vitest";
import { basicBlock, componentCatalog } from "./component-catalog";
import { addFragment } from "./process-library";
import {
  isProcessGraph,
  simulateProcess,
  type ProcessGraph,
} from "./process-v7";
import { recipeFor } from "./recipes";
import { werkSite } from "./werk-v7";

const empty: ProcessGraph = { groups: [], blocks: [], edges: [] };

describe("Process component library", () => {
  it("adds a material gate that skips an unapproved move while a Join continues", () => {
    const site = werkSite();
    const gate = componentCatalog(site, undefined, empty)
      .flatMap((section) => section.items)
      .find((entry) => entry.name === "Material gate")!
      .part().blocks[0];
    expect(gate).toMatchObject({ kind: "event", inputRequired: true });
    const graph: ProcessGraph = {
      groups: [],
      blocks: [
        { id: "lot", kind: "activity", name: "Lot", minutes: 5 },
        { id: "rule", kind: "decision", name: "Rule", condition: "warm" },
        {
          id: "allow",
          kind: "message",
          name: "Allow",
          signal: "Approved",
          minutes: 8,
        },
        { id: "stop", kind: "event", name: "Stop" },
        gate,
        { id: "join", kind: "join", name: "Join" },
      ],
      edges: [
        { from: "rule", to: "allow", when: "yes" },
        { from: "rule", to: "stop", when: "no" },
        { from: "lot", to: gate.id, kind: "material" },
        { from: "allow", to: gate.id, kind: "information" },
        { from: "lot", to: "join", kind: "material" },
        { from: "allow", to: "join", kind: "information" },
      ],
    };
    for (const warm of [true, false]) {
      const run = simulateProcess(site, graph, { warm });
      expect(run.issues).toEqual([]);
      expect(run.steps.find((s) => s.blockId === gate.id)).toMatchObject(
        warm ? { state: "done", start: 8 } : { state: "skipped" },
      );
      expect(run.steps.find((s) => s.blockId === "join")).toMatchObject({
        state: "done",
        start: warm ? 8 : 5,
      });
    }
  });

  it("can drag every component to a different canvas without dangling group references", () => {
    const site = werkSite();
    const current = site.workflows![0].graph;
    const before = structuredClone(site);
    const entries = componentCatalog(site, site.products[0], current).flatMap(
      (s) => s.items,
    );
    for (const entry of entries) {
      const part = JSON.parse(JSON.stringify(entry.part()));
      expect(isProcessGraph(part), entry.name).toBe(true);
      expect(addFragment(empty, part), entry.name).toBeDefined();
    }
    const group = entries
      .find(
        (i) => i.name === "Preparation" && i.detail.includes("This canvas"),
      )!
      .part();
    expect(group.groups.some((g) => g.parentId === "prep")).toBe(true);
    expect(group.edges.length).toBeGreaterThan(0);
    expect(group.resources?.some((r) => r.name === "Oven")).toBe(true);
    const copy = addFragment(current, group)!.graph;
    copy.blocks.at(-1)!.name = "My copy";
    expect(site).toEqual(before);
    expect(
      entries.filter((i) => i.icon === "group" && i.name === "Preparation"),
    ).toHaveLength(2);
  });

  it("compares the product's actual demand with stock and never allocates material in a read-only check", () => {
    const site = werkSite();
    const product = site.products.find((p) => p.id === "h1-a-c")!;
    const check = componentCatalog(site, product, empty)
      .flatMap((s) => s.items)
      .find((i) => i.name === "Check material coverage")!
      .part();
    const before = structuredClone(site);
    expect(check.blocks.filter((b) => b.read).map((b) => b.materialId)).toEqual(
      ["base", "base"],
    );
    const live = simulateProcess(site, check, { productId: product.id });
    expect(live.issues).toEqual([]);
    expect(live.complete).toBe(true);
    expect(live.steps.find((s) => s.blockId === "compare")?.reason).toMatch(
      /kg ≥ .*kg · (Yes|No)/,
    );
    for (const inventory of [124, 125]) {
      const result = simulateProcess(site, check, {
        productId: product.id,
        facts: { inventory, demand: 125, unit: "kg", materialId: "base" },
      });
      expect(result.complete).toBe(true);
      expect(result.steps.find((s) => s.blockId === "compare")?.outcome).toBe(
        inventory === 125 ? "yes" : "no",
      );
      expect(result.steps.find((s) => s.blockId === "short")?.state).toBe(
        inventory === 125 ? "skipped" : "done",
      );
      expect(result.duration).toBe(0);
    }
    expect(site).toEqual(before);
  });

  it("uses the chosen machine's recipe, people and output material and exposes reusable custom resources", () => {
    const site = werkSite();
    const product = site.products.find((p) => p.id === "h2-a-c")!;
    const items = componentCatalog(site, product, empty).flatMap(
      (section) => section.items,
    );
    const equipment = items
      .filter((i) => i.icon === "equipment")
      .map((i) => i.part());
    for (const step of product.steps) {
      for (const id of step.machines) {
        const machine = site.assets.find((a) => a.id === id)!;
        const phases =
          recipeFor(machine, product.id, step.id)?.phases ?? step.phases;
        const operation = equipment
          .flatMap((p) => p.blocks)
          .find((b) => b.assetId === id && b.id === step.id)!;
        expect(operation.people).toBe(machine.crew);
        expect(operation.materialId).toBe(step.outputMaterialId);
        expect(operation.states?.map((s) => s.minutes) ?? []).toEqual(
          phases.map((p) => Math.round(p.minutes)),
        );
      }
    }
    expect(equipment.some((p) => p.blocks[0].assetId === "lab")).toBe(true);
    expect(equipment.some((p) => p.blocks[0].assetId === "p1")).toBe(false);
    const ovens = equipment.filter((p) => p.resources?.[0]?.name === "Oven");
    expect(ovens).toHaveLength(1);
    expect(ovens[0].blocks[0].assetId).toBe(ovens[0].resources![0].id);
    const flows = componentCatalog(site, product, empty)
      .find((s) => s.name === "Product flows")!
      .items.map((i) => i.part().blocks[0]);
    expect(flows.some((b) => b.kind === "transport" && b.to === "lab")).toBe(
      true,
    );
    expect(
      flows.some((b) => b.kind === "message" && b.from === "lab" && b.signal),
    ).toBe(true);
  });

  it("runs starter processes with different inspection outcomes and emits a pickup confirmation", () => {
    const site = werkSite();
    const entries = componentCatalog(site, undefined, empty).flatMap(
      (s) => s.items,
    );
    const check = entries.find((i) => i.name === "Inspect a batch")!.part();
    for (const suspect of [true, false]) {
      const run = simulateProcess(site, check, { suspect });
      expect(run.complete).toBe(true);
      expect(run.steps.find((s) => s.blockId === "hold")!.state).toBe(
        suspect ? "done" : "skipped",
      );
      expect(run.steps.find((s) => s.blockId === "release")!.state).toBe(
        suspect ? "skipped" : "done",
      );
    }
    const supply = entries.find((i) => i.name === "Request material")!.part();
    const run = simulateProcess(site, supply);
    expect(run.complete).toBe(true);
    expect(run.events.some((e) => e.reason === "Signal · Load ready")).toBe(
      true,
    );
    expect(
      basicBlock("decision", "Decision").blocks[0].condition,
    ).toBeUndefined();
  });
});
