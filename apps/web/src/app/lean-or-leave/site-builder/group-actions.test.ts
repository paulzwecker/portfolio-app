import { describe, expect, it } from "vitest";
import {
  duplicateGroup,
  endpointNames,
  groupRemoval,
  linkCopy,
} from "./group-actions";
import { materialFlow } from "./material-flow";
import type { ProcessGraph } from "./process-v7";
import { validLinks } from "./shared-process";
import type { WeekPlan } from "./week-model";
import { werkSite } from "./werk-v7";

function fixture() {
  const site = werkSite();
  const graph: ProcessGraph = {
    groups: [
      { id: "store", name: "Stores" },
      { id: "check", name: "Lab check", parentId: "store" },
      { id: "prep", name: "Preparation" },
    ],
    blocks: [
      { id: "order", name: "Order released", kind: "event" },
      { id: "receive", name: "Receive", kind: "activity", groupId: "store" },
      {
        id: "test",
        name: "Inspect",
        kind: "activity",
        groupId: "check",
        assetId: "bench",
      },
      { id: "mix", name: "Mix", kind: "activity", groupId: "prep" },
    ],
    edges: [
      { from: "order", to: "receive" },
      { from: "receive", to: "test" },
      { from: "test", to: "mix" },
      { from: "order", to: "mix" },
    ],
    resources: [{ id: "bench", name: "Bench", capacity: 1 }],
  };
  site.workflows = [{ id: "workflow", name: "Product", graph }];
  const plan: WeekPlan = {
    campaign: 1,
    orders: [
      {
        id: "A1",
        batches: 1,
        release: 0,
        due: 60,
        priority: 1,
        routeId: "route",
        process: {
          modelId: "other",
          stage: "receiving",
          groupId: "store",
          releaseId: "test",
        },
        additionalProcesses: [
          {
            modelId: "workflow",
            stage: "receiving",
            groupId: "store",
            releaseId: 'out:["test","mix",null]',
          },
        ],
      },
    ],
  };
  return { graph, site, plan, root: graph.groups[0] };
}

describe("Process group actions", () => {
  it("previews the complete subtree and removes it without a bypass, resource deletion or mutation", () => {
    const { graph, site, root } = fixture();
    const before = structuredClone(graph);
    const review = groupRemoval(graph, root, site, "workflow");
    expect(review.reasons).toEqual([]);
    expect(review.part.groups.map((g) => g.id)).toEqual(["store", "check"]);
    expect(review.part.blocks.map((b) => b.id)).toEqual(["receive", "test"]);
    expect(review.part.edges).toEqual([graph.edges[1]]);
    expect(review.crossing).toEqual([graph.edges[0], graph.edges[2]]);
    expect(review.graph.edges).toEqual([graph.edges[3]]);
    expect(review.graph.groups).toEqual([graph.groups[2]]);
    expect(review.graph.resources).toEqual(graph.resources);
    expect(graph).toEqual(before);
  });
  it("protects Plan group references, contained work and selected release ports across the group boundary", () => {
    const { graph, site, plan, root } = fixture();
    for (const group of graph.groups) {
      const review = groupRemoval(graph, group, site, "workflow", plan);
      expect(review.reasons).toHaveLength(1);
      expect(review.reasons[0]).toContain("order A1");
      expect(!!review.ungroupIssue).toBe(group === root);
    }
    expect(groupRemoval(graph, root, site, "unrelated", plan).reasons).toEqual(
      [],
    );
  });
  it("protects receiving and issue groups of the same active inventory", () => {
    const { site } = fixture();
    const graph = materialFlow(site);
    site.workflows![0].graph = graph;
    site.inventory = [
      {
        modelId: "workflow",
        inventoryId: "inventory",
        groupId: "receiving",
        materialId: "base",
        locationId: "stock",
        releaseId: "putaway",
      },
    ];
    for (const group of graph.groups) {
      const review = groupRemoval(graph, group, site, "workflow");
      expect(review.reasons[0]).toContain("Disconnect");
      expect(review.ungroupIssue).toContain("Disconnect");
    }
  });
  it("protects a custom approval inside a linked purchase path", () => {
    const { site } = fixture();
    const graph = materialFlow(site);
    site.workflows![0].graph = graph;
    site.inventory = [
      {
        modelId: "workflow",
        inventoryId: "inventory",
        groupId: "receiving",
        materialId: "base",
        locationId: "stock",
        releaseId: "putaway",
      },
    ];
    const group = { id: "approval", name: "Purchasing", parentId: "flow" };
    graph.groups.push(group);
    graph.blocks.push({
      id: "authorize",
      name: "Approve purchase",
      kind: "activity",
      minutes: 15,
      groupId: group.id,
    });
    graph.edges.find((e) => e.to === "purchase")!.to = "authorize";
    graph.edges.push({ from: "authorize", to: "purchase" });
    expect(groupRemoval(graph, group, site, "workflow").reasons[0]).toContain(
      "Disconnect",
    );
  });
  it("copies ordinary steps independently without inheriting crossing edges or linked definitions", () => {
    const { graph, site, root } = fixture();
    const result = linkCopy(graph, root, site);
    if (typeof result === "string") throw Error(result);
    const instance = result.graph.groups.find((g) => g.id === result.root)!;
    const duplicate = duplicateGroup(result.graph, instance)!;
    expect(duplicate.graph.groups.at(-2)?.shared).toBeUndefined();
    expect(duplicate.graph.edges).toHaveLength(graph.edges.length + 2);
    duplicate.graph.blocks.at(-1)!.name = "Edited here";
    expect(result.graph.blocks.at(-1)?.name).toBe("Inspect");
    expect(
      endpointNames(result.graph).get(result.graph.blocks.at(-1)!.id),
    ).toBe("Stores › Lab check › Inspect (2)");
    expect(validLinks(duplicate.graph, result.site.processComponents!)).toBe(
      true,
    );
  });
  it("removes one instance, keeps the library and other uses, and protects order references inside shared edits", () => {
    const { graph, site, root, plan } = fixture();
    const result = linkCopy(graph, root, site);
    if (typeof result === "string") throw Error(result);
    const copy = result.graph.groups.find((g) => g.id === result.root)!;
    const def = result.site.processComponents![0];
    result.site.workflows![0].graph = result.graph;
    const draft = groupRemoval(
      def.graph,
      def.graph.groups[0],
      result.site,
      undefined,
      plan,
      def.id,
    );
    expect(draft.sharedUses).toBe(2);
    expect(draft.reasons[0]).toContain("order A1");
    const review = groupRemoval(
      result.graph,
      copy,
      result.site,
      "workflow",
      plan,
    );
    expect(review.reasons).toEqual([]);
    expect(review.graph.blocks).toEqual(graph.blocks);
    expect(review.graph.edges).toEqual(graph.edges);
    expect(review.graph.groups[0].shared?.componentId).toBe(def.id);
    expect(validLinks(review.graph, [def])).toBe(true);
  });
  it("also handles an empty nested group", () => {
    const { graph, site } = fixture();
    const root = { id: "empty", name: "Unused", parentId: "store" };
    graph.groups.push(root);
    const copy = duplicateGroup(graph, root)!;
    expect(copy.graph.groups.at(-1)?.parentId).toBe("store");
    const removal = groupRemoval(copy.graph, copy.graph.groups.at(-1)!, site);
    expect(removal.graph).toEqual(graph);
  });
});
