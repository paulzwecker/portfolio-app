import { testsAt } from "./inspection-triggers";
import { uid, type Product, type Site } from "./model";
import { duplicateProduct } from "./process-helpers";
import { productGraph } from "./process-library";
import { isProcessGraph, type ProcessGraph } from "./process-v7";
import { exampleInspection } from "./sample-plan";
import { supportSettings } from "./support";
import type { WeekRoute } from "./week-model";
import { weekRoutes } from "./week-routes";
import {
  productionModel,
  workflowProduct,
  type Workflow,
} from "./werk-process";

export type ProductStarter =
  | { kind: "blank" }
  | { kind: "copy"; productId: string; routeId?: string; modelId?: string }
  | { kind: "prepreg"; productId: string; routeId: string };

// Model one delivery for one new batch. Use the same receipt checks and
// transfer times as the site, with an example check for unconfigured sites.
function prepregGraph(site: Site, route: WeekRoute): ProcessGraph {
  const graph = productionModel(site, route);
  // Scheduling can happen independently. A schedule alone cannot release
  // this batch if its incoming lot never reaches storage.
  graph.blocks.find((b) => b.id === "order")!.inputRequired = true;
  // Reuse the production blocks and their stable IDs for weekly timing trials.
  const press = graph.groups.find((g) => g.id === "press")!;
  press.parentId = undefined;
  press.name = "Tape production";
  graph.groups.find((g) => g.id === "finish")!.name = "Slitting and shipping";
  // The roll itself comes from the tape line. A lab result can release
  // the transfer but cannot replace the physical roll.
  const report = graph.edges.find(
    (e) => e.from === "masterQcReport" && e.to === "master",
  );
  if (report) {
    report.kind = "information";
    graph.edges.push({ from: "tape", to: "master", kind: "material" });
  }
  const { intake, supply } = supportSettings(site);
  const { mixRecipe, lab } = route.upper;
  const ingredients = new Set(mixRecipe.inputs.map((i) => i.materialId));
  const checks = (site.materials ?? []).flatMap((material) =>
    ingredients.has(material.id) &&
    material.inspection &&
    testsAt(material.inspection, "receipt")
      ? [{ id: material.id, name: material.name, plan: material.inspection }]
      : [],
  );
  const receiving = uid();
  const staging = graph.blocks.find((b) => b.id === "direct")!;
  const testLab =
    lab?.id ??
    site.assets.find((a) => a.kind === "lab")?.id ??
    graph.resources!.find((r) => r.name === "Test station")!.id;
  graph.resources!.push({ id: receiving, name: "Receiving dock", capacity: 1 });
  const groupId = "incoming";
  graph.groups.unshift({ id: groupId, name: "Receipt and release" });
  graph.blocks.unshift({
    id: "receipt",
    groupId,
    kind: "event",
    name: "Raw materials received",
  });
  const tests = checks.length
    ? checks
    : [
        {
          id: undefined,
          name: "Incoming lot · example",
          plan: exampleInspection(),
        },
      ];
  for (const [i, { id: materialId, name, plan }] of tests.entries()) {
    const groupId = "inspection" + i;
    graph.groups.push({
      id: groupId,
      parentId: "incoming",
      name: name.slice(0, 240),
    });
    const sample = groupId + "Sample",
      move = groupId + "Move",
      notice = groupId + "Notice",
      schedule = groupId + "Schedule",
      test = groupId + "Test",
      report = groupId + "Report";
    graph.blocks.push(
      {
        id: sample,
        groupId,
        kind: "activity",
        name: "Take sample",
        owner: "Lab",
        people: plan.people,
        minutes: plan.sampling,
        materialId,
      },
      {
        id: move,
        groupId,
        kind: "transport",
        name: "Bring sample to lab",
        owner: "Warehouse",
        from: receiving,
        to: testLab,
        minutes: intake.transport,
        people: 1,
        materialId,
      },
      {
        id: notice,
        groupId,
        kind: "message",
        name: "Request lab test",
        owner: "Warehouse",
        from: receiving,
        to: testLab,
        signal: groupId + "-requested",
        minutes: intake.notice,
      },
      {
        id: schedule,
        groupId,
        kind: "activity",
        name: "Schedule test",
        owner: "Lab",
        minutes: intake.scheduling,
      },
      {
        id: test,
        groupId,
        kind: "activity",
        name: plan.method.slice(0, 240),
        owner: "Lab",
        assetId: testLab,
        minutes: plan.measurement,
        materialId,
      },
      {
        id: report,
        groupId,
        kind: "message",
        name: "Send result to QA",
        owner: "Lab",
        from: testLab,
        to: "QA",
        signal: groupId + "-result",
        minutes: intake.feedback,
      },
    );
    graph.edges.push(
      {
        from: "receipt",
        to: sample,
        kind: "material",
        name: name.slice(0, 240),
      },
      { from: sample, to: move, kind: "material" },
      { from: sample, to: notice, kind: "information" },
      { from: move, to: schedule, kind: "material" },
      { from: notice, to: schedule, kind: "information" },
      { from: schedule, to: test, kind: "control" },
      { from: test, to: report, kind: "information" },
      { from: report, to: "incomingCheck", kind: "information" },
    );
  }
  // Only the release branch enables storage and production. A direct edge
  // from receipt to storage would also start the batch after a QA hold.
  graph.blocks.push(
    {
      id: "incomingCheck",
      groupId,
      kind: "decision",
      name: "Incoming lot on hold?",
      condition: "signal",
      value: "incoming-hold",
    },
    {
      id: "quarantine",
      groupId,
      kind: "message",
      name: "Quarantine lot and notify purchasing",
      owner: "Quality",
      signal: "lot-quarantined",
      hold: true,
      minutes: intake.feedback,
    },
    {
      id: "release",
      groupId,
      kind: "message",
      name: "Release raw materials",
      owner: "Quality",
      signal: "lot-released",
      from: "QA",
      to: receiving,
      minutes: intake.feedback,
    },
    {
      id: "putAway",
      groupId,
      kind: "transport",
      name: "Store raw materials",
      owner: "Warehouse",
      from: receiving,
      to: staging.from,
      assetId: staging.assetId,
      people: 1,
      minutes: supply.travel,
    },
  );
  graph.edges.push(
    { from: "incomingCheck", to: "quarantine", kind: "control", when: "yes" },
    { from: "incomingCheck", to: "release", kind: "control", when: "no" },
    { from: "release", to: "putAway", kind: "information" },
    { from: "putAway", to: "order", kind: "material", name: "Released stock" },
  );
  return graph;
}

// Keep hand-edited blocks, transitions and positions when copying a model.
// A product-only graph uses operation IDs. A route model has stable block IDs.
function copyGraph(model: Workflow, source: Product, product: Product) {
  const graph = structuredClone(model.graph);
  const ids = new Map(source.steps.map((s, i) => [s.id, product.steps[i].id]));
  const link = (id: string) => (model.routeId ? id : (ids.get(id) ?? id));
  const sharedBlocks = new Set<string>();
  for (const group of graph.groups) {
    for (const member of group.shared?.members ?? []) {
      if (graph.blocks.some((b) => b.id === member.id)) {
        sharedBlocks.add(member.id);
        member.id = link(member.id);
      }
    }
  }
  for (const block of graph.blocks) {
    const shared = sharedBlocks.has(block.id);
    block.id = link(block.id);
    if (shared) continue;
    for (const rule of [block, ...(block.states ?? [])])
      if (rule.condition === "product" && rule.value === source.id)
        rule.value = product.id;
  }
  for (const edge of graph.edges) {
    edge.from = link(edge.from);
    edge.to = link(edge.to);
  }
  return graph;
}

export function startProduct(
  site: Site,
  name: string,
  starter: ProductStarter,
) {
  name = name.trim();
  if (!name) return "Enter a product name.";
  if (
    site.products.some(
      (p) => p.name.trim().toLowerCase() === name.toLowerCase(),
    )
  )
    return "This product name is already in use.";
  if ((site.workflows?.length ?? 0) >= 64)
    return "Remove a process model before adding another product.";
  let next: Site;
  let graph: ProcessGraph;
  let route: WeekRoute | undefined;
  if (starter.kind === "blank") {
    const product: Product = { id: uid(), name, steps: [], links: [] };
    next = { ...site, products: [...site.products, product] };
    graph = { groups: [], blocks: [], edges: [] };
  } else {
    const source = site.products.find((p) => p.id === starter.productId);
    if (!source) return "Choose a base product.";
    next = duplicateProduct(site, source, name);
    const product = next.products.at(-1)!;
    const routes = weekRoutes(next).routes;
    const model =
      starter.kind === "copy" && starter.modelId
        ? site.workflows?.find(
            (w) =>
              w.id === starter.modelId &&
              workflowProduct(w, routes) === source.id,
          )
        : undefined;
    if (starter.kind === "copy" && starter.modelId && !model)
      return "Choose a model for this product.";
    const routeId = model?.routeId ?? starter.routeId;
    if (routeId !== undefined) {
      // duplicateProduct generates new IDs for all steps and flows. It
      // preserves their ordering, including parallel transfer alternatives.
      const original = routes.filter((r) => r.upper.product.id === source.id);
      const copies = routes.filter((r) => r.upper.product.id === product.id);
      route = copies[original.findIndex((r) => r.id === routeId)];
      if (!route || copies.length !== original.length)
        return "Choose an available route for this product.";
    }
    if (model) graph = copyGraph(model, source, product);
    else if (!route) graph = productGraph(next, product);
    else
      graph =
        starter.kind === "prepreg"
          ? prepregGraph(next, route)
          : productionModel(next, route);
  }
  if (!isProcessGraph(graph))
    return "The process exceeds the model limits. Start with a blank canvas.";
  const productId = next.products.at(-1)!.id;
  const model: Workflow = {
    id: uid(),
    name,
    graph,
    productId,
    routeId: route?.id,
  };
  return {
    site: { ...next, workflows: [...(site.workflows ?? []), model] },
    productId,
    modelId: model.id,
  };
}
