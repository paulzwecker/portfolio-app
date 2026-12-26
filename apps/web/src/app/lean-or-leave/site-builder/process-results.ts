import { resultSource } from "./process-ports";
import type {
  Comparison,
  ProcessBlock,
  ProcessEdge,
  ProcessGraph,
  ProcessOptions,
  ResultOption,
} from "./process-v7";

// One independent, reproducible draw per block and attempt. Staffing and layout
// changes must not reorder draws from unrelated tests in a comparison.
export function percentile(seed: number, id: string, attempt: number) {
  let n = 2166136261;
  for (const c of seed + "/" + attempt + "/" + id)
    n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) * (100 / 4294967296);
}

export function resultIndex(probabilities: number[], draw: number) {
  for (const [i, weight] of probabilities.entries()) {
    draw -= weight;
    if (draw < 0) return i;
  }
  // The sum is validated to 100 within floating-point tolerance.
  return probabilities.findLastIndex((n) => n > 0);
}

export function drawResult(
  block: ProcessBlock,
  choices: ResultOption[],
  options: ProcessOptions,
  attempt: number,
) {
  const forced =
    !attempt &&
    options.forcedOutcomes &&
    Object.hasOwn(options.forcedOutcomes, block.id)
      ? options.forcedOutcomes[block.id]
      : undefined;
  if (forced !== undefined) return choices.find((o) => o.id === forced);
  const draw = percentile(options.seed ?? 1, block.id, attempt);
  return choices[
    resultIndex(
      choices.map((o) => o.probability),
      draw,
    )
  ];
}

export function compareMeasurement(
  actual: number,
  { operator, value }: Comparison,
) {
  switch (operator) {
    case "lt":
      return actual < value;
    case "lte":
      return actual <= value;
    case "eq":
      return actual === value;
    case "gte":
      return actual >= value;
    case "gt":
      return actual > value;
  }
}

type Retry = {
  branch: ProcessEdge;
  back: ProcessEdge;
  members: string[];
};

// A bounded retest repeats only the test and its decision, plus an optional
// linear chain of intervening work (e.g. request another measurement).
// Raw-material arrivals and other prerequisites stay outside this loop.
export function retryPaths(graph: ProcessGraph, issues: string[]) {
  const paths = new Map<string, Retry>();
  if (!graph.edges.some((e) => e.retryLimit)) return paths;
  const incoming = new Map<string, ProcessEdge[]>();
  const outgoing = new Map<string, ProcessEdge[]>();
  const byId = new Map(graph.blocks.map((b) => [b.id, b]));
  for (const edge of graph.edges) {
    if (!incoming.has(edge.to)) incoming.set(edge.to, []);
    incoming.get(edge.to)!.push(edge);
    if (!outgoing.has(edge.from)) outgoing.set(edge.from, []);
    outgoing.get(edge.from)!.push(edge);
  }
  function path(branch: ProcessEdge): Retry | undefined {
    const gate = byId.get(branch.from);
    if (
      gate?.kind !== "decision" ||
      !branch.when ||
      paths.has(gate.id) ||
      gate.outcomes ||
      gate.condition
    )
      return;
    const test = resultSource(graph, gate);
    if (!test || outgoing.get(test.id)?.length !== 1) return;
    const members = new Set([gate.id, test.id]);
    let back = branch;
    while (back.to !== test.id) {
      const current = byId.get(back.to);
      if (
        !current ||
        members.has(current.id) ||
        current.kind === "decision" ||
        incoming.get(current.id)?.length !== 1 ||
        outgoing.get(current.id)?.length !== 1
      )
        return;
      members.add(current.id);
      back = outgoing.get(current.id)![0];
    }
    return { branch, back, members: [...members] };
  }
  for (const edge of graph.edges) {
    if (!edge.retryLimit) continue;
    const retry = path(edge);
    if (retry) paths.set(edge.from, retry);
    else
      issues.push(
        (byId.get(edge.from)?.name ?? "Connection") +
          " · Use one retry output back to the input test, directly or through a single path without branches.",
      );
  }
  return paths;
}

// The duration and the result are separate draws so a faster method doesn't
// change which lots pass inspection for a fixed seed.
export function sampledDuration(
  block: ProcessBlock,
  seed: number,
  attempt: number,
) {
  if (block.maxMinutes === undefined) return block;
  const min = block.minutes ?? 0;
  const sample = percentile(seed, block.id, -attempt - 1);
  return {
    ...block,
    minutes: min + Math.floor((sample * (block.maxMinutes - min + 1)) / 100),
  };
}
