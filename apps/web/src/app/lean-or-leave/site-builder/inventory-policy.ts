import { deliveryLeadDays } from "./material-policy";
import type { Asset, Site } from "./model";
import { acceptsMaterial, isStore } from "./places";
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

export function stockLocation(asset: Asset, material: string) {
  if (asset.place && (!isStore(asset.kind) || asset.place.materialId))
    return (
      !asset.place.machineId &&
      !asset.place.replenishment &&
      acceptsMaterial(asset.place, material)
    );
  return ["room", "rack", "buffer"].includes(asset.kind);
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

// An incomplete edit may temporarily leave a stale binding. Do not silently
// fall back to standard checks or discard the user's open orders.
export function inventoryIssue(site: Site, policy: InventoryPolicy) {
  const material = site.materials?.find((m) => m.id === policy.materialId);
  if (!material || deliveryLeadDays(site, material) === undefined)
    return "Select a purchased material.";
  if (
    !site.assets.some(
      (a) => a.id === policy.locationId && stockLocation(a, material.id),
    )
  )
    return material.name + " · Select a compatible material store.";
  const bin = site.assets.find(
    (a) =>
      a.place?.replenishment &&
      a.place.machineId &&
      a.place.materialId === material.id,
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
