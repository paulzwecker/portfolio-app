import type { Site } from "./model";
import {
  simulateProcess,
  type ProcessGraph,
  type ProcessOptions,
  type ProcessResult,
  type ProcessStep,
} from "./process-v7";
import { hierarchy } from "./v7-editor-layout";

type Window = {
  start?: number;
  end?: number;
  skipped?: boolean;
  outcome?: string;
};
type OutlookRow = {
  id: string;
  name: string;
  group: string;
  plan: Window;
  forecast: Window;
  actual: Window;
  delta?: number;
};

type Outlook = {
  rows: OutlookRow[];
  planEnd?: number;
  forecastEnd?: number;
  notice?: string;
};

// Step summaries contain the last visit, including future skips, waits and
// decisions. Only reveal a skip on the event clock, and a result on completion.
function observed(run: ProcessResult, minute: number) {
  const values = new Map<string, Window>();
  for (const step of run.steps) {
    if (step.start === undefined || step.start > minute) continue;
    const value: Window = { start: step.start };
    if (step.end !== undefined && step.end <= minute && step.state === "done") {
      value.end = step.end;
      value.outcome = step.outcome;
    }
    values.set(step.blockId, value);
  }
  for (const event of run.events)
    if (event.state === "skipped" && event.at <= minute)
      values.set(event.blockId, { skipped: true });
  return values;
}

function timing(step?: ProcessStep): Window {
  if (!step) return {};
  if (step.state === "skipped") return { skipped: true };
  return {
    start: step.start,
    end: step.state === "done" ? step.end : undefined,
  };
}

// Keep the real resource allocator, decisions, queues and dependencies. For
// each uniform duration, elapsed work rules out draws that would have finished
// already. Do not copy the realised draw, the scenario seed or observers.
function project(
  site: Site,
  graph: ProcessGraph,
  options: ProcessOptions,
  known = new Map<string, Window>(),
  minute = 0,
) {
  const choices: Record<string, string> = Object.create(null);
  const blocks = graph.blocks.map((block) => {
    const seen = known.get(block.id);
    if (block.outcomes?.length)
      choices[block.id] =
        seen?.outcome ??
        block.outcomes.reduce((best, item) =>
          item.probability > best.probability ? item : best,
        ).id;
    if (block.maxMinutes === undefined) return block;
    const min = block.minutes ?? 0;
    const low =
      seen?.start === undefined ? min : Math.max(min, minute - seen.start + 1);
    const minutes =
      seen?.end !== undefined && seen.start !== undefined
        ? seen.end - seen.start
        : Math.round((low + Math.max(low, block.maxMinutes)) / 2);
    return { ...block, minutes, maxMinutes: undefined };
  });
  // An overridden reading is information at its own step, never a global
  // instruction that allows an earlier decision to see a later measurement.
  const facts = options.facts;
  return simulateProcess(
    { ...site },
    { ...graph, blocks },
    {
      ...options,
      facts:
        facts && typeof facts !== "function"
          ? (block) => (known.get(block.id)?.end === undefined ? {} : facts)
          : undefined,
      seed: 1,
      forcedOutcomes: choices,
      observeDraw: undefined,
    },
  );
}

export function processOutlook(
  site: Site,
  graph: ProcessGraph,
  options: ProcessOptions,
  actual: ProcessResult,
  asOf: number,
): Outlook {
  if (
    graph.edges.some((e) => e.retryLimit) ||
    typeof options.facts === "function"
  )
    return {
      rows: [],
      notice:
        "Use the event log for models with retries or custom trial readings.",
    };
  if (!Number.isFinite(asOf) || asOf < 0)
    return { rows: [], notice: "Choose an elapsed minute for the forecast." };
  const known = observed(actual, asOf);
  const plan = project(site, graph, options);
  const forecast = project(site, graph, options, known, asOf);
  const replay = observed(forecast, asOf);
  // An interrupted trial or an inconsistent history cannot be projected
  // safely. In particular, never show an unobserved completion in the past.
  if (
    known.size !== replay.size ||
    [...known].some(([id, value]) => {
      const projected = replay.get(id);
      return (
        !projected ||
        value.start !== projected.start ||
        value.end !== projected.end ||
        value.skipped !== projected.skipped ||
        value.outcome !== projected.outcome
      );
    })
  )
    return {
      rows: [],
      notice:
        "The trial history could not be reproduced at this minute. Check the event log.",
    };

  const labels = new Map<string, string>();
  const uses = new Map<string, number>();
  for (const group of graph.groups) {
    if (!group.shared) continue;
    const id = group.shared.componentId;
    const n = (uses.get(id) ?? 0) + 1;
    uses.set(id, n);
    labels.set(group.id, group.name + " #" + n);
  }
  const tree = hierarchy(graph);
  const rows = graph.blocks.map((b, i) => {
    const base = timing(plan.steps[i]);
    const next = timing(forecast.steps[i]);
    return {
      id: b.id,
      name: b.name,
      group: tree
        .path(b.groupId)
        .map((g) => labels.get(g.id) ?? g.name)
        .join(" › "),
      plan: base,
      forecast: next,
      actual: known.get(b.id) ?? {},
      delta:
        base.end !== undefined && next.end !== undefined
          ? next.end - base.end
          : undefined,
    };
  });
  return {
    rows,
    planEnd: plan.complete ? plan.duration : undefined,
    forecastEnd: forecast.complete ? forecast.duration : undefined,
    notice: !forecast.complete
      ? "No forecast finish. Check the remaining dependencies and available resources."
      : !plan.complete
        ? "The reference schedule has no reachable finish."
        : undefined,
  };
}
