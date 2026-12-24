import { uid, type Flow, type Product, type Site } from "./model";
import {
  isProcessGraph,
  type ProcessBlock,
  type ProcessEdge,
  type ProcessGraph,
} from "./process-v7";
import { hierarchy } from "./v7-editor-layout";
import { recipeFor } from "./recipes";

// A study is an editable snapshot. Preserve asset/material references but
// never change a recipe or a source workflow when a copied block is edited.
export function productGraph(
  site: Site,
  product: Product,
  equipment: Map<string, string> = new Map(),
): ProcessGraph {
  const blocks = product.steps.map((s): ProcessBlock => {
    const selected = equipment.get(s.id);
    const id =
      selected && s.machines.includes(selected) ? selected : s.machines[0];
    const machine = site.assets.find((a) => a.id === id);
    const recipe = machine && recipeFor(machine, product.id, s.id);
    const phases = recipe?.phases ?? s.phases;
    return {
      id: s.id,
      name: s.name,
      kind: "activity",
      assetId: machine?.id,
      people: machine?.crew,
      materialId: s.outputMaterialId,
      states: phases.length
        ? phases.map((p, i) => ({
            id: String(i + 1),
            name: p.name,
            minutes: Math.round(p.minutes),
            next: i + 1 < phases.length ? String(i + 2) : undefined,
          }))
        : undefined,
    };
  });
  const edges = product.links.map(({ from, to }): ProcessEdge => ({
    from,
    to,
    kind: "material",
  }));
  return { blocks, edges, groups: [] };
}

export function flowBlock(flow: Flow): ProcessBlock {
  const attrs = {
    id: uid(),
    name: flow.name,
    minutes: Math.round(flow.minutes ?? 0),
    people: flow.people,
  };
  return flow.kind === "information"
    ? {
        ...attrs,
        kind: "message",
        signal: flow.name.slice(0, 160),
        from:
          "assetId" in flow.from
            ? flow.from.assetId
            : flow.from.role.slice(0, 160),
        to: "assetId" in flow.to ? flow.to.assetId : flow.to.role.slice(0, 160),
      }
    : {
        ...attrs,
        kind: "transport",
        materialId: flow.materialId,
        from: "assetId" in flow.from ? flow.from.assetId : undefined,
        to: "assetId" in flow.to ? flow.to.assetId : undefined,
      };
}

// Keep transitions internal to the selected subtree. External transitions
// belong to the old route, including any decision that crossed the boundary.
export function fragment(source: ProcessGraph, key: string): ProcessGraph {
  const tree = hierarchy(source);
  const groups = source.groups.filter((g) =>
    tree.path(g.id).some((p) => "g:" + p.id === key),
  );
  const inside = new Set(groups.map((g) => g.id));
  const blocks = source.blocks.filter(
    (b) => "b:" + b.id === key || (b.groupId && inside.has(b.groupId)),
  );
  const ids = new Set(blocks.map((b) => b.id));
  const edges = source.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  const resources = source.resources?.filter((r) =>
    blocks.some((b) => [b.assetId, b.from, b.to].includes(r.id)),
  );
  return { groups, blocks, edges, resources };
}

export function addFragment(
  target: ProcessGraph,
  part: ProcessGraph,
  parent?: string,
  after?: ProcessBlock,
) {
  const copy = structuredClone(part);
  // Ordinary copies never inherit a link with stale member IDs.
  for (const group of copy.groups) delete group.shared;
  const ids = new Map(
    [...copy.groups, ...copy.blocks].map((b) => [b.id, uid()]),
  );
  const resources = [...(target.resources ?? [])];
  const mapped = new Map<string, string>();
  for (const resource of copy.resources ?? []) {
    const same = resources.find((r) => r.id === resource.id);
    if (!same) resources.push(resource);
    else if (
      same.name !== resource.name ||
      same.capacity !== resource.capacity
    ) {
      const id = uid();
      mapped.set(resource.id, id);
      resources.push({ ...resource, id });
    }
  }
  const ref = (id?: string) => (id ? (mapped.get(id) ?? id) : undefined);
  const group = (id?: string) => (id && ids.get(id)) || parent;
  const groups = copy.groups.map((g) => ({
    ...g,
    id: ids.get(g.id)!,
    parentId: group(g.parentId),
    position: undefined,
  }));
  const blocks = copy.blocks.map((b) => ({
    ...b,
    id: ids.get(b.id)!,
    groupId: group(b.groupId),
    position: undefined,
    assetId: ref(b.assetId),
    from: ref(b.from),
    to: ref(b.to),
  }));
  const edges = copy.edges.map((e) => ({
    ...e,
    from: ids.get(e.from)!,
    to: ids.get(e.to)!,
  }));
  const roots = blocks.filter((b) => !edges.some((e) => e.to === b.id));
  if (!blocks.length || (after && roots.length !== 1)) return;
  if (after) {
    const outgoing = target.edges.filter((e) => e.from === after.id);
    if (after.kind === "decision" && outgoing.length >= 2) return;
    const first = roots[0];
    edges.push({
      from: after.id,
      to: first.id,
      kind:
        after.kind === "message" || first.kind === "message"
          ? "information"
          : after.kind === "transport" || first.kind === "transport"
            ? "material"
            : "control",
      when:
        after.kind === "decision"
          ? outgoing.some((e) => e.when === "yes")
            ? "no"
            : "yes"
          : undefined,
    });
  }
  const graph: ProcessGraph = {
    groups: [...target.groups, ...groups],
    blocks: [...target.blocks, ...blocks],
    edges: [...target.edges, ...edges],
    resources,
  };
  if (!isProcessGraph(graph)) return;
  return { graph, first: (roots[0] ?? blocks[0]).id };
}
