import { hasStockDestination, usesManifest } from "./cargo-options";
import {
  inspectionOutcomes,
  isCargoAction,
  isPreparation,
  supplyLinks,
} from "./cargo-stock";
import { proposedCargo } from "./assistant-cargo";
import { checkProcessChange } from "@/app/api/lean-or-leave/assistant-contract";
import { targetId, type GraphOperation } from "./assistant-types";
import { basicBlock, testingBlock } from "./component-catalog";
import { readMaterial } from "./process-data";
import { readName } from "./process-data-palette";
import { linkIssue } from "./inventory-runtime";
import {
  materialBlock,
  materialRoles,
  type MaterialRole,
} from "./material-flow";
import { isMachine, type Site } from "./model";
import {
  linkBlocks,
  materialGatePaths,
  outputs,
  signalChange,
} from "./process-ports";
import {
  isProcessGraph,
  validateProcess,
  type ProcessBlock,
  type ProcessEdge,
  type ProcessGraph,
  type ProcessKind,
} from "./process-v7";
import { moduleScope, stageModules } from "./assistant-modules";
import { validLinks } from "./shared-process";
import { hierarchy } from "./v7-editor-layout";
import type { Workflow } from "./werk-process";

// Keep inspection details and measurement values private. A single flag is
// enough to tell a reviewer that the underlying result must be produced once.
export function timingSummary(
  b: ProcessBlock,
  blocks: ReadonlyMap<string, string>,
) {
  return {
    read: b.read,
    operator: b.predicate?.operator,
    limit: b.predicate?.value,
    minutes: b.minutes,
    repeatCount: b.repeatCount,
    carriersPerTrip: b.carriersPerTrip,
    demandQuantity: b.demandQuantity,
    holdUntil: b.holdUntil ? blocks.get(b.holdUntil) : undefined,
    role: b.flowRole,
    phases: b.states?.length || b.times?.length ? true : undefined,
    condition: b.condition,
    singleRun:
      b.kind === "activity" &&
      (b.read ||
        b.measurement ||
        b.compare ||
        (b.outcomes && b.cargoAction !== "inspect"))
        ? true
        : undefined,
  };
}

// Refs identify positions in the unmodified graph. A product can connect to
// a shared process at its boundary but cannot rewrite its internal steps.
export function graphLocks(graph: ProcessGraph) {
  const tree = hierarchy(graph);
  const locks = new Map<string, boolean>();
  const shared = new Map<string, string | undefined>();
  const owner = (id?: string) => tree.path(id).find((g) => g.shared)?.id;
  graph.groups.forEach((g, i) => locks.set("g" + (i + 1), !!owner(g.id)));
  graph.blocks.forEach((b, i) => {
    const root = owner(b.groupId);
    shared.set(b.id, root);
    locks.set("b" + (i + 1), !!root);
  });
  graph.edges.forEach((e, i) => {
    const root = shared.get(e.from);
    locks.set("e" + (i + 1), !!root && root === shared.get(e.to));
  });
  return locks;
}

type Fields = Record<string, string>;
function newBlock(
  site: Site,
  model: Workflow,
  id: string,
  f: Fields,
): ProcessBlock {
  const kind = f.kind as ProcessKind;
  let block: ProcessBlock;
  if (!f.role) block = basicBlock(kind, f.name).blocks[0];
  else if (f.role === "sample" || f.role === "laboratory")
    block = testingBlock(f.role, site, id, (name) => name.toLowerCase());
  else {
    if (!Object.hasOwn(materialRoles, f.role))
      throw Error("Choose a material or testing block from the library.");
    if (f.role === "inventory" && (!f.material || !f.to))
      throw Error("Choose the material and store for Inventory.");
    block = materialBlock(
      f.role as MaterialRole,
      site,
      site.products.find((p) => p.id === model.productId),
    );
  }
  if (block.kind !== kind)
    throw Error(
      f.name + " · The chosen library block requires " + block.kind + ".",
    );
  return { ...block, id, name: f.name };
}
function optional(value: string) {
  return value === "none" ? undefined : value;
}
function patchWork(item: ProcessBlock | ProcessEdge, f: Fields) {
  if (f.minutes !== undefined) item.minutes = Number(f.minutes);
  if (f.people !== undefined) item.people = Number(f.people);
  if (f.owner) item.owner = optional(f.owner) as ProcessBlock["owner"];
}
function patchBlock(
  block: ProcessBlock,
  f: Fields,
  groups: Map<string, string>,
  resources: Map<string, string>,
  blocks: Map<string, string>,
) {
  const b = { ...block };
  if (f.group) {
    const groupId = groups.get(f.group);
    if (groupId !== b.groupId) {
      b.groupId = groupId;
      delete b.position;
    }
  }
  if (
    b.states?.length &&
    (f.minutes !== undefined ||
      (f.asset && resources.get(f.asset) !== b.assetId))
  )
    throw Error(
      b.name + " · Edit the machine and its phases in Equipment or States.",
    );
  if (b.times?.length && (f.minutes !== undefined || f.people !== undefined))
    throw Error(b.name + " · Edit the staffing matrix in the process editor.");
  if (
    b.durationDistribution &&
    f.minutes !== undefined &&
    Number(f.minutes) === 0
  )
    throw Error(
      b.name +
        " · Remove the duration distribution before setting zero minutes.",
    );
  if (f.inputRequired === "yes") b.inputRequired = true;
  if (f.inputRequired === "no") delete b.inputRequired;
  if (f.name) b.name = f.name;
  if (f.read) {
    const next = f.read as NonNullable<ProcessBlock["read"]>;
    if (!f.name && b.read && b.name === readName(b.read))
      b.name = readName(next);
    if (!readMaterial(next)) delete b.materialId;
    if (next !== "crew") delete b.owner;
    b.read = next;
  }
  if (f.operator || f.limit) {
    const operator = (f.operator ?? b.predicate?.operator) as NonNullable<
      ProcessBlock["predicate"]
    >["operator"];
    b.predicate = { ...b.predicate, operator };
    if (f.limit === "none") delete b.predicate.value;
    else if (f.limit !== undefined) b.predicate.value = Number(f.limit);
  }
  patchWork(b, f);
  for (const key of ["repeatCount", "carriersPerTrip"] as const) {
    if (f[key] === undefined) continue;
    if (f[key] === "none") delete b[key];
    else b[key] = Number(f[key]);
  }
  if (f.minutes && b.maxMinutes !== undefined)
    b.maxMinutes = Math.max(b.minutes!, b.maxMinutes);
  if (f.asset) b.assetId = resources.get(f.asset);
  if (f.cargo)
    b.cargo =
      f.cargo === "none" ? undefined : proposedCargo(f.cargo, resources);
  if (f.cargoAction && f.cargoAction !== b.cargoAction) {
    if (b.cargoAction === "inspect") {
      delete b.outcomes;
      delete b.outcomeSource;
    }
    if (hasStockDestination(b.cargoAction)) delete b.to;
    if (!usesManifest(f.cargoAction)) delete b.cargoSource;
    if (b.cargoAction === "supply") delete b.demandQuantity;
    // A changed disposition must not silently widen one material to every
    // carrier in the manifest. Explicit material=none clears that filter.
    if (
      (b.cargoAction === "issue" ||
        b.cargoAction === "remove" ||
        isPreparation(b.cargoAction) ||
        b.cargoAction === "supply") &&
      f.cargoAction !== "supply" &&
      f.cargoAction !== "issue" &&
      f.cargoAction !== "remove"
    )
      delete b.materialId;
    if (isCargoAction(f.cargoAction)) b.cargoAction = f.cargoAction;
    else {
      delete b.cargoAction;
      delete b.cargoSource;
    }
  }
  if (f.demandQuantity) b.demandQuantity = Number(f.demandQuantity);
  if (f.cargoSource) b.cargoSource = blocks.get(f.cargoSource);
  if (f.releasePercent) {
    if (b.outcomes && block.cargoAction !== "inspect")
      throw Error(
        "Remove the existing result options before adding an inspection.",
      );
    b.outcomes = inspectionOutcomes(Number(f.releasePercent));
    if (
      block.outcomes?.find((o) => o.id === "released")?.probability !==
      Number(f.releasePercent)
    )
      delete b.outcomeSource;
  }
  if (f.holdUntil) b.holdUntil = blocks.get(f.holdUntil);
  if (f.alternatives)
    b.alternatives =
      f.alternatives === "none"
        ? undefined
        : f.alternatives.split(",").map((v) => resources.get(v.trim())!);
  if (f.skill) b.skillId = resources.get(f.skill);
  if (f.material) {
    if (
      (b.kind !== "transport" && b.kind !== "activity") ||
      b.measurement ||
      b.outcomes
    )
      throw Error(
        b.name + " · Select an activity or a transport for a material.",
      );
    b.materialId = resources.get(f.material);
  }
  if (f.from || f.to) {
    if (
      b.kind !== "message" &&
      b.kind !== "transport" &&
      !(
        (b.flowRole === "inventory" || hasStockDestination(b.cargoAction)) &&
        !f.from
      )
    )
      throw Error(
        b.name + " · Select a transport or message for these endpoints.",
      );
    if (f.from) b.from = resources.get(f.from);
    if (f.to) b.to = resources.get(f.to);
  }
  if (f.signal) {
    if (!["wait", "message", "event"].includes(b.kind))
      throw Error(b.name + " · A signal requires an event, message or wait.");
    Object.assign(b, signalChange(b, optional(f.signal) ?? ""));
  }
  if (f.condition || f.value) {
    if (b.kind !== "decision" || b.predicate || b.outcomes || b.compare)
      throw Error(b.name + " · Select a rule-based decision.");
    if (f.condition) {
      const condition = optional(f.condition) as ProcessBlock["condition"];
      if (condition !== b.condition) delete b.value;
      b.condition = condition;
    }
    if (f.value) b.value = optional(f.value);
  }
  return b;
}

type Connection = { ref?: string; edge: ProcessEdge; wire: boolean };

// Run new connections through the same port rules as dragging on the canvas.
// Test inputs precede their result paths. Restore the original order at the end
// because a data comparison uses the order of its two incoming edges.
function connect(graph: ProcessGraph, connections: Connection[]) {
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  const order = connections.map((_, i) => i);
  const rank = ({ edge, wire }: Connection) =>
    !wire ? 0 : blocks.get(edge.from)?.kind === "decision" ? 2 : 1;
  order.sort((a, b) => rank(connections[a]) - rank(connections[b]));
  const wired = connections.filter((c) => !c.wire);
  let current = { ...graph, edges: wired.map((c) => c.edge) };
  for (const index of order) {
    const { edge, wire, ref } = connections[index];
    const source = blocks.get(edge.from);
    if (!source || !blocks.has(edge.to))
      throw Error("Choose both ends of a connection.");
    if (!wire) continue;
    if (source.kind === "decision" && !edge.when && ref)
      throw Error(source.name + " · Select an output for each decision path.");
    if (edge.when && source.kind !== "decision")
      throw Error("Only a decision has result paths.");
    const linked = linkBlocks(current, source, edge.to, edge.when, edge.kind);
    if (typeof linked === "string") throw Error(source.name + " · " + linked);
    // Connecting a read, measurement or signal can turn an unconfigured
    // decision into a rule. Use that resolved rule for its outgoing paths.
    if (linked.blocks !== current.blocks)
      blocks.set(
        edge.to,
        linked.blocks.find((b) => b.id === edge.to)!,
      );
    const generated = linked.edges.at(-1)!;
    if (generated.retryLimit && edge.kind && edge.kind !== "control")
      throw Error("A retest must use a workflow connection.");
    linked.edges[linked.edges.length - 1] = {
      ...generated,
      ...edge,
      kind: edge.kind ?? generated.kind,
      when: generated.when,
    };
    current = linked;
  }
  const edges: ProcessEdge[] = [];
  order.forEach((v, i) => {
    edges[v] = current.edges[i];
  });
  const result = { ...current, edges };
  const refs = new Map<string, ProcessEdge>();
  connections.forEach(({ ref, wire }, i) => {
    const edge = edges[i];
    if (ref) refs.set(ref, edge);
    if (
      edge.kind !== "material" ||
      (!wire && graph.edges[i]?.kind === "material")
    )
      return;
    const source = blocks.get(edge.from)!;
    if (
      source.kind === "decision" ||
      outputs(result, source)[0]?.kind === "information"
    )
      throw Error(
        source.name + " · A signal or decision cannot supply material.",
      );
  });
  return { graph: result, edges: refs };
}

// Neither a detached subgraph nor a severed original path should become an
// additional start event simply because all of its local ports are valid.
function checkConnectivity(
  before: ProcessGraph,
  graph: ProcessGraph,
  starts: string[],
) {
  const links = new Map(graph.blocks.map((b) => [b.id, [] as string[]]));
  for (const e of graph.edges) {
    links.get(e.from)!.push(e.to);
    links.get(e.to)!.push(e.from);
  }
  const component = new Map<string, string>();
  for (const b of graph.blocks) {
    if (component.has(b.id)) continue;
    const stack = [b.id];
    while (stack.length) {
      const id = stack.pop()!;
      if (component.has(id)) continue;
      component.set(id, b.id);
      stack.push(...links.get(id)!);
    }
  }
  const anchors = new Set(
    (before.blocks.length ? before.blocks : graph.blocks.slice(0, 1)).map((b) =>
      component.get(b.id)!,
    ),
  );
  for (const id of starts) anchors.add(component.get(id)!);
  // A scheduled production request can run in parallel to the arrivals.
  // Its material dependency anchors it without adding a control edge that
  // would incorrectly wait for all receipts. Never use a virtual dependency
  // to excuse a broken connection between pre-existing blocks.
  const neighbors = new Map<string, Set<string>>();
  for (const { from, to } of supplyLinks(graph)) {
    const a = component.get(from)!,
      b = component.get(to)!;
    if (!neighbors.has(a)) neighbors.set(a, new Set());
    if (!neighbors.has(b)) neighbors.set(b, new Set());
    neighbors.get(a)!.add(b);
    neighbors.get(b)!.add(a);
  }
  for (const anchor of anchors)
    for (const linked of neighbors.get(anchor) ?? []) anchors.add(linked);
  if (
    [...component.values()].some((id) => !anchors.has(id)) ||
    before.edges.some((e) => component.get(e.from) !== component.get(e.to))
  )
    throw Error(
      "Connect the new steps to this process without detaching an existing branch.",
    );
  const used = new Set([
    ...graph.blocks.map((b) => b.groupId),
    ...graph.groups.map((g) => g.parentId),
  ]);
  if (graph.groups.slice(before.groups.length).some((g) => !used.has(g.id)))
    throw Error("Include a step in each new process group.");
}

function checkReceiving(site: Site, model: Workflow, graph: ProcessGraph) {
  const policies = site.inventory?.filter((p) => p.modelId === model.id);
  if (!policies?.length) return;
  const next = {
    ...site,
    workflows: site.workflows?.map((w) =>
      w.id === model.id ? { ...w, graph } : w,
    ),
  };
  for (const p of policies) {
    const issue = linkIssue(next, p);
    if (issue) throw Error(issue);
  }
}

export function editProcess(
  site: Site,
  model: Workflow,
  operations: GraphOperation[],
  assumption = false,
) {
  const before = model.graph;
  const kinds = new Map<string, string>(),
    resources = new Map<string, string>();
  function available(type: string, id: string) {
    const key = targetId(type, id);
    kinds.set(key, type);
    resources.set(key, id);
  }
  for (const a of site.assets)
    if (a.kind !== "wall" && a.kind !== "road")
      available(isMachine(a) ? "equipment" : "location", a.id);
  for (const m of site.materials ?? []) available("material", m.id);
  const events = new Set(
    before.blocks.flatMap((b, i) =>
      b.kind === "event" && !b.flowRole ? ["b" + (i + 1)] : [],
    ),
  );
  const locks = graphLocks(before);
  const modules = moduleScope(site, before, locks);
  const activities = new Map<string, string | undefined>();
  const locals = new Set<string>();
  const handles = new Map([...resources].map(([key, id]) => [id, key]));
  before.resources?.forEach((r, i) => {
    const ref = "a" + (i + 1);
    locals.add(ref);
    resources.set(ref, r.id);
    handles.set(r.id, ref);
  });
  const manifests = new Set<string>();
  const actions = new Map<string, { action: string; source?: string }>();
  const refs = new Map(before.blocks.map((b, i) => [b.id, "b" + (i + 1)]));
  before.blocks.forEach((b, i) => {
    const ref = refs.get(b.id)!;
    if (b.cargo) manifests.add(ref);
    if (b.cargoAction)
      actions.set(ref, {
        action: b.cargoAction,
        source: b.cargoSource ? refs.get(b.cargoSource) : undefined,
      });
    if (b.kind === "activity" && !b.read)
      activities.set("b" + (i + 1), handles.get(b.assetId ?? ""));
  });
  const timing = new Map(
    before.blocks.map((b) => [
      refs.get(b.id)!,
      {
        kind: b.kind,
        ...timingSummary(b, refs),
        asset: handles.get(b.assetId ?? ""),
        to: handles.get(b.to ?? ""),
        material: b.materialId ? targetId("material", b.materialId) : undefined,
      },
    ]),
  );
  checkProcessChange(
    operations,
    { locks, events, modules, locals, activities, manifests, actions, timing },
    kinds,
    assumption,
  );
  const groups = new Map(before.groups.map((g, i) => ["g" + (i + 1), g.id]));
  const blocks = new Map(before.blocks.map((b, i) => ["b" + (i + 1), b.id]));
  const taken = new Set([...groups.values(), ...blocks.values()]);
  // Reserve all names first. Forward references work without trusting
  // model-supplied IDs or relying on the order of operations in the answer.
  for (const { ref } of operations) {
    if (!/^[GB]/.test(ref)) continue;
    let id = "assistant-" + ref;
    while (taken.has(id)) id = "_" + id;
    taken.add(id);
    (ref.startsWith("G") ? groups : blocks).set(ref, id);
  }
  const withGroups = {
    ...before,
    groups: [
      ...before.groups,
      ...operations
        .filter((o) => o.op === "group" && o.ref.startsWith("G"))
        .map((o) => ({ id: groups.get(o.ref)!, name: "" })),
    ],
  };
  const staged = stageModules(
    site,
    withGroups,
    operations,
    modules,
    groups,
    blocks,
    resources,
    taken,
  );
  const graph = {
    ...staged.graph,
    groups: [...staged.graph.groups],
    blocks: [...staged.graph.blocks],
  };
  const protectedPaths = assumption ? materialGatePaths(before) : undefined;
  const connections: Connection[] = graph.edges.map((edge, i) => ({
    ref: "e" + (i + 1),
    edge,
    wire: false,
  }));
  for (const { op, ref, fields } of operations) {
    const f: Fields = Object.fromEntries(
      fields.map(({ key, value }) => [key, value.trim()]),
    );
    const index = Number(ref.slice(1)) - 1;
    if (op === "module") continue;
    if (op === "group") {
      const original = ref.startsWith("g") ? before.groups[index] : undefined;
      const item = original
        ? { ...original }
        : { id: groups.get(ref)!, name: f.name };
      if (f.name) item.name = f.name;
      if (f.parent) {
        const parentId = groups.get(f.parent);
        if (parentId !== item.parentId) {
          item.parentId = parentId;
          delete item.position;
        }
      }
      if (original) graph.groups[index] = item;
      else graph.groups[graph.groups.findIndex((g) => g.id === item.id)] = item;
    } else if (op === "edge") {
      const old = ref.startsWith("e") ? before.edges[index] : undefined;
      const from = f.from ? blocks.get(f.from)! : old!.from;
      const to = f.to ? blocks.get(f.to)! : old!.to;
      const output = staged.ports.get(f.from),
        input = staged.ports.get(f.to);
      if (output && input && output.kind !== input.kind)
        throw Error("Match the flow types of both ports.");
      const edge = { ...old, from, to };
      const port = output ?? input;
      if (port) edge.kind = port.kind;
      if (output) edge.when = output.when;
      if (f.name) edge.name = optional(f.name);
      patchWork(edge, f);
      if (f.kind) edge.kind = f.kind as ProcessEdge["kind"];
      if (f.when) edge.when = optional(f.when);
      const wire = old?.from !== from || old.to !== to;
      if (
        old &&
        protectedPaths?.has(old.to) &&
        (wire ||
          old.when !== edge.when ||
          (old.kind ?? "control") !== (edge.kind ?? "control"))
      )
        throw Error("Confirm the change to a required input path explicitly.");
      if (old) connections[index] = { ref, edge, wire };
      else connections.push({ ref, edge, wire });
    } else {
      const old = ref.startsWith("b") ? before.blocks[index] : undefined;
      const base = old ?? newBlock(site, model, blocks.get(ref)!, f);
      const block = patchBlock(base, f, groups, resources, blocks);
      if (op === "insert") {
        const connection = connections[Number(f.edge.slice(1)) - 1];
        const edge = connection.edge;
        if (edge.retryLimit)
          throw Error("Edit a retry path in the process editor.");
        if (
          block.kind === "event" &&
          block.inputRequired &&
          edge.kind !== "material"
        )
          throw Error(
            "Insert a material gate on an existing material connection.",
          );
        if (block.inputRequired && edge.kind === "information")
          throw Error("Choose a material input for this step.");
        const source = before.blocks.find((b) => b.id === edge.from);
        const destination = before.blocks.find((b) => b.id === edge.to);
        if (!f.group && source?.groupId === destination?.groupId)
          block.groupId = source?.groupId;
        connection.wire = true;
        connection.edge = {
          ...edge,
          to: block.id,
          kind: block.inputRequired ? "material" : edge.kind,
        };
        // The staffed handover stays on the first segment only.
        connections.push({
          wire: true,
          edge: {
            from: block.id,
            to: edge.to,
            kind: edge.kind === "material" ? "material" : undefined,
          },
        });
      }
      if (old) graph.blocks[index] = block;
      else graph.blocks.push(block);
    }
  }
  if (!isProcessGraph(graph))
    throw Error("Check group hierarchy, block properties and process size.");
  const result = connect(graph, connections);
  const issues = validateProcess(site, result.graph);
  if (issues.length) throw Error(issues[0]);
  if (!validLinks(result.graph, site.processComponents ?? []))
    throw Error("Edit shared steps at their definition in the process editor.");
  checkConnectivity(before, result.graph, staged.starts);
  // A connected output alone would launch a new module at time zero.
  for (const members of staged.requiredInputs)
    if (
      !result.graph.edges.some((e) => members.has(e.to) && !members.has(e.from))
    )
      throw Error(
        "Connect an input to this module or request an independent start explicitly.",
      );
  checkReceiving(site, model, result.graph);
  return { ...result, blocks, groups, ports: staged.ports };
}
