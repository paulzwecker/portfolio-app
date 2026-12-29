import {
  isMachine,
  type Asset,
  type Kind,
  type Material,
  type Place,
  type Site,
} from "./model";

export function isPlace(kind: Kind) {
  return kind === "inbound" || kind === "outbound" || kind === "kanban";
}

// A store can be left generic. Explicit material assignments use the same
// shared slot capacity as handoffs, without assigning a production machine.
export function isStore(kind: Kind) {
  return ["room", "rack", "buffer", "cold", "freezer"].includes(kind);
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
  const material = bin.place?.materialId;
  const mapped = (a: Asset) =>
    !!material && isStore(a.kind) && acceptsMaterial(a.place, material);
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
      if (
        !source ||
        (isStore(source.kind) && source.place?.materialId && !mapped(source))
      )
        continue;
      if (source.kind === "room") {
        const to = flow.to.assetId;
        if (site.assets.some((a) => a.id === to && a.kind === "inbound"))
          store ??= source;
      }
      if (flow.materialId !== material) continue;
      if (flow.to.assetId === bin.id) return { source, minutes: flow.minutes };
      if (source.kind === "room" || source.kind === "rack") supplier ??= source;
    }
  }
  const source =
    supplier ??
    site.assets.find(mapped) ??
    store ??
    site.assets.find((a) => a.kind === "rack" && !a.place?.materialId) ??
    site.assets.find((a) => a.kind === "room" && !a.place?.materialId);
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

// A material can be created before its mixer exists, and vice versa.
// Recheck the resolved links on both editing paths, including shared bins.
export function materialUnitIssue(site: Site, material: Material) {
  if (material.unit.trim().toLowerCase() === "kg") return;
  const mixer = site.assets.find(
    (machine) =>
      machine.kind === "mixer" &&
      (site.assets.some(
        (a) =>
          a.place?.machineId === machine.id &&
          acceptsMaterial(a.place, material.id),
      ) ||
        machine.recipes?.some((recipe) =>
          recipe.inputs.some((input) => input.materialId === material.id),
        ) ||
        site.products.some((p) =>
          p.steps.some(
            (step) =>
              step.machines.includes(machine.id) &&
              (step.outputMaterialId === material.id ||
                step.inputs.some((input) => input.materialId === material.id)),
          ),
        )),
  );
  if (mixer)
    return `${material.name} uses ${material.unit} per container. ${mixer.name} requires kg. Check the quantity and unit together.`;
}

function count(n: number, max = 1_000_000) {
  return Number.isInteger(n) && n >= 0 && n <= max;
}
export function validPlace(a: Asset, site: Site) {
  const p = a.place;
  if (p === undefined) return a.kind !== "inbound" && a.kind !== "outbound";
  return (
    (isPlace(a.kind) || (isStore(a.kind) && p?.machineId === undefined)) &&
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
