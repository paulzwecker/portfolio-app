import { upstreamSteps } from "./process-reservations";
import type { Site } from "./model";
import { handoffs, sourceId } from "./storage-uses";
import { handoffAccepts, isStore } from "./places";
import { eligibleSlots, supplySlots } from "./storage-layout";
import type { CargoTransfer, CargoUnit } from "./process-cargo";
import type {
  ProcessBlock,
  ProcessGraph,
  ProcessResource,
  ProcessResult,
  ResultOption,
} from "./process-v7";

const actions = ["store", "inspect", "issue", "remove", "supply"] as const;
export type CargoAction = (typeof actions)[number];
export function isCargoAction(value: unknown): value is CargoAction {
  return actions.some((action) => action === value);
}

export type CargoStockEvent = {
  blockId: string;
  at: number;
  sourceId: string;
  unitId: string;
  locationId?: string;
  quality: "unchecked" | "testing" | "released" | "blocked";
  state: "dock" | "moving" | "stored" | "issued" | "removed";
  reserved?: true;
  awaitingPickup?: true;
  deliveryPointId?: string;
};
export type CargoStockRow = CargoTransfer &
  CargoStockEvent & { available: number };

// Always replay the last *observed* transition. Neither a later lab outcome
// nor the manifest's planned quantity is a receipt at the requested minute.
export function cargoStockAt(
  result: ProcessResult,
  minute = Infinity,
): CargoStockRow[] {
  const latest = new Map<string, Map<string, CargoStockEvent>>();
  for (const event of result.stock ?? []) {
    if (event.at > minute) continue;
    const units =
      latest.get(event.sourceId) ?? new Map<string, CargoStockEvent>();
    const prior = units.get(event.unitId);
    if (!prior || prior.at <= event.at) units.set(event.unitId, event);
    latest.set(event.sourceId, units);
  }
  const rows: CargoStockRow[] = [];
  for (const check of result.cargo ?? []) {
    if (check.at > minute || check.actual === 0) continue;
    const event = latest.get(check.blockId)?.get(check.id);
    if (!event) continue;
    const available =
      event.state === "stored" &&
      event.quality === "released" &&
      !event.reserved &&
      check.status === "matched"
        ? check.actual
        : 0;
    rows.push({ ...check, ...event, available });
  }
  return rows;
}

export function inspectionOutcomes(released = 100): ResultOption[] {
  return [
    { id: "released", name: "Released", probability: released },
    { id: "rejected", name: "Rejected", probability: 100 - released },
  ];
}

export function cargoSources(graph: ProcessGraph, block: ProcessBlock) {
  return upstreamSteps(graph, block.id).filter((b) => b.cargo);
}

// Do not filter by today's available space. A full destination is valid and
// may become available when another run withdraws a carrier.
export function cargoDestinations(
  site: Site,
  graph: ProcessGraph,
  cargo: CargoUnit[],
): ProcessResource[] {
  const ids = new Set(cargo.map((u) => u.materialId));
  const materials = site.materials?.filter((m) => ids.has(m.id)) ?? [];
  const locations = site.assets.filter(
    (a) =>
      isStore(a.kind) &&
      materials.length === ids.size &&
      materials.every((m) => supplySlots(site, a, m) > 0),
  );
  return [
    ...(graph.resources ?? []),
    ...locations.map(({ id, name, capacity }) => ({ id, name, capacity })),
  ];
}

// A material dependency connects branches for scoping and validation.
// It is deliberately not a timing edge. Demand can start before arrival.
export function supplyLinks(graph: ProcessGraph) {
  const requests = graph.blocks.filter(
    (b) => b.cargoAction === "supply" && b.materialId,
  );
  if (!requests.length) return [];
  return graph.blocks.flatMap((b) => {
    if (!b.cargo) return [];
    const materials = new Set(b.cargo.map((row) => row.materialId));
    return requests
      .filter((d) => materials.has(d.materialId!))
      .map((d) => ({ from: b.id, to: d.id }));
  });
}

// Only material-compatible delivery points and local capacity can stage
// a withdrawal. The point may be full now and free later in the run.
export function deliveryPoints(
  site: Site,
  graph: ProcessGraph,
  block: ProcessBlock,
): ProcessResource[] {
  const material = site.materials?.find((m) => m.id === block.materialId);
  const mapped = material
    ? handoffs(site).flatMap((a) => {
        // Use persistent map object IDs. A dedicated rack or floor buffer
        // may have child areas with other roles, whose slots are excluded.
        if (
          a.id !== sourceId(a.id) ||
          a.kind !== "inbound" ||
          !handoffAccepts(site, a, material.id)
        )
          return [];
        const capacity = eligibleSlots(site, a, material);
        return capacity ? [{ id: a.id, name: a.name, capacity }] : [];
      })
    : [];
  return [...(graph.resources ?? []), ...mapped].filter(
    (r) => r.id !== block.assetId && !block.alternatives?.includes(r.id),
  );
}

export function validDemand(value: unknown): value is number {
  return typeof value === "number" && value > 0 && value <= 1_000_000_000;
}

export function cargoActionIssue(
  site: Site,
  graph: ProcessGraph,
  block: ProcessBlock,
) {
  const { cargoAction: action, cargoSource: source } = block;
  if (!action)
    return source !== undefined
      ? "Choose a stock action for the manifest."
      : undefined;
  if (
    block.kind !== "activity" ||
    !block.minutes ||
    block.cargo ||
    block.states?.length ||
    block.times?.length ||
    block.read ||
    block.measurement ||
    block.flowRole ||
    block.from ||
    block.condition ||
    (action !== "inspect" && block.outcomes) ||
    (action !== "store" && action !== "supply" && block.to)
  )
    return "Use a timed activity dedicated to this stock action.";
  if (action === "supply") {
    if (
      source !== undefined ||
      !block.carriersPerTrip ||
      !validDemand(block.demandQuantity)
    )
      return "Specify a minimum demand and carriers per trip without a single manifest.";
    if (
      !block.materialId ||
      !graph.blocks.some((b) =>
        b.cargo?.some((u) => u.materialId === block.materialId),
      )
    )
      return "Select a material on at least one cargo manifest in this process.";
    if (block.to !== undefined) {
      if (!deliveryPoints(site, graph, block).some((p) => p.id === block.to))
        return "Choose a compatible delivery point separate from the handling equipment.";
      const edges = graph.edges.filter(
        (e) => e.from === block.id && e.kind === "material",
      );
      if (edges.length !== 1 || edges[0].minutes || edges[0].retryLimit)
        return "Connect one direct material output to the step that takes the staged carriers.";
    }
    return;
  }
  const units = cargoSources(graph, block).find((b) => b.id === source)?.cargo;
  if (!units)
    return "Connect an upstream cargo manifest and select it as the source.";
  if (
    block.materialId &&
    ((action !== "issue" && action !== "remove") ||
      !units.some((u) => u.materialId === block.materialId))
  )
    return "Select a material on the source manifest for withdrawal.";
  if (action === "store") {
    if (
      !block.to ||
      !cargoDestinations(site, graph, units).some((a) => a.id === block.to)
    )
      return "Choose storage suitable for every material and carrier on the manifest.";
    if (block.assetId === block.to || block.alternatives?.includes(block.to))
      return "Choose a handling resource separate from the storage destination.";
  }
  if (
    action === "inspect" &&
    (block.outcomes?.length !== 2 ||
      !inspectionOutcomes().every((o) =>
        block.outcomes?.some((option) => option.id === o.id),
      ))
  )
    return "Check the released and rejected inspection outcomes.";
}
