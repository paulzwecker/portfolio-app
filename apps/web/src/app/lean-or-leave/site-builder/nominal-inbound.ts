import { inventorySources } from "./inventory-runtime";
import type { Site } from "./model";
import type { ScheduledProcess } from "./week-process";
import { effectiveBlock } from "./process-v7-validation";

// Allow time for the longest normal route to release. Parallel steps overlap,
// quarantine never reaches the release port, and retries and unknown outcomes
// belong to execution. No draw, capacity reservation, or supplier counter here.
export function releaseMinutes(service?: ScheduledProcess) {
  if (!service) return 0;
  const { graph, releaseBlock } = service;
  const blocks = new Map(
    graph.blocks.map((b) => [b.id, effectiveBlock(graph, b)]),
  );
  const incoming = new Map<string, typeof graph.edges>();
  for (const e of graph.edges) {
    if (e.retryLimit) continue;
    const edges = incoming.get(e.to) ?? [];
    edges.push(e);
    incoming.set(e.to, edges);
  }
  const done = new Map<string, number>();
  function end(id: string): number {
    const stored = done.get(id);
    if (stored !== undefined) return stored;
    const step = blocks.get(id);
    if (!step) return 0;
    done.set(id, 0);
    let start = 0;
    for (const e of incoming.get(id) ?? [])
      start = Math.max(start, end(e.from) + (e.minutes ?? 0));
    const work = step.times?.length
      ? Math.min(...step.times.map((t) => t.minutes))
      : step.states?.length
        ? step.states.reduce((sum, s) => sum + s.minutes, 0)
        : (step.minutes ?? 0);
    done.set(id, start + work);
    return start + work;
  }
  return end(releaseBlock);
}

export function nominalInbound(site: Site) {
  const services = inventorySources(site, new Map(), []);
  return new Map(
    [...services].map(([material, s]) => [
      material,
      {
        receipt: releaseMinutes(s.receiving),
        issue: releaseMinutes(s.issue),
        approval: releaseMinutes(s.approval),
      },
    ]),
  );
}
