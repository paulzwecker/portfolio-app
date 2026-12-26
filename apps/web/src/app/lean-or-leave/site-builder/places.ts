import {
  isMachine,
  type Asset,
  type Kind,
  type Place,
  type Site,
} from "./model";

export function isPlace(kind: Kind) {
  return kind === "inbound" || kind === "outbound" || kind === "kanban";
}

export function defaultPlace(kind: Kind): Place {
  return {
    material: "",
    occupied: 0,
    incoming: 0,
    ...(kind === "kanban" ? { reorderAt: 0 } : {}),
  };
}

// Prefer this bin's material flow, then a supplier of the same material.
// When a map has no supply flow, use its goods store and show the choice.
export function kanbanRoute(site: Site, bin: Asset) {
  let supplier: Asset | undefined;
  let store: Asset | undefined;
  for (const product of site.products) {
    for (const flow of product.flows ?? []) {
      if (
        flow.kind !== "material" ||
        !("assetId" in flow.to) ||
        !("assetId" in flow.from)
      )
        continue;
      const from = flow.from.assetId;
      if (from === bin.id) continue;
      const source = site.assets.find((a) => a.id === from);
      if (!source) continue;
      if (source.kind === "room") {
        const to = flow.to.assetId;
        if (site.assets.some((a) => a.id === to && a.kind === "inbound"))
          store ??= source;
      }
      if (flow.materialId !== bin.place?.materialId) continue;
      if (flow.to.assetId === bin.id) return { source, minutes: flow.minutes };
      if (source.kind === "room" || source.kind === "rack") supplier ??= source;
    }
  }
  const source =
    supplier ??
    store ??
    site.assets.find((a) => a.kind === "rack") ??
    site.assets.find((a) => a.kind === "room");
  return { source, minutes: undefined };
}

export function productionMachine(asset?: Asset) {
  return !!asset && isMachine(asset) && asset.kind !== "rewinder";
}

function validReplenishment(a: Asset, site: Site) {
  const p = a.place;
  const r = p?.replenishment;
  if (r === undefined) return true;
  return (
    !!r &&
    a.kind === "kanban" &&
    Number.isFinite(r.unitsPerSlot) &&
    r.unitsPerSlot > 0 &&
    r.unitsPerSlot <= 1_000_000_000 &&
    count(r.leadMinutes, 10080) &&
    r.leadMinutes > 0 &&
    site.assets.some((m) => m.id === p?.machineId && productionMachine(m)) &&
    !!site.materials?.some((m) => m.id === p?.materialId) &&
    !site.assets.some(
      (b) =>
        b.id !== a.id &&
        b.place?.replenishment &&
        b.place.machineId === p?.machineId &&
        b.place.materialId === p?.materialId,
    )
  );
}

// A shared staging area has one capacity across its approved materials.
export function acceptsMaterial(place: Place | undefined, id: string) {
  return place?.materialId === id || !!place?.materialIds?.includes(id);
}

function count(n: number, max = 1_000_000) {
  return Number.isInteger(n) && n >= 0 && n <= max;
}
export function validPlace(a: Asset, site: Site) {
  const p = a.place;
  if (p === undefined) return a.kind !== "inbound" && a.kind !== "outbound";
  return (
    isPlace(a.kind) &&
    validReplenishment(a, site) &&
    !!p &&
    typeof p.material === "string" &&
    (p.materialIds === undefined ||
      (a.kind !== "kanban" &&
        Array.isArray(p.materialIds) &&
        !!p.materialId &&
        p.materialIds[0] === p.materialId &&
        new Set(p.materialIds).size === p.materialIds.length &&
        p.materialIds.every((id) =>
          site.materials?.some((m) => m.id === id),
        ))) &&
    count(p.occupied, a.capacity) &&
    count(p.incoming) &&
    (a.kind === "kanban"
      ? p.reorderAt !== undefined && count(p.reorderAt, a.capacity - 1)
      : p.reorderAt === undefined) &&
    (p.machineId === undefined ||
      site.assets.some((m) => m.id === p.machineId && isMachine(m)))
  );
}

// Occupied and incoming are slot counts. Trial receipts do not add stock.
export function capacityCheck(capacity: number, p: Place) {
  const free = capacity - p.occupied;
  return {
    free,
    missing: Math.max(0, p.incoming - free),
    remaining: Math.max(0, free - p.incoming),
    replenish: p.reorderAt !== undefined && p.occupied <= p.reorderAt,
  };
}

// Avoid a phantom slot when an exact decimal division rounds just above an integer.
export function batchContainers(kg: number, containerKg: number) {
  const n = kg / containerKg;
  return Number.isFinite(n)
    ? Math.max(1, Math.ceil(n - Number.EPSILON * n))
    : Infinity;
}
