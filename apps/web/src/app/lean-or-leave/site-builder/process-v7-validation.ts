import { isMachine, type Site } from "./model";
import { acceptsMaterial } from "./places";
import type {
  ProcessBlock,
  ProcessCondition,
  ProcessGraph,
  ProcessKind,
  ProcessState,
} from "./process-v7";

const kinds: ProcessKind[] = [
  "activity",
  "transport",
  "message",
  "decision",
  "wait",
  "split",
  "join",
  "event",
];
const conditions: ProcessCondition[] = [
  "product",
  "warm",
  "crew",
  "signal",
  "suspect",
];
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && !!value && !Array.isArray(value);
}
function text(value: unknown, length = 160): value is string {
  return typeof value === "string" && value.length <= length;
}
function optional(value: unknown) {
  return value === undefined || text(value);
}
function int(value: unknown, max = 1_000_000, min = 0) {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}
function rows(
  value: unknown,
  limit: number,
  valid: (x: Record<string, unknown>) => boolean,
) {
  if (!Array.isArray(value) || value.length > limit) return false;
  for (const x of value) if (!object(x) || !valid(x)) return false;
  return true;
}
function identified(
  value: unknown,
  limit: number,
  valid: (x: Record<string, unknown>) => boolean,
) {
  const ids = new Set<string>();
  return rows(value, limit, (x) => {
    if (!text(x.id) || !x.id.trim() || ids.has(x.id) || !text(x.name, 240))
      return false;
    ids.add(x.id);
    return valid(x);
  });
}
function validInstance(value: unknown) {
  if (value === undefined) return true;
  const id = (v: unknown) => text(v) && !!v.trim();
  return (
    object(value) &&
    id(value.componentId) &&
    rows(value.members, 768, (m) => id(m.key) && id(m.id)) &&
    (value.bindings === undefined ||
      rows(
        value.bindings,
        512,
        (b) =>
          id(b.key) &&
          (b.to === undefined || id(b.to)) &&
          (b.materialId === undefined || id(b.materialId)),
      ))
  );
}
function position(value: unknown) {
  return (
    value === undefined ||
    (object(value) &&
      [value.x, value.y].every(
        (n) => typeof n === "number" && Math.abs(n) <= 1_000_000,
      ))
  );
}
function rules(x: Record<string, unknown>) {
  return (
    optional(x.value) &&
    optional(x.signal) &&
    (x.condition === undefined || conditions.some((c) => c === x.condition))
  );
}
function block(x: Record<string, unknown>) {
  return (
    kinds.some((k) => k === x.kind) &&
    [x.groupId, x.assetId, x.skillId, x.from, x.to, x.materialId].every(
      optional,
    ) &&
    position(x.position) &&
    rules(x) &&
    (x.priority === undefined || int(x.priority, 100)) &&
    (x.people === undefined || int(x.people, 30)) &&
    (x.minutes === undefined || int(x.minutes)) &&
    (x.times === undefined ||
      rows(x.times, 30, (t) => int(t.people, 30, 1) && int(t.minutes))) &&
    (x.states === undefined ||
      identified(
        x.states,
        32,
        (s) =>
          rules(s) &&
          int(s.minutes) &&
          optional(s.next) &&
          optional(s.otherwise),
      ))
  );
}

// Drafts may be incomplete while wiring them. The grouping tree itself must
// always be safe to traverse, including immediately after an import.
export function isProcessGraph(value: unknown): value is ProcessGraph {
  if (
    !object(value) ||
    !identified(
      value.groups,
      256,
      (g) =>
        optional(g.parentId) && position(g.position) && validInstance(g.shared),
    ) ||
    !identified(value.blocks, 512, block) ||
    !(
      value.resources === undefined ||
      identified(value.resources, 128, (r) => int(r.capacity, 1000, 1))
    ) ||
    !rows(
      value.edges,
      1024,
      (e) =>
        text(e.from) &&
        text(e.to) &&
        (e.name === undefined || text(e.name, 240)) &&
        (e.kind === undefined ||
          e.kind === "material" ||
          e.kind === "information" ||
          e.kind === "control") &&
        (e.when === undefined || e.when === "yes" || e.when === "no"),
    )
  )
    return false;

  const graph = value as unknown as ProcessGraph;
  const parents = new Map(graph.groups.map((g) => [g.id, g.parentId]));
  for (const id of parents.keys()) {
    let p = parents.get(id);
    const seen = new Set([id]);
    while (p !== undefined) {
      if (!parents.has(p) || seen.has(p)) return false;
      seen.add(p);
      p = parents.get(p);
    }
  }
  return graph.blocks.every(
    (b) =>
      !parents.has(b.id) && (b.groupId === undefined || parents.has(b.groupId)),
  );
}

function validCondition(rule: ProcessBlock | ProcessState, site: Site) {
  switch (rule.condition) {
    case "product":
      return site.products.some((p) => p.id === rule.value);
    case "crew":
      return int(Number(rule.value), 30, 1);
    case "signal":
      return !!rule.value?.trim();
    case "warm":
    case "suspect":
      return true;
    default:
      return false;
  }
}

function stateIssues(b: ProcessBlock, site: Site, issues: string[]) {
  if (!b.states?.length) return;
  if (b.kind !== "activity" || b.times?.length)
    issues.push(
      b.name + " · State machines require an activity without a timing matrix.",
    );
  const byId = new Map(b.states.map((s) => [s.id, s]));
  const seen = new Set<string>();
  function visit(id: string) {
    if (!id || seen.has(id)) return;
    const state = byId.get(id);
    if (!state) return;
    seen.add(id);
    visit(state.next ?? "");
    if (state.condition) visit(state.otherwise ?? "");
  }
  visit(b.states[0].id);
  for (const s of b.states) {
    const label = b.name + " · " + s.name + " · ";
    if (!s.name.trim()) issues.push(b.name + " · A state needs a name.");
    if (!seen.has(s.id)) issues.push(label + "Unreachable state.");
    if (s.condition && !validCondition(s, site))
      issues.push(label + "Incomplete condition.");
    if (
      (s.next && !byId.has(s.next)) ||
      (s.otherwise && (!s.condition || !byId.has(s.otherwise)))
    )
      issues.push(label + "Invalid state transition.");
  }
}

export function validateProcess(site: Site, graph: ProcessGraph): string[] {
  if (!isProcessGraph(graph))
    return ["Invalid process. Check groups, IDs and value ranges."];
  if (!graph.blocks.length) return ["Add a process block first."];
  const issues: string[] = [];
  const assets = new Map(site.assets.map((a) => [a.id, a]));
  const resources = new Set(graph.resources?.map((r) => r.id));
  const materials = new Set(site.materials?.map((m) => m.id));
  for (const r of graph.resources ?? []) {
    if (assets.has(r.id))
      issues.push(r.name + " · This ID is already in use on the plant map.");
    if (!r.name.trim()) issues.push("A resource needs a name.");
  }
  if (graph.groups.some((g) => !g.name.trim()))
    issues.push("A group needs a name.");
  const next = new Map(graph.blocks.map((b) => [b.id, new Set<string>()]));
  const degree = new Map(graph.blocks.map((b) => [b.id, 0]));
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));

  for (const edge of graph.edges) {
    const b = blocks.get(edge.from);
    if (!b || !blocks.has(edge.to)) {
      issues.push("A connection has an invalid source or destination.");
      continue;
    }
    const outgoing = next.get(b.id)!;
    if (outgoing.has(edge.to)) {
      issues.push(b.name + " · Duplicate connection to this destination.");
      continue;
    }
    if (edge.when && b.kind !== "decision")
      issues.push(b.name + " · Only decisions can have yes and no paths.");
    outgoing.add(edge.to);
    degree.set(edge.to, degree.get(edge.to)! + 1);
  }
  const sources = graph.blocks.filter((b) => !degree.get(b.id));
  for (const b of sources) {
    for (const id of next.get(b.id)!) {
      const count = degree.get(id)! - 1;
      degree.set(id, count);
      if (!count) sources.push(blocks.get(id)!);
    }
  }
  if (sources.length !== graph.blocks.length)
    issues.push(
      "The process contains a loop. Use a state machine for repeated steps.",
    );

  for (const b of graph.blocks) {
    if (!b.name.trim()) issues.push("A block needs a name.");
    if (b.assetId && !assets.has(b.assetId) && !resources.has(b.assetId))
      issues.push(b.name + " · Missing resource.");
    const skill = b.skillId ? assets.get(b.skillId) : undefined;
    if (b.skillId && (!skill || !isMachine(skill)))
      issues.push(b.name + " · Missing qualification.");
    if (b.materialId && !materials.has(b.materialId))
      issues.push(b.name + " · Missing material.");
    if (
      ["decision", "join", "split"].includes(b.kind) &&
      (b.minutes || b.people || b.assetId || b.times?.length)
    )
      issues.push(
        b.name + " · Control blocks cannot use resources or take time.",
      );
    if (b.kind === "transport") {
      if (b.materialId) {
        for (const endpoint of [b.from, b.to]) {
          const place = assets.get(endpoint ?? "")?.place;
          if (place?.materialId && !acceptsMaterial(place, b.materialId))
            issues.push(
              b.name + " · Material for " + endpoint + " is not approved.",
            );
        }
      }
      if (!b.from || !b.to || b.from === b.to)
        issues.push(
          b.name +
            " · Choose different locations for the start and destination.",
        );
      else if ([b.from, b.to].some((p) => !assets.has(p) && !resources.has(p)))
        issues.push(b.name + " · Missing transfer location.");
    }
    if (b.kind === "decision") {
      const edges = graph.edges.filter((e) => e.from === b.id);
      if (!validCondition(b, site))
        issues.push(b.name + " · Incomplete decision rule.");
      if (
        edges.length !== 2 ||
        !edges.some((e) => e.when === "yes") ||
        !edges.some((e) => e.when === "no")
      )
        issues.push(b.name + " · Connect one yes path and one no path.");
    }
    if (
      b.times &&
      b.times.length !== new Set(b.times.map((row) => row.people)).size
    )
      issues.push(b.name + " · Duplicate staffing level in the timing matrix.");
    stateIssues(b, site, issues);
  }
  return issues;
}
