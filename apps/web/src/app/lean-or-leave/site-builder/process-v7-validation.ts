import { maxCycles, repetitionIssue } from "./process-repeat";
import {
  cargoActionIssue,
  isCargoAction,
  isPreparation,
  validDemand,
} from "./cargo-stock";
import { acceptsCargo, cargoIssue, isCargo } from "./process-cargo";
import { dataKeys, readMaterial, dataIssue } from "./process-data";
import { leadsToPurchase, purchasePath } from "./purchase-workflow";
import { stockLocation, storageIssue } from "./inventory-policy";
import {
  materialRoles,
  materialChains,
  type MaterialRole,
} from "./material-flow";
import { deliveryLeadDays } from "./material-policy";
import { flowOwners, isMachine, type Site } from "./model";
import { defaultOwner, validDepartmentStaff } from "./department-staff";
import { reservationIssues } from "./process-reservations";
import { retryPaths } from "./process-results";
import { validDistribution, validEvidence } from "./distribution";
import { canDistributeDuration } from "./process-duration";
import { resolveMaterial, resultSource, outputs } from "./process-ports";
import { transferLocation } from "./places";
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
  "inventory",
  "cargo",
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
function validAlternatives(v: unknown) {
  return (
    v === undefined ||
    (Array.isArray(v) &&
      v.length <= 128 &&
      new Set(v).size === v.length &&
      v.every((x) => text(x) && !!x.trim()))
  );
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
          validAlternatives(b.alternatives) &&
          (b.repeatCount === undefined || int(b.repeatCount, maxCycles, 1)) &&
          (b.carriersPerTrip === undefined ||
            int(b.carriersPerTrip, maxCycles)) &&
          (b.demandQuantity === undefined || validDemand(b.demandQuantity)) &&
          (b.cargo === undefined || isCargo(b.cargo)) &&
          Object.keys(b).every((key) =>
            [
              "key",
              "from",
              "to",
              "assetId",
              "materialId",
              "minutes",
              "alternatives",
              "cargo",
              "repeatCount",
              "carriersPerTrip",
              "demandQuantity",
            ].includes(key),
          ) &&
          [b.from, b.to, b.assetId, b.materialId].every(
            (v) => v === undefined || id(v),
          ) &&
          (b.minutes === undefined || int(b.minutes)),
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
function validOwner(value: unknown) {
  return value === undefined || flowOwners.some((owner) => owner === value);
}
function block(x: Record<string, unknown>) {
  return (
    (x.mapSource === undefined || text(x.mapSource, 320)) &&
    kinds.some((k) => k === x.kind) &&
    (x.read === undefined ||
      (x.kind === "activity" && dataKeys.some((k) => k === x.read))) &&
    (x.predicate === undefined ||
      (x.kind === "decision" &&
        object(x.predicate) &&
        text(x.predicate.operator) &&
        ["lt", "lte", "eq", "gte", "gt"].includes(x.predicate.operator) &&
        (x.predicate.value === undefined ||
          Number.isFinite(x.predicate.value)))) &&
    (x.flowRole === undefined ||
      (typeof x.flowRole === "string" &&
        Object.hasOwn(materialRoles, x.flowRole) &&
        materialRoles[x.flowRole as MaterialRole][1] === x.kind &&
        (x.kind !== "decision" || x.condition === "inventory"))) &&
    (x.amount === undefined ||
      (x.flowRole === "inventory" &&
        typeof x.amount === "number" &&
        x.amount > 0 &&
        x.amount <= 1_000_000_000)) &&
    [x.groupId, x.assetId, x.skillId, x.from, x.to, x.materialId].every(
      optional,
    ) &&
    (x.holdUntil === undefined ||
      (text(x.holdUntil) && !!x.holdUntil.trim())) &&
    validAlternatives(x.alternatives) &&
    (x.repeatCount === undefined ||
      (x.kind === "activity" &&
        x.carriersPerTrip === undefined &&
        int(x.repeatCount, maxCycles, 2))) &&
    (x.carriersPerTrip === undefined ||
      (x.kind === "activity" && int(x.carriersPerTrip, maxCycles, 1))) &&
    (x.demandQuantity === undefined ||
      (x.cargoAction === "supply" && validDemand(x.demandQuantity))) &&
    (x.cargo === undefined || isCargo(x.cargo)) &&
    (x.cargoAction === undefined ||
      (isCargoAction(x.cargoAction) &&
        x.kind === "activity" &&
        x.cargo === undefined)) &&
    (x.cargoSource === undefined ||
      (x.cargoAction !== undefined &&
        x.cargoAction !== "supply" &&
        !isPreparation(x.cargoAction) &&
        text(x.cargoSource) &&
        !!x.cargoSource.trim())) &&
    (x.condition !== "cargo" || x.kind === "decision") &&
    position(x.position) &&
    validOwner(x.owner) &&
    (x.hold === undefined || x.hold === true) &&
    (x.maxMinutes === undefined || int(x.maxMinutes)) &&
    (x.inputRequired === undefined || typeof x.inputRequired === "boolean") &&
    (x.outcomeSource === undefined ||
      (x.outcomes !== undefined && validEvidence(x.outcomeSource))) &&
    (x.outcomes === undefined ||
      identified(
        x.outcomes,
        6,
        (o) =>
          typeof o.probability === "number" &&
          o.probability >= 0 &&
          o.probability <= 100,
      )) &&
    (x.measurement === undefined ||
      (object(x.measurement) &&
        text(x.measurement.name, 240) &&
        text(x.measurement.unit) &&
        Number.isFinite(x.measurement.value))) &&
    (x.compare === undefined ||
      (object(x.compare) &&
        text(x.compare.operator) &&
        ["lt", "lte", "eq", "gte", "gt"].includes(x.compare.operator) &&
        Number.isFinite(x.compare.value))) &&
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
          s.condition !== "cargo" &&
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
        (e.mapSource === undefined || text(e.mapSource, 320)) &&
        validOwner(e.owner) &&
        (e.people === undefined || int(e.people, 30)) &&
        (e.minutes === undefined || int(e.minutes)) &&
        (e.retryLimit === undefined || int(e.retryLimit, 10, 1)) &&
        (e.when === undefined || (text(e.when) && !!e.when.trim())),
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
      !parents.has(b.id) &&
      (b.groupId === undefined || parents.has(b.groupId)) &&
      (b.durationDistribution === undefined ||
        (canDistributeDuration(b) &&
          validDistribution(b.durationDistribution, "time"))),
  );
}

function validCondition(rule: ProcessBlock | ProcessState, site: Site) {
  switch (rule.condition) {
    case "cargo":
      return "kind" in rule && rule.kind === "decision";
    case "inventory":
      return (
        "flowRole" in rule &&
        !!rule.flowRole &&
        "kind" in rule &&
        rule.kind === "decision"
      );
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

// Resolve wired pickup and material without writing inferred defaults to the model.
export function effectiveBlock(graph: ProcessGraph, block: ProcessBlock) {
  if (!block.read && !block.owner && leadsToPurchase(graph, block))
    return { ...block, owner: "Purchasing" as const };
  if (block.kind !== "transport" || !block.inputRequired) return block;
  return { ...block, ...resolveMaterial(graph, block) };
}

export function validateProcess(site: Site, graph: ProcessGraph): string[] {
  if (!isProcessGraph(graph))
    return ["Invalid process. Check groups, IDs and value ranges."];
  if (!graph.blocks.length) return ["Add a process block first."];
  if (!validDepartmentStaff(site.departmentStaff))
    return ["Check department staffing in People."];
  const issues = reservationIssues(site, graph);
  const chains = graph.blocks.some((b) => b.flowRole === "inventory")
    ? materialChains(graph)
    : undefined;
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

  const retries = retryPaths(graph, issues);
  const returns = new Set([...retries.values()].map((r) => r.back));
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
      issues.push(b.name + " · Only decisions can have result paths.");
    if (edge.people && !edge.minutes)
      issues.push(b.name + " · Enter the duration of this staffed handover.");
    outgoing.add(edge.to);
    if (returns.has(edge)) continue;
    degree.set(edge.to, degree.get(edge.to)! + 1);
  }
  // Exclude the validated return paths only from the acyclicity check.
  for (const edge of returns) next.get(edge.from)?.delete(edge.to);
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
      "The process contains a loop. Set a retry limit on the decision output or use a state machine.",
    );

  for (const original of graph.blocks) {
    const b = effectiveBlock(graph, original);
    if (b.repeatCount || b.carriersPerTrip) {
      const problem = repetitionIssue(b);
      if (problem) issues.push(b.name + " · " + problem);
      if ([...retries.values()].some((r) => r.members.includes(b.id)))
        issues.push(b.name + " · Keep repeated work outside retry paths.");
    }
    if (b.cargoAction) {
      const problem = cargoActionIssue(site, graph, b);
      if (problem) issues.push(b.name + " · " + problem);
      if ([...retries.values()].some((r) => r.members.includes(b.id)))
        issues.push(b.name + " · Keep stock actions outside repeated checks.");
    }
    if (b.cargo) {
      if (!acceptsCargo(b) || !b.minutes)
        issues.push(
          b.name +
            " · Check cargo on a timed activity without a single material, state machine, timing matrix or other test.",
        );
      const issue = cargoIssue(site, b.cargo);
      if (issue) issues.push(b.name + " · " + issue);
      if ([...retries.values()].some((r) => r.members.includes(b.id)))
        issues.push(
          b.name +
            " · Keep unloading outside repeated checks. A unit can only be unloaded once.",
        );
    }
    if (b.condition === "cargo") {
      const inputs = graph.edges.filter((e) => e.to === b.id);
      if (
        inputs.length !== 1 ||
        inputs[0].kind === "material" ||
        !blocks.get(inputs[0].from)?.cargo
      )
        issues.push(
          b.name +
            " · Connect one cargo activity directly to this decision as information.",
        );
    }
    if (!b.name.trim()) issues.push("A block needs a name.");
    if (b.read || b.predicate) {
      if (
        b.minutes ||
        b.people ||
        b.assetId ||
        b.skillId ||
        b.from ||
        b.to ||
        b.maxMinutes !== undefined ||
        b.times?.length ||
        b.states?.length ||
        b.signal ||
        b.condition ||
        b.value !== undefined ||
        b.outcomes ||
        b.measurement ||
        b.compare ||
        b.flowRole ||
        b.inputRequired ||
        b.hold ||
        b.durationDistribution
      )
        issues.push(
          b.name +
            " · Data reads and comparisons must be instantaneous and have no work or additional rules.",
        );
      if (b.materialId && (!b.read || !readMaterial(b.read)))
        issues.push(b.name + " · Only quantity reads accept a material.");
      if (b.read && !next.get(b.id)?.size)
        issues.push(
          b.name + " · Connect this read to a comparison or another step.",
        );
      if (b.predicate) {
        const edges = graph.edges.filter((e) => e.to === b.id);
        const reads = edges.map((e) => blocks.get(e.from));
        const count = b.predicate.value === undefined ? 2 : 1;
        if (edges.length !== count || reads.some((r) => !r?.read))
          issues.push(
            b.name +
              (count === 2
                ? " · Connect two data reads."
                : " · Connect one data read."),
          );
        else if (edges.some((edge) => edge.kind === "material"))
          issues.push(b.name + " · Send quantities as information.");
        else if (reads.length === 2) {
          const issue = dataIssue(reads[0]!, reads[1]!);
          if (issue) issues.push(b.name + " · " + issue);
        }
      }
    }
    if (b.flowRole === "inventory") {
      const { issue } = purchasePath(graph, b.id, chains);
      if (issue) issues.push(issue);
      const material = site.materials?.find((m) => m.id === b.materialId);
      if (!material || deliveryLeadDays(site, material) === undefined)
        issues.push(b.name + " · Select a raw material or consumable.");
      const place = assets.get(b.to ?? "");
      const policy = site.inventory?.find(
        (p) => p.materialId === b.materialId && p.locationId === b.to,
      );
      const conflict =
        policy && material && storageIssue(site, policy, material);
      if (conflict) issues.push(conflict);
      else if (!place || !stockLocation(place, b.materialId ?? "", site))
        issues.push(b.name + " · Choose a storage location for this material.");
    }
    if (b.flowRole === "reorder" && !int(Number(b.value ?? "0"), 1_000_000_000))
      issues.push(b.name + " · Invalid reorder point.");
    if (b.condition === "inventory" && !chains?.get(b.id)?.inventory)
      issues.push(b.name + " · Add a single Inventory block to this flow.");

    if (b.assetId && !assets.has(b.assetId) && !resources.has(b.assetId))
      issues.push(b.name + " · Missing resource.");
    const skill = b.skillId ? assets.get(b.skillId) : undefined;
    if (b.skillId && (!skill || !isMachine(skill)))
      issues.push(b.name + " · Missing qualification.");
    if (
      b.skillId &&
      (b.owner ?? defaultOwner(b, assets.get(b.assetId ?? ""))) !== "Production"
    )
      issues.push(
        b.name +
          " · Machine qualifications require Production. Clear the qualification or change the owner.",
      );
    if (b.materialId && !materials.has(b.materialId))
      issues.push(b.name + " · Missing material.");
    if (
      ["decision", "join", "split"].includes(b.kind) &&
      (b.minutes || b.people || b.assetId || b.times?.length)
    )
      issues.push(
        b.name + " · Control blocks cannot use resources or take time.",
      );
    if (b.inputRequired) {
      const deliveries = graph.edges.filter(
        (e) => e.to === b.id && !returns.has(e) && e.kind === "material",
      );
      for (const delivery of deliveries) {
        const sender = blocks.get(delivery.from);
        if (
          sender &&
          (sender.kind === "decision" ||
            outputs(graph, sender).every((port) => port.kind === "information"))
        )
          issues.push(
            b.name + " · A signal or test result cannot supply material.",
          );
      }
      if (!deliveries.length)
        issues.push(
          b.name +
            (b.kind === "transport" || b.kind === "event"
              ? " · Connect a material input."
              : " · Connect a sample using a material flow."),
        );
      if (deliveries.length > 1)
        issues.push(
          b.name + " · Use a separate block for each material input.",
        );
    }
    if (b.kind === "transport") {
      if (b.materialId) {
        for (const endpoint of [b.from, b.to]) {
          const place = assets.get(endpoint ?? "");
          const other = endpoint === b.to ? b.from : b.to;
          if (
            place &&
            !transferLocation(
              site,
              place,
              other,
              b.materialId,
              endpoint === b.to,
            )
          )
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
    if (
      b.maxMinutes !== undefined &&
      (b.kind !== "activity" ||
        b.states?.length ||
        b.times?.length ||
        b.maxMinutes < (b.minutes ?? 0))
    )
      issues.push(
        b.name +
          " · Use a maximum at least as long as the duration on an activity without states or a timing matrix.",
      );
    if (b.outcomes) {
      if (
        !["activity", "decision"].includes(b.kind) ||
        b.measurement ||
        b.compare ||
        b.condition
      )
        issues.push(b.name + " · Choose one result type.");
      const names = b.outcomes.map((o) => o.name.trim().toLowerCase());
      if (
        names.length < 2 ||
        names.includes("") ||
        new Set(names).size !== names.length
      )
        issues.push(
          b.name + " · Give each of at least two results a unique name.",
        );
      if (
        Math.abs(b.outcomes.reduce((sum, o) => sum + o.probability, 0) - 100) >
        1e-8
      )
        issues.push(b.name + " · Result probabilities must total 100%.");
    }
    if (b.measurement && (b.kind !== "activity" || !b.measurement.name.trim()))
      issues.push(b.name + " · Give this activity a named measurement.");
    if (b.compare && (b.kind !== "decision" || b.condition))
      issues.push(b.name + " · Choose one decision rule.");
    if (b.kind === "decision") {
      const incoming =
        !b.condition && !b.outcomes ? resultSource(graph, b) : undefined;
      const options = b.outcomes ?? incoming?.outcomes;
      if (
        incoming &&
        graph.edges.some((e) => e.to === b.id && e.kind === "material")
      )
        issues.push(b.name + " · Connect the result as information.");
      if (b.condition && !validCondition(b, site))
        issues.push(b.name + " · Incomplete decision rule.");
      if (!b.predicate && !b.condition && !options && !incoming?.measurement) {
        issues.push(
          b.name + " · Connect one test result or define a decision rule.",
        );
      } else {
        if (!!incoming?.measurement !== !!b.compare)
          issues.push(
            b.name +
              " · A numerical comparison requires a measurement and threshold.",
          );
        const edges = graph.edges.filter((e) => e.from === b.id);
        const expected = options?.map((o) => o.id) ?? ["yes", "no"];
        const missing = expected.filter(
          (id) => !edges.some((e) => e.when === id),
        );
        if (edges.length !== expected.length || missing.length) {
          const message = options
            ? missing.length
              ? "Connect outputs for " +
                options
                  .filter((o) => missing.includes(o.id))
                  .map((o) => o.name)
                  .join(", ") +
                "."
              : "Use each output exactly once."
            : "Connect one yes path and one no path.";
          issues.push(b.name + " · " + message);
        }
      }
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
