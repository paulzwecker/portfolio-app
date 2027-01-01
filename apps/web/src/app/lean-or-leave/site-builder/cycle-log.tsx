import type { Site } from "./model";
import type {
  ProcessCycle,
  ProcessEvent,
  ProcessGraph,
  ProcessResult,
} from "./process-v7";
import { visitLabels } from "./process-visits";
import "./cycle-log.css";

// Steps contain the final reason for a wait and the last crew. Use the event
// stream for current waits, and the actual cycle for each resource assignment.
function waitingAt(
  result: ProcessResult,
  minute: number,
  repeated: Set<string>,
) {
  const waiting = new Map<string, { since: number; event: ProcessEvent }>();
  const ready = new Set<string>();
  for (const event of result.events) {
    const id = event.blockId;
    if (!repeated.has(id) || event.at > minute) continue;
    // Timed incoming edges can log work under the recipient's ID.
    if (event.state === "ready") ready.add(id);
    if (!ready.has(id)) continue;
    const since = waiting.get(id)?.since;
    if (
      event.state === "waiting" ||
      (event.state === "blocked" && since !== undefined)
    )
      waiting.set(id, { since: since ?? event.at, event });
    else waiting.delete(id);
  }
  return waiting;
}

function timing(cycle: ProcessCycle, minute: number) {
  const end =
    cycle.end !== undefined && cycle.end <= minute ? cycle.end : undefined;
  const cancelled =
    cycle.cancelledAt !== undefined && cycle.cancelledAt <= minute
      ? cycle.cancelledAt
      : undefined;
  const until = end ?? cancelled;
  return {
    until,
    status:
      cancelled !== undefined
        ? "Cancelled"
        : end !== undefined
          ? "Completed"
          : "Active",
    // The full interruption total becomes observable only at the end.
    paused: until === undefined ? undefined : cycle.paused,
  };
}

export function CycleLog({
  site,
  graph,
  result,
  minute,
  format = (at) => "+" + at + " min",
}: {
  site: Site;
  graph: ProcessGraph;
  result: ProcessResult;
  minute: number;
  format?: (at: number) => string;
}) {
  const repeated = new Set(
    graph.blocks
      .filter((b) => b.repeatCount || b.carriersPerTrip)
      .map((b) => b.id),
  );
  if (!repeated.size || !result.steps.some((s) => repeated.has(s.blockId)))
    return null;
  const labels = visitLabels(site, graph);
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  const names = new Map(
    [...site.assets, ...(graph.resources ?? [])].map((r) => [r.id, r.name]),
  );
  const stepName = (id: string) =>
    [labels.get(id), blocks.get(id)?.name ?? id].filter(Boolean).join(" · ");
  const waiting = waitingAt(result, minute, repeated);
  const blocked = Array.from(waiting.values()).filter(
    ({ event }) => event.state === "blocked",
  ).length;
  const queued = waiting.size - blocked;
  const cycles = (result.cycles ?? [])
    .filter((c) => c.start <= minute)
    .map((c) => ({ ...c, ...timing(c, minute) }));
  const complete = cycles.filter((c) => c.status === "Completed").length;
  const active = cycles.filter((c) => c.status === "Active").length;
  const cancelled = cycles.length - complete - active;
  const loads = new Map<string, Map<string, number>>();
  for (const row of result.cargo ?? []) {
    if (!row.actual || row.at > minute) continue;
    const key = JSON.stringify([row.blockId, row.carrierId.trim()]);
    const totals = loads.get(key) ?? new Map<string, number>();
    totals.set(row.unit, (totals.get(row.unit) ?? 0) + row.actual);
    loads.set(key, totals);
  }
  function quantity(cycle: ProcessCycle) {
    const source = blocks.get(cycle.blockId)?.cargoSource;
    const totals = new Map<string, number>();
    for (const [index, id] of (cycle.carrierIds ?? []).entries()) {
      const amounts = loads.get(
        JSON.stringify([cycle.sourceIds?.[index] ?? source, id]),
      );
      if (amounts)
        for (const [unit, amount] of amounts)
          totals.set(
            unit,
            (totals.get(unit) ?? 0) + (cycle.carrierAmounts?.[index] ?? amount),
          );
    }
    return Array.from(
      totals,
      ([unit, amount]) => Number(amount.toPrecision(14)) + " " + unit,
    ).join(" · ");
  }
  function carrierLabel(cycle: ProcessCycle, id: string, i: number) {
    const source = cycle.sourceIds?.[i];
    if (!source) return id;
    return (
      id +
      " (" +
      (labels.get(source) ?? blocks.get(source)?.name ?? source) +
      ")"
    );
  }
  return (
    <details className="cycle-log">
      <summary>
        Cycle history · {complete} complete · {active} active
        {cancelled > 0 && " · " + cancelled + " cancelled"}
        {queued > 0 && " · " + queued + " waiting"}
        {blocked > 0 && " · " + blocked + " blocked"}
      </summary>
      {Array.from(waiting, ([id, { since, event }]) => {
        const stopped = event.state === "blocked";
        return (
          <p key={id}>
            <strong>{stepName(id)}</strong> · {stopped ? "Blocked" : "Waiting"}{" "}
            · {(stopped ? event.at : minute) - since} min · {event.reason}
          </p>
        );
      })}
      {!cycles.length ? (
        <p>No cycles started yet.</p>
      ) : (
        <ol aria-label="Cycle history">
          {cycles.map((c) => {
            const load = quantity(c);
            const resource =
              c.resourceId && (names.get(c.resourceId) ?? c.resourceId);
            const wait = c.start - c.ready;
            return (
              <li
                key={JSON.stringify([c.blockId, c.index])}
                data-state={c.status}
              >
                <div>
                  <strong>{stepName(c.blockId)}</strong>
                  <span>
                    {c.carrierIds ? "Trip" : "Cycle"} {c.index}
                    {c.carrierIds &&
                      " · " +
                        c.carrierIds
                          .map((id, i) => carrierLabel(c, id, i))
                          .join(", ")}
                  </span>
                  {load && <span>Load · {load}</span>}
                </div>
                <div>
                  <strong>{resource ?? "No resource"}</strong>
                  <span>
                    {format(c.start)} –{" "}
                    {c.until === undefined ? "now" : format(c.until)}
                  </span>
                  {c.crew.length > 0 && (
                    <span>Starting crew · {c.crew.length}</span>
                  )}
                </div>
                <div>
                  <strong>
                    {c.status} · {(c.until ?? minute) - c.start} min
                  </strong>
                  {wait > 0 && <span>Waited {wait} min</span>}
                  {!!c.paused && <span>Paused {c.paused} min</span>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </details>
  );
}
