import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import {
  addFragment,
  flowBlock,
  fragment,
  productGraph,
} from "./process-library";
import { isProcessGraph, type ProcessGraph } from "./process-v7";
import { codedSite } from "./project-model";
import { parseProject } from "./storage";

describe("Product process studio", () => {
  it("keeps product operations, phases and material paths when starting a model", () => {
    const { site } = baselineV7Study();
    const product = site.products[0];
    const graph = productGraph(site, product);
    expect(isProcessGraph(graph)).toBe(true);
    for (const [index, step] of product.steps.entries()) {
      const id = step.machines[0];
      expect(graph.blocks[index].assetId).toBe(id);
      expect(graph.blocks[index].people).toBe(
        site.assets.find((a) => a.id === id)?.crew,
      );
    }
    expect(graph.edges).toHaveLength(product.links.length);
    expect(graph.blocks.map((b) => b.id)).toEqual(
      product.steps.map((s) => s.id),
    );
    expect(graph.blocks[0].states?.[0].name).toBeTruthy();
    site.workflows = [
      { id: "wf", name: "Trial", productId: product.id, graph },
    ];
    expect(
      parseProject(JSON.stringify(codedSite(site))).workflows![0].productId,
    ).toBe(product.id);
  });
  it("copies nested groups, their state machines and internal transitions without cross-model links", () => {
    const { site } = baselineV7Study();
    const source = site.workflows![0].graph;
    const original = structuredClone(source);
    const part = fragment(source, "g:prep");
    expect(part.groups.length).toBeGreaterThan(1);
    expect(part.edges.length).toBeGreaterThan(0);
    const target: ProcessGraph = {
      groups: [{ id: "new", name: "Receiving" }],
      edges: [],
      blocks: [],
    };
    const copy = addFragment(target, part, "new")!.graph;
    const ids = new Set(copy.blocks.map((b) => b.id));
    expect(copy.edges.every((e) => ids.has(e.from) && ids.has(e.to))).toBe(
      true,
    );
    expect(source.blocks.some((b) => ids.has(b.id))).toBe(false);
    expect(copy.groups.find((g) => g.name === "Preparation")?.parentId).toBe(
      "new",
    );
    copy.blocks[0].name = "Changed only here";
    expect(source).toEqual(original);
    const again = addFragment(copy, part, "new")!.graph;
    expect(isProcessGraph(again)).toBe(true);
    expect(again.resources).toEqual(copy.resources);
  });
  it("can connect a product notification after a selected block", () => {
    const { site } = baselineV7Study();
    const graph = site.workflows![0].graph;
    const message = flowBlock({
      id: "old",
      kind: "information",
      name: "Batch ready",
      channel: "digital",
      from: { assetId: "M2" },
      to: { role: "Lab" },
      minutes: 3,
    });
    const result = addFragment(
      graph,
      { blocks: [message], edges: [], groups: [] },
      undefined,
      graph.blocks[0],
    )!;
    expect(result.graph.edges.at(-1)).toMatchObject({
      from: graph.blocks[0].id,
      to: result.first,
      kind: "information",
    });
    expect(result.graph.blocks.at(-1)).toMatchObject({
      signal: "Batch ready",
      minutes: 3,
      kind: "message",
      from: "M2",
      to: "Lab",
    });
  });
});
