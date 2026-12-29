import type {
  Asset,
  Material,
  Site,
  UseScope,
  StorageUse,
  StorageCondition,
} from "./model";

import {
  handoffs,
  layoutFor,
  sameScope,
  sourceAsset,
  sourceScope,
  usageAt,
  usesWithCapacity,
  visitRegions,
  type Layout,
} from "./storage-uses";
export { layoutFor, type Layout } from "./storage-uses";

export const hazardOptions = [
  "Toxic",
  "Highly flammable",
  "Water hazardous",
  "Corrosive",
  "Environmental hazard",
] as const;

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
export const sameAddress = sameScope;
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
function at(rack: Asset, address: UseScope) {
  return rack.storage?.overrides?.find((x) => sameAddress(address, x));
}
export const roomTemperature = (room?: Asset) =>
  room?.storage?.temperatureC ??
  (room?.kind === "freezer" ? -18 : room?.kind === "cold" ? 4 : 20);
export function storageConditions(site: Site, a: Asset, atAddress?: UseScope) {
  const room = a.kind === "rack" ? parentOf(site, a) : a;
  const defaults = {
    temperatureC: roomTemperature(room),
    allowed: [],
  };
  let current = inherited(defaults, room?.storage);
  if (a.kind === "rack") current = inherited(current, a.storage);
  if (atAddress) {
    const { bay, level, slot } = atAddress;
    if (bay) current = inherited(current, at(a, { bay }));
    if (level) current = inherited(current, at(a, { level }));
    if (level && bay) current = inherited(current, at(a, { bay, level }));
    if (slot) current = inherited(current, at(a, { bay, level, slot }));
  }
  return current;
}
export function conditionPatch(
  asset: Asset,
  address: UseScope | undefined,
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
export function inLayout(l: Layout, { bay, level, slot }: UseScope) {
  const fits = (n: number, max: number) =>
    Number.isInteger(n) && n >= 1 && n <= max;
  return (
    (bay !== undefined || level !== undefined) &&
    (bay === undefined || fits(bay, l.bays)) &&
    (level === undefined || fits(level, l.levels)) &&
    (slot === undefined ||
      (level !== undefined && bay !== undefined && fits(slot, l.slots)))
  );
}

// All addresses are one-based, starting at the bottom left of the front elevation.
export function storageBox(site: Site, a: Asset, address?: UseScope) {
  const l = layoutFor(a);
  const bayWidth = a.width / l.bays,
    pitch = heightOf(site, a) / l.levels;
  const width = address?.slot
    ? bayWidth / l.slots
    : address?.bay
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
        ? l.slots * (address.bay ? 1 : l.bays)
        : address?.bay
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
    (!isRoom(a) && a.kind !== "rack" && a.kind !== "buffer") ||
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
      s.uses !== undefined ||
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
  const roles = ["random", "kanban", "inbound", "outbound"];
  if (
    s.floorSlots !== undefined ||
    (s.mode !== undefined && !roles.includes(s.mode))
  )
    return false;
  if (a.kind === "buffer")
    return (
      s.mode !== "kanban" &&
      s.layout === undefined &&
      s.overrides === undefined &&
      s.uses === undefined
    );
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
  if (s.uses !== undefined) {
    if (!layout || !Array.isArray(s.uses) || s.uses.length > a.capacity * 4)
      return false;
    const keys = new Set<string>();
    for (const use of s.uses) {
      if (
        !use ||
        !inLayout(layout, use) ||
        !roles.includes(use.role) ||
        !use.place
      )
        return false;
      const key = [use.bay, use.level, use.slot].join("/");
      if (keys.has(key)) return false;
      keys.add(key);
    }
  }
  if (s.overrides === undefined) return true;
  if (
    !layout ||
    !Array.isArray(s.overrides) ||
    s.overrides.length > a.capacity * 4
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

export function equipmentMaterials(
  site: Site,
  id: string,
  direction: "all" | "inputs" = "all",
) {
  const ids = new Set<string>();
  const add = (value?: string) => {
    if (value) ids.add(value);
  };
  const machine = site.assets.find((m) => m.id === id);
  for (const recipe of machine?.recipes ?? []) {
    add(recipe.bottomPaperId);
    for (const input of recipe.inputs) add(input.materialId);
  }
  for (const m of handoffs(site)) {
    if (
      (m.kind === "inbound" ||
        (direction === "all" && m.kind === "outbound")) &&
      m.place?.machineId === id
    ) {
      add(m.place.materialId);
      m.place.materialIds?.forEach(add);
    }
  }
  for (const product of site.products) {
    for (const step of product.steps)
      if (step.machines.includes(id) || step.rework.includes(id)) {
        if (direction === "all") add(step.outputMaterialId);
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
        (("assetId" in flow.to && flow.to.assetId === id) ||
          (direction === "all" &&
            "assetId" in flow.from &&
            flow.from.assetId === id))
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

// Delivery and pickup assignments describe the equipment's material links.
// A Kanban can be configured before those links, then follows the known list.
export function permitsMaterial(
  site: Site,
  a: Asset,
  { role, place }: StorageUse,
  id: string,
  byMachine?: Map<string, Set<string>>,
) {
  const room = parentOf(site, a);
  if (room && !reservedFor(room, id)) return false;
  if (
    place.materialId &&
    !(place.materialIds ?? [place.materialId]).includes(id)
  )
    return false;
  if (!place.machineId || role === "inbound" || role === "outbound")
    return true;
  const known =
    byMachine?.get(place.machineId) ??
    equipmentMaterials(site, place.machineId);
  byMachine?.set(place.machineId, known);
  return known.has(id) || (role === "kanban" && !known.size);
}

export function scopeAllowed(
  site: Site,
  a: Asset,
  scope: UseScope,
  material: Material,
) {
  return permitsMaterial(site, a, usageAt(a, scope), material.id);
}

// A load must fit one address, upright. Rotation is possible on the floor.
// Unconfigured floor points and older projects have no permission fields.
// Keep missing values distinct from an explicitly empty list of permissions.
export function storageProfile(site: Site, asset: Asset) {
  const root = storageConditions(site, asset);
  const floor = asset.kind !== "rack" && !isRoom(asset);
  return {
    box: storageBox(
      site,
      asset,
      asset.kind === "rack" ? { bay: 1, level: 1, slot: 1 } : undefined,
    ),
    allowed: floor || !asset.storage ? asset.storage?.allowed : root.allowed,
    temperatureC: floor ? asset.storage?.temperatureC : root.temperatureC,
  };
}

export function carrierFits(
  box: ReturnType<typeof storageBox>,
  { carrier }: Material,
) {
  if (!carrier) return true;
  const within = (mm: number, m: number) => mm <= m * 1000 + 1e-6;
  const { widthMm: w, depthMm: d, heightMm: h } = carrier;
  return (
    within(h, box.height) &&
    ((within(w, box.width) && within(d, box.depth)) ||
      (within(d, box.width) && within(w, box.depth)))
  );
}

export function conditionsFit(
  { allowed, temperatureC }: StorageCondition,
  { hazards, minTemperatureC: min, maxTemperatureC: max }: Material,
) {
  return (
    (temperatureC === undefined ||
      ((min === undefined || temperatureC >= min) &&
        (max === undefined || temperatureC <= max))) &&
    hazards.every((h) =>
      allowed ? allowed.includes(h) : hazardOptions.some((o) => o === h),
    )
  );
}

// Catalogue, inventory, handoffs and routes use the same sparse partition.
// A missing floor setting can be flagged separately from an actual mismatch.
export function visitMaterialSlots(
  site: Site,
  asset: Asset,
  material: Material,
  visit: (use: StorageUse, count: number) => void,
  profile = storageProfile(site, asset),
  byMachine?: Map<string, Set<string>>,
) {
  if (!carrierFits(profile.box, material)) return;
  const eligible = new Map<StorageUse, boolean>();
  visitRegions(
    asset,
    (
      use,
      count,
      allowed = profile.allowed,
      temperatureC = profile.temperatureC,
    ) => {
      if (
        (use.role === "kanban" && !use.place.materialId) ||
        !conditionsFit({ allowed, temperatureC }, material)
      )
        return;
      if (!eligible.has(use))
        eligible.set(
          use,
          permitsMaterial(site, asset, use, material.id, byMachine),
        );
      if (eligible.get(use)) visit(use, count);
    },
    material.minTemperatureC !== undefined ||
      material.maxTemperatureC !== undefined ||
      material.hazards.length > 0,
  );
}

// A separately configured child is never counted against the parent.
function countSlots(
  site: Site,
  rack: Asset,
  material: Material,
  match: (use: StorageUse) => boolean,
) {
  let total = 0;
  visitMaterialSlots(site, rack, material, (use, count) => {
    if (match(use)) total += count;
  });
  return total;
}

export function eligibleUseSlots(
  site: Site,
  a: Asset,
  scope: UseScope,
  material: Material,
) {
  return countSlots(site, a, material, (u) => sameScope(scope, u));
}

export function eligibleSlots(site: Site, a: Asset, material: Material) {
  return eligibleUseSlots(site, sourceAsset(site, a), sourceScope(a), material);
}

// A room with racks has no second stock pool. Dedicated handoffs are
// destinations and are excluded from the room's supply capacity.
export function supplySlots(site: Site, a: Asset, material: Material): number {
  if (isRoom(a)) {
    if (!reservedFor(a, material.id)) return 0;
    const racks = racksIn(site, a);
    if (racks.length)
      return racks.reduce((sum, r) => sum + supplySlots(site, r, material), 0);
  }
  return countSlots(site, a, material, (u) => u.role === "random");
}

export function availableSlots(site: Site, a: Asset, material: Material) {
  if (isRoom(a)) return supplySlots(site, a, material);
  return eligibleSlots(site, a, material);
}

// Keep the physical total on the map. A production route can use only its
// material's ordinary slots, not a bin reserved for a different purpose.
export function roomForMaterial(site: Site, room: Asset, material: Material) {
  if (!isRoom(room)) return room;
  // Original routes explicitly move frozen resin to thawing or finished
  // rolls to dispatch. An ordinary room without settings is still 20 °C.
  const transition =
    room.kind === "room" &&
    !room.storage &&
    site.products.some((p) =>
      p.flows?.some((f) => {
        if (
          f.kind !== "material" ||
          f.materialId !== material.id ||
          !("assetId" in f.to) ||
          f.to.assetId !== room.id ||
          !("assetId" in f.from)
        )
          return false;
        const from = f.from.assetId;
        const kind = site.assets.find((a) => a.id === from)?.kind;
        return (
          kind === "freezer" || kind === "slitter" || p.shippingId === room.id
        );
      }),
    );
  const capacity = supplySlots(
    site,
    room,
    transition
      ? { ...material, minTemperatureC: undefined, maxTemperatureC: undefined }
      : material,
  );
  return capacity === room.capacity ? room : { ...room, capacity };
}

// Per-material projections share one physical balance. An experiment can
// resize an unconfigured floor but cannot turn rack handoffs into storage.
export function roomCapacity(site: Site, room: Asset, override?: number) {
  if (!isRoom(room) || room.storage?.floorSlots === undefined)
    return override ?? room.capacity;
  let capacity = 0;
  for (const rack of racksIn(site, room))
    for (const location of usesWithCapacity(rack))
      if (location.use.role === "random") capacity += location.capacity;
  return Math.min(override ?? capacity, capacity);
}
