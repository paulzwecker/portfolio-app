import { uid, type Site } from "./model";
import { materialChains } from "./material-flow";
import { purchasePath } from "./purchase-workflow";
import { addFragment, fragment } from "./process-library";
import {
  isProcessGraph,
  type ProcessGraph,
  type ProcessGroup,
} from "./process-v7";
import {
  definitionOf,
  insertShared,
  limit,
  linkSource,
  projectInstance,
  usesOf,
} from "./shared-process";
import { hierarchy } from "./v7-editor-layout";
import { orderProcesses, type WeekPlan } from "./week-model";

export function groupRemoval(
  model: ProcessGraph,
  root: ProcessGroup,
  site: Site,
  modelId?: string,
  plan?: WeekPlan,
  definitionId?: string,
) {
  const part = fragment(model, "g:" + root.id);
  const groups = new Set(part.groups.map((g) => g.id));
  const blocks = new Set(part.blocks.map((b) => b.id));
  const crossing = model.edges.filter(
    (e) => blocks.has(e.from) !== blocks.has(e.to),
  );
  const graph = {
    ...model,
    groups: model.groups.filter((g) => !groups.has(g.id)),
    blocks: model.blocks.filter((b) => !blocks.has(b.id)),
    edges: model.edges.filter((e) => !blocks.has(e.from) && !blocks.has(e.to)),
  };
  const reasons = new Set<string>();
  for (const b of graph.blocks) {
    if (b.cargoSource && blocks.has(b.cargoSource))
      reasons.add("Change the source manifest on " + b.name + " first.");
    if (b.holdUntil && blocks.has(b.holdUntil))
      reasons.add("Change the resource release step on " + b.name + " first.");
  }
  let ungroupIssue: string | undefined;
  const uses = definitionId ? usesOf(site, definitionId) : [];
  // A definition uses stable keys, whereas each product and order refers
  // to the corresponding local IDs of an individual use.
  function check(graph: ProcessGraph, id: string, instance?: ProcessGroup) {
    const keys = new Map(instance?.shared?.members.map((m) => [m.id, m.key]));
    const key = (id: string) => (instance ? keys.get(id) : id);
    const inside = (id: string) => {
      const member = key(id);
      return !!member && (groups.has(member) || blocks.has(member));
    };
    const tree = hierarchy(graph);
    const affected = new Set<string>();
    for (const g of graph.groups)
      if (inside(g.id)) {
        for (const p of tree.path(g.id)) affected.add(p.id);
      }
    const exits = new Set(
      graph.edges
        .filter((e) => inside(e.from) || inside(e.to))
        .map((e) => "out:" + JSON.stringify([e.from, e.to, e.when])),
    );
    function protect(
      groupId: string | undefined,
      releaseId: string,
      message: string,
      inventoryId?: string,
    ) {
      if (groupId && key(groupId) === root.id) ungroupIssue = message;
      if (
        !groupId ||
        affected.has(groupId) ||
        inside(releaseId) ||
        exits.has(releaseId) ||
        (inventoryId && inventories.has(inventoryId))
      )
        reasons.add(message);
    }
    const inventories = new Set<string>();
    if (site.inventory?.some((p) => p.modelId === id)) {
      const chains = materialChains(graph);
      for (const [member, chain] of chains)
        if (inside(member) && chain.inventory)
          inventories.add(chain.inventory.id);
      for (const p of site.inventory)
        if (p.modelId === id) {
          const name =
            site.materials?.find((m) => m.id === p.materialId)?.name ??
            p.materialId;
          const message =
            "Disconnect " + name + " under Plant workflows → Receiving first.";
          if (p.inventoryId) {
            const approval = purchasePath(
              graph,
              p.inventoryId,
              chains,
            ).approval;
            const chain = chains.get(p.inventoryId);
            const supply = chain?.pick?.groupId;
            // Grouping defines both the inventory scope and the set of
            // steps that the weekly schedule runs to issue each material.
            if (
              [supply, chain?.inventory?.groupId].some(
                (g) => g && key(g) === root.id,
              )
            )
              ungroupIssue = message;
            if (
              (supply && affected.has(supply)) ||
              approval?.graph.blocks.some((b) => inside(b.id))
            )
              inventories.add(p.inventoryId);
          }
          protect(p.groupId, p.releaseId, message, p.inventoryId);
        }
    }
    for (const order of plan?.orders ?? []) {
      for (const p of orderProcesses(order))
        if (p.modelId === id)
          protect(
            p.groupId,
            p.releaseId,
            "Change the " +
              p.stage +
              " process for order " +
              order.id +
              " in Plan → Orders first.",
          );
    }
  }
  if (definitionId) {
    for (const { workflow, group } of uses)
      check(workflow.graph, workflow.id, group);
  } else if (modelId) check(model, modelId);
  return {
    graph,
    part,
    crossing,
    reasons: [...reasons],
    ungroupIssue,
    sharedUses: uses.length,
  };
}

// A duplicate owns its steps, including all current local settings, but
// never inherits product handovers or a plant-wide inventory assignment.
export function duplicateGroup(model: ProcessGraph, root: ProcessGroup) {
  const part = fragment(model, "g:" + root.id);
  const graph = part.blocks.length
    ? addFragment(model, part, root.parentId)?.graph
    : copyEmpty();
  function copyEmpty() {
    const ids = new Map(part.groups.map((g) => [g.id, uid()]));
    return {
      ...model,
      groups: [
        ...model.groups,
        ...part.groups.map((g) => ({
          ...g,
          id: ids.get(g.id)!,
          parentId: g.parentId && (ids.get(g.parentId) ?? g.parentId),
          position: undefined,
          shared: undefined,
        })),
      ],
    };
  }
  if (!graph) return;
  const copy = graph.groups
    .slice(model.groups.length)
    .find((g) => g.parentId === root.parentId)!;
  copy.name = root.name.slice(0, 233) + " (copy)";
  if (isProcessGraph(graph)) return { graph, root: copy.id };
}

export function linkCopy(model: ProcessGraph, root: ProcessGroup, site: Site) {
  const definitions = site.processComponents ?? [];
  const def = root.shared
    ? definitions.find((d) => d.id === root.shared!.componentId)
    : definitionOf(model, root);
  if (!def) return "Choose an existing shared process.";
  if (typeof def === "string") return def;
  if (!root.shared) {
    if (definitions.length >= limit) return "The library is full.";
    if (
      definitions.some((d) => d.name.toLowerCase() === def.name.toLowerCase())
    )
      return "Choose a unique name or link the group to the existing definition first.";
  }
  const source = root.shared ? model : linkSource(model, root, def);
  const instance = insertShared(source, def, root.parentId);
  if (typeof instance === "string") return instance;
  const copy = instance.graph.groups.find((g) => g.id === instance.root)!;
  const graph = root.shared?.bindings?.length
    ? projectInstance(
        instance.graph,
        copy,
        def,
        structuredClone(root.shared.bindings),
      )
    : instance.graph;
  if (typeof graph === "string") return graph;
  return {
    graph,
    root: copy.id,
    site: root.shared
      ? site
      : { ...site, processComponents: [...definitions, def] },
  };
}

// Use the same names in connection review, manual connections and the
// deletion preview. The same shared group may appear twice under a parent.
export function endpointNames(graph: ProcessGraph) {
  const tree = hierarchy(graph);
  const counts = new Map<string, number>();
  const names = new Map<string, string>();
  for (const b of graph.blocks) {
    const name = b.groupId ? tree.label(b.groupId) + " › " + b.name : b.name;
    const count = (counts.get(name) ?? 0) + 1;
    names.set(b.id, count > 1 ? name + " (" + count + ")" : name);
    counts.set(name, count);
  }
  return names;
}
