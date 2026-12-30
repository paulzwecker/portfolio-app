import type { Asset, Material, Site } from "./model";
import { handoffAccepts, isPlace, isStore } from "./places";
import {
  hazardOptions,
  isRoom,
  storageProfile,
  visitMaterialSlots,
} from "./storage-layout";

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
      profile: storageProfile(site, asset),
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

  for (const { asset, profile } of index.locations) {
    if (isPlace(asset.kind) && !handoffAccepts(index.site, asset, m.id))
      continue;
    const unverifiedProperties =
      m.hazards.length > 0 && profile.allowed === undefined;
    const unverifiedTemperature =
      checkTemperature && profile.temperatureC === undefined;
    const row = { asset, slots: 0, handoffSlots: 0 };
    visitMaterialSlots(
      index.site,
      asset,
      m,
      (use, count) => {
        if (unverifiedProperties)
          missing.add(
            asset.kind === "rack" || isRoom(asset)
              ? "Storage permissions"
              : "Floor permissions",
          );
        if (unverifiedTemperature) missing.add("Floor temperature");
        if (unverifiedProperties || unverifiedTemperature) return;
        if (use.role === "random") row.slots += count;
        else row.handoffSlots += count;
      },
      profile,
      index.byMachine,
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
