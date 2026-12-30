import type {
  Asset,
  Site,
  UseScope,
  StorageRole,
  Place,
  StorageCondition,
} from "./model";
import { isMachine } from "./model";
import {
  conditionPatch,
  inLayout,
  layoutFor,
  storageConditions,
  validStorage,
} from "./storage-layout";
import { capacityAt, sameScope, usageAt } from "./storage-uses";
import { validPlace } from "./places";
import { kanbanSetup } from "./kanban-setup";

// Either a single structural scope (including the root), or distinct exact slots.
// A selection is transient. Persist only standard usage and condition overrides.
export type RackSelection = UseScope[];
export type RackControls = {
  selection: RackSelection;
  select: (next: RackSelection) => void;
};
export type RackEdit = {
  role?: StorageRole;
  machineId?: string | null;
  materialIds?: string[];
  temperatureC?: number | null;
  allowed?: string[] | null;
  property?: { name: string; allowed: boolean };
  inheritUsage?: boolean;
  kanban?: {
    reorderAt?: number;
    replenishment?: boolean;
    unitsPerSlot?: number;
    leadMinutes?: number;
  };
};

export function describeScope(x: UseScope) {
  return (
    [
      x.bay && "Bay " + x.bay,
      x.level && "Level " + x.level,
      x.slot && "Slot " + x.slot,
    ]
      .filter(Boolean)
      .join(" · ") || "Entire rack"
  );
}
export function selectionLabel(selection: RackSelection) {
  return selection.length === 1
    ? describeScope(selection[0])
    : selection.length
      ? selection.length + " selected slots"
      : "No slots selected";
}
export function selectionSlots(a: Asset, selection: RackSelection) {
  if (selection.length !== 1) return selection.length;
  const x = selection[0],
    l = layoutFor(a);
  return (
    (x.bay ? 1 : l.bays) * (x.level ? 1 : l.levels) * (x.slot ? 1 : l.slots)
  );
}
export function selectedSlot(selection: RackSelection, slot: UseScope) {
  return selection.some(
    (x) =>
      (!x.bay || slot.bay === x.bay) &&
      (!x.level || slot.level === x.level) &&
      (!x.slot || slot.slot === x.slot),
  );
}
export function toggleSlot(
  a: Asset,
  selection: RackSelection,
  address: UseScope,
): RackSelection {
  const x = selection[0];
  if (selection.length === 1 && !x.slot) {
    if (selectionSlots(a, selection) > 500)
      throw new Error(
        "Clear the large selection before picking individual slots.",
      );
    const l = layoutFor(a);
    const slots: UseScope[] = [];
    for (let b = 1; b <= (x.bay ? 1 : l.bays); b++)
      for (let r = 1; r <= (x.level ? 1 : l.levels); r++)
        for (let slot = 1; slot <= l.slots; slot++)
          slots.push({ bay: x.bay ?? b, level: x.level ?? r, slot });
    selection = slots;
  }
  return selectedSlot(selection, address)
    ? selection.filter((x) => !sameScope(x, address))
    : [...selection, address];
}
export function validSelection(a: Asset, selection: RackSelection) {
  const layout = layoutFor(a);
  const keys = new Set<string>();
  for (const x of selection) {
    if (!x || (selection.length > 1 && !x.slot)) return false;
    const k = [x.bay, x.level, x.slot].join("/");
    if (keys.has(k) || (!sameScope(x, {}) && !inLayout(layout, x)))
      return false;
    keys.add(k);
  }
  return true;
}
export function assignedMaterials(place: Place) {
  return place.materialIds ?? (place.materialId ? [place.materialId] : []);
}
function changeUsage(site: Site, a: Asset, scope: UseScope, patch: RackEdit) {
  const source = usageAt(a, scope),
    own = sameScope(source, scope);
  const p = source.place;
  const role = patch.role ?? source.role;
  const ids = patch.materialIds ?? assignedMaterials(p);
  const changeMaterial =
    JSON.stringify(ids) !== JSON.stringify(assignedMaterials(p));
  const machineId =
    patch.machineId === undefined
      ? p.machineId
      : (patch.machineId ?? undefined);
  if (
    own &&
    (p.occupied || p.incoming) &&
    (changeMaterial || patch.inheritUsage)
  )
    throw new Error(
      "Clear saved stock before changing materials or resetting usage.",
    );
  if (
    own &&
    p.replenishment &&
    (role !== source.role ||
      changeMaterial ||
      p.machineId !== machineId ||
      patch.inheritUsage)
  )
    throw new Error(
      "Turn off replenishment at " +
        describeScope(scope) +
        " before changing its assignment.",
    );
  if (role === "kanban" && ids.length > 1 && !patch.inheritUsage)
    throw new Error("Keep only one material per Kanban slot.");
  const place: Place = {
    ...p,
    machineId,
    occupied: own ? p.occupied : 0,
    incoming: own ? p.incoming : 0,
    replenishment: own ? p.replenishment : undefined,
    reorderAt: role === "kanban" ? (own ? (p.reorderAt ?? 0) : 0) : undefined,
    ...(patch.materialIds !== undefined && {
      material: site.materials?.find((m) => m.id === ids[0])?.name ?? "",
      materialId: ids[0],
      materialIds: ids.length > 1 ? ids : undefined,
    }),
  };
  if (sameScope(scope, {})) {
    if (patch.inheritUsage)
      throw new Error("Select a bay, level or slot to inherit rack usage.");
    return { ...a, place, storage: { ...a.storage, mode: role } };
  }
  const uses = (a.storage?.uses ?? []).filter((u) => !sameScope(u, scope));
  if (!patch.inheritUsage) uses.push({ ...scope, role, place });
  return {
    ...a,
    storage: { ...a.storage, uses: uses.length ? uses : undefined },
  };
}

// Validate the final state once. The UI and assistant both commit one site revision.
export function applyRackEdit(
  site: Site,
  a: Asset,
  selection: RackSelection,
  patch: RackEdit,
): Asset {
  if (a.kind !== "rack" || !selection.length || !validSelection(a, selection))
    throw new Error("Choose valid slots in one rack.");
  if (
    patch.machineId != null &&
    !site.assets.some((m) => m.id === patch.machineId && isMachine(m))
  )
    throw new Error("Choose existing equipment.");
  if (
    patch.materialIds &&
    (new Set(patch.materialIds).size !== patch.materialIds.length ||
      patch.materialIds.some((id) => !site.materials?.some((m) => m.id === id)))
  )
    throw new Error("Choose existing materials without duplicates.");
  let next: Asset = { ...a, storage: { ...a.storage, layout: layoutFor(a) } };
  for (const { bay, level, slot } of selection) {
    const scope = { bay, level, slot };
    if (
      patch.role !== undefined ||
      patch.machineId !== undefined ||
      patch.materialIds !== undefined ||
      patch.inheritUsage ||
      patch.kanban
    )
      next = changeUsage(site, next, scope, patch);
    const changes: StorageCondition = {};
    if (patch.temperatureC !== undefined)
      changes.temperatureC = patch.temperatureC ?? undefined;
    if (patch.allowed !== undefined)
      changes.allowed = patch.allowed ?? undefined;
    if (patch.property) {
      const set = new Set(storageConditions(site, a, scope).allowed);
      if (patch.property.allowed) set.add(patch.property.name);
      else set.delete(patch.property.name);
      changes.allowed = [...set];
    }
    if (Object.keys(changes).length)
      next = {
        ...next,
        storage: conditionPatch(
          next,
          bay || level ? scope : undefined,
          changes,
        ),
      };
  }
  const updated = {
    ...site,
    assets: site.assets.map((x) => (x.id === a.id ? next : x)),
  };
  if (patch.kanban) {
    if (patch.inheritUsage || selection.length !== 1)
      throw new Error("Choose one Kanban area for this supply setup.");
    const scope = selection[0];
    // changeUsage made a private copy of this assignment. Check the proposed
    // conditions and the actual remaining capacity, excluding child overrides.
    const { role, place } = usageAt(next, scope);
    if (role !== "kanban" || !place.materialId)
      throw new Error("Choose a Kanban area with one material.");
    const { reorderAt, replenishment, unitsPerSlot, leadMinutes } =
      patch.kanban;
    const capacity = capacityAt(next, scope);
    if (reorderAt !== undefined) {
      if (reorderAt >= capacity)
        throw new Error("Keep the reorder level below the available slots.");
      place.reorderAt = reorderAt;
    }
    if (replenishment === false) {
      if (
        !place.replenishment ||
        unitsPerSlot !== undefined ||
        leadMinutes !== undefined
      )
        throw new Error("Select an active supply to turn off replenishment.");
      place.replenishment = undefined;
    } else if (
      replenishment ||
      unitsPerSlot !== undefined ||
      leadMinutes !== undefined
    ) {
      const { issue, defaults } = kanbanSetup(
        updated,
        next,
        scope,
        place,
        capacity,
      );
      if (issue) throw new Error(issue);
      const supply =
        place.replenishment ?? (replenishment ? defaults : undefined);
      if (!supply)
        throw new Error(
          "Enable replenishment before setting quantity or trip time.",
        );
      place.replenishment = {
        unitsPerSlot: unitsPerSlot ?? supply.unitsPerSlot,
        leadMinutes: leadMinutes ?? supply.leadMinutes,
      };
    }
  }
  if (!validStorage(next, updated) || !validPlace(next, updated))
    throw new Error(
      "Check storage conditions, saved stock and reorder levels before applying this change.",
    );
  return next;
}
