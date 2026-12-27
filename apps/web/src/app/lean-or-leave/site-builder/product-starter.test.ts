import { describe, expect, it } from "vitest";
import { productGraph } from "./process-library";
import { simulateProcess, validateProcess } from "./process-v7";
import { startProduct } from "./product-starter";
import { codedSite } from "./project-model";
import { parseProject } from "./storage";
import { weekRoutes } from "./week-routes";
import { werkSite } from "./werk-v7";

function create(...args: Parameters<typeof startProduct>) {
  const result = startProduct(...args);
  if (typeof result === "string") throw new Error(result);
  const site = parseProject(JSON.stringify(codedSite(result.site)));
  const product = site.products.find((p) => p.id === result.productId)!;
  const model = site.workflows!.find((w) => w.id === result.modelId)!;
  expect(model.productId).toBe(product.id);
  return { site, product, model };
}

describe("New product", () => {
  it("keeps the original site intact and runs the chosen prepreg route from receipt to shipment", () => {
    const source = werkSite();
    const before = structuredClone(source);
    const route = weekRoutes(source).routes.find(
      (r) => r.upper.mixer.id === "M2" && r.tape.id === "T2",
    )!;
    const { site, product, model } = create(source, "  Vega  ", {
      kind: "prepreg",
      productId: route.upper.product.id,
      routeId: route.id,
    });
    expect(source).toEqual(before);
    expect(product.name).toBe("Vega");
    expect(product.id).not.toBe(route.upper.product.id);
    expect(model.routeId).not.toBe(route.id);
    const copied = weekRoutes(site).routes.find((r) => r.id === model.routeId)!;
    expect(copied.upper.product.id).toBe(product.id);
    expect(copied.upper.mixer.id).toBe("M2");
    expect(copied.tape.id).toBe("T2");
    const { graph } = model;
    expect(validateProcess(site, graph)).toEqual([]);
    const run = simulateProcess(site, graph, {
      productId: product.id,
      shift: "Früh",
      crewLimit: 4,
    });
    expect(run.issues).toEqual([]);
    expect(run.complete).toBe(true);
    const step = (id: string) => run.steps.find((s) => s.blockId === id)!;
    const sequence = [
      "receipt",
      "inspection0Sample",
      "inspection0Test",
      "inspection0Report",
      "release",
      "putAway",
      "mix",
      "upper",
      "lower",
      "tape",
      "slit",
      "send",
    ];
    for (const [i, id] of sequence.entries()) {
      expect(step(id).state).toBe("done");
      if (i)
        expect(step(id).start).toBeGreaterThanOrEqual(
          step(sequence[i - 1]).end!,
        );
    }
    expect(step("tape").start).toBeGreaterThanOrEqual(
      Math.max(
        step("topRoll").end!,
        step("bottomRoll").end!,
        step("creel").end!,
      ),
    );
    expect(step("send").end).toBe(run.duration);
  });

  it("waits for all reports and prevents mixing or shipping a quarantined delivery", () => {
    const plant = werkSite();
    const route = weekRoutes(plant).routes[0];
    plant.materials!.find((m) => m.id === "add")!.inspection!.measurement = 120;
    const { site, product, model } = create(plant, "Orion", {
      kind: "prepreg",
      productId: route.upper.product.id,
      routeId: route.id,
    });
    const run = simulateProcess(site, model.graph, {
      productId: product.id,
      crewLimit: 4,
      signals: ["incoming-hold"],
    });
    expect(run.issues).toEqual([]);
    const step = (id: string) => run.steps.find((s) => s.blockId === id)!;
    const reports = model.graph.edges.filter((e) => e.to === "incomingCheck");
    expect(reports).toHaveLength(
      new Set(route.upper.mixRecipe.inputs.map((i) => i.materialId)).size,
    );
    expect(
      model.graph.blocks.find(
        (b) => b.assetId === "lab" && b.materialId === "add",
      )?.minutes,
    ).toBe(120);
    expect(step("incomingCheck").start).toBe(
      Math.max(...reports.map((e) => step(e.from).end!)),
    );
    expect(step("quarantine").state).toBe("done");
    expect(step("planned").state).toBe("done");
    for (const id of ["putAway", "order", "mix", "send"])
      expect(step(id).state).toBe("skipped");
  });

  it("copies operation references, positions and product conditions for existing models", () => {
    const plant = werkSite();
    const base = plant.products[0];
    const graph = productGraph(plant, base);
    graph.blocks[0].position = { x: 22, y: 51 };
    Object.assign(graph.blocks[0].states![0], {
      condition: "product",
      value: base.id,
    });
    plant.workflows!.push({
      id: "edited",
      name: "Edited",
      graph,
      productId: base.id,
    });
    const { site, product, model } = create(plant, "Apollo", {
      kind: "copy",
      productId: base.id,
      modelId: "edited",
    });
    expect(model.graph.blocks[0]).toMatchObject({
      id: product.steps[0].id,
      position: { x: 22, y: 51 },
    });
    expect(model.graph.blocks[0].states![0].value).toBe(product.id);
    expect(graph.blocks[0].states![0].value).toBe(base.id);
    expect(validateProcess(site, model.graph)).toEqual([]);
  });

  it("supports an empty plant and prevents partial creation with ambiguous names or stale routes", () => {
    const empty = {
      name: "Empty",
      width: 500,
      height: 300,
      assets: [],
      products: [],
      people: [],
    };
    const { site, model } = create(empty, "Alpha", { kind: "blank" });
    expect(model.graph).toEqual({ groups: [], blocks: [], edges: [] });
    expect(startProduct(site, " alpha ", { kind: "blank" })).toMatch(/in use/);
    const { site: copy } = create(site, "Beta", {
      kind: "copy",
      productId: site.products[0].id,
    });
    expect(copy.products).toHaveLength(2);
    expect(
      startProduct(site, "New", {
        kind: "prepreg",
        productId: site.products[0].id,
        routeId: "obsolete",
      }),
    ).toMatch(/route/);
    expect(site.products).toHaveLength(1);
  });
});
