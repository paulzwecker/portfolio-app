import { leadsToPurchase } from "./purchase-workflow";
import { fragment, splitReservation, usesResource } from "./process-library";
import {
  holdsLot,
  labelFor,
  materialGatePaths,
  resolveMaterial,
} from "./process-ports";
import type { ProcessBlock, ProcessGraph, ProcessGroup } from "./process-v7";

type Boundary = { id: string; name: string };

// Run the selected subtree in isolation. Boundary events are observation
// points, not another activation of the surrounding product's work.
export function groupTrial(source: ProcessGraph, group: ProcessGroup | string) {
  const root = typeof group === "string" ? group : group.id;
  const graph = structuredClone(fragment(source, "g:" + root));
  const inside = new Set(graph.blocks.map((b) => b.id));
  const blocks = new Map(source.blocks.map((b) => [b.id, b]));
  const inputs: Boundary[] = [];
  const outputs: Boundary[] = [];
  const incoming = new Map<string, Boundary>();
  const taken = new Set([...blocks.keys(), ...source.groups.map((g) => g.id)]);
  let counter = 0;
  function boundary(name: string): Boundary {
    let id: string;
    do id = "trial-port-" + ++counter;
    while (taken.has(id));
    return { id, name: name.slice(0, 240) };
  }

  for (const g of graph.groups) if (g.id === root) delete g.parentId;
  // Resolve upstream stock and pickup references before removing external
  // tasks. A stub must never reserve the original machine or deliver twice.
  for (const b of graph.blocks) {
    if (!b.read && !b.owner && leadsToPurchase(source, b))
      b.owner = "Purchasing";
    if (b.kind === "transport" && b.inputRequired)
      Object.assign(b, resolveMaterial(source, b));
  }
  graph.resources = structuredClone(
    source.resources?.filter((r) =>
      graph.blocks.some((b) => usesResource(b, r.id)),
    ),
  );

  // Rebuild in source order. A comparison can receive one read from inside
  // and a second one from outside the group, in either operand order.
  graph.edges = [];
  for (const edge of source.edges) {
    if (inside.has(edge.from) === inside.has(edge.to)) {
      if (inside.has(edge.from)) graph.edges.push({ ...edge });
      continue;
    }
    const from = blocks.get(edge.from);
    const to = blocks.get(edge.to);
    if (!from || !to) {
      // Keep invalid references visible to the normal validation pass.
      graph.edges.push({ ...edge });
      continue;
    }
    const { name, kind, when } = edge;
    const path = when && labelFor(source, from, when);
    if (inside.has(edge.to)) {
      // Multiple consumers see the same synthetic reading or sampled result.
      const reading =
        from.kind === "activity" &&
        (from.read || from.outcomes || from.measurement);
      let port = reading ? incoming.get(from.id) : undefined;
      if (!port) {
        port = boundary([from.name, path, name].filter(Boolean).join(" · "));
        const input: ProcessBlock = { ...port, kind: "event" };
        if (reading) {
          input.kind = "activity";
          if (from.read) {
            input.read = from.read;
            input.owner = from.owner;
            input.materialId = from.materialId;
          }
          input.outcomes = structuredClone(from.outcomes);
          input.measurement = structuredClone(from.measurement);
          incoming.set(from.id, port);
        } else if (from.kind === "message" || from.kind === "event")
          input.signal = from.signal;
        inputs.push(port);
        graph.blocks.push(input);
      }
      graph.edges.push({ from: port.id, to: to.id, kind, name });
    } else {
      const port = boundary([path, name, to.name].filter(Boolean).join(" · "));
      outputs.push(port);
      graph.blocks.push({
        ...port,
        kind: "event",
        ...(holdsLot(to) || holdsLot(from) ? { hold: true } : {}),
      });
      graph.edges.push({ from: from.id, to: port.id, kind, name, when });
    }
  }
  return {
    graph,
    inputs,
    outputs,
    reservationIssue: splitReservation(source, inside),
  };
}

// Isolated tests assume boundary inputs are supplied. A scheduled assignment
// must not treat a synthetic event as a real material delivery or approval.
export function gateBoundaryIssue(part: ReturnType<typeof groupTrial>) {
  if (part.reservationIssue) return part.reservationIssue;
  if (!part.inputs.length) return;
  const paths = materialGatePaths(part.graph);
  const external = part.inputs.find((i) => paths.has(i.id));
  if (external)
    return (
      external.name +
      " · A material gate depends on an input outside this group. Assign the enclosing process or include the source step."
    );
}
