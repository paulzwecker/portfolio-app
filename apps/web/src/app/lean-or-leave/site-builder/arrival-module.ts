import { uid, type Point, type Site } from "./model";
import {
  type ProcessGraph,
  type ProcessComponent,
  isProcessGraph,
} from "./process-v7";
import {
  insertShared,
  limit,
  linkedRoot,
  linkIssue,
  projectInstance,
} from "./shared-process";

// An example built from ordinary process steps. Gate and docks have stable
// resource IDs across all visits. Nothing is added to the plant's fleet.
export function arrivalModule(name = "Gate to dock"): ProcessComponent {
  const gate = uid(),
    bay = uid(),
    other = uid();
  return {
    id: uid(),
    name,
    visit: "truck",
    parameters: [
      { key: "papers", field: "assetId" },
      { key: "papers", field: "minutes" },
      { key: "clarify", field: "minutes" },
      { key: "dock", field: "assetId" },
      { key: "dock", field: "minutes" },
    ],
    ports: [
      {
        key: "papers",
        direction: "in",
        kind: "control",
        name: "Vehicle arrived",
      },
      {
        key: "assigned",
        direction: "out",
        kind: "information",
        name: "Dock assigned",
      },
      {
        key: "declined",
        direction: "out",
        kind: "information",
        name: "Entry denied",
      },
    ],
    graph: {
      groups: [],
      resources: [
        { id: gate, name: "Gatehouse", capacity: 1 },
        { id: bay, name: "Dock A · Liquid", capacity: 1 },
        { id: other, name: "Dock B · Dry goods", capacity: 1 },
      ],
      blocks: [
        {
          id: "papers",
          kind: "activity",
          name: "Check appointment and documents",
          owner: "Warehouse",
          assetId: gate,
          minutes: 3,
          people: 1,
          outcomes: [
            { id: "valid", name: "Confirmed", probability: 100 },
            { id: "missing", name: "Clarification needed", probability: 0 },
            { id: "denied", name: "Reject", probability: 0 },
          ],
        },
        { id: "admit", kind: "decision", name: "Admit vehicle?" },
        {
          id: "clarify",
          kind: "activity",
          name: "Resolve missing documents",
          owner: "Purchasing",
          minutes: 12,
          people: 1,
        },
        { id: "cleared", kind: "join", name: "Cleared for entry" },
        {
          id: "dock",
          kind: "activity",
          name: "Call forward and dock",
          assetId: bay,
          minutes: 10,
          maxMinutes: 18,
        },
        {
          id: "assigned",
          kind: "message",
          name: "Notify receiving team",
          signal: "dock-assigned",
          owner: "Warehouse",
        },
        {
          id: "declined",
          kind: "message",
          name: "Deny entry",
          signal: "entry-denied",
          hold: true,
          owner: "Warehouse",
        },
      ],
      edges: [
        { from: "papers", to: "admit", kind: "information" },
        { from: "admit", to: "cleared", kind: "control", when: "valid" },
        { from: "admit", to: "clarify", kind: "control", when: "missing" },
        { from: "clarify", to: "cleared", kind: "control" },
        { from: "admit", to: "declined", kind: "control", when: "denied" },
        { from: "cleared", to: "dock", kind: "control" },
        { from: "dock", to: "assigned", kind: "information" },
      ],
    },
  };
}

// Scheduled offsets are outside the reusable visit. They can be replaced
// by an actual incoming event without changing any of the internal steps.
export function addTruckArrivals(
  site: Site,
  model: ProcessGraph,
  parentId?: string,
  position?: Point,
) {
  const existing = site.processComponents ?? [];
  if (existing.length >= limit) return "The library is full.";
  if (linkedRoot(model, parentId))
    return "Add the example outside a linked module.";
  const names = new Set(existing.map((c) => c.name.toLowerCase()));
  let name = "Gate to dock";
  for (let n = 2; names.has(name.toLowerCase()); n++)
    name = "Gate to dock " + n;
  const def = arrivalModule(name);
  const truckDefs = new Set(
    existing.filter((c) => c.visit === "truck").map((c) => c.id),
  );
  const count = model.groups.filter(
    (g) => g.shared && truckDefs.has(g.shared.componentId),
  ).length;
  const root = uid();
  let graph: ProcessGraph = {
    ...model,
    groups: [
      ...model.groups,
      { id: root, name: "Truck arrivals", parentId, position },
    ],
  };
  for (const [i, minutes] of [0, 2, 6].entries()) {
    const truck = "Truck " + (count + i + 1);
    const use = insertShared(graph, def, root);
    if (typeof use === "string") return use;
    const group = use.graph.groups.find((g) => g.id === use.root)!;
    const id = (key: string) =>
      group.shared!.members.find((m) => m.key === key)!.id;
    const linked = projectInstance(
      use.graph,
      group,
      def,
      i === 2 ? [{ key: "dock", assetId: def.graph.resources![2].id }] : [],
    );
    if (typeof linked === "string") return linked;
    const arrival = uid(),
      success = uid(),
      rejected = uid();
    graph = {
      ...linked,
      blocks: [
        ...linked.blocks,
        {
          id: arrival,
          name: truck + " · Arrival",
          kind: "activity",
          minutes,
          groupId: root,
        },
        {
          id: success,
          name: truck + " · Handover",
          kind: "event",
          groupId: root,
        },
        {
          id: rejected,
          name: truck + " · Turned away",
          kind: "event",
          hold: true,
          groupId: root,
        },
      ],
      edges: [
        ...linked.edges,
        { from: arrival, to: id("papers"), kind: "control" },
        { from: id("assigned"), to: success, kind: "information" },
        { from: id("declined"), to: rejected, kind: "information" },
      ],
    };
  }
  if (!isProcessGraph(graph))
    return "Make space for three arrivals or open a blank process.";
  const processComponents = [...existing, def];
  const issue = linkIssue(graph, processComponents);
  if (issue) return issue;
  return { site: { ...site, processComponents }, graph, root, def };
}
