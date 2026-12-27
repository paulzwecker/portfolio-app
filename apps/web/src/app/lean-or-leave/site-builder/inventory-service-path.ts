import type { MaterialRole } from "./material-flow";
import { holdsLot } from "./process-ports";
import type { ProcessBlock, ProcessGraph } from "./process-v7";
import { hierarchy } from "./v7-editor-layout";

// A split can launch multiple reviews, but it must not both release and
// reject the same lot. Collapse work leading to the same decision. Only a
// decision may choose between different dispositions. Retry arcs are handled
// by the runtime. A sample with an explicit decision gate still needs its lot,
// but that material edge cannot independently trigger the sample.
export function conflictingRelease(
  graph: ProcessGraph,
  start: string,
  exit: string,
) {
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  const gated = new Set(
    graph.edges
      .filter(
        (e) =>
          !e.retryLimit &&
          blocks.get(e.from)?.kind === "decision" &&
          blocks.get(e.to)?.inputRequired,
      )
      .map((e) => e.to),
  );
  const outgoing = new Map<string, string[]>();
  for (const e of graph.edges) {
    if (e.retryLimit || (e.kind === "material" && gated.has(e.to))) continue;
    if (!outgoing.has(e.from)) outgoing.set(e.from, []);
    outgoing.get(e.from)!.push(e.to);
  }
  const hold = Symbol("hold");
  const destinations = new Map<string, string | typeof hold | undefined>();
  let conflict: string | undefined;
  function destination(id: string): string | typeof hold | undefined {
    if (id === exit) return id;
    if (destinations.has(id)) return destinations.get(id);
    const block = blocks.get(id);
    if (!block) return;
    if (holdsLot(block)) return hold;
    // Draft diagrams can still contain invalid loops during validation.
    destinations.set(id, undefined);
    const choices = new Set(outgoing.get(id)?.map(destination));
    choices.delete(undefined);
    if (choices.size > 1 && block.kind !== "decision") conflict = block.name;
    const value = choices.size > 1 ? id : choices.values().next().value;
    destinations.set(id, value);
    return value;
  }
  destination(start);
  return conflict;
}

// A delivery and a call-off are separate calendar instances. The two
// services exchange physical stock via the ledger. An arbitrary path out of
// an instance and back would become an unconditional input when isolated.
export function inventoryServiceIssue(
  graph: ProcessGraph,
  roles: Map<MaterialRole, ProcessBlock>,
) {
  const tree = hierarchy(graph);
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  const receiving = roles.get("receipt")?.groupId;
  const supply = roles.get("pick")?.groupId;
  if (!receiving || !supply || receiving === supply)
    return "Keep receiving and picking in separate groups.";

  const outgoing = new Map<string, string[]>();
  const service = new Map<string, string>();
  for (const b of graph.blocks) {
    for (const g of tree.path(b.groupId)) {
      if (g.id !== receiving && g.id !== supply) continue;
      if (service.has(b.id))
        return "Keep receiving and picking in separate groups.";
      service.set(b.id, g.id);
    }
  }

  for (const e of graph.edges) {
    const from = service.get(e.from),
      to = service.get(e.to);
    if (from && from === to) {
      if (!outgoing.has(e.from)) outgoing.set(e.from, []);
      outgoing.get(e.from)!.push(e.to);
      continue;
    }
    const order = e.to === roles.get("order")?.id;
    if (!from && !to && !order) continue;
    const source = blocks.get(e.from);
    const label = source?.name ?? "Material flow";
    if (e.minutes || e.people)
      return (
        label + " · Move handover work into the receiving or supply group."
      );
    if (
      (!from &&
        (order || e.to === roles.get("released")?.id) &&
        source?.kind === "event" &&
        !source.flowRole) ||
      (!from &&
        e.from === roles.get("arrived")?.id &&
        e.to === roles.get("receipt")?.id) ||
      ((e.from === roles.get("available")?.id ||
        e.from === roles.get("putaway")?.id) &&
        e.to === roles.get("reserve")?.id) ||
      (!to && e.from === roles.get("ready")?.id)
    )
      continue;
    return (
      label +
      " · Keep all intermediate steps inside their receiving or supply group."
    );
  }

  function reachable(start: string, avoid?: string) {
    const seen = new Set([start]);
    for (const id of seen)
      for (const next of outgoing.get(id) ?? [])
        if (next !== avoid) seen.add(next);
    return seen;
  }

  for (const [group, entry, exit, gates] of [
    [
      receiving,
      "receipt",
      "putaway",
      roles.has("release") ? ["release" as const] : [],
    ],
    [supply, "reserve", "ready", ["released", "pick", "issue"]],
  ] as const) {
    const start = roles.get(entry),
      finish = roles.get(exit);
    if (
      !start ||
      !finish ||
      service.get(start.id) !== group ||
      service.get(finish.id) !== group
    )
      return group === receiving
        ? "Reconnect the receiving path through Putaway."
        : "Connect the reservation through order release, pick and issue to the material-ready event.";
    const visited = reachable(start.id);
    if (!visited.has(finish.id))
      return start.name + " · Reconnect the path through " + finish.name + ".";
    let previous = start;
    for (const gate of gates) {
      const step = roles.get(gate);
      if (
        !step ||
        !reachable(previous.id).has(step.id) ||
        !reachable(step.id).has(finish.id) ||
        reachable(start.id, step.id).has(finish.id)
      )
        return (
          finish.name +
          " · Keep every path through " +
          (step?.name ?? gate) +
          "."
        );
      previous = step;
    }
    const conflict = conflictingRelease(graph, start.id, finish.id);
    if (conflict)
      return conflict + " · Do not release and hold the same lot in parallel.";
    for (const [id, serviceId] of service) {
      if (group !== serviceId) continue;
      const b = blocks.get(id)!;
      if (!visited.has(id))
        return (
          b.name +
          " · Connect this step to " +
          start.name +
          " or move it outside the group."
        );
      const next = outgoing.has(id);
      if (holdsLot(b) && (next || b === finish))
        return b.name + " · A hold must be a separate terminal step.";
      if (b !== finish && !next && !holdsLot(b))
        return (
          b.name +
          " · Continue to " +
          finish.name +
          " or mark this exit as a hold."
        );
      if (b === finish && next)
        return b.name + " · Move work before this output.";
    }
  }
}
