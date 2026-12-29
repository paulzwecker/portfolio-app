import type {
  Asset,
  Material,
  MaterialCarrier,
  Site,
  StorageUse,
} from "./model";
import { handoffAccepts, isPlace, isStore } from "./places";
import {
  hazardOptions,
  isRoom,
  permitsMaterial,
  storageBox,
  storageConditions,
} from "./storage-layout";
import { visitRegions } from "./storage-uses";

type Counts = { slots: number; handoffSlots: number };
type Matches = Counts & {
  locations: (Counts & { asset: Asset })[];
  missing: string[];
};
export type MaterialFit = Matches & { peers: Material[] };
export type MaterialFitRow = Matches & { peerCount: number };

function restrictions(m: Material) {
  const { minTemperatureC: min, maxTemperatureC: max } = m;
  // Keep old storage instructions comparable without inferring numeric limits.
  const note =
    min === undefined && max === undefined
      ? m.storage.trim().toLowerCase()
      : "";
  return JSON.stringify([[...m.hazards].sort(), min, max, note]);
}

function fits(box: ReturnType<typeof storageBox>, carrier: MaterialCarrier) {
  const within = (mm: number, m: number) => mm <= m * 1000 + 1e-6;
  const { widthMm: w, depthMm: d, heightMm: h } = carrier;
  return (
    within(h, box.height) &&
    ((within(w, box.width) && within(d, box.depth)) ||
      (within(d, box.width) && within(w, box.depth)))
  );
}

function storageIndex(site: Site) {
  const shelved = new Set(
    site.assets
      .filter((a) => a.kind === "rack")
      .map((a) => a.storage?.parentId),
  );
  const locations = site.assets
    .filter(
      (a) =>
        (isStore(a.kind) || isPlace(a.kind)) &&
        !(isRoom(a) && shelved.has(a.id)),
    )
    .map((asset) => ({
      asset,
      root: storageConditions(site, asset),
      box: storageBox(
        site,
        asset,
        asset.kind === "rack" ? { bay: 1, level: 1, slot: 1 } : undefined,
      ),
    }));
  return { site, locations, byMachine: new Map<string, Set<string>>() };
}

// Static, per-material candidates. The same physical slot can appear for
// multiple materials. Occupancy, incoming deliveries and plans play no role.
function matches(index: ReturnType<typeof storageIndex>, m: Material): Matches {
  const { carrier, minTemperatureC: min, maxTemperatureC: max } = m;
  const checkTemperature = min !== undefined || max !== undefined;
  const missing = new Set<string>();
  const locations: Matches["locations"] = [];
  let slots = 0;
  let handoffSlots = 0;
  if (!carrier) missing.add("Carrier dimensions");
  if (!checkTemperature && m.storage.trim()) missing.add("Temperature range");
  if (m.hazards.some((h) => !hazardOptions.some((v) => v === h)))
    missing.add("Unmapped properties");

  for (const { asset, root, box } of index.locations) {
    if (
      (carrier && !fits(box, carrier)) ||
      (isPlace(asset.kind) && !handoffAccepts(index.site, asset, m.id))
    )
      continue;
    // Buffers and older handoff blocks have no default room conditions.
    const floor = asset.kind === "buffer" || isPlace(asset.kind);
    const unverifiedProperties =
      floor && m.hazards.length > 0 && asset.storage?.allowed === undefined;
    const unverifiedTemperature =
      floor && checkTemperature && asset.storage?.temperatureC === undefined;

    const row = { asset, slots: 0, handoffSlots: 0 };
    const eligible = new Map<StorageUse, boolean>();
    visitRegions(
      asset,
      (use, count, allowed = root.allowed, temperature = root.temperatureC) => {
        if (
          (!unverifiedTemperature && min !== undefined && temperature < min) ||
          (!unverifiedTemperature && max !== undefined && temperature > max) ||
          (!unverifiedProperties &&
            m.hazards.some((h) => !allowed.includes(h))) ||
          (use.role === "kanban" && !use.place.materialId)
        )
          return;
        if (!eligible.has(use))
          eligible.set(
            use,
            permitsMaterial(index.site, asset, use, m.id, index.byMachine),
          );
        if (!eligible.get(use)) return;
        if (unverifiedProperties) missing.add("Floor permissions");
        if (unverifiedTemperature) missing.add("Floor temperature");
        if (unverifiedProperties || unverifiedTemperature) return;
        if (use.role === "random") row.slots += count;
        else row.handoffSlots += count;
      },
      checkTemperature || m.hazards.length > 0,
    );
    if (!row.slots && !row.handoffSlots) continue;
    if (carrier && asset.kind !== "rack" && asset.capacity > 1)
      missing.add("Floor slot dimensions");
    slots += row.slots;
    handoffSlots += row.handoffSlots;
    locations.push(row);
  }
  return { slots, handoffSlots, locations, missing: [...missing] };
}

export function materialFit(site: Site, m: Material): MaterialFit {
  const key = restrictions(m);
  const peers = (site.materials ?? []).filter(
    (p) => p.id !== m.id && restrictions(p) === key,
  );
  return { ...matches(storageIndex(site), m), peers };
}

// One pass over the catalogue, without storing a list of peers per table row.
export function materialFitIndex(site: Site) {
  const index = storageIndex(site);
  const keys = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const m of site.materials ?? []) {
    const key = restrictions(m);
    keys.set(m.id, key);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return (m: Material): MaterialFitRow => {
    const key = restrictions(m);
    const peerCount = (counts.get(key) ?? 0) - Number(keys.get(m.id) === key);
    return { ...matches(index, m), peerCount };
  };
}
