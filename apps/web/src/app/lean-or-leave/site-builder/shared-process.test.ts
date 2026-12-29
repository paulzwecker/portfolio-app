import { describe, it, expect } from "vitest";
import {
  simulateProcess,
  type ProcessGraph,
  type ProcessComponent,
} from "./process-v7";
import {
  bindStep,
  definitionOf,
  detach,
  insertShared,
  linkSource,
  matchCopy,
  receivingExample,
  updateShared,
  usesOf,
  validLinks,
} from "./shared-process";
import { werkSite } from "./werk-v7";
import { codedSite, normalizeDocument } from "./project-model";
import { parseProject } from "./storage";
import { startProduct } from "./product-starter";
import { weekRoutes } from "./week-routes";

function ok<T>(value: T | string): T {
  if (typeof value === "string") throw new Error(value);
  return value;
}
const empty: ProcessGraph = { groups: [], blocks: [], edges: [] };
function example() {
  const site = werkSite();
  const def = receivingExample(site);
  site.processComponents = [def];
  const workflows = ["Alpha", "Beta", "Gamma"].map((name, i) => {
    const { graph, root } = ok(
      insertShared(empty, def, undefined, { x: 10 * i, y: 50 }),
    );
    const group = graph.groups.find((g) => g.id === root)!;
    const store = graph.blocks.find((b) => b.kind === "transport")!;
    graph.blocks.push({ id: "next", name: "Dispatch", kind: "event" });
    graph.edges.push({ from: store.id, to: "next", kind: "material" });
    return {
      id: name,
      name,
      productId: site.products[i].id,
      graph: i === 2 ? detach(graph, group) : graph,
    };
  });
  site.workflows = workflows;
  return { site, def, workflows };
}

function addCheck(before: ProcessComponent) {
  const def = structuredClone(before);
  def.graph.edges.find((e) => e.to === "store")!.to = "review";
  def.graph.blocks.push({
    id: "review",
    kind: "activity",
    name: "Check documents",
    minutes: 20,
    people: 1,
  });
  def.graph.edges.push({ from: "review", to: "store", kind: "control" });
  return def;
}

describe("shared processes", () => {
  it("propagates a real 20-minute check to two products in one atomic edit, including after reload", () => {
    const { site, def, workflows } = example();
    const first = workflows[0];
    const materialId = "h1";
    const to = site.assets.find((a) => a.kind === "freezer")!.id;
    const incompatible = ok(
      bindStep(first.graph, first.graph.groups[0], def, {
        key: "store",
        materialId: "base",
        to,
      }),
    );
    expect(simulateProcess(site, incompatible).issues).toContain(
      "Put into storage · Material for TK is not approved.",
    );
    first.graph = ok(
      bindStep(first.graph, first.graph.groups[0], def, {
        key: "store",
        materialId,
        to,
      }),
    );
    const original = structuredClone(site);
    const updated = ok(
      updateShared(
        normalizeDocument({ site: codedSite(site) }).site,
        addCheck(def),
      ),
    );
    const loaded = parseProject(JSON.stringify(updated));
    expect(usesOf(loaded, def.id)).toHaveLength(2);
    expect(site).toEqual(original);
    for (const [i, w] of loaded.workflows!.entries()) {
      const prior = workflows[i].graph;
      const store = w.graph.blocks.find((b) => b.kind === "transport")!;
      expect(store.id).toBe(
        prior.blocks.find((b) => b.kind === "transport")!.id,
      );
      expect(store.materialId).toBe(i === 0 ? materialId : undefined);
      expect(store.to).toBe(i === 0 ? to : def.graph.resources![1].id);
      expect(w.graph.groups[0].position).toEqual({ x: i * 10, y: 50 });
      expect(w.graph.edges).toContainEqual({
        from: store.id,
        to: "next",
        kind: "material",
      });
      const baseline = simulateProcess(site, prior, { crewLimit: 4 });
      const result = simulateProcess(loaded, w.graph, { crewLimit: 4 });
      expect(result.issues).toEqual([]);
      expect(result.complete).toBe(true);
      expect(result.duration - baseline.duration).toBe(i === 2 ? 0 : 20);
      const hold = simulateProcess(loaded, w.graph, {
        signals: ["incoming-hold"],
      });
      expect(hold.steps.find((s) => s.blockId === "next")!.state).toBe(
        "skipped",
      );
    }
  });

  it("keeps ownership and separate IDs with two uses on one canvas", () => {
    const { site, workflows, def } = example();
    const graph = ok(insertShared(workflows[0].graph, def)).graph;
    workflows[0].graph = graph;
    const next = ok(updateShared(site, addCheck(def)));
    const first = next.workflows![0].graph;
    expect(validLinks(first, next.processComponents!)).toBe(true);
    const checks = first.blocks.filter((b) => b.name === "Check documents");
    expect(new Set(checks.map((b) => b.id)).size).toBe(2);
    expect(new Set(checks.map((b) => b.groupId)).size).toBe(2);
  });

  it("does not orphan external transitions, local parameters or partially update other uses", () => {
    const { site, workflows, def } = example();
    const next = structuredClone(def);
    next.graph.blocks = next.graph.blocks.filter((b) => b.id !== "store");
    next.graph.edges = next.graph.edges.filter((e) => e.to !== "store");
    expect(updateShared(site, next)).toMatch(/connects to the product/);
    expect(workflows[0].graph.blocks).toHaveLength(8);
    const graph = workflows[0].graph;
    workflows[0].graph = ok(
      bindStep(graph, graph.groups[0], def, {
        key: "store",
        materialId: site.materials![0].id,
      }),
    );
    expect(updateShared(site, next)).toMatch(/local settings/);
  });

  it("prevents forged ID maps and divergent step edits from replacing other blocks", () => {
    const { site, workflows } = example();
    const graph = workflows[0].graph;
    graph.groups[0].shared!.members[0].id = "next";
    expect(() => parseProject(JSON.stringify(site))).toThrow(/Function blocks/);
    const changed = example();
    changed.workflows[0].graph.blocks[0].name = "Not the definition";
    expect(() => parseProject(JSON.stringify(changed.site))).toThrow(
      /Function blocks/,
    );
  });

  it("lets a user adopt a nested group and explicitly reconnect a matching copy", () => {
    const { workflows, def } = example();
    const graph = workflows[2].graph;
    const root = graph.groups[0];
    const copy = matchCopy(graph, root, def)!;
    expect(copy.groups[0].shared?.componentId).toBe(def.id);
    expect(root.shared).toBeUndefined();
    const sub = graph.groups.find((g) => g.parentId === root.id)!;
    const definition = ok(definitionOf(graph, sub));
    const shared = linkSource(graph, sub, definition);
    expect(validLinks(shared, [definition])).toBe(true);
    expect(definitionOf(shared, root)).toMatch(/cannot contain/);
    graph.blocks[0].name = "Changed";
    expect(matchCopy(graph, root, def)).toBeUndefined();
  });

  it("shares the multi-material prepreg receipt without changing its external route or quarantine logic", () => {
    const site = werkSite();
    const route = weekRoutes(site).routes[0];
    const product = ok(
      startProduct(site, "Orion", {
        kind: "prepreg",
        routeId: route.id,
        productId: route.upper.product.id,
      }),
    );
    const original = product.site.workflows!.at(-1)!;
    const incoming = original.graph.groups.find((g) => g.id === "incoming")!;
    const def = ok(definitionOf(original.graph, incoming));
    original.graph = linkSource(original.graph, incoming, def);
    product.site.processComponents = [def];
    const second = ok(
      startProduct(product.site, "Other", {
        kind: "copy",
        productId: product.productId,
        modelId: original.id,
      }),
    );
    const next = structuredClone(def);
    next.graph.blocks.find((b) => b.id === "release")!.minutes = 32;
    const changed = ok(updateShared(second.site, next));
    const parsed = parseProject(JSON.stringify(changed));
    for (const { workflow } of usesOf(parsed, def.id)) {
      expect(
        workflow.graph.blocks.find((b) => b.id === "release")!.minutes,
      ).toBe(32);
      const result = simulateProcess(parsed, workflow.graph, {
        productId: workflow.productId,
        crewLimit: 4,
      });
      expect(result.issues).toEqual([]);
      expect(result.steps.find((s) => s.blockId === "send")!.state).toBe(
        "done",
      );
    }
  });
});

it("waits for the local sender when the same component is used twice", () => {
  const site = werkSite();
  const def: ProcessComponent = {
    id: "lab",
    name: "Inspection",
    graph: {
      groups: [],
      blocks: [
        {
          id: "notice",
          kind: "message",
          name: "Notice",
          minutes: 5,
          signal: "passed",
        },
        { id: "wait", kind: "wait", name: "Await results", signal: "passed" },
      ],
      edges: [],
    },
  };
  const a = ok(insertShared(empty, def)),
    b = ok(insertShared(a.graph, def));
  const graph = b.graph;
  graph.blocks.push({
    id: "later",
    kind: "activity",
    name: "Delayed test",
    minutes: 10,
  });
  const second = graph.blocks.filter((b) => b.groupId === graph.groups[1].id);
  graph.edges.push({ from: "later", to: second[0].id, kind: "control" });
  const result = simulateProcess(site, graph, {});
  expect(result.issues).toEqual([]);
  expect(result.steps.find((s) => s.blockId === second[1].id)?.start).toBe(15);
});
it("propagates shared resource capacity and protects the component name", () => {
  const { site, def } = example();
  const editor = structuredClone(def);
  editor.graph.resources![0].capacity = 4;
  const next = ok(updateShared(site, editor));
  expect(next.workflows!.map((w) => w.graph.resources![0].capacity)).toEqual([
    4, 4, 1,
  ]);
  site.processComponents!.push({ ...def, id: "second", name: "Other" });
  expect(updateShared(site, { ...def, name: "Other" })).toMatch(/unique/);
});
it("rejects orphaned destination overrides on import", () => {
  const { site, def, workflows } = example();
  const first = workflows[0];
  first.graph = ok(
    bindStep(first.graph, first.graph.groups[0], def, {
      key: "store",
      to: "removed",
    }),
  );
  expect(() => parseProject(JSON.stringify(site))).toThrow(/Function blocks/);
});
