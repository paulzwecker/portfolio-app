import type {
  ProcessGraph,
  ProcessResult,
  ProcessBlock,
  ProcessEdge,
  ResultOption,
} from "./process-v7";
import { uid } from "./model";
import { dataIssue, dataNames } from "./process-data";

export type OutputPort = {
  id: string;
  name: string;
  kind: NonNullable<ProcessEdge["kind"]>;
};
const binary = [
  { id: "yes", name: "Yes" },
  { id: "no", name: "No" },
];

// Templates saved before V17.2 have a signal but no explicit hold flag.
// Keep these signal IDs in sync with the public projection in lean_public_twin.
export function isHoldSignal(b: ProcessBlock) {
  return (
    b.kind === "message" &&
    ["Lot on hold", "Batch on hold", "lot-quarantined", "On hold"].includes(
      b.signal?.trim() ?? "",
    )
  );
}

// Preserve a legacy hold across a signal rename. Only the explicit
// Weekly check setting should turn it back into a possible release.
export function signalChange(
  block: ProcessBlock,
  signal: string,
): Partial<ProcessBlock> {
  return {
    signal: signal || undefined,
    ...(isHoldSignal(block) ? { hold: true } : {}),
  };
}

export function holdsLot(b: ProcessBlock) {
  return b.hold === true || isHoldSignal(b);
}

export function reachedHold(graph: ProcessGraph, result: ProcessResult) {
  return graph.blocks.find(
    (b) =>
      holdsLot(b) &&
      result.steps.some((s) => s.blockId === b.id && s.state === "done"),
  );
}

export function labOutcomes(
  idFor: (name: string) => string = uid,
): ResultOption[] {
  return ["Passed", "Failed", "Inconclusive"].map((name, i) => ({
    id: idFor(name),
    name,
    probability: [95, 3, 2][i],
  }));
}
export function laboratory(
  id = uid(),
  idFor?: (name: string) => string,
): ProcessBlock {
  return {
    id,
    kind: "activity",
    name: "Laboratory test",
    owner: "Lab",
    people: 1,
    minutes: 45,
    maxMinutes: 60,
    inputRequired: true,
    outcomes: labOutcomes(idFor),
  };
}
export function resultSource(graph: ProcessGraph, b: ProcessBlock) {
  const inputs = graph.edges.filter((e) => e.to === b.id);
  if (inputs.length !== 1) return;
  return graph.blocks.find(
    (other) =>
      inputs[0].from === other.id &&
      other.kind === "activity" &&
      (other.outcomes?.length || other.measurement),
  );
}

export function outputs(graph: ProcessGraph, b: ProcessBlock): OutputPort[] {
  if (b.kind === "decision") {
    const source = resultSource(graph, b);
    const outcomes =
      b.outcomes ??
      (b.predicate || b.condition || source?.measurement
        ? binary
        : source?.outcomes);
    return (outcomes ?? []).map((o) => ({
      id: o.id,
      name: o.name,
      kind: "control",
    }));
  }
  if (
    b.kind === "message" ||
    (b.kind === "event" && b.signal) ||
    b.outcomes ||
    b.read ||
    b.measurement
  )
    return [
      {
        id: "information",
        name: b.read
          ? dataNames[b.read]
          : (b.measurement?.name ?? (b.outcomes ? "Result" : "Information")),
        kind: "information",
      },
    ];
  if (b.kind === "transport" || b.materialId)
    return [{ id: "material", name: "Material", kind: "material" }];
  return [{ id: "control", name: "Connect", kind: "control" }];
}

// Follow the wiring, including an approval relayed through another message.
// Event names and step order do not identify a prerequisite.
export function materialGatePaths(graph: ProcessGraph) {
  const pending = graph.blocks
    .filter((b) => b.kind === "event" && b.inputRequired && !b.flowRole)
    .map((b) => b.id);
  const paths = new Set<string>();
  if (!pending.length) return paths;
  const parents = new Map<string, string[]>();
  for (const edge of graph.edges) {
    const incoming = parents.get(edge.to) ?? [];
    incoming.push(edge.from);
    parents.set(edge.to, incoming);
  }
  while (pending.length) {
    const id = pending.pop()!;
    if (paths.has(id)) continue;
    paths.add(id);
    pending.push(...(parents.get(id) ?? []));
  }
  return paths;
}

export function missingInput(graph: ProcessGraph, b: ProcessBlock) {
  if (
    b.inputRequired &&
    !graph.edges.some((e) => e.to === b.id && e.kind === "material")
  )
    return b.kind === "transport" || b.kind === "event"
      ? "Connect a material input"
      : "Connect a sample";
  if (b.predicate) {
    const required = b.predicate.value === undefined ? 2 : 1;
    const incoming = graph.edges.filter((e) => e.to === b.id);
    if (
      incoming.length !== required ||
      incoming.some(
        (edge) =>
          !graph.blocks.some((input) => input.id === edge.from && input.read),
      )
    )
      return required === 2
        ? "Connect two data reads"
        : "Connect one data read";
    return;
  }
  if (
    b.kind === "decision" &&
    !b.condition &&
    !b.outcomes &&
    !resultSource(graph, b)
  )
    return "Connect a result or choose a rule";
}
export function resolveMaterial(graph: ProcessGraph, b: ProcessBlock) {
  let materialId = b.materialId,
    from = b.from;
  const seen = new Set<string>();
  let current: ProcessBlock | undefined = b;
  while (current && !seen.has(current.id) && (!materialId || !from)) {
    const id: string = current.id;
    seen.add(id);
    const inputs: ProcessEdge[] = graph.edges.filter(
      (e) => e.to === id && e.kind === "material",
    );
    if (inputs.length !== 1) break;
    current = graph.blocks.find((other) => other.id === inputs[0].from);
    if (!current) break;
    materialId ??= current.materialId;
    from ??= current.kind === "transport" ? current.to : current.assetId;
  }
  return { materialId, from };
}
export function labelFor(graph: ProcessGraph, b: ProcessBlock, id: string) {
  return (
    b.outcomes?.find((o) => o.id === id)?.name ??
    outputs(graph, b).find((o) => o.id === id)?.name ??
    binary.find((o) => o.id === id)?.name ??
    "Unassigned"
  );
}

export function canConnect(
  graph: ProcessGraph,
  from: ProcessBlock,
  to: ProcessBlock,
  port?: string,
) {
  return typeof connection(graph, from, to, port) !== "string";
}
function connection(
  graph: ProcessGraph,
  from: ProcessBlock,
  to: ProcessBlock,
  port?: string,
  requestedKind?: ProcessEdge["kind"],
): ProcessEdge | string {
  if (graph.edges.length >= 1024)
    return "Maximum of 1,024 transitions per model.";
  if (from.id === to.id) return "Choose a different block.";
  if (graph.edges.some((e) => e.from === from.id && e.to === to.id))
    return "This connection already exists.";
  if (to.predicate) {
    if (!from.read) return "Connect a data read to Compare.";
    const incoming = graph.edges.filter((e) => e.to === to.id);
    if (incoming.length >= (to.predicate.value === undefined ? 2 : 1))
      return "All comparison inputs are connected.";
    const first = graph.blocks.find((b) => b.id === incoming[0]?.from);
    const issue = first && dataIssue(first, from);
    if (issue) return issue;
  }
  if (
    from.read &&
    to.kind === "decision" &&
    !to.predicate &&
    (to.compare ||
      to.outcomes ||
      to.condition ||
      graph.edges.some((e) => e.to === to.id))
  )
    return "Connect this value to a new comparison.";
  const branches = outputs(graph, from);
  const output = branches.find(
    (o) =>
      (!port || o.id === port) &&
      (from.kind !== "decision" ||
        !graph.edges.some((e) => e.from === from.id && e.when === o.id)),
  );
  if (!output)
    return branches.length
      ? "Choose an unused output or edit the existing connection."
      : "Connect a result to the decision first, or choose a rule.";
  const choice = from.kind === "decision";
  const repeat = choice && resultSource(graph, from)?.id === to.id;
  // A return via a request block carries control, never a second sample.
  const retest =
    to.inputRequired &&
    to.kind === "activity" &&
    graph.edges.some(
      (e) =>
        e.from === to.id &&
        graph.edges.some((out) => out.from === e.to && out.to === from.id),
    );
  // A decision authorizes a move. The upstream lot must supply the material.
  // Release events combine one physical input with scheduling information.
  // Notifications must remain information when a user reconnects them.
  const notification =
    to.kind === "event" &&
    to.inputRequired &&
    (output.kind === "information" || from.kind === "event");
  // An acknowledgment can come from an ordinary activity. An explicit
  // workflow or information edge must not claim the gate's material input.
  const prerequisite =
    to.kind === "event" &&
    to.inputRequired &&
    (requestedKind === "control" ||
      requestedKind === "information" ||
      (!requestedKind &&
        output.kind === "control" &&
        graph.edges.some((e) => e.to === to.id && e.kind === "material")));
  const material =
    !choice &&
    !notification &&
    !prerequisite &&
    (to.kind === "transport" || to.inputRequired);
  if (material && !retest && output.kind === "information")
    return "This input needs material. Connect a lot or a sample instead of a message.";
  if (
    material &&
    !repeat &&
    !retest &&
    to.inputRequired &&
    graph.edges.some((e) => e.to === to.id && e.kind === "material")
  )
    return "This input already has its material. Use a workflow connection for an additional prerequisite.";
  if (
    to.kind === "decision" &&
    !to.condition &&
    !to.outcomes &&
    (resultSource(graph, to) ||
      ((from.measurement || from.outcomes) &&
        graph.edges.some((e) => e.to === to.id)))
  )
    return "This decision already has a result. Use another decision for this test.";
  let kind = output.kind;
  if (repeat || retest) kind = "control";
  else if (material) kind = "material";
  else if (prerequisite && requestedKind) kind = requestedKind;
  else if ((to.kind === "message" || notification) && output.kind === "control")
    kind = "information";
  return {
    from: from.id,
    to: to.id,
    kind,
    when: choice ? output.id : undefined,
    retryLimit: repeat ? 1 : undefined,
  };
}

export function linkBlocks(
  graph: ProcessGraph,
  block: ProcessBlock,
  to: string,
  port?: string,
  requestedKind?: ProcessEdge["kind"],
): ProcessGraph | string {
  const target = graph.blocks.find((b) => b.id === to);
  if (!target) return "Select a destination in this model.";
  const edge = connection(graph, block, target, port, requestedKind);
  if (typeof edge === "string") return edge;
  // A test may be reached again through a single unbranched retest request.
  // Limit the decision branch itself, even when the last segment was drawn last.
  if (target.kind === "activity" && (target.measurement || target.outcomes)) {
    const parent = graph.edges.find(
      (e) =>
        e.to === block.id &&
        graph.edges.some(
          (input) => input.from === target.id && input.to === e.from,
        ),
    );
    const gate = parent && graph.blocks.find((d) => d.id === parent.from);
    if (
      parent &&
      gate?.kind === "decision" &&
      resultSource(graph, gate) === target
    ) {
      return {
        ...graph,
        edges: [
          ...graph.edges.map((e) =>
            e === parent ? { ...e, retryLimit: e.retryLimit ?? 1 } : e,
          ),
          { ...edge, kind: "control" },
        ],
      };
    }
  }
  let dest = target;
  if (
    target.kind === "decision" &&
    !target.predicate &&
    !target.condition &&
    !target.outcomes &&
    !resultSource(graph, target)
  ) {
    if (block.read) dest = { ...target, predicate: { operator: "gte" } };
    else if (block.measurement && !target.compare)
      dest = {
        ...target,
        compare: { operator: "gte", value: block.measurement.value },
      };
    else if (block.signal && ["message", "event"].includes(block.kind))
      dest = { ...target, condition: "signal", value: block.signal };
  }
  return {
    ...graph,
    blocks:
      dest === target
        ? graph.blocks
        : graph.blocks.map((b) => (b === target ? dest : b)),
    edges: [...graph.edges, edge],
  };
}
