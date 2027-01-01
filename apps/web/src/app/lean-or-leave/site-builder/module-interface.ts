import {
  canBatch,
  canRepeat,
  localRepetition,
  maxCycles,
  repetitionIssue,
} from "./process-repeat";
import { usesManifest } from "./cargo-options";
import { validDemand, isPreparation, preparationSupply } from "./cargo-stock";
import { isCargo } from "./process-cargo";
import { readMaterial } from "./process-data";
import { outputs } from "./process-ports";
import type {
  Binding,
  Instance,
  ModuleField,
  ModulePort,
  ProcessBlock,
  ProcessComponent,
  ProcessGraph,
} from "./process-v7";

export const fieldLabels: Record<ModuleField, string> = {
  materialId: "Material",
  from: "Pickup",
  to: "Storage / destination",
  assetId: "Resource",
  alternatives: "Alternative resources",
  cargo: "Cargo manifest",
  minutes: "Duration (min)",
  repeatCount: "Cycles per activity",
  carriersPerTrip: "Carriers per trip",
  demandQuantity: "Minimum quantity",
};

export function fieldLabel(field: ModuleField, step?: ProcessBlock) {
  if (field === "to" && step?.cargoAction === "return")
    return "Return destination";
  if (field === "to" && step?.cargoAction === "supply") return "Delivery point";
  return field === "minutes" && step?.maxMinutes !== undefined
    ? "Minimum duration (min) · Maximum " + step.maxMinutes + " min"
    : fieldLabels[field];
}

export function availableFields(b: ProcessBlock): ModuleField[] {
  if (b.read) return readMaterial(b.read) ? ["materialId"] : [];
  if (b.kind === "decision" || b.kind === "join" || b.kind === "split")
    return [];
  const fields: ModuleField[] = [];
  if (b.kind === "transport") fields.push("materialId", "from", "to");
  if (b.cargoAction === "store" || b.cargoAction === "return")
    fields.push("to");
  else if (b.cargo) fields.push("cargo");
  else if (
    b.kind === "activity" &&
    !b.outcomes &&
    !b.measurement &&
    !isPreparation(b.cargoAction)
  )
    fields.push("materialId");
  if (b.kind === "activity" || b.kind === "transport") fields.push("assetId");
  if (b.kind === "activity" && b.assetId) fields.push("alternatives");
  if (!b.states?.length && !b.times?.length && !b.durationDistribution)
    fields.push("minutes");
  if (b.cargoAction === "supply") fields.push("demandQuantity", "to");
  if (canRepeat(b)) fields.push("repeatCount");
  if (canBatch(b)) fields.push("carriersPerTrip");
  return fields;
}

export function parameterFields(
  def: ProcessComponent,
  b: ProcessBlock,
): ModuleField[] {
  if (def.parameters)
    return def.parameters.filter((p) => p.key === b.id).map((p) => p.field);
  if (b.kind === "transport") return ["materialId", "to"];
  if (b.read ? readMaterial(b.read) : b.kind === "activity" && b.materialId)
    return ["materialId"];
  return [];
}

export function portIssue(
  graph: ProcessGraph,
  b: ProcessBlock,
  port: ModulePort,
): string | undefined {
  if (port.direction === "in") {
    if (port.when !== undefined)
      return "Inputs cannot select an outgoing branch.";
    if (b.predicate && port.kind !== "information")
      return "Comparisons need an information input.";
    if (
      port.kind === "material" &&
      b.inputRequired &&
      graph.edges.some((e) => e.to === b.id && e.kind === "material")
    )
      return "Material is already connected inside this module.";
    return;
  }
  const options = outputs(graph, b);
  if (b.kind === "decision") {
    if (!options.some((o) => o.id === port.when))
      return "Choose a decision branch.";
    if (graph.edges.some((e) => e.from === b.id && e.when === port.when))
      return "This branch already leads to an internal step.";
  } else if (port.when !== undefined)
    return "Only decisions have output branches.";
  if (
    port.kind === "material" &&
    (b.kind === "decision" || options.every((o) => o.kind === "information"))
  )
    return "A decision or signal cannot supply material.";
}

// Called for both library definitions (including unused ones) and updates.
export function interfaceIssue(def: ProcessComponent): string | undefined {
  const { graph, ports, parameters } = def;
  if (
    def.visit !== undefined &&
    !["truck", "van", "visitor"].includes(def.visit)
  )
    return "Choose truck, van or visitor for a temporary visit.";
  const blocks = new Map(graph.blocks.map((b) => [b.id, b]));
  if (
    graph.blocks.some(
      (b) =>
        usesManifest(b.cargoAction) && !blocks.get(b.cargoSource ?? "")?.cargo,
    )
  )
    return "Include the source cargo manifest in the same module.";
  if (graph.blocks.some((b) => b.holdUntil && !blocks.has(b.holdUntil)))
    return "Include the resource release step in the same module.";
  for (const block of graph.blocks) {
    if (isPreparation(block.cargoAction) && !preparationSupply(graph, block))
      return (
        block.name +
        " · Include the original supply and its material path in the same module."
      );
    if (
      block.cargoAction === "supply" &&
      (!validDemand(block.demandQuantity) ||
        !block.carriersPerTrip ||
        !block.materialId ||
        !graph.blocks.some((source) =>
          source.cargo?.some((row) => row.materialId === block.materialId),
        ))
    )
      return (
        block.name +
        " · Select the material, minimum quantity and carriers per trip."
      );
    const problem = repetitionIssue(block);
    if (problem) return block.name + " · " + problem;
  }
  if (parameters !== undefined) {
    if (
      !Array.isArray(parameters) ||
      parameters.length > graph.blocks.length * Object.keys(fieldLabels).length
    )
      return "Check the number of local parameters.";
    const seen = new Set<string>();
    for (const p of parameters) {
      const b = blocks.get(p?.key);
      if (
        !b ||
        !availableFields(b).includes(p.field) ||
        Object.keys(p).some((k) => k !== "field" && k !== "key")
      )
        return "Choose an existing step and an editable parameter.";
      if (
        p.field === "minutes" &&
        b.maxMinutes !== undefined &&
        (b.kind !== "activity" || (b.minutes ?? 0) > b.maxMinutes)
      )
        return (
          b.name +
          " · Check the minimum and maximum duration of the shared activity."
        );
      const id = JSON.stringify([p.key, p.field]);
      if (seen.has(id)) return b.name + " · Duplicate local parameter.";
      seen.add(id);
    }
  }
  if (ports !== undefined) {
    if (!Array.isArray(ports) || ports.length > 1024)
      return "A module can expose up to 1,024 ports.";
    const seen = new Set<string>();
    const names = new Set<string>();
    for (const p of ports) {
      const b = blocks.get(p?.key);
      if (
        !b ||
        typeof p.name !== "string" ||
        !p.name.trim() ||
        p.name.length > 160 ||
        !["in", "out"].includes(p.direction) ||
        !["material", "information", "control"].includes(p.kind) ||
        Object.keys(p).some(
          (k) => !["key", "direction", "kind", "name", "when"].includes(k),
        )
      )
        return "Give each port a name, step, direction and flow type.";
      const issue = portIssue(graph, b, p);
      if (issue) return b.name + " · " + issue;
      const name = JSON.stringify([p.direction, p.name.trim().toLowerCase()]);
      if (names.has(name)) return p.name + " · Choose a unique port name.";
      names.add(name);
      const id = JSON.stringify([p.key, p.direction, p.kind, p.when]);
      if (seen.has(id)) return b.name + " · Duplicate port on the same step.";
      seen.add(id);
    }
  }
}

export function validInterface(def: ProcessComponent) {
  return !interfaceIssue(def);
}

export function bindingIssue(def: ProcessComponent, bindings: Binding[]) {
  const seen = new Set<string>();
  for (const settings of bindings) {
    const b = def.graph.blocks.find((block) => block.id === settings.key);
    if (!b)
      return "A removed step has local settings. Reset those settings first.";
    if (seen.has(b.id)) return b.name + " · Duplicate local settings.";
    seen.add(b.id);
    const allowed = parameterFields(def, b);
    for (const [field, value] of Object.entries(settings)) {
      if (field === "key" || value === undefined) continue;
      if (!allowed.includes(field as ModuleField))
        return (
          b.name + " · Reset the local setting before locking this parameter."
        );
    }
    if (
      (settings.repeatCount !== undefined &&
        (!Number.isInteger(settings.repeatCount) ||
          settings.repeatCount < 1 ||
          settings.repeatCount > maxCycles)) ||
      (settings.carriersPerTrip !== undefined &&
        (!Number.isInteger(settings.carriersPerTrip) ||
          settings.carriersPerTrip < 0 ||
          settings.carriersPerTrip > maxCycles))
    )
      return b.name + " · Check the number of cycles or carriers per trip.";
    if (
      (settings.demandQuantity !== undefined &&
        !validDemand(settings.demandQuantity)) ||
      (b.cargoAction === "supply" && settings.carriersPerTrip === 0)
    )
      return b.name + " · Check minimum quantity and carriers per trip.";
    const problem = repetitionIssue({
      ...b,
      minutes: settings.minutes ?? b.minutes,
      ...localRepetition(b, settings),
    });
    if (problem) return b.name + " · " + problem;
    if (settings.cargo !== undefined && !isCargo(settings.cargo))
      return b.name + " · Check the cargo manifest and unit IDs.";
    if (
      (settings.cargo ?? b.cargo ?? b.cargoAction) &&
      !(settings.minutes ?? b.minutes)
    )
      return b.name + " · Set a positive duration for cargo handling.";
    const alternatives = settings.alternatives ?? b.alternatives;
    if (alternatives !== undefined) {
      const preferred = settings.assetId ?? b.assetId;
      if (
        !Array.isArray(alternatives) ||
        alternatives.length > 128 ||
        alternatives.some((id) => !id || typeof id !== "string") ||
        new Set(alternatives).size !== alternatives.length
      )
        return b.name + " · Choose up to 128 distinct alternative resources.";
      if (preferred && alternatives.includes(preferred))
        return (
          b.name + " · Remove the preferred resource from the alternatives."
        );
    }
    if (
      settings.minutes !== undefined &&
      (!Number.isInteger(settings.minutes) ||
        settings.minutes < 0 ||
        settings.minutes > (b.maxMinutes ?? 1_000_000))
    )
      return (
        b.name +
        (b.maxMinutes === undefined
          ? " · Enter a whole duration between 0 and "
          : " · Enter a whole minimum duration between 0 and ") +
        (b.maxMinutes ?? 1_000_000) +
        " minutes."
      );
    if (
      b.kind === "transport" &&
      (settings.to || settings.from) &&
      (settings.to ?? b.to) === (settings.from ?? b.from)
    )
      return b.name + " · Choose different pickup and destination locations.";
  }
}

// A caller may use any exposed port. A crossing edge may never point to a
// private step, change type or select another decision branch by accident.
export function boundaryIssue(
  model: ProcessGraph,
  def: ProcessComponent,
  members: Instance["members"],
) {
  if (!def.ports) return;
  const keys = new Map(members.map((member) => [member.id, member.key]));
  for (const edge of model.edges) {
    const from = keys.get(edge.from);
    const to = keys.get(edge.to);
    if (!!from === !!to) continue;
    const direction = from ? "out" : "in";
    const kind = edge.kind ?? "control";
    const key = from ?? to;
    const when = from ? edge.when : undefined;
    if (
      !def.ports.some(
        (p) =>
          p.direction === direction &&
          p.key === key &&
          p.kind === kind &&
          p.when === when,
      )
    ) {
      const step = def.graph.blocks.find((b) => b.id === key);
      const side = direction === "in" ? "input" : "output";
      return (
        def.name +
        " · " +
        (step?.name ?? "Missing step") +
        " has no matching " +
        kind +
        " " +
        side +
        ". Check the shared interface or reconnect this use."
      );
    }
  }
}
