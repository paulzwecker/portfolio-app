import { handoffs, sourceAsset, sourceScope, usageAt } from "./storage-uses";
import {
  eligibleSlots,
  equipmentMaterials,
  supplySlots,
  validStorage,
} from "./storage-layout";
import { containersPerSlot, deliveryLeadDays } from "./material-policy";
import type { Asset, Material, Site } from "./model";
import {
  acceptsMaterial,
  isStore,
  kanbanConsumers,
  validPlace,
} from "./places";
import type { WeekProcessRun } from "./week-model";

// Qualification belongs to a material/supplier pair. Previous receipts seed
// the live counter at the beginning of the modeled horizon.
export type SourceSupplier = {
  id: string;
  qualified: boolean;
  previous: number;
};
export type Purchase = {
  id: string;
  quantity: number;
  arrival: number;
  supplierId?: string;
};
export type InventoryPolicy = {
  materialId: string;
  locationId: string;
  modelId: string;
  groupId: string;
  releaseId: string;
  inventoryId?: string;
  opening?: number;
  shelfLifeHours?: number;
  delayHours?: number;
  confirmed?: Purchase[];
  suppliers?: SourceSupplier[];
  inspectEvery?: number;
  seed?: number;
};
export type InventoryRecord = {
  deliveryNumber?: number;
  supplierId?: string;
  inspectionDue?: boolean;
  source: "stock" | "confirmed" | "purchase";
  id: string;
  materialId: string;
  status: "due" | "checking" | "released" | "held" | "expired";
  readyAt?: number;
  arrival: number;
  remaining: number;
  quantity: number;
  issued: number;
  reason?: string;
  expires?: number;
  approval?: WeekProcessRun;
  inspection?: WeekProcessRun;
};
export type StockUse = {
  operation: string;
  lotId: string;
  amount: number;
  issuedAt?: number;
};

// A Kanban order refills an entire bin. A partial set of eligible slots is
// insufficient even when today's opening balance happens to fit.
export function kanbanRackIssue(site: Site, a: Asset, material?: Material) {
  if (!a.place?.replenishment) return;
  if (
    !a.place.machineId &&
    material &&
    !kanbanConsumers(site, material.id).length
  )
    return "Link the shared Kanban material to a consuming machine.";
  const source = sourceAsset(site, a);
  if (
    !material ||
    usageAt(source, sourceScope(a)).role !== "kanban" ||
    !validPlace(source, site)
  )
    return "Check the Kanban location's equipment and material links.";
  if (
    !validStorage(source, site) ||
    (a.place.machineId &&
      !equipmentMaterials(site, a.place.machineId).has(material.id)) ||
    eligibleSlots(site, a, material) !== a.capacity
  )
    return "Check the carrier dimensions, equipment reservation and storage conditions. Every Kanban slot must accept this material.";
}

export function stockLocation(asset: Asset, material: string, site?: Site) {
  if (site && isStore(asset.kind)) {
    const m = site.materials?.find((m) => m.id === material);
    // A compatible cold room is a valid stock source too. The eligible
    // slot count already excludes staging, dedicated bins and reservations.
    return !!m && supplySlots(site, asset, m) > 0;
  }
  if (usageAt(asset).role !== "random" || asset.place?.replenishment)
    return false;
  if (asset.place && (!isStore(asset.kind) || asset.place.materialId))
    return !asset.place.machineId && acceptsMaterial(asset.place, material);
  return ["room", "rack", "buffer"].includes(asset.kind);
}

// A detached ledger can hold a balance without a physical layout. Every
// mapped store has a capacity, even before its first storage settings edit.
export function openingLimit(
  site: Site,
  asset: Asset | undefined,
  material: Material,
) {
  if (!asset || !isStore(asset.kind)) return Infinity;
  const slots = supplySlots(site, asset, material);
  return slots * material.quantity * containersPerSlot(material);
}

export function validPolicy(p: InventoryPolicy) {
  const count = (n: number | undefined, min: number, max: number) =>
    n === undefined || (Number.isSafeInteger(n) && n >= min && n <= max);
  const ref = (id: string) =>
    typeof id === "string" && !!id.trim() && id.length <= 160;
  return (
    !!p &&
    ref(p.materialId) &&
    ref(p.locationId) &&
    ref(p.modelId) &&
    ref(p.groupId) &&
    (p.inventoryId === undefined || ref(p.inventoryId)) &&
    typeof p.releaseId === "string" &&
    !!p.releaseId &&
    p.releaseId.length <= 600 &&
    (p.opening === undefined ||
      (Number.isFinite(p.opening) && p.opening >= 0 && p.opening <= 1e12)) &&
    count(p.seed, 1, 2147483647) &&
    count(p.delayHours, 0, 8760) &&
    count(p.shelfLifeHours, 1, 87600) &&
    count(p.inspectEvery, 1, 100000) &&
    (p.suppliers === undefined ||
      (Array.isArray(p.suppliers) &&
        p.suppliers.length <= 64 &&
        p.suppliers.every(
          (s) =>
            !!s &&
            ref(s.id) &&
            s.id === s.id.trim() &&
            typeof s.qualified === "boolean" &&
            s.previous !== undefined &&
            count(s.previous, 0, 1000000000),
        ) &&
        new Set(p.suppliers.map((s) => s.id)).size === p.suppliers.length)) &&
    (p.confirmed === undefined ||
      (Array.isArray(p.confirmed) &&
        p.confirmed.length <= 100 &&
        p.confirmed.every(
          (c) =>
            c &&
            (c.supplierId === undefined ||
              !!p.suppliers?.some((s) => s.id === c.supplierId)) &&
            typeof c.id === "string" &&
            /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(c.id) &&
            Number.isFinite(c.quantity) &&
            c.quantity > 0 &&
            c.quantity <= 1e12 &&
            Number.isSafeInteger(c.arrival) &&
            Math.abs(c.arrival) <= 525600,
        ) &&
        new Set(p.confirmed.map((c) => c.id)).size === p.confirmed.length))
  );
}

export function validInventory(site: Site) {
  const policies = site.inventory;
  if (policies === undefined) return true;
  return (
    Array.isArray(policies) &&
    policies.length <= 128 &&
    policies.every(validPolicy) &&
    new Set(policies.map((p) => p.materialId)).size === policies.length
  );
}

// A mismatched policy stays editable and retains its saved quantities. Both
// the purchase projection and the calendar must reject the same conflict.
export function storageIssue(
  site: Site,
  policy: InventoryPolicy,
  material: Material,
) {
  const location = site.assets.find((a) => a.id === policy.locationId);
  if (!location)
    return material.name + " · Select a compatible material store.";
  const target = material.name + " · " + location.name;
  if (!stockLocation(location, material.id, site))
    return (
      target +
      " · No compatible storage slots. Check carrier dimensions, temperature, permissions and reservations."
    );
  if (policy.opening !== undefined) {
    const limit = openingLimit(site, location, material);
    if (policy.opening > limit + 1e-8)
      return (
        target +
        " · Opening stock exceeds the eligible slots. " +
        policy.opening +
        " " +
        material.unit +
        " saved, " +
        Number(limit.toPrecision(12)) +
        " " +
        material.unit +
        " fit."
      );
  }
}

// An incomplete edit may temporarily leave a stale binding. Do not silently
// fall back to standard checks or discard the user's open orders.
export function inventoryIssue(site: Site, policy: InventoryPolicy) {
  const material = site.materials?.find((m) => m.id === policy.materialId);
  if (!material || deliveryLeadDays(site, material) === undefined)
    return "Select a purchased material.";
  const problem = storageIssue(site, policy, material);
  if (problem) return problem;
  const bin = handoffs(site).find(
    (a) => a.place?.replenishment && a.place.materialId === material.id,
  );
  if (bin)
    return (
      material.name +
      " · " +
      bin.name +
      " already supplies this input through Kanban. Use one supply rule to avoid counting the same demand twice."
    );
  const graph = site.workflows?.find((m) => m.id === policy.modelId)?.graph;
  if (!graph?.groups.some((g) => g.id === policy.groupId))
    return (
      material.name + " · Reconnect the missing receiving group in Processes."
    );
  if (
    policy.inventoryId &&
    !graph.blocks.some(
      (b) =>
        b.id === policy.inventoryId &&
        b.flowRole === "inventory" &&
        b.materialId === material.id &&
        b.to === policy.locationId,
    )
  )
    return material.name + " · Reconnect the inventory block in Processes.";
}
