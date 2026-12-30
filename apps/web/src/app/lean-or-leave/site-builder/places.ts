import {
  asLocation,
  handoffs,
  sourceAsset,
  sourceId,
  usageAt,
  usesWithCapacity,
} from "./storage-uses";
import {
  supplySlots,
  eligibleSlots,
  isRoom,
  roomForMaterial,
  equipmentMaterials,
  racksIn,
} from "./storage-layout";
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
  const m = site.materials?.find((m) => m.id === material);
  const destination = sourceId(bin.id);
  const permitted = (a: Asset) => {
    if (a.id === destination) return false;
    if (!isStore(a.kind) || !material)
      return !a.place?.materialId || !isStore(a.kind);
    if (m && supplySlots(site, a, m) <= 0) return false;
    if (a.kind === "rack") return true;
    const racks = racksIn(site, a);
    return (
      (!a.place?.materialId || acceptsMaterial(a.place, material)) &&
      (!racks.length || racks.some(permitted))
    );
  };
  const mapped = (a: Asset) =>
    !!material &&
    isStore(a.kind) &&
    acceptsMaterial(a.place, material) &&
    permitted(a);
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
      if (from === destination) continue;
      const source = site.assets.find((a) => a.id === from);
      if (!source || !permitted(source)) continue;
      if (source.kind === "room") {
        const to = flow.to.assetId;
        if (
          handoffs(site).some(
            (a) => sourceId(a.id) === to && a.kind === "inbound",
          )
        )
          store ??= source;
      }
      if (flow.materialId !== material) continue;
      if (flow.to.assetId === destination)
        return { source, minutes: flow.minutes };
      if (source.kind === "room" || source.kind === "rack") supplier ??= source;
    }
  }
  const source =
    supplier ??
    site.assets.find(mapped) ??
    store ??
    site.assets.find(
      (a) => a.kind === "rack" && !a.place?.materialId && permitted(a),
    ) ??
    site.assets.find(
      (a) => a.kind === "room" && !a.place?.materialId && permitted(a),
    );
  return { source, minutes: undefined };
}

export function productionMachine(asset?: Asset) {
  return !!asset && isMachine(asset) && asset.kind !== "rewinder";
}

// Only existing material links qualify a machine. Opening a shared bin must
// never add its material to every machine's bill of materials.
export function kanbanConsumers(site: Site, materialId: string): Asset[] {
  return site.assets.filter(
    (a) =>
      productionMachine(a) &&
      equipmentMaterials(site, a.id, "inputs").has(materialId),
  );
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
    (p?.machineId === undefined ||
      site.assets.some((m) => m.id === p.machineId && productionMachine(m))) &&
    !!site.materials?.some((m) => m.id === p?.materialId) &&
    (!a.capacity ||
      !handoffs(site).some(
        (b) =>
          b.id !== a.id &&
          b.place?.replenishment &&
          b.place.machineId === p?.machineId &&
          b.place.materialId === p?.materialId,
      ))
  );
}

// A shared staging area has one capacity across its approved materials.
export function acceptsMaterial(place: Place | undefined, id: string) {
  return place?.materialId === id || !!place?.materialIds?.includes(id);
}

// A reservation narrows a handoff. Shared points accept each eligible
// material, but a Kanban bin always needs its own material.
export function handoffAccepts(site: Site, point: Asset, materialId: string) {
  if (point.place?.materialId) return acceptsMaterial(point.place, materialId);
  if (!point.place || point.kind === "kanban") return false;
  if (!point.place.machineId)
    return point.kind === "inbound" || point.kind === "outbound";
  const source = sourceAsset(site, point);
  return source.kind === "rack" || source.kind === "buffer";
}

export function matchingHandoff(
  site: Site,
  points: Asset[],
  machineId: string,
  material: Material,
) {
  let selected: Asset | undefined;
  let priority = 0;
  for (const point of points) {
    if (
      !point.place ||
      (point.place.machineId && point.place.machineId !== machineId) ||
      !handoffAccepts(site, point, material.id)
    )
      continue;
    const capacity = eligibleSlots(site, point, material);
    if (!capacity) continue;
    const score =
      1 +
      Number(!!point.place.materialId) +
      (point.place.machineId ? 2 : 0) +
      (capacity > point.place.occupied ? 4 : 0);
    if (score <= priority) continue;
    selected = capacity === point.capacity ? point : { ...point, capacity };
    priority = score;
  }
  return selected;
}

// A process block stores a physical endpoint. Prefer an equipment-specific
// handoff or a material reservation, then fall back to ordinary storage.
// Never select a different machine's pickup for an unload.
export function transferLocation(
  site: Site,
  a: Asset,
  other?: string,
  materialId?: string,
  destination = true,
) {
  const material = materialId
    ? site.materials?.find((m) => m.id === materialId)
    : undefined;
  if ((a.kind !== "rack" && a.kind !== "buffer") || !a.storage) {
    if (
      materialId &&
      a.place?.materialId &&
      !acceptsMaterial(a.place, materialId)
    )
      return;
    if (!material || (!isStore(a.kind) && !isPlace(a.kind))) return a;
    const capacity = isRoom(a)
      ? roomForMaterial(site, a, material).capacity
      : eligibleSlots(site, a, material);
    if (!capacity) return;
    return capacity === a.capacity ? a : { ...a, capacity };
  }
  const machine =
    other && site.assets.find((x) => x.id === other && isMachine(x));
  let best: Asset | undefined;
  let priority = 0;
  for (const { use, capacity } of usesWithCapacity(a)) {
    const { role, place } = use;
    const exact = !!other && place.machineId === other;
    const machineSide = destination
      ? role === "outbound"
      : role === "inbound" || role === "kanban";
    if (machine && machineSide && place.machineId && !exact) continue;
    if (materialId && place.materialId && !acceptsMaterial(place, materialId))
      continue;
    const score =
      1 +
      (exact ? 8 : 0) +
      (place.materialId && materialId ? 4 : 0) +
      (role === "random" ? 0 : 1) +
      (machine && machineSide ? 16 : 0);
    if (score <= priority) continue;
    const location = asLocation(a, use, capacity);
    const eligible = material
      ? eligibleSlots(site, location, material)
      : capacity;
    if (eligible <= 0) continue;
    priority = score;
    best =
      eligible === capacity ? location : { ...location, capacity: eligible };
  }
  return best;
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
          (a.place?.machineId === machine.id &&
            acceptsMaterial(a.place, material.id)) ||
          a.storage?.uses?.some(
            (u) =>
              u.place.machineId === machine.id &&
              acceptsMaterial(u.place, material.id),
          ),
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
// Keep the physical stock and each assigned location independent. Shadowed
// uses remain editable, but cannot carry stock or reserve another slot.
export function validPlace(a: Asset, site: Site) {
  if (a.kind !== "rack" && a.kind !== "buffer") return validLocation(a, site);
  const root = usageAt(a);
  if (!a.place && root.role !== "random") return false;
  if (a.kind === "buffer" && root.role === "kanban") return false;
  const counts = usesWithCapacity(a);
  const capacities = new Map(
    counts.map(({ use, capacity }) => [use, capacity]),
  );
  const rootCapacity =
    counts.find(({ use }) => !use.bay && !use.level)?.capacity ?? 0;
  if (!validLocation(asLocation(a, root, rootCapacity), site)) return false;
  const uses = a.storage?.uses;
  return (
    uses === undefined ||
    (Array.isArray(uses) &&
      uses.every(
        (u) =>
          !!u?.place &&
          validLocation(asLocation(a, u, capacities.get(u) ?? 0), site),
      ))
  );
}

function validLocation(a: Asset, site: Site) {
  const p = a.place;
  if (p === undefined) return a.kind !== "inbound" && a.kind !== "outbound";
  return (
    (isPlace(a.kind) ||
      a.kind === "rack" ||
      (isStore(a.kind) && p?.machineId === undefined)) &&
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
      ? p.reorderAt !== undefined &&
        count(p.reorderAt, a.capacity ? a.capacity - 1 : 1_000_000)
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
