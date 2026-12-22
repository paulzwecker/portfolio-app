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

// One load unit occupies one slot. Incoming is a what-if value, not stock.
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
