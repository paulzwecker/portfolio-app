import { reservationHistory } from "./reservation-history";
import type { Site } from "./model";
import type { ProcessEvent, ProcessGraph, ProcessResult } from "./process-v7";

// The identity is a linked occurrence within one run. A registration number
// or a permanent fleet asset would conflate two visits by the same vehicle.
export function visitLabels(site: Site, graph: ProcessGraph) {
  const result = new Map<string, string>();
  const counters = new Map<string, number>();
  const defs = new Map(
    site.processComponents?.map((def) => [def.id, def.visit]),
  );
  for (const group of graph.groups) {
    const link = group.shared;
    const visit = link && defs.get(link.componentId);
    if (!link || !visit) continue;
    const n = (counters.get(visit) ?? 0) + 1;
    counters.set(visit, n);
    const name = visit[0].toUpperCase() + visit.slice(1) + " " + n;
    result.set(group.id, name);
    for (const member of link.members) result.set(member.id, name);
  }
  return result;
}

// A timed edge records its work under the recipient's ID. It can start
// well before that block is eligible. A stopped run also emits "blocked"
// for every unvisited descendant. Neither event is a physical arrival.
function visitStates(
  graph: ProcessGraph,
  result: ProcessResult,
  minute: number,
) {
  const states = new Map<string, ProcessEvent>();
  const prevented = new Set<string>();
  const transfers = new Set(
    graph.edges.filter((e) => e.minutes).map((e) => e.to),
  );
  const ready = new Map<string, number>();
  if (transfers.size)
    for (const step of result.steps)
      if (step.ready !== undefined && step.ready <= minute)
        ready.set(step.blockId, step.ready);
  for (const e of result.events) {
    if (e.at > minute) continue;
    const prior = states.get(e.blockId);
    if (e.state === "blocked" && !prior) {
      prevented.add(e.blockId);
      continue;
    }
    if (
      e.state !== "skipped" &&
      transfers.has(e.blockId) &&
      e.at < (ready.get(e.blockId) ?? Infinity)
    )
      continue;
    // A change of blocker updates the explanation, not the queue entry time.
    // This also preserves a real wait when the trial stops.
    states.set(
      e.blockId,
      prior?.state === "waiting" &&
        (e.state === "blocked" ||
          (e.state === "waiting" && prior.stateId === e.stateId))
        ? { ...e, at: prior.at }
        : e,
    );
  }
  return { states, prevented };
}

function holdsResource(event?: ProcessEvent) {
  // A state machine retains its reservation across a signal wait. A task
  // queued for an unavailable worker or place has not acquired anything.
  return (
    event?.state === "active" || (event?.state === "waiting" && !!event.stateId)
  );
}

export function visitsAt(
  site: Site,
  graph: ProcessGraph,
  result: ProcessResult,
  minute: number,
) {
  const labels = visitLabels(site, graph);
  const defs = new Map(site.processComponents?.map((def) => [def.id, def]));
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  const locations = new Map(
    [...site.assets, ...(graph.resources ?? [])].map((a) => [a.id, a.name]),
  );
  const { states, prevented } = visitStates(graph, result, minute);
  const held = new Map(
    reservationHistory(graph, result, minute)
      .filter((r) => r.end === undefined)
      .map((r) => [r.stepId, r.resourceId]),
  );
  const checks = new Map<string, number>();
  for (const row of result.cargo ?? [])
    if (row.at <= minute)
      checks.set(row.blockId, (checks.get(row.blockId) ?? 0) + 1);
  return graph.groups.flatMap((group) => {
    const link = group.shared;
    const def = link && defs.get(link.componentId);
    const name = labels.get(group.id);
    if (!link || !def?.visit || !name) return [];
    const members = link.members.flatMap((m) => {
      const block = blocks.get(m.id);
      return block ? [{ key: m.key, block, event: states.get(m.id) }] : [];
    });
    // An outbound handoff that starts the stock work ends the visit.
    // The warehouse and lab can continue inside the same module without
    // carrying the visitor or its dock into those resource queues.
    const handoff = def.ports?.find(
      (p) =>
        p.direction === "out" &&
        def.graph.edges.some(
          (e) =>
            e.from === p.key &&
            e.when === p.when &&
            def.graph.blocks.some((b) => b.id === e.to && b.cargoAction),
        ) &&
        members.some(
          (m) =>
            m.key === p.key &&
            m.event?.state === "done" &&
            (!p.when || p.when === m.event.outcome),
        ),
    );
    const departure =
      handoff && members.find((m) => m.key === handoff.key)?.event;
    const seen = members.filter((m) => m.event && m.event.state !== "skipped");
    const inProgress = seen.filter((m) => m.event!.state !== "done");
    const finished =
      !!departure ||
      (seen.length > 0 && !inProgress.length && members.every((m) => m.event));
    const exit =
      handoff ??
      (finished &&
        def.ports?.find(
          (p) =>
            p.direction === "out" &&
            members.some(
              (m) =>
                m.key === p.key &&
                m.event?.state === "done" &&
                (!p.when || p.when === m.event.outcome),
            ),
        ));
    const active = !finished
      ? (inProgress.find((m) => m.event!.state === "active") ??
        inProgress.find((m) => m.event!.state === "waiting") ??
        inProgress[0])
      : undefined;
    const event = active?.event;
    const manifest =
      event?.state === "active" ? active?.block.cargo : undefined;
    const checked = active ? (checks.get(active.block.id) ?? 0) : 0;
    const current = manifest?.[checked];
    const resource = event?.resourceId ?? active?.block.assetId;
    const pending = !!seen.length && !finished && !active;
    const waiting =
      pending || event?.state === "waiting" || event?.state === "blocked";
    let status = "Expected";
    if (!seen.length) {
      if (members.some((m) => prevented.has(m.block.id)))
        status = "Not started";
      else if (members.length && members.every((m) => m.event))
        status = "Skipped";
    } else if (finished) status = exit ? exit.name : "Visit ended";
    else if (active && event)
      status = waiting ? event.reason : active.block.name;
    else status = "Waiting for remaining inputs";
    const retained = members.flatMap((m) =>
      held.has(m.block.id) ? [held.get(m.block.id)!] : [],
    );
    const occupied = departure
      ? []
      : [
          ...new Set([
            ...retained,
            ...inProgress.flatMap((m) => {
              const id = m.event?.resourceId ?? m.block.assetId;
              return id && holdsResource(m.event) ? [id] : [];
            }),
          ]),
        ];
    const location = occupied[0];
    return [
      {
        id: group.id,
        name,
        kind: def.visit,
        ...(manifest &&
          current && {
            cargo: {
              checked,
              total: manifest.length,
              id: current.id,
              lot: current.lot,
            },
          }),
        status,
        waiting,
        occupied,
        present: seen.length > 0 && !finished,
        location: location ? locations.get(location) : undefined,
        equipment: occupied
          .slice(1)
          .map((id) => locations.get(id))
          .filter(Boolean)
          .join(" · "),
        requested:
          waiting && resource && !holdsResource(event)
            ? locations.get(resource)
            : undefined,
        when:
          departure?.at ??
          (finished ? Math.max(...seen.map((m) => m.event!.at)) : event?.at),
      },
    ];
  });
}
