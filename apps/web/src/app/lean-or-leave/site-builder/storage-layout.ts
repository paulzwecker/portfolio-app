import type {
  Asset,
  Material,
  Site,
  StorageAddress,
  StorageCondition,
  StorageSettings,
} from "./model";

export const hazardOptions = [
  "Toxic",
  "Highly flammable",
  "Water hazardous",
  "Corrosive",
  "Environmental hazard",
] as const;
export type Layout = NonNullable<StorageSettings["layout"]>;
export const isRoom = (a: Asset) =>
  a.kind === "room" || a.kind === "cold" || a.kind === "freezer";
export const kanbanRack = (a: Asset) =>
  a.kind === "rack" && a.storage?.mode === "kanban";
export const racksIn = (site: Site, a: Asset) =>
  site.assets.filter((x) => x.kind === "rack" && x.storage?.parentId === a.id);
export const parentOf = (site: Site, a: Asset) =>
  a.storage?.parentId
    ? site.assets.find((x) => x.id === a.storage?.parentId)
    : undefined;
export const slotCount = (layout: Layout) =>
  layout.bays * layout.levels * layout.slots;
export const sameAddress = (a: StorageAddress, b: StorageAddress) =>
  a.bay === b.bay && a.level === b.level && a.slot === b.slot;
export function layoutFor(a: Asset): Layout {
  if (a.storage?.layout) return a.storage.layout;
  // Represent older hand-entered totals exactly, until the first layout edit.
  const bays = a.capacity % 2 === 0 ? 2 : 1;
  const levels = a.capacity % (2 * bays) === 0 ? 2 : 1;
  return { bays, levels, slots: a.capacity / (bays * levels) };
}
export function heightOf(site: Site, a: Asset) {
  const parent = parentOf(site, a);
  return (
    a.storage?.heightM ??
    (a.kind === "rack" ? Math.min(3, parent?.storage?.heightM ?? 6) : 6)
  );
}

function inherited(
  a: StorageCondition,
  b: StorageCondition | undefined,
): Required<StorageCondition> {
  return {
    temperatureC: b?.temperatureC ?? a.temperatureC ?? 20,
    allowed: b?.allowed ?? a.allowed ?? [],
  };
}
function at(rack: Asset, address: StorageAddress) {
  return rack.storage?.overrides?.find((x) => sameAddress(address, x));
}
export const roomTemperature = (room?: Asset) =>
  room?.storage?.temperatureC ??
  (room?.kind === "freezer" ? -18 : room?.kind === "cold" ? 4 : 20);
export function storageConditions(
  site: Site,
  a: Asset,
  atAddress?: StorageAddress,
) {
  const room = a.kind === "rack" ? parentOf(site, a) : a;
  const defaults = {
    temperatureC: roomTemperature(room),
    allowed: [],
  };
  let current = inherited(defaults, room?.storage);
  if (a.kind === "rack") current = inherited(current, a.storage);
  if (atAddress) {
    const { bay, level, slot } = atAddress;
    current = inherited(current, at(a, { bay }));
    if (level) current = inherited(current, at(a, { bay, level }));
    if (slot) current = inherited(current, at(a, { bay, level, slot }));
  }
  return current;
}
export function conditionPatch(
  asset: Asset,
  address: StorageAddress | undefined,
  patch: StorageCondition,
) {
  const storage = asset.storage ?? {};
  if (!address) return { ...storage, ...patch };
  const item = { ...address, ...at(asset, address), ...patch };
  const overrides = (storage.overrides ?? []).filter(
    (x) => !sameAddress(address, x),
  );
  if (item.temperatureC !== undefined || item.allowed !== undefined)
    overrides.push(item);
  return { ...storage, overrides: overrides.length ? overrides : undefined };
}
export function inLayout(l: Layout, { bay, level, slot }: StorageAddress) {
  const fits = (n: number, max: number) =>
    Number.isInteger(n) && n >= 1 && n <= max;
  return (
    fits(bay, l.bays) &&
    (level === undefined || fits(level, l.levels)) &&
    (slot === undefined || (level !== undefined && fits(slot, l.slots)))
  );
}

// All addresses are one-based, starting at the bottom left of the front elevation.
export function storageBox(site: Site, a: Asset, address?: StorageAddress) {
  const l = layoutFor(a);
  const bayWidth = a.width / l.bays,
    pitch = heightOf(site, a) / l.levels;
  const width = address?.slot
    ? bayWidth / l.slots
    : address
      ? bayWidth
      : a.width;
  return {
    x:
      a.x +
      ((address?.bay ?? 1) - 1) * bayWidth +
      ((address?.slot ?? 1) - 1) * width,
    y: a.y,
    z: ((address?.level ?? 1) - 1) * pitch,
    width,
    depth: a.height,
    height: address?.level ? pitch : heightOf(site, a),
    capacity: address?.slot
      ? 1
      : address?.level
        ? l.slots
        : address
          ? l.slots * l.levels
          : a.capacity,
  };
}

function validConditions(value: StorageCondition) {
  return (
    (value.temperatureC === undefined ||
      (Number.isFinite(value.temperatureC) &&
        value.temperatureC >= -273.15 &&
        value.temperatureC <= 1000)) &&
    (value.allowed === undefined ||
      (Array.isArray(value.allowed) &&
        new Set(value.allowed).size === value.allowed.length &&
        value.allowed.every((v) => hazardOptions.some((o) => o === v))))
  );
}

export function validStorage(a: Asset, site: Site) {
  const s = a.storage;
  if (s === undefined) return !isRoom(a) || !racksIn(site, a).length;
  if (
    !s ||
    typeof s !== "object" ||
    Array.isArray(s) ||
    (!isRoom(a) && a.kind !== "rack") ||
    !validConditions(s)
  )
    return false;
  const parent = parentOf(site, a);
  if (
    s.parentId !== undefined &&
    (!parent ||
      (a.kind === "rack" ? !isRoom(parent) : parent.kind !== "hall") ||
      a.x < parent.x - 1e-8 ||
      a.y < parent.y - 1e-8 ||
      a.x + a.width > parent.x + parent.width + 1e-8 ||
      a.y + a.height > parent.y + parent.height + 1e-8)
  )
    return false;
  if (
    s.heightM !== undefined &&
    (!Number.isFinite(s.heightM) || s.heightM < 0.1 || s.heightM > 1000)
  )
    return false;
  if (isRoom(a)) {
    if (
      s.mode !== undefined ||
      s.layout !== undefined ||
      s.overrides !== undefined
    )
      return false;
    const racks = racksIn(site, a);
    if (
      s.floorSlots !== undefined &&
      (!Number.isSafeInteger(s.floorSlots) ||
        s.floorSlots < 1 ||
        s.floorSlots > 1_000_000 ||
        !racks.length)
    )
      return false;
    return (
      !racks.length ||
      a.capacity === racks.reduce((sum, r) => sum + r.capacity, 0)
    );
  }
  if (
    s.floorSlots !== undefined ||
    (s.mode !== undefined && s.mode !== "kanban" && s.mode !== "random")
  )
    return false;
  if (parent && heightOf(site, a) > heightOf(site, parent) + 1e-8) return false;
  const layout = s.layout;
  if (
    layout !== undefined &&
    (!layout ||
      ![layout.bays, layout.levels, layout.slots].every(
        (n) => Number.isSafeInteger(n) && n >= 1 && n <= 1_000_000,
      ) ||
      slotCount(layout) !== a.capacity)
  )
    return false;
  if (s.overrides === undefined) return true;
  if (
    !layout ||
    !Array.isArray(s.overrides) ||
    s.overrides.length > a.capacity * 3
  )
    return false;
  const keys = new Set<string>();
  for (const entry of s.overrides) {
    if (!entry || !inLayout(layout, entry) || !validConditions(entry))
      return false;
    const key = [entry.bay, entry.level, entry.slot].join("/");
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}

// The existing engines consume asset.capacity. Always write its derived value
// in the same revision as the rack change, including moves and removals.
export function syncStorage(site: Site): Site {
  const sums = new Map<string, number>();
  for (const a of site.assets)
    if (a.kind === "rack" && a.storage?.parentId) {
      const id = a.storage.parentId;
      sums.set(id, (sums.get(id) ?? 0) + a.capacity);
    }
  let changed = false;
  const assets = site.assets.map((a) => {
    if (!isRoom(a)) return a;
    const total = sums.get(a.id);
    const previous = a.storage?.floorSlots;
    if (total === undefined && previous === undefined) return a;
    if (total === a.capacity && previous !== undefined) return a;
    changed = true;
    return {
      ...a,
      capacity: total ?? previous!,
      storage: {
        ...a.storage,
        floorSlots: total === undefined ? undefined : (previous ?? a.capacity),
      },
    };
  });
  return changed ? { ...site, assets } : site;
}

export function equipmentMaterials(site: Site, id: string) {
  const ids = new Set<string>();
  const add = (value?: string) => {
    if (value) ids.add(value);
  };
  const machine = site.assets.find((m) => m.id === id);
  for (const recipe of machine?.recipes ?? []) {
    add(recipe.bottomPaperId);
    for (const input of recipe.inputs) add(input.materialId);
  }
  for (const m of site.assets) {
    if (
      (m.kind === "inbound" || m.kind === "outbound") &&
      m.place?.machineId === id
    ) {
      add(m.place.materialId);
      m.place.materialIds?.forEach(add);
    }
  }
  for (const product of site.products) {
    for (const step of product.steps)
      if (step.machines.includes(id) || step.rework.includes(id)) {
        add(step.outputMaterialId);
        const configured = machine?.recipes?.some(
          (r) =>
            (r.productId === product.id && r.stepId === step.id) ||
            r.alsoFor?.some(
              (u) => u.productId === product.id && u.stepId === step.id,
            ),
        );
        if (!configured) step.inputs.forEach((i) => add(i.materialId));
      }
    for (const flow of product.flows ?? [])
      if (
        flow.kind === "material" &&
        [flow.from, flow.to].some((e) => "assetId" in e && e.assetId === id)
      )
        add(flow.materialId);
  }
  return ids;
}

export function reservedFor(a: Asset, material: string) {
  return (
    !a.place?.materialId ||
    (a.place.materialIds ?? [a.place.materialId]).includes(material)
  );
}

export function compatibleRack(site: Site, a: Asset, id: string) {
  const room = parentOf(site, a);
  return (
    reservedFor(a, id) &&
    (!room || reservedFor(room, id)) &&
    (!a.place?.machineId || equipmentMaterials(site, a.place.machineId).has(id))
  );
}

// Count eligible addresses using only the sparse exceptions, never expand a
// large rack into one persisted or in-memory object per pallet.
export function eligibleSlots(site: Site, a: Asset, material: Material) {
  if (!compatibleRack(site, a, material.id)) return 0;
  const hazards = material.hazards.filter((h) =>
    hazardOptions.some((o) => o === h),
  );
  if (!hazards.length) return a.capacity;
  const allowed = (c: StorageCondition) =>
    hazards.every((h) => c.allowed?.includes(h));
  const l = layoutFor(a);
  const base = allowed(storageConditions(site, a));
  let total = base ? a.capacity : 0;
  // A changed scope adds or subtracts only its delta to its nearest
  // explicit parent. Index each parent once, independently of edit order.
  const overrides = a.storage?.overrides ?? [];
  const bays = new Map<number, boolean>();
  const levels = new Map<string, boolean>();
  for (const entry of overrides) {
    if (!entry.allowed || entry.slot) continue;
    if (entry.level) levels.set(entry.bay + "/" + entry.level, allowed(entry));
    else bays.set(entry.bay, allowed(entry));
  }
  for (const entry of overrides) {
    if (!entry.allowed) continue;
    const { bay, level, slot } = entry;
    const parent =
      (slot ? levels.get(bay + "/" + level) : undefined) ??
      (level ? bays.get(bay) : undefined) ??
      base;
    const count = slot ? 1 : level ? l.slots : l.levels * l.slots;
    total += count * (Number(allowed(entry)) - Number(parent));
  }
  return total;
}

// A room with racks has no second stock pool. Replenishment bins are
// destinations and are excluded from the room's supply capacity.
export function availableSlots(
  site: Site,
  a: Asset,
  material: Material,
): number {
  if (!isRoom(a) && a.kind !== "rack") return a.capacity;
  if (!reservedFor(a, material.id)) return 0;
  if (isRoom(a)) {
    const racks = racksIn(site, a);
    if (racks.length)
      return racks.reduce(
        (sum, r) =>
          sum + (kanbanRack(r) ? 0 : eligibleSlots(site, r, material)),
        0,
      );
  }
  // Existing projects had no field for allowed properties.
  return a.storage
    ? eligibleSlots(site, a, material)
    : compatibleRack(site, a, material.id)
      ? a.capacity
      : 0;
}
