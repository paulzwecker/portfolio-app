import type {
  Asset,
  Site,
  StorageCondition,
  StorageSettings,
  StorageUse,
  UseScope,
} from "./model";

export type Layout = NonNullable<StorageSettings["layout"]>;
export function layoutFor(a: Asset): Layout {
  if (a.storage?.layout) return a.storage.layout;
  // Represent older hand-entered totals exactly, until the first layout edit.
  const bays = a.capacity % 2 === 0 ? 2 : 1;
  const levels = a.capacity % (2 * bays) === 0 ? 2 : 1;
  return { bays, levels, slots: a.capacity / (bays * levels) };
}

export const sameScope = (a: UseScope, b: UseScope) =>
  a.bay === b.bay && a.level === b.level && a.slot === b.slot;

function baseUse(a: Asset): StorageUse {
  const role =
    a.kind === "inbound" || a.kind === "outbound" || a.kind === "kanban"
      ? a.kind
      : (a.storage?.mode ?? "random");
  return {
    role,
    place: a.place ?? { material: "", occupied: 0, incoming: 0 },
  };
}

// A whole level crosses bay boundaries. The intersection of a bay and
// level can in turn be configured independently, as can an individual slot.
export function usageAt(
  a: Asset,
  { bay, level, slot }: UseScope = {},
): StorageUse {
  const find = (scope: UseScope) =>
    a.storage?.uses?.find((u) => sameScope(scope, u));
  return (
    (slot && find({ bay, level, slot })) ||
    (level && bay && find({ bay, level })) ||
    (level && find({ level })) ||
    (bay && find({ bay })) ||
    baseUse(a)
  );
}

type Region = StorageCondition & { use?: StorageUse };
type Row = Region & { slots: Map<number, Region> };
type Bay = Region & { levels: Map<number, Row> };

// Partition by explicit exceptions only. Untouched bays, levels and slots
// each contribute a multiplier, so even a million-slot rack stays sparse.
// Usage, permissions and temperature are independent, with identical precedence.
export function visitRegions(
  a: Asset,
  visit: (
    use: StorageUse,
    count: number,
    allowed?: string[],
    temperatureC?: number,
  ) => void,
  conditions = false,
) {
  const root = baseUse(a);
  const uses = a.storage?.uses;
  const overrides = conditions ? a.storage?.overrides : undefined;
  if (!uses?.length && !overrides?.length) {
    visit(root, a.capacity);
    return;
  }
  const layout = layoutFor(a);
  const bays = new Map<number, Bay>();
  const levels = new Map<number, Region>();
  function region({ bay, level, slot }: UseScope): Region {
    if (!bay && level) {
      if (!levels.has(level)) levels.set(level, {});
      return levels.get(level)!;
    }
    if (!bay) return {};
    if (!bays.has(bay)) bays.set(bay, { levels: new Map() });
    const section = bays.get(bay)!;
    if (!level) return section;
    if (!section.levels.has(level))
      section.levels.set(level, { slots: new Map() });
    const row = section.levels.get(level)!;
    if (!slot) return row;
    if (!row.slots.has(slot)) row.slots.set(slot, {});
    return row.slots.get(slot)!;
  }
  if (Array.isArray(uses)) for (const u of uses) if (u) region(u).use = u;
  if (Array.isArray(overrides))
    for (const c of overrides) {
      if (!c) continue;
      const target = region(c);
      target.allowed = c.allowed;
      target.temperatureC = c.temperatureC;
    }

  function visitBay(n: number, bay?: Bay) {
    if (!n) return;
    const base = bay?.use ?? root;
    const rows = new Set([...levels.keys(), ...(bay?.levels.keys() ?? [])]);
    const ordinary = layout.levels - rows.size;
    if (ordinary)
      visit(base, n * ordinary * layout.slots, bay?.allowed, bay?.temperatureC);
    for (const level of rows) {
      const row = bay?.levels.get(level);
      const across = levels.get(level);
      const use = row?.use ?? across?.use ?? base;
      const allowed = row?.allowed ?? across?.allowed ?? bay?.allowed;
      const temperatureC =
        row?.temperatureC ?? across?.temperatureC ?? bay?.temperatureC;
      const rest = layout.slots - (row?.slots.size ?? 0);
      if (rest) visit(use, n * rest, allowed, temperatureC);
      if (row)
        for (const slot of row.slots.values())
          visit(
            slot.use ?? use,
            1,
            slot.allowed ?? allowed,
            slot.temperatureC ?? temperatureC,
          );
    }
  }
  for (const bay of bays.values()) visitBay(1, bay);
  visitBay(layout.bays - bays.size);
}

export function usesWithCapacity(a: Asset) {
  const counts = new Map<StorageUse, number>();
  visitRegions(a, (use, count) =>
    counts.set(use, (counts.get(use) ?? 0) + count),
  );
  return Array.from(counts, ([use, capacity]) => ({ use, capacity }));
}

// Include an as-yet unassigned selection so the editor can preview its
// usable capacity before the first change. Existing child uses retain theirs.
export function capacityAt(a: Asset, scope: UseScope = {}) {
  const current = usageAt(a, scope);
  const rack = sameScope(scope, current)
    ? a
    : {
        ...a,
        storage: {
          ...a.storage,
          uses: [
            ...(a.storage?.uses ?? []),
            {
              ...current,
              bay: scope.bay,
              level: scope.level,
              slot: scope.slot,
            },
          ],
        },
      };
  let total = 0;
  visitRegions(rack, (use, count) => {
    if (sameScope(use, scope)) total += count;
  });
  return total;
}

// Locations have separate runtime balances. Persistent flows and map objects
// continue to refer to the physical rack or floor buffer.
const suffix = /::rack:(\d+):(\d+):(\d+)$/;
export const sourceId = (id: string) => id.replace(suffix, "");
export function sourceScope(asset: Asset): UseScope {
  const match = suffix.exec(asset.id);
  if (!match) return {};
  const [, bay, level, slot] = match.map(Number);
  return {
    ...(bay && { bay }),
    ...(level && { level }),
    ...(slot && { slot }),
  };
}
export function sourceAsset(site: Site, handoff: Asset) {
  const id = sourceId(handoff.id);
  return site.assets.find((a) => a.id === id) ?? handoff;
}

export function asLocation(a: Asset, u: StorageUse, capacity: number): Asset {
  const { bay, level, slot } = u;
  const address = [bay && "B" + bay, level && "L" + level, slot && "S" + slot]
    .filter(Boolean)
    .join(" ");
  return {
    ...a,
    id: address
      ? a.id + "::rack:" + [bay ?? 0, level ?? 0, slot ?? 0].join(":")
      : a.id,
    name: address ? a.name + " · " + address : a.name,
    kind: u.role === "random" ? a.kind : u.role,
    place: u.place,
    capacity,
  };
}

export function handoffs(site: Site): Asset[] {
  const locations: Asset[] = [];
  for (const a of site.assets) {
    if (a?.kind === "rack" || a?.kind === "buffer") {
      for (const { use, capacity } of usesWithCapacity(a))
        if (use.role !== "random" && capacity > 0)
          locations.push(asLocation(a, use, capacity));
    } else if (
      a?.kind === "inbound" ||
      a?.kind === "outbound" ||
      a?.kind === "kanban"
    )
      locations.push(a);
  }
  return locations;
}
