import { setProducts, type Product, type Site } from "./model";
import { productGraph } from "./process-library";
import { clearStaleDuration } from "./process-duration";
import {
  isProcessGraph,
  type ProcessEdge,
  type ProcessGraph,
} from "./process-v7";
import { activeProductionSample } from "./sample-plan";
import type { WeekRoute } from "./week-model";
import { weekRoutes } from "./week-routes";
import { fromRoute, productionModel, type Workflow } from "./werk-process";

// A projection has a stable selection key, even if an imported model already
// uses that key. Prefixing leaves other products' namespaced keys untouched.
export function projectionId(site: Site, productId: string) {
  let id = "product/" + productId;
  while (site.workflows?.some((w) => w.id === id)) id = "_" + id;
  return id;
}

// Browsing and running a projection must never create a workflow or undo entry.
export function projectedProcess(
  site: Site,
  product: Product,
  routes: WeekRoute[],
): Workflow {
  const id = projectionId(site, product.id);
  const route = routes.find((r) => r.upper.product.id === product.id);
  if (
    site.weekProfile === "v7" &&
    route &&
    !product.steps.some((s) => s.position)
  ) {
    const included = new Set(routeOperations(route).values());
    if (product.steps.every((s) => included.has(s.id))) {
      return { ...fromRoute(site, route, id), productId: product.id };
    }
  }
  const graph = productGraph(site, product);
  graph.blocks = graph.blocks.map((b, i) => ({
    ...b,
    position: product.steps[i].position,
  }));
  return { id, name: product.name, productId: product.id, graph };
}

function routeOperations(route?: WeekRoute) {
  const ids = new Map<string, string>();
  if (route) {
    ids.set("mix", route.upper.mixStep.id);
    ids.set("upper", route.upper.filmStep.id);
    ids.set("lower", route.lower.filmStep.id);
    ids.set("tape", route.tapeStep.id);
    ids.set("slit", route.slitStep.id);
  }
  return ids;
}

export function operationIds(product: Product, route?: WeekRoute) {
  const ids = routeOperations(route);
  const mapped = new Set(ids.values());
  for (const s of product.steps)
    if (!ids.has(s.id) && !mapped.has(s.id)) ids.set(s.id, s.id);
  return ids;
}

export function putWorkflow(site: Site, model: Workflow): Site {
  const list = site.workflows ?? [];
  const existing = list.some((w) => w.id === model.id);
  return {
    ...site,
    workflows: existing
      ? list.map((w) => (w.id === model.id ? model : w))
      : [...list, model],
  };
}

// Public and imported snapshots may have their object keys in a different order.
function fingerprint(value: unknown) {
  return JSON.stringify(value, (_, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );
}

// Refresh only untouched recipe/sample defaults. Preserve explicit scenario
// overrides, wiring, inserted activities and user layout in saved diagrams.
function refresh(
  graph: ProcessGraph,
  before: ProcessGraph,
  after: ProcessGraph,
) {
  const old = new Map(before.blocks.map((b) => [b.id, b]));
  const next = new Map(after.blocks.map((b) => [b.id, b]));
  const bound = new Set(
    graph.groups.flatMap((g) => g.shared?.members.map((m) => m.id) ?? []),
  );
  const blocks = graph.blocks.map((block) => {
    if (bound.has(block.id)) return block;
    const a = old.get(block.id),
      b = next.get(block.id);
    if (!a || !b || block.kind !== a.kind || block.assetId !== a.assetId)
      return block;
    const updated = { ...block };
    for (const key of [
      "assetId",
      "name",
      "people",
      "minutes",
      "materialId",
      "states",
      "from",
      "to",
    ] as const) {
      if (
        key === "states" &&
        (block.times?.length || block.minutes !== a.minutes)
      )
        continue;
      if (
        fingerprint(a[key]) !== fingerprint(b[key]) &&
        fingerprint(block[key]) === fingerprint(a[key])
      )
        Object.assign(updated, { [key]: b[key] });
    }
    return clearStaleDuration(updated);
  });
  return { ...graph, blocks };
}

const sampleParts = ["Sample", "Move", "Notice", "Schedule", "Test", "Report"];

export function sampleStructureChanged(
  site: Site,
  model: Workflow,
  route?: WeekRoute,
) {
  if (!route) return false;
  const ids = new Set(model.graph.blocks.map((b) => b.id));
  const sources = {
    resinQc: route.upper.mixStep,
    top: route.upper.filmStep,
    bottom: route.lower.filmStep,
    masterQc: route.tapeStep,
    slitQc: route.slitStep,
  };
  return Object.entries(sources).some(([prefix, step]) => {
    const active = !!activeProductionSample(site, step);
    return sampleParts.some((part) => ids.has(prefix + part) !== active);
  });
}

function hasEdge(edges: ProcessEdge[], edge: ProcessEdge) {
  return edges.some((e) => e.from === edge.from && e.to === edge.to);
}

// A sample toggle changes the generated path and sometimes a bypass edge.
// Only replace an intact path. Never silently remove a user's extra connection,
// modified test or subgroup. The UI flags retained differences for review.
function reconcileSamples(
  graph: ProcessGraph,
  before: ProcessGraph,
  after: ProcessGraph,
) {
  const old = new Set(before.blocks.map((b) => b.id));
  const next = new Set(after.blocks.map((b) => b.id));
  const dropped = before.blocks.filter((b) => !next.has(b.id));
  const added = after.blocks.filter((b) => !old.has(b.id));
  if (!dropped.length && !added.length) return graph;
  const current = new Map(graph.blocks.map((b) => [b.id, b]));
  if (
    dropped.some((b) => fingerprint(b) !== fingerprint(current.get(b.id))) ||
    added.some((b) => current.has(b.id))
  )
    return graph;
  const removed = new Set(dropped.map((b) => b.id));
  const removeEdges = before.edges.filter((e) => !hasEdge(after.edges, e));
  const addEdges = after.edges.filter((e) => !hasEdge(before.edges, e));
  if (
    graph.edges.some(
      (e) =>
        (removed.has(e.from) || removed.has(e.to)) && !hasEdge(removeEdges, e),
    )
  )
    return graph;
  for (const e of removeEdges) {
    const edge = graph.edges.find((x) => x.from === e.from && x.to === e.to);
    // The prepreg starter also has a physical master roll path. The lab
    // releases that path by message instead of carrying the roll itself.
    if (
      e.from === "masterQcReport" &&
      edge?.kind === "information" &&
      !edge.name &&
      graph.edges.some(
        (x) => x.from === "tape" && x.to === e.to && x.kind === "material",
      )
    )
      continue;
    if (fingerprint(edge) !== fingerprint(e)) return graph;
  }
  const blocks = [...graph.blocks.filter((b) => !removed.has(b.id)), ...added];
  const ids = new Set(blocks.map((b) => b.id));
  const edges = graph.edges.filter((e) => !hasEdge(removeEdges, e));
  for (const edge of addEdges) {
    if (!ids.has(edge.from) || !ids.has(edge.to)) return graph;
    if (!hasEdge(edges, edge)) edges.push(edge);
  }
  const changed = { ...graph, blocks, edges };
  return isProcessGraph(changed) ? changed : graph;
}

// Detailed routes already contain their five production stages and transfers.
// Extra operations still use product step IDs. Translate links to those stages
// without adding shortcuts past inspections, transport and decision blocks.
function operations(site: Site, product: Product, route?: WeekRoute) {
  const graph = productGraph(site, product);
  if (!route) return graph;
  const routed = new Map(
    [...routeOperations(route)].map(([block, step]) => [step, block]),
  );
  graph.blocks = graph.blocks.filter((b) => !routed.has(b.id));
  graph.edges = graph.edges
    .filter((e) => !routed.has(e.from) || !routed.has(e.to))
    .map((e) => ({
      ...e,
      from: routed.get(e.from) ?? e.from,
      to: routed.get(e.to) ?? e.to,
    }));
  return graph;
}

function refreshOperations(
  graph: ProcessGraph,
  before: ProcessGraph,
  after: ProcessGraph,
) {
  const changed = refresh(graph, before, after);
  const keep = new Set(after.blocks.map((b) => b.id));
  const removed = new Set(
    before.blocks.filter((b) => !keep.has(b.id)).map((b) => b.id),
  );
  const blocks = changed.blocks.filter((b) => !removed.has(b.id));
  const edges = changed.edges.filter(
    (e) =>
      !removed.has(e.from) &&
      !removed.has(e.to) &&
      !(
        e.kind === "material" &&
        hasEdge(before.edges, e) &&
        !hasEdge(after.edges, e)
      ),
  );
  for (const edge of after.edges) {
    if (
      !hasEdge(before.edges, edge) &&
      !hasEdge(edges, edge) &&
      [edge.from, edge.to].every((id) => blocks.some((b) => b.id === id))
    )
      edges.push(edge);
  }
  return { ...changed, blocks, edges };
}

// Equipment and material editors can change a recipe without visiting
// Processes. Keep the route projection current, leaving explicit parameters,
// shared definitions and saved experiments untouched.
export function refreshRouteDefaults(site: Site, next: Site): Site {
  if (
    !next.workflows?.some((w) => w.routeId) ||
    (site.assets === next.assets &&
      site.materials === next.materials &&
      site.products === next.products)
  )
    return next;
  const before = new Map(weekRoutes(site).routes.map((r) => [r.id, r]));
  const after = new Map(weekRoutes(next).routes.map((r) => [r.id, r]));
  let changed = false;
  const workflows = next.workflows.map((w) => {
    if (
      !w.routeId ||
      !site.workflows?.some(
        (old) => old.id === w.id && old.routeId === w.routeId,
      )
    )
      return w;
    const previous = before.get(w.routeId),
      current = after.get(w.routeId);
    if (!previous || !current) return w;
    const base = productionModel(site, previous);
    const now = productionModel(next, current);
    if (JSON.stringify(base.blocks) === JSON.stringify(now.blocks)) return w;
    const graph = refresh(w.graph, base, now);
    if (!isProcessGraph(graph) || fingerprint(graph) === fingerprint(w.graph))
      return w;
    changed = true;
    return { ...w, graph };
  });
  return changed ? { ...next, workflows } : next;
}

export function editProduct(site: Site, product: Product, routes: WeekRoute[]) {
  const prior = site.products.find((p) => p.id === product.id)!;
  const next = setProducts(
    site,
    site.products.map((p) => (p.id === product.id ? product : p)),
  );
  if (!next.workflows?.length) return next;
  const current = weekRoutes(next).routes;
  next.workflows = next.workflows.map((w) => {
    const route = routes.find((r) => r.id === w.routeId);
    if ((w.productId ?? route?.upper.product.id) !== product.id) return w;
    const linked = {
      ...w,
      productId: product.id,
      name: w.name === prior.name ? product.name : w.name,
    };
    if (w.routeId && !route) return linked;
    let graph = refreshOperations(
      w.graph,
      operations(site, prior, route),
      operations(next, product, route),
    );
    const changed = route && current.find((r) => r.id === route.id);
    if (route && changed) {
      const before = productionModel(site, route),
        after = productionModel(next, changed);
      graph = refresh(reconcileSamples(graph, before, after), before, after);
    }
    return { ...linked, graph };
  });
  return next;
}
