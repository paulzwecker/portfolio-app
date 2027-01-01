import { localRepetition } from "./process-repeat";
import { cargoActionIssue } from "./cargo-stock";
import {
  bindingIssue,
  boundaryIssue,
  interfaceIssue,
} from "./module-interface";
import { uid, type Point, type Site } from "./model";
import { fragment, splitReservation } from "./process-library";
import { reservationIssues } from "./process-reservations";
import { hierarchy } from "./v7-editor-layout";
import {
  isProcessGraph,
  validateProcess,
  type Binding,
  type Instance,
  type ProcessComponent,
  type ProcessGraph,
  type ProcessGroup,
} from "./process-v7";

export const limit = 128;

export function linkedRoot(model: ProcessGraph, groupId?: string) {
  return hierarchy(model)
    .path(groupId)
    .find((g) => g.shared);
}

// The definition owns the steps inside a group. The route owns its outer
// group, position and every transition crossing the component boundary.
export function definitionOf(
  model: ProcessGraph,
  root: ProcessGroup,
): ProcessComponent | string {
  const part = fragment(model, "g:" + root.id);
  if (!part.blocks.length) return "Add a block before sharing this group.";
  const issue = splitReservation(model, new Set(part.blocks.map((b) => b.id)));
  if (issue) return issue;
  if (linkedRoot(model, root.id) || part.groups.some((g) => g.shared))
    return "Detach the linked group first. Shared processes cannot contain other links.";
  const parent = (id?: string) => (id === root.id ? undefined : id);
  const graph = {
    ...part,
    groups: part.groups
      .filter((g) => g.id !== root.id)
      .map((g) => ({ ...g, parentId: parent(g.parentId) })),
    blocks: part.blocks.map((b) => ({ ...b, groupId: parent(b.groupId) })),
  };
  return { id: uid(), name: root.name, graph };
}

function membersOf(graph: ProcessGraph) {
  return [...graph.groups, ...graph.blocks];
}

export function linkSource(
  model: ProcessGraph,
  root: ProcessGroup,
  def: ProcessComponent,
) {
  const shared: Instance = {
    componentId: def.id,
    members: membersOf(def.graph).map(({ id }) => ({ id, key: id })),
  };
  return {
    ...model,
    groups: model.groups.map((g) => (g.id === root.id ? { ...g, shared } : g)),
  };
}

export function detach(model: ProcessGraph, root: ProcessGroup) {
  return {
    ...model,
    groups: model.groups.map((g) =>
      g.id === root.id ? { ...g, shared: undefined } : g,
    ),
  };
}

// Workflow graphs are executable snapshots, including for old study readers.
// Only this function writes shared internals. Match by stable IDs, never by
// names, array order or product. Preserve caller-owned connections and layout.
export function projectInstance(
  model: ProcessGraph,
  root: ProcessGroup,
  def: ProcessComponent,
  bindings = root.shared?.bindings ?? [],
  newId: () => string = uid,
): ProcessGraph | string {
  const issue = interfaceIssue(def) ?? bindingIssue(def, bindings);
  if (issue) return issue;
  if (root.shared && root.shared.componentId !== def.id)
    return "Choose the linked definition for this use.";
  const prev = root.shared?.members ?? [];
  const keys = new Map(prev.map((m) => [m.key, m.id]));
  const members = membersOf(def.graph).map(({ id: key }) => ({
    key,
    id: keys.get(key) ?? newId(),
  }));
  const map = new Map(members.map((m) => [m.key, m.id]));
  const ref = (key: string) => map.get(key)!;
  const parent = (key?: string) => (key === undefined ? root.id : ref(key));
  const oldIds = new Set(prev.map((m) => m.id));
  const oldBlocks = new Map(model.blocks.map((b) => [b.id, b]));
  const oldGroups = new Map(model.groups.map((g) => [g.id, g]));
  const groups = def.graph.groups.map((g) => ({
    ...g,
    id: ref(g.id),
    parentId: parent(g.parentId),
    position: oldGroups.get(ref(g.id))?.position ?? g.position,
  }));
  const parameters = new Map(bindings.map((b) => [b.key, b]));
  const blocks = def.graph.blocks.map((b) => {
    const params = parameters.get(b.id);
    return {
      ...b,
      id: ref(b.id),
      groupId: parent(b.groupId),
      position: oldBlocks.get(ref(b.id))?.position ?? b.position,
      materialId: params?.materialId ?? b.materialId,
      to: params?.to ?? b.to,
      from: params?.from ?? b.from,
      minutes: params?.minutes ?? b.minutes,
      demandQuantity: params?.demandQuantity ?? b.demandQuantity,
      ...localRepetition(b, params),
      assetId: params?.assetId ?? b.assetId,
      holdUntil: b.holdUntil && ref(b.holdUntil),
      cargoSource: b.cargoSource && ref(b.cargoSource),
      alternatives: (params?.alternatives ?? b.alternatives)?.slice(),
      cargo: (params?.cargo ?? b.cargo)?.map((u) => ({ ...u })),
    };
  });
  const owned = new Set(blocks.map((b) => b.id));
  const internal = (e: ProcessGraph["edges"][number]) =>
    oldIds.has(e.from) && oldIds.has(e.to);
  const external = model.edges.filter((e) => !internal(e));
  if (
    external.some((e) =>
      [e.from, e.to].some((id) => oldIds.has(id) && !owned.has(id)),
    )
  )
    return "A removed step still connects to the product. Reconnect it or detach this use first.";
  const crossing = boundaryIssue(model, def, members);
  if (crossing) return crossing;
  const projected = def.graph.edges.map((e) => ({
    ...e,
    from: ref(e.from),
    to: ref(e.to),
  }));
  // Local settings and shared timing edits must preserve caller edge order,
  // including the handles in a pending assistant proposal.
  const prior = model.edges.filter(internal);
  const sameWiring =
    prior.length === projected.length &&
    prior.every(
      (e, i) => e.from === projected[i].from && e.to === projected[i].to,
    );
  let edgeIndex = 0;
  const edges = sameWiring
    ? model.edges.map((e) => (internal(e) ? projected[edgeIndex++] : e))
    : external.concat(projected);
  // A comparison with one external operand belongs partly to the caller.
  // Keep the external operand in its left/right slot after rewiring.
  for (const b of blocks) {
    if (!b.predicate || b.predicate.value !== undefined) continue;
    const before = model.edges.filter((e) => e.to === b.id);
    if (
      before.length !== 2 ||
      !oldIds.has(before[0].from) ||
      oldIds.has(before[1].from)
    )
      continue;
    const external = edges.indexOf(before[1]);
    const internal = edges.findIndex((e) => e.to === b.id && owned.has(e.from));
    if (external >= 0 && internal > external)
      [edges[internal], edges[external]] = [edges[external], edges[internal]];
  }
  const resources = [...(model.resources ?? [])];
  for (const r of def.graph.resources ?? []) {
    const match = resources.find((v) => v.id === r.id);
    if (!match) resources.push(r);
    else if (match.capacity !== r.capacity || match.name !== r.name)
      return (
        "Resource conflict for " +
        r.name +
        ". Keep the original resource or choose a new one."
      );
  }
  const shared = { componentId: def.id, members, bindings };
  const nextRoot = { ...root, name: def.name, shared };
  function replace<T extends { id: string }>(all: T[], items: T[]) {
    const remaining = new Map(items.map((b) => [b.id, b]));
    const out: T[] = [];
    for (const original of all) {
      const updated = remaining.get(original.id);
      if (updated) {
        out.push(updated);
        remaining.delete(original.id);
      } else if (!oldIds.has(original.id)) out.push(original);
    }
    return out.concat([...remaining.values()]);
  }
  const result = {
    ...model,
    resources,
    edges,
    blocks: replace(model.blocks, blocks),
    groups: replace(
      model.groups.map((g) => (g.id === root.id ? nextRoot : g)),
      groups,
    ),
  };
  if (!isProcessGraph(result)) return "This change exceeds the process limits.";
  return result;
}

export function insertShared(
  model: ProcessGraph,
  def: ProcessComponent,
  parentId?: string,
  position?: Point,
  newId: () => string = uid,
) {
  const root = { id: newId(), name: def.name, parentId, position };
  const next = projectInstance(
    { ...model, groups: [...model.groups, root] },
    root,
    def,
    [],
    newId,
  );
  if (typeof next === "string") return next;
  return { graph: next, root: root.id };
}

export function usesOf(site: Site, id: string) {
  return (site.workflows ?? []).flatMap((w) =>
    w.graph.groups
      .filter((g) => g.shared?.componentId === id)
      .map((g) => ({ workflow: w, group: g })),
  );
}

export function updateShared(site: Site, def: ProcessComponent): Site | string {
  if (
    !def.name.trim() ||
    def.name.length > 240 ||
    !def.graph.blocks.length ||
    !isProcessGraph(def.graph) ||
    def.graph.groups.some((g) => g.shared)
  )
    return "Check the shared name, steps and group structure.";
  const problem = interfaceIssue(def);
  if (problem) return problem;
  const ids = new Set(def.graph.blocks.map((b) => b.id));
  if (def.graph.edges.some((e) => !ids.has(e.from) || !ids.has(e.to)))
    return "Connect both ends of each transition.";
  const previous = site.processComponents?.find((c) => c.id === def.id);
  if (!previous || !site.processComponents)
    return "This component is no longer available.";
  if (
    site.processComponents.some(
      (c) => c.id !== def.id && c.name.toLowerCase() === def.name.toLowerCase(),
    )
  )
    return "Choose a unique name for this shared process.";
  // An override on every existing use must not hide an invalid default
  // from the next model that inserts this definition.
  for (const block of def.graph.blocks) {
    if (!block.cargoAction) continue;
    const issue = cargoActionIssue(site, def.graph, block);
    if (issue) return block.name + " · " + issue;
  }
  const priorReservations = new Set(reservationIssues(site, previous.graph));
  const invalid = reservationIssues(site, def.graph).find(
    (issue) => !priorReservations.has(issue),
  );
  if (invalid) return invalid;
  const retained = new Set(def.graph.resources?.map((r) => r.id));
  const removed = previous.graph.resources?.filter((r) => !retained.has(r.id));
  const workflows = [];
  for (const w of site.workflows ?? []) {
    let graph = w.graph;
    if (!graph.groups.some((g) => g.shared?.componentId === def.id)) {
      workflows.push(w);
      continue;
    }
    // A definition can update its own resource on every use. A resource
    // also owned by a different definition must be changed there first.
    if (graph.resources)
      graph = {
        ...graph,
        resources: graph.resources.map((r) => {
          const old = previous.graph.resources?.find(
            (other) => other.id === r.id,
          );
          if (!old || old.name !== r.name || old.capacity !== r.capacity)
            return r;
          return def.graph.resources?.find((other) => other.id === r.id) ?? r;
        }),
      };
    for (const g of w.graph.groups) {
      if (g.shared?.componentId !== def.id) continue;
      const stillUsed = removed?.find((r) =>
        g.shared?.bindings?.some(
          (b) =>
            b.assetId === r.id ||
            b.from === r.id ||
            b.to === r.id ||
            b.alternatives?.includes(r.id),
        ),
      );
      if (stillUsed)
        return (
          w.name +
          " · Reset local settings that use " +
          stillUsed.name +
          " before removing this resource."
        );
      const result = projectInstance(graph, g, def);
      if (typeof result === "string") return w.name + " · " + result;
      graph = result;
    }
    const priorIssues = new Set(validateProcess(site, w.graph));
    const newIssue = validateProcess(site, graph).find(
      (issue) => !priorIssues.has(issue),
    );
    if (newIssue) return w.name + " · " + newIssue;
    workflows.push({ ...w, graph });
  }
  const processComponents = site.processComponents.map((c) =>
    c.id === def.id ? def : c,
  );
  if (workflows.some((w) => !validLinks(w.graph, processComponents)))
    return "Check the shared resources and the linked steps in each product.";
  return { ...site, workflows, processComponents };
}

export function bindStep(
  model: ProcessGraph,
  root: ProcessGroup,
  def: ProcessComponent,
  binding: Binding,
) {
  if (!root.shared || !def.graph.blocks.some((b) => b.id === binding.key))
    return "Choose a linked step to configure.";
  const bindings = (root.shared.bindings ?? []).filter(
    (b) => b.key !== binding.key,
  );
  if (
    Object.entries(binding).some(
      ([field, value]) => field !== "key" && value !== undefined,
    )
  )
    bindings.push(binding);
  return projectInstance(model, root, def, bindings);
}

// Object keys can be reordered by the project's JSON store. Layout is local.
function value(record: unknown) {
  return JSON.stringify(record, (key, x) =>
    key === "position"
      ? undefined
      : x && typeof x === "object" && !Array.isArray(x)
        ? Object.fromEntries(
            Object.keys(x)
              .sort()
              .map((k) => [k, x[k]]),
          )
        : x,
  );
}
// Position and general edge ordering are presentation details. Operand order
// within a two-input comparison changes its result and must match the source.
function orderedInputs(graph: ProcessGraph) {
  return sorted(
    graph.blocks
      .filter((b) => b.predicate && b.predicate.value === undefined)
      .map((b) => [
        b.id,
        graph.edges.filter((e) => e.to === b.id).map((e) => e.from),
      ]),
  );
}
function sorted(records: unknown[]) {
  return records.map(value).sort().join("\n");
}

// Reject stale links rather than overwriting a different block during the next
// shared edit. Also used by the editor to guard generic product-side mutations.
export function validLinks(
  model: ProcessGraph,
  definitions: ProcessComponent[],
) {
  if (!model.groups.some((g) => g.shared)) return true;
  const tree = hierarchy(model);
  for (const root of model.groups) {
    const link = root.shared;
    if (!link) continue;
    const def = definitions.find((c) => c.id === link.componentId);
    if (
      !def ||
      def.name !== root.name ||
      tree.path(root.parentId).some((g) => g.shared)
    )
      return false;
    const { members, bindings = [] } = link;
    const keys = new Map(members.map((m) => [m.key, m.id]));
    if (
      keys.size !== members.length ||
      new Set(keys.values()).size !== members.length ||
      members.length !== membersOf(def.graph).length ||
      new Set(bindings.map((b) => b.key)).size !== bindings.length
    )
      return false;
    const part = fragment(model, "g:" + root.id);
    const groupIds = new Set(part.groups.map((g) => g.id));
    groupIds.delete(root.id);
    const blockIds = new Set(part.blocks.map((b) => b.id));
    if (
      groupIds.size !== def.graph.groups.length ||
      blockIds.size !== def.graph.blocks.length ||
      def.graph.groups.some((g) => !groupIds.has(keys.get(g.id)!)) ||
      def.graph.blocks.some((b) => !blockIds.has(keys.get(b.id)!))
    )
      return false;
    const fresh = projectInstance(model, root, def);
    if (
      typeof fresh === "string" ||
      fresh.resources?.length !== (model.resources?.length ?? 0)
    )
      return false;
    const expected = fragment(fresh, "g:" + root.id);
    if (
      sorted(expected.blocks) !== sorted(part.blocks) ||
      sorted(expected.edges) !== sorted(part.edges) ||
      orderedInputs(expected) !== orderedInputs(part) ||
      sorted(expected.groups.filter((g) => g.id !== root.id)) !==
        sorted(part.groups.filter((g) => g.id !== root.id))
    )
      return false;
  }
  return true;
}

export function linkIssue(
  model: ProcessGraph,
  definitions: ProcessComponent[],
): string | undefined {
  if (validLinks(model, definitions)) return;
  for (const g of model.groups) {
    const link = g.shared;
    if (!link) continue;
    const def = definitions.find((d) => d.id === link.componentId);
    if (!def) return "This linked definition is missing.";
    const issue = boundaryIssue(model, def, link.members);
    if (issue) return issue;
  }
  return "Edit the shared process to change its steps, or detach this use.";
}

// Re-linking is opt-in. Accept only the same structure and settings, even if a
// previous independent copy was assigned new IDs. Never infer links from names.
export function matchCopy(
  model: ProcessGraph,
  root: ProcessGroup,
  def: ProcessComponent,
) {
  const source = definitionOf(model, root);
  if (typeof source === "string") return;
  const local = membersOf(source.graph);
  const original = membersOf(def.graph);
  if (local.length !== original.length) return;
  const members = original.map((b, i) => ({ key: b.id, id: local[i].id }));
  const linked = {
    ...model,
    groups: model.groups.map((g) =>
      g.id === root.id
        ? { ...g, name: def.name, shared: { componentId: def.id, members } }
        : g,
    ),
  };
  if (
    validLinks(
      {
        ...linked,
        groups: linked.groups.map((g) =>
          g.id === root.id ? g : { ...g, shared: undefined },
        ),
      },
      [def],
    )
  )
    return linked;
}

// A small, fully wired example for the first two blank products. In contrast
// to the recipe-specific prepreg starter this represents one delivery.
export function receivingExample(site: Site): ProcessComponent {
  const dock = uid(),
    store = uid(),
    test = site.assets.find((a) => a.kind === "lab")?.id;
  return {
    id: uid(),
    name: "Receiving",
    graph: {
      resources: [
        { id: dock, name: "Receiving dock", capacity: 1 },
        { id: store, name: "Storage", capacity: 1 },
      ],
      groups: [{ id: "inspection", name: "Inspection" }],
      blocks: [
        { id: "received", kind: "event", name: "Material received" },
        {
          id: "request",
          groupId: "inspection",
          kind: "message",
          name: "Request inspection",
          from: dock,
          to: test ?? "Lab",
          signal: "inspection-requested",
        },
        {
          id: "check",
          groupId: "inspection",
          kind: "activity",
          name: "Check delivery",
          owner: "Lab",
          assetId: test,
          minutes: 15,
          people: 1,
        },
        {
          id: "result",
          groupId: "inspection",
          kind: "decision",
          name: "On hold?",
          condition: "signal",
          value: "incoming-hold",
        },
        {
          id: "hold",
          kind: "message",
          name: "Quarantine lot",
          signal: "lot-quarantined",
          hold: true,
        },
        {
          id: "release",
          kind: "message",
          name: "Release stock",
          signal: "lot-released",
        },
        {
          id: "store",
          kind: "transport",
          name: "Put into storage",
          owner: "Warehouse",
          from: dock,
          to: store,
          minutes: 10,
          people: 1,
        },
      ],
      edges: [
        { from: "received", to: "request", kind: "information" },
        { from: "request", to: "check", kind: "information" },
        { from: "check", to: "result", kind: "control" },
        { from: "result", to: "hold", kind: "control", when: "yes" },
        { from: "result", to: "release", kind: "control", when: "no" },
        { from: "release", to: "store", kind: "information" },
      ],
    },
  };
}
