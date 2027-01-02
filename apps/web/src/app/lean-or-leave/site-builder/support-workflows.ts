import type { Site } from "./model";
import type { ProcessGraph, ProcessKind } from "./process-v7";
import { supportSettings, type SupportSettings } from "./support";
import { productionModel } from "./werk-process";
import type { WeekOptions } from "./week-model";
import { weekRoutes } from "./week-routes";

export const plantWorkflows = {
  intake: { name: "Receiving", hint: "Sample, test and release mixer inputs" },
  oven: { name: "Preheating", hint: "Prepare materials for the mixer" },
  creel: { name: "Creeling", hint: "Load fibres for the tape line" },
  supply: { name: "Supply", hint: "Deliver materials to machines" },
  rework: { name: "Rework", hint: "Rewind and inspect rolls from stock" },
};
export type PlantWorkflow = keyof typeof plantWorkflows;
export const workflowIds = Object.keys(plantWorkflows) as PlantWorkflow[];

// These graphs are projections of the actual weekly rules. Never insert an
// additional copy of an automatic operation into a product or a saved trial.
export function workflowGraph(
  key: PlantWorkflow,
  settings: SupportSettings,
  options?: WeekOptions,
  fleetUnavailable = false,
) {
  const graph: ProcessGraph = { groups: [], blocks: [], edges: [] };
  const labels = new Map<string, string>();
  function add(
    id: string,
    name: string,
    kind: ProcessKind,
    detail: string,
    parents = graph.blocks.slice(-1).map((b) => b.id),
  ) {
    graph.blocks.push({ id, name, kind });
    labels.set(id, detail);
    for (const from of parents) {
      const sender = graph.blocks.find((b) => b.id === from)!;
      const signal = [sender.kind, kind].some(
        (k) => k === "message" || k === "event",
      );
      graph.edges.push({
        from,
        to: id,
        kind: signal ? "information" : "material",
      });
    }
  }
  const min = (n: number) => n + " min";
  const { intake, oven, creel, supply, rework } = settings;
  switch (key) {
    case "intake":
      add(
        "receipt",
        "Delivery lot",
        "event",
        intake.batchesPerLot + " batches per lot",
      );
      add(
        "sample",
        "Collect sample",
        "activity",
        intake.samplers + " samplers",
      );
      add("transport", "Deliver sample", "transport", min(intake.transport));
      add("notice", "Notify lab", "message", min(intake.notice), ["sample"]);
      add("schedule", "Schedule test", "join", min(intake.scheduling), [
        "transport",
        "notice",
      ]);
      add("test", "Measure sample", "activity", intake.labSlots + " stations");
      add("feedback", "Release to warehouse", "message", min(intake.feedback));
      break;
    case "oven":
      add("request", "Request material", "event", min(oven.lead) + " lead");
      add("load", "Load oven", "transport", min(oven.load) + " per slot");
      add(
        "heat",
        "Hold temperature",
        "activity",
        oven.slots + " slots · " + oven.operators + " crew",
      );
      add("unload", "Unload oven", "transport", min(oven.unload) + " per slot");
      add(
        "supply",
        "Supply mixer",
        "transport",
        min(supply.travel) + " travel",
      );
      break;
    case "creel":
      add("request", "Request fibres", "event", min(creel.lead) + " lead");
      add(
        "prepare",
        "Reserve station",
        "activity",
        creel.slots + " stations · " + creel.operators + " crew",
      );
      add("load", "Load creel", "activity", min(creel.minutes) + " per load");
      add(
        "delay",
        "Creeler delay",
        "wait",
        min(creel.delay ?? 0) +
          (creel.delayedStation
            ? " · Station " + creel.delayedStation
            : " · All stations"),
      );
      add(
        "supply",
        "Supply tape line",
        "transport",
        min(supply.travel) + " travel",
      );
      break;
    case "supply":
      add(
        "fleet",
        "Request vehicle",
        "event",
        options?.dynamicLogistics
          ? fleetUnavailable
            ? "Shared fleet unavailable"
            : options.vehicles + " shared vehicles"
          : supply.vehicles + " staging vehicles",
      );
      if (options?.dynamicLogistics)
        add(
          "approach",
          "Empty approach",
          "transport",
          min(options.returnMinutes) + " if needed",
        );
      add(
        "deliver",
        "Deliver to machine",
        "transport",
        min(supply.travel) + " travel",
      );
      if (!options?.dynamicLogistics)
        add("return", "Return vehicle", "transport", min(supply.returnMinutes));
      break;
    case "rework":
      add(
        "order",
        "Create rework order",
        "event",
        rework.daily + " rolls per day",
      );
      add("inbound", "Stage roll", "transport", min(rework.inbound));
      add("thaw", "Thaw if needed", "wait", rework.frozen + "% frozen");
      add("rewind", "Rewind roll", "activity", min(rework.processing));
      add("lab", "Inspect if required", "activity", "Material test plan");
      add("outbound", "Return to storage", "transport", min(rework.outbound));
      break;
  }
  return { graph, labels };
}

// A saved production diagram can also contain user-authored overrides,
// shared groups and their own resource limits. Update only untouched defaults
// when the plant-wide times, crew sizes or capacities change.
export function editPlantWorkflows(site: Site, support: SupportSettings): Site {
  const next = { ...site, support };
  if (!site.workflows?.some((w) => w.routeId)) return next;
  const previous = supportSettings(site);
  if (
    previous.oven === support.oven &&
    previous.creel === support.creel &&
    previous.supply === support.supply
  )
    return next;
  const routes = new Map(weekRoutes(site).routes.map((r) => [r.id, r]));
  next.workflows = site.workflows.map((workflow) => {
    const route = workflow.routeId && routes.get(workflow.routeId);
    if (!route) return workflow;
    const { graph } = workflow;
    const before = productionModel(site, route);
    const after = productionModel(next, route);
    const bound = new Set(
      graph.groups.flatMap((g) => g.shared?.members.map((m) => m.id) ?? []),
    );
    const blocks = graph.blocks.map((block) => {
      if (
        bound.has(block.id) ||
        block.states?.length ||
        block.times?.length ||
        block.durationDistribution ||
        block.maxMinutes !== undefined
      )
        return block;
      const a = before.blocks.find((b) => b.id === block.id);
      const b = after.blocks.find((b) => b.id === block.id);
      if (
        !a ||
        !b ||
        block.kind !== a.kind ||
        block.assetId !== a.assetId ||
        block.from !== a.from ||
        block.to !== a.to
      )
        return block;
      const updated = { ...block };
      for (const attr of ["minutes", "people"] as const) {
        const value = b[attr];
        if (
          value !== undefined &&
          value !== a[attr] &&
          block[attr] === a[attr] &&
          (attr !== "people" || value <= 30)
        )
          updated[attr] = value;
      }
      return updated;
    });
    const resources = graph.resources?.map((resource) => {
      if (
        site.processComponents?.some((def) =>
          def.graph.resources?.some((r) => r.id === resource.id),
        )
      )
        return resource;
      const original = before.resources?.find((r) => r.id === resource.id);
      const updated = after.resources?.find((r) => r.id === resource.id);
      return original &&
        updated &&
        original.name === resource.name &&
        resource.capacity === original.capacity &&
        updated.capacity !== original.capacity
        ? { ...resource, capacity: updated.capacity }
        : resource;
    });
    return { ...workflow, graph: { ...graph, blocks, resources } };
  });
  return next;
}
