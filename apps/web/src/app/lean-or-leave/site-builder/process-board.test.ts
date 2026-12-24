import { describe, expect, it } from "vitest";
import type { Site, Step } from "./model";
import {
  editProduct,
  operationIds,
  projectedProcess,
  projectionId,
  putWorkflow,
  sampleStructureChanged,
} from "./process-board";
import { simulateProcess, validateProcess } from "./process-v7";
import { parseProject } from "./storage";
import { weekRoutes } from "./week-routes";
import { werkSite } from "./werk-v7";

function selected(site: Site) {
  const routes = weekRoutes(site).routes;
  const model = site.workflows![0];
  const route = routes.find((r) => r.id === model.routeId)!;
  return { routes, route, model, product: route.upper.product };
}

describe("Product canvas", () => {
  it("only projects a full production route for V7 and reserves a collision-free ID", () => {
    const site = werkSite();
    const product = site.products[0];
    const routes = weekRoutes(site).routes;
    const id = "product/" + product.id;
    site.workflows![0].id = id;
    const before = structuredClone(site);
    const model = projectedProcess(site, product, routes);
    expect(model.routeId).toBeTruthy();
    expect(model.id).toBe(projectionId(site, product.id));
    expect(model.id).not.toBe(id);
    expect(site).toEqual(before);
    const saved = putWorkflow(site, model);
    expect(saved.workflows![0]).toEqual(before.workflows![0]);
    expect(saved.workflows!.at(-1)).toEqual(model);
    const legacy = projectedProcess(
      { ...site, weekProfile: undefined },
      product,
      routes,
    );
    expect(legacy.graph.blocks.map((b) => b.id)).toEqual(
      product.steps.map((s) => s.id),
    );
    product.steps[0].position = { x: 23, y: 45 };
    expect(
      projectedProcess(site, product, routes).graph.blocks[0].position,
    ).toEqual({ x: 23, y: 45 });
  });

  it("refreshes transfer times after a flow edit but preserves overrides and layout", () => {
    const site = werkSite();
    const { routes, route, product, model } = selected(site);
    const top = model.graph.blocks.find((b) => b.id === "topRoll")!;
    top.minutes = 39;
    top.position = { x: 300, y: 125 };
    const flows = product.flows!.map((f) =>
      "assetId" in f.from &&
      f.from.assetId === route.upper.film.id &&
      "assetId" in f.to &&
      f.to.assetId === route.tape.id
        ? { ...f, minutes: 90 }
        : f,
    );
    const next = editProduct(site, { ...product, flows }, routes);
    const { graph } = next.workflows![0];
    expect(graph.blocks.find((b) => b.id === "topRoll")).toEqual(top);
    expect(graph.blocks.find((b) => b.id === "bottomRoll")?.minutes).toBe(90);
    expect(model.graph.blocks.find((b) => b.id === "bottomRoll")?.minutes).toBe(
      route.filmMove,
    );
    expect(next.workflows![1]).toBe(site.workflows![1]);
  });

  it("retains product ownership when a route-only model loses a transfer", () => {
    const site = werkSite();
    const { routes, product, model } = selected(site);
    expect(model.productId).toBeUndefined();
    const next = editProduct(site, { ...product, flows: [] }, routes);
    expect(weekRoutes(next).routes.some((r) => r.id === model.routeId)).toBe(
      false,
    );
    expect(next.workflows![0]).toMatchObject({
      ...model,
      productId: product.id,
    });
  });

  it("keeps an extra operation editable on a detailed route and cleans up its links", () => {
    const site = werkSite();
    const { routes, route, product, model } = selected(site);
    const extra: Step = {
      id: "extra",
      kind: "rewinder",
      name: "Rewind",
      inputs: [],
      phases: [],
      machines: [],
      rework: [],
    };
    product.steps.push(extra);
    model.graph.blocks.push({
      id: extra.id,
      kind: "activity",
      name: extra.name,
    });
    const updated = editProduct(
      site,
      {
        ...product,
        steps: product.steps.map((s) =>
          s === extra
            ? { ...s, machines: ["U1"], phases: [{ name: "Run", minutes: 60 }] }
            : s,
        ),
        links: [
          ...product.links,
          { from: route.slitStep.id, to: extra.id, pairs: [] },
        ],
      },
      routes,
    );
    const current = selected(parseProject(JSON.stringify(updated)));
    const graph = current.model.graph;
    expect(operationIds(current.product, current.route).get("extra")).toBe(
      "extra",
    );
    expect(graph.blocks.find((b) => b.id === "extra")).toMatchObject({
      assetId: "U1",
      people: site.assets.find((a) => a.id === "U1")!.crew,
      states: [{ minutes: 60 }],
    });
    expect(graph.edges).toContainEqual({
      from: "slit",
      to: "extra",
      kind: "material",
    });
    expect(validateProcess(updated, graph)).toEqual([]);
    const removed = editProduct(
      updated,
      {
        ...current.product,
        steps: current.product.steps.filter((s) => s.id !== extra.id),
        links: current.product.links.filter((e) => e.to !== extra.id),
      },
      current.routes,
    );
    expect(
      removed.workflows![0].graph.blocks.some((b) => b.id === "extra"),
    ).toBe(false);
    expect(removed.workflows![0].graph.edges).toEqual(model.graph.edges);
  });

  it("removes and restores generated sample paths without bypassing upstream production", () => {
    const site = werkSite();
    const { routes, product } = selected(site);
    const removed = editProduct(
      site,
      {
        ...product,
        steps: product.steps.map((s) => ({ ...s, sample: undefined })),
      },
      routes,
    );
    const off = selected(removed);
    expect(sampleStructureChanged(removed, off.model, off.route)).toBe(false);
    expect(off.model.graph.blocks.some((b) => b.id === "topSample")).toBe(
      false,
    );
    expect(off.model.graph.edges).toContainEqual(
      expect.objectContaining({ from: "slit", to: "decision" }),
    );
    const restored = editProduct(removed, product, off.routes);
    const on = selected(restored);
    expect(sampleStructureChanged(restored, on.model, on.route)).toBe(false);
    expect(on.model.graph.blocks.some((b) => b.id === "topSample")).toBe(true);
    for (const s of [removed, restored]) {
      const run = simulateProcess(s, s.workflows![0].graph, {
        productId: product.id,
        crewLimit: 4,
      });
      expect(run.issues).toEqual([]);
      expect(run.steps.find((step) => step.blockId === "send")?.state).toBe(
        "done",
      );
    }
  });

  it("retains custom lab wiring when a sample is disabled and flags the difference", () => {
    const site = werkSite();
    const { model, product, route, routes } = selected(site);
    model.graph.blocks.push({
      id: "audit",
      name: "Audit result",
      kind: "event",
    });
    model.graph.edges.push({
      from: "topReport",
      to: "audit",
      kind: "information",
    });
    const changed = editProduct(
      site,
      {
        ...product,
        steps: product.steps.map((s) =>
          s.id === route.upper.filmStep.id ? { ...s, sample: undefined } : s,
        ),
      },
      routes,
    );
    const current = selected(changed);
    expect(sampleStructureChanged(changed, current.model, current.route)).toBe(
      true,
    );
    expect(current.model.graph).toEqual(model.graph);
    expect(validateProcess(changed, current.model.graph)).toEqual([]);
  });
});
