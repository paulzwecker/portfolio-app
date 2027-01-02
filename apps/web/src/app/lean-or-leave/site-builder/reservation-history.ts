import type { ProcessGraph, ProcessResult } from "./process-v7";

export type ResourceUse = {
  stepId: string;
  resourceId: string;
  start: number;
  end?: number;
  cancelled?: boolean;
};

// Reconstruct only from observations at the cursor. Completion of a request
// ends the work of its crew. Only a separate release ends a multi-step hold.
export function reservationHistory(
  graph: ProcessGraph,
  result: ProcessResult,
  minute: number,
) {
  const tracked = new Map(
    graph.blocks
      .filter((b) => b.holdUntil || b.alternatives?.length)
      .map((b) => [b.id, b]),
  );
  const uses: ResourceUse[] = [];
  if (!tracked.size) return uses;
  const held = new Map<string, ResourceUse>();
  function release(id: string, at: number, cancelled: boolean) {
    const row = held.get(id);
    if (!row) return;
    held.delete(id);
    row.end = at;
    row.cancelled = cancelled;
  }
  for (const event of result.events) {
    if (event.at > minute) continue;
    const id = event.blockId;
    const block = tracked.get(id);
    if (
      event.state === "ready" &&
      (block?.repeatCount || block?.carriersPerTrip)
    )
      release(id, event.at, false);
    if (block && event.resourceId) {
      if (
        !held.has(id) &&
        (event.state === "active" ||
          (event.state === "waiting" && event.stateId))
      ) {
        const row = {
          stepId: id,
          resourceId: event.resourceId,
          start: event.at,
        };
        held.set(id, row);
        uses.push(row);
      }
      if (
        !block.holdUntil &&
        (event.state === "done" || event.state === "blocked")
      )
        release(id, event.at, event.state === "blocked");
    }
    for (const released of event.releases ?? [])
      release(released.blockId, event.at, event.state !== "done");
  }
  return uses;
}
