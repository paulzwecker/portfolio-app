import { withPreparation } from "./preparation-example";
import { receivingVisit, withDemand } from "./receiving-demand";
import { oneSlotReceiving } from "./one-slot-receiving";
import { inspectionOutcomes } from "./cargo-stock";
import { arrivalCargo, type ArrivalVariant } from "./arrival-cargo";
import type { CargoUnit } from "./process-cargo";
import { uid, type Point, type Site } from "./model";
import {
  type ProcessGraph,
  type ProcessBlock,
  type ProcessEdge,
  type ModuleParameter,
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
export function arrivalModule(
  name = "Gate to dock",
  cargo?: CargoUnit[],
): ProcessComponent {
  const gate = uid(),
    bay = uid(),
    other = uid(),
    forklift = uid();
  const store = uid(),
    lift = uid();
  const stock: ProcessBlock[] = cargo
    ? [
        {
          id: "putaway",
          name: "Store received carriers",
          kind: "activity",
          owner: "Warehouse",
          people: 1,
          minutes: 4,
          carriersPerTrip: 1,
          assetId: lift,
          cargoAction: "store",
          cargoSource: "unload",
          to: store,
        },
        {
          id: "lab",
          name: "Inspect incoming material",
          kind: "activity",
          owner: "Lab",
          people: 1,
          minutes: 90,
          cargoAction: "inspect",
          cargoSource: "unload",
          outcomes: inspectionOutcomes(),
        },
        {
          id: "receipt",
          name: "Storage and inspection complete",
          kind: "join",
        },
      ]
    : [];
  const paths: ProcessEdge[] = cargo
    ? [
        { from: "complete", to: "putaway", kind: "control" },
        { from: "complete", to: "lab", kind: "information" },
        { from: "putaway", to: "receipt", kind: "control" },
        { from: "lab", to: "receipt", kind: "information" },
      ]
    : [];
  const settings: ModuleParameter[] = cargo
    ? [
        { key: "unload", field: "cargo" },
        { key: "putaway", field: "to" },
        { key: "putaway", field: "assetId" },
        { key: "putaway", field: "minutes" },
        { key: "putaway", field: "carriersPerTrip" },
        { key: "lab", field: "minutes" },
      ]
    : [];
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
      { key: "dock", field: "alternatives" },
      { key: "inspect", field: "minutes" },
      { key: "unload", field: "assetId" },
      { key: "unload", field: "alternatives" },
      { key: "unload", field: "minutes" },
      ...settings,
    ],
    ports: [
      {
        key: "papers",
        direction: "in",
        kind: "control",
        name: "Vehicle arrived",
      },
      {
        key: "complete",
        direction: "out",
        kind: "information",
        name: "Unloading complete",
      },
      ...(cargo
        ? [
            {
              key: "receipt",
              direction: "out" as const,
              kind: "information" as const,
              name: "Receipt recorded",
            },
          ]
        : []),
      {
        key: "declined",
        direction: "out",
        kind: "information",
        name: "Entry denied",
      },
      {
        key: "cancelled",
        direction: "out",
        kind: "information",
        name: "Unloading cancelled",
      },
    ],
    graph: {
      groups: [],
      resources: [
        { id: gate, name: "Gatehouse", capacity: 1 },
        { id: bay, name: "Dock A · Liquid and sealed goods", capacity: 1 },
        { id: other, name: "Dock B · Dry goods", capacity: 1 },
        { id: forklift, name: "Inbound forklift", capacity: 1 },
        ...(cargo
          ? [
              { id: store, name: "Receiving store", capacity: 5 },
              { id: lift, name: "Warehouse forklift", capacity: 1 },
            ]
          : []),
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
          holdUntil: "unload",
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
          id: "inspect",
          kind: "activity",
          name: "Check seal and load",
          owner: "Warehouse",
          minutes: 4,
          people: 1,
          outcomes: [
            { id: "ready", name: "Ready to unload", probability: 100 },
            { id: "delay", name: "Discrepancy", probability: 0 },
            { id: "refuse", name: "Refuse load", probability: 0 },
          ],
        },
        { id: "permission", kind: "decision", name: "Accept load?" },
        {
          id: "resolve",
          kind: "activity",
          name: "Resolve discrepancy",
          owner: "Quality",
          minutes: 12,
          people: 1,
        },
        { id: "allowed", kind: "join", name: "Cleared to unload" },
        {
          id: "unload",
          kind: "activity",
          name: "Unload shipment",
          ...(cargo && { cargo }),
          assetId: forklift,
          owner: "Warehouse",
          people: 1,
          minutes: 16,
          maxMinutes: 24,
        },
        ...(cargo
          ? [
              {
                id: "match",
                kind: "decision" as const,
                name: "Do all cargo units match?",
                condition: "cargo" as const,
              },
              {
                id: "flag",
                kind: "message" as const,
                name: "Report cargo exceptions",
                signal: "cargo-exception",
                owner: "Quality" as const,
              },
              {
                id: "checked",
                kind: "join" as const,
                name: "All units checked",
              },
            ]
          : []),
        {
          id: "complete",
          kind: "message",
          name: "Confirm unloading complete",
          signal: "unloaded",
          owner: "Warehouse",
        },
        ...stock,
        {
          id: "cancelled",
          kind: "message",
          name: "Cancel unloading",
          signal: "load-refused",
          hold: true,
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
        { from: "assigned", to: "inspect", kind: "information" },
        { from: "inspect", to: "permission", kind: "information" },
        { from: "permission", to: "allowed", kind: "control", when: "ready" },
        { from: "permission", to: "resolve", kind: "control", when: "delay" },
        { from: "resolve", to: "allowed", kind: "control" },
        {
          from: "permission",
          to: "cancelled",
          kind: "control",
          when: "refuse",
        },
        { from: "allowed", to: "unload", kind: "control" },
        ...(cargo
          ? [
              { from: "unload", to: "match", kind: "information" as const },
              {
                from: "match",
                to: "checked",
                when: "yes",
                kind: "control" as const,
              },
              {
                from: "match",
                to: "flag",
                when: "no",
                kind: "control" as const,
              },
              { from: "flag", to: "checked", kind: "information" as const },
            ]
          : []),
        {
          from: cargo ? "checked" : "unload",
          to: "complete",
          kind: "information",
        },
        ...paths,
      ],
    },
  };
}

export type { ArrivalVariant } from "./arrival-cargo";

// Scheduled offsets are outside the reusable visit. They can be replaced
// by an actual incoming event without changing any of the internal steps.
export function addTruckArrivals(
  site: Site,
  model: ProcessGraph,
  parentId?: string,
  position?: Point,
  variant: ArrivalVariant = false,
) {
  const singleSlot = variant === true,
    competing = variant === "competing",
    staged = variant === "mixing",
    preparation = variant === "preparation" || staged,
    demand = variant === "demand" || competing || preparation;
  const existing = site.processComponents ?? [];
  if (existing.length >= limit) return "The library is full.";
  if (linkedRoot(model, parentId))
    return "Add the example outside a linked module.";
  const names = new Set(existing.map((c) => c.name.toLowerCase()));
  const base = demand
    ? "Inbound supply"
    : singleSlot
      ? "Pallet shuttle"
      : "Gate to dock";
  let name = base;
  for (let n = 2; names.has(name.toLowerCase()); n++) name = base + " " + n;
  const { materials, manifests } = arrivalCargo(site, variant);
  // One visit provides the definition. Only the other visits override
  // its manifest, so edits to the definition still update the original use.
  const primary = variant ? 0 : 1;
  const visit = arrivalModule(name, manifests[primary]);
  const def = demand
    ? receivingVisit(visit)
    : singleSlot
      ? oneSlotReceiving(visit)
      : visit;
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
      {
        id: root,
        name: staged
          ? "Staged mixing"
          : preparation
            ? "Material preparation"
            : competing
              ? "Competing orders"
              : demand
                ? "Receiving to production"
                : singleSlot
                  ? "One-slot receiving"
                  : "Truck arrivals",
        parentId,
        position,
      },
    ],
  };
  for (const [i, minutes] of (demand
    ? [0, 6]
    : singleSlot
      ? [0]
      : [0, 2, 6]
  ).entries()) {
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
      // Liquid drums require A. Sealed dry goods may also use B when A is busy.
      [
        ...(i === 2
          ? [{ key: "dock", alternatives: [def.graph.resources![2].id] }]
          : []),
        ...(i === primary ? [] : [{ key: "unload", cargo: manifests[i] }]),
      ],
    );
    if (typeof linked === "string") return linked;
    const arrival = uid(),
      success = uid(),
      rejected = uid(),
      cancelled = uid();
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
          ...(!demand && { hold: true }),
          groupId: root,
        },
        {
          id: cancelled,
          name: truck + " · Load refused",
          kind: "event",
          ...(!demand && { hold: true }),
          groupId: root,
        },
      ],
      edges: [
        ...linked.edges,
        { from: arrival, to: id("papers"), kind: "control" },
        { from: id("receipt"), to: success, kind: "information" },
        { from: id("cancelled"), to: cancelled, kind: "information" },
        { from: id("declined"), to: rejected, kind: "information" },
      ],
    };
  }
  if (preparation)
    graph = withPreparation(
      graph,
      def,
      root,
      manifests[0][0].materialId,
      manifests[1][0].materialId,
      staged,
    );
  else if (demand)
    graph = withDemand(graph, def, root, manifests[0][0].materialId, competing);
  if (!isProcessGraph(graph))
    return "Make space for arrivals or open a blank process.";
  const processComponents = [...existing, def];
  const issue = linkIssue(graph, processComponents);
  if (issue) return issue;
  return { site: { ...site, materials, processComponents }, graph, root, def };
}
