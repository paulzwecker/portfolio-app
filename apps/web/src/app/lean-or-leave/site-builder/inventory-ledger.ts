import { asLocation, usesWithCapacity } from "./storage-uses";
import { physicalDrawId, eventDraw } from "./event-draws";
import { maxReceiptDelayHours } from "./flow-settings";
import { containersPerSlot, deliveryLeadDays } from "./material-policy";
import type { Asset, Material, Site } from "./model";
import {
  kanbanRackIssue,
  openingLimit,
  storageIssue,
} from "./inventory-policy";
import { availableSlots, isRoom, racksIn } from "./storage-layout";
import { isStore, isPlace } from "./places";
import {
  hasPurchaseTiming,
  purchaseTiming,
  type PurchaseTiming,
} from "./purchase-timing";
import type { WeekOptions } from "./week-model";

const DAY = 1440;
export type InventoryReservation = {
  lotId: string;
  operation: string;
  materialId: string;
  amount: number;
  need: number;
};
export type InventoryLot = {
  id: string;
  materialId: string;
  locationId?: string;
  source: "stock" | "confirmed" | "purchase";
  reference?: string;
  quantity: number;
  // Free after planned reservations, not the physical quantity on the shelf.
  remaining: number;
  plannedAt: number;
  purchase?: PurchaseTiming;
  arrival: number;
  uses: InventoryReservation[];
};
export type Requirement = {
  material: Material;
  quantity: number;
  need: number;
  uses: { operation: string; amount: number }[];
};

function atLocation(
  site: Site,
  asset: Asset,
  material: Material,
  supplyOnly = false,
) {
  if (asset.kind === "rack" || asset.kind === "buffer") {
    let total = 0;
    for (const { use, capacity } of usesWithCapacity(asset)) {
      if (supplyOnly && use.role !== "random") continue;
      total += quantityAt(site, asLocation(asset, use, capacity), material);
    }
    return total;
  }
  return quantityAt(site, asset, material);
}

function quantityAt(site: Site, asset: Asset, material: Material) {
  const place = asset.place;
  // Occupied is a slot count. Mixed locations have no allocation by material.
  if (
    !place ||
    place.materialId !== material.id ||
    (place.materialIds?.length ?? 0) > 1 ||
    (isRoom(asset) && racksIn(site, asset).length > 0) ||
    kanbanRackIssue(site, asset, material)
  )
    return 0;
  const occupied =
    isStore(asset.kind) || isPlace(asset.kind)
      ? Math.min(place.occupied, availableSlots(site, asset, material))
      : place.occupied;
  return (
    occupied *
    (place.replenishment?.unitsPerSlot ??
      material.quantity * containersPerSlot(material))
  );
}

export function openingQuantity(
  site: Site,
  material: Material,
  locationId?: string,
) {
  const policy = site.inventory?.find((p) => p.materialId === material.id);
  const target = locationId ?? policy?.locationId;
  if (target) {
    const asset = site.assets.find((a) => a.id === target);
    if (policy?.locationId === target) {
      if (policy.opening !== undefined)
        return Math.min(policy.opening, openingLimit(site, asset, material));
    }
    if (!asset) return 0;
    if (isRoom(asset)) {
      // A room is one supply location. Its racks replace the floor count,
      // and the Kanban destinations have their own balances.
      const racks = racksIn(site, asset);
      if (racks.length)
        return racks.reduce(
          (sum, rack) => sum + atLocation(site, rack, material, true),
          0,
        );
    }
    return atLocation(site, asset, material, policy?.locationId === target);
  }
  return site.assets.reduce((sum, a) => sum + atLocation(site, a, material), 0);
}

export function receiptDelayMinutes(
  site: Site,
  options: WeekOptions | undefined,
  eventKey: string,
  delayHours?: number,
) {
  const hours =
    eventDraw(site, "receiptDelayHours", eventKey) ??
    delayHours ??
    options?.receiptDelayHours ??
    0;
  return Math.round(Math.max(0, Math.min(maxReceiptDelayHours, hours)) * 60);
}

// Do not let a rounding remainder reserve another delivery. Compare against
// the quantity being used, so even a tiny genuine order still buys a pack.
export function remainder(value: number, used: number, scale = value) {
  const difference = value - used;
  return difference > 16 * Number.EPSILON * scale ? difference : 0;
}

// A material gate must agree with the ledger when the BOM sums decimals.
export function sameQuantity(left: number, right: number) {
  return remainder(Math.max(left, right), Math.min(left, right)) === 0;
}

export function requiredContainers(deficit: number) {
  return Math.ceil(deficit - Math.min(1e-9, 16 * Number.EPSILON * deficit));
}

const unreserved = (lots: InventoryLot[]) =>
  lots.reduce((total, lot) => total + lot.remaining, 0);

// Reserve each physical quantity exactly once, in consuming-start order. Purchase
// quantities and owners are fixed before the simulated delay is observed.
export function planInventory(site: Site, requests: Requirement[]) {
  return allocate(site, requests);
}

// Only the simulation may draw an unplanned delay. The planned dates, lot IDs
// and reservations are independent of uncertainty and release outcomes.
export function simulateInventory(
  site: Site,
  requests: Requirement[],
  options?: WeekOptions,
  trialLocationId?: string,
) {
  return allocate(site, requests, { options, trialLocationId });
}

function allocate(
  site: Site,
  requests: Requirement[],
  execution?: { options?: WeekOptions; trialLocationId?: string },
) {
  const policies = new Map(site.inventory?.map((p) => [p.materialId, p]));
  const conflicts = new Map<string, string>();
  const pools = new Map<string, InventoryLot[]>();
  const lots: InventoryLot[] = [];
  const ids = new Map<string, number>();
  const available = new Map<string, { at: number; material: string }>();
  const byInput = new Map<string, Map<string, number>>();
  const reservations = new Map<string, InventoryReservation[]>();

  function add(
    material: Material,
    pool: InventoryLot[],
    source: InventoryLot["source"],
    quantity: number,
    plannedAt: number,
    code: string,
    eventKey?: string,
    locationId?: string,
  ) {
    const policy = policies.get(material.id);
    const prefix =
      source === "stock" ? "ST" : source === "confirmed" ? "PO" : "IN";
    const stem = [prefix, material.id.slice(0, 24), code.slice(0, 28)]
      .join("-")
      .replace(/[^a-zA-Z0-9._-]/g, "_");
    let id = stem;
    let index = ids.get(stem) ?? 0;
    while (ids.has(id)) id = stem + "-" + ++index;
    ids.set(stem, index);
    ids.set(id, index);
    const lot: InventoryLot = {
      id,
      materialId: material.id,
      locationId: policy?.locationId ?? locationId,
      source,
      reference: source === "confirmed" ? code : undefined,
      quantity,
      remaining: quantity,
      plannedAt,
      ...(source === "purchase" &&
        hasPurchaseTiming(material) && {
          purchase: purchaseTiming(material, plannedAt),
        }),
      arrival:
        plannedAt +
        (execution && eventKey
          ? receiptDelayMinutes(
              site,
              execution.options,
              eventKey,
              policy?.delayHours,
            )
          : 0),
      uses: [],
    };
    lots.push(lot);
    pool.push(lot);
  }
  function inputs(material: Material) {
    const current = pools.get(material.id);
    if (current) return current;
    const pool: InventoryLot[] = [];
    pools.set(material.id, pool);
    const policy = policies.get(material.id);
    if (policy) {
      // A detached ledger may hold explicit balances without a map.
      // Never allocate or buy replacement stock for a conflicted plant link.
      const linked =
        policy.inventoryId ||
        site.assets.some((a) => a.id === policy.locationId);
      const issue = linked && storageIssue(site, policy, material);
      if (issue) conflicts.set(material.id, issue);
      const quantity = issue
        ? 0
        : openingQuantity(site, material, policy.locationId);
      if (quantity > 0)
        add(material, pool, "stock", quantity, 0, policy.locationId);
      // A late confirmed purchase still belongs to this plan. Keep the shortage
      // visible as a wait instead of silently buying the same quantity twice.
      for (const order of [...(policy.confirmed ?? [])].sort(
        (a, b) => a.arrival - b.arrival,
      )) {
        add(
          material,
          pool,
          "confirmed",
          order.quantity,
          order.arrival,
          order.id,
          JSON.stringify([material.id, "confirmed", order.id]),
        );
      }
    } else if (execution?.trialLocationId) {
      // Scope the balance only, retaining the parent, children and machines
      // needed to resolve the location's conditions and reservations.
      const id = execution.trialLocationId;
      const quantity = openingQuantity(site, material, id);
      if (quantity > 0)
        add(material, pool, "stock", quantity, 0, id, undefined, id);
    } else {
      for (const a of site.assets) {
        const quantity = atLocation(site, a, material);
        if (quantity > 0)
          add(material, pool, "stock", quantity, 0, a.id, undefined, a.id);
      }
    }
    return pool;
  }

  // A confirmed receipt happens even in a quiet week with no demand.
  for (const material of site.materials ?? [])
    if (policies.has(material.id)) inputs(material);

  const lines = [...requests]
    .sort((a, b) => a.need - b.need)
    .flatMap(({ material, quantity, need, uses }) => {
      const days = deliveryLeadDays(site, material);
      if (days === undefined || quantity <= 0) return [];
      const policy = policies.get(material.id);
      let pool = inputs(material);
      if (conflicts.has(material.id)) return [];
      const life = policy?.shelfLifeHours && policy.shelfLifeHours * 60;
      // Use promised dates for planning. Actual expiry is enforced again at
      // issue time after delivery, release queues and production delays.
      if (life) {
        pool = pool.filter((lot) => lot.plannedAt + life > need);
        pools.set(material.id, pool);
      }
      const stock = unreserved(pool);
      const deficit = remainder(quantity, stock) / material.quantity;
      const containers = requiredContainers(deficit);
      const slots = Math.ceil(containers / containersPerSlot(material));
      // Split short shelf lives between receipt/inspection and picking.
      // Scheduling one minute before expiry would stall every normal pick.
      const arrival =
        need - (life ? Math.min(days * DAY, life / 2) : days * DAY);
      if (containers) {
        // Preserve the V18 pairing key when dates or the operating policy change.
        const operations = uses.map((u) => u.operation).sort();
        add(
          material,
          pool,
          "purchase",
          containers * material.quantity,
          arrival,
          operations[0],
          JSON.stringify([
            material.id,
            operations.map((id) => physicalDrawId(site, id)).sort(),
          ]),
        );
      }
      const shares: InventoryReservation[] = [];
      for (const { operation, amount } of uses) {
        let required = amount;
        while (required > 0 && pool.length) {
          const lot = pool[0];
          const assigned = Math.min(required, lot.remaining);
          const share = {
            lotId: lot.id,
            operation,
            materialId: material.id,
            amount: assigned,
            need,
          };
          shares.push(share);
          lot.uses.push(share);
          const allocations = reservations.get(operation) ?? [];
          allocations.push(share);
          reservations.set(operation, allocations);
          const scale = Math.max(amount, lot.quantity);
          required = remainder(required, assigned, scale);
          lot.remaining = remainder(lot.remaining, assigned, scale);
          if (!lot.remaining) pool.shift();
          if (lot.source === "stock") continue;
          const at = lot.arrival;
          const times = byInput.get(operation) ?? new Map<string, number>();
          times.set(
            material.id,
            Math.max(at, times.get(material.id) ?? -Infinity),
          );
          byInput.set(operation, times);
          if (at > (available.get(operation)?.at ?? -Infinity))
            available.set(operation, { at, material: material.name });
        }
      }
      return [
        {
          material,
          quantity,
          need,
          stock,
          containers,
          slots,
          remaining: unreserved(pool),
          arrival,
          shares,
        },
      ];
    });
  lines.sort(
    (a, b) =>
      a.arrival - b.arrival ||
      a.material.name.localeCompare(b.material.name, "en"),
  );
  lots.sort((a, b) => a.arrival - b.arrival);
  return {
    lines,
    lots,
    reservations,
    available,
    byInput,
    storageIssues: [...conflicts.values()],
  };
}

// End a reservation before picking, retaining all original purchases.
// Shared by the linked warehouse and the simplified delivery calendar.
export function releaseOnly(
  ledger: ReturnType<typeof simulateInventory>,
  picked?: (operation: string) => boolean,
) {
  const byLot = new Map(ledger.lots.map((lot) => [lot.id, lot]));
  return (operations: Set<string>) => {
    for (const op of operations) {
      if (picked?.(op)) continue;
      for (const share of ledger.reservations.get(op) ?? []) {
        const lot = byLot.get(share.lotId)!;
        lot.remaining += share.amount;
        lot.uses = lot.uses.filter((u) => u !== share);
      }
      ledger.reservations.delete(op);
      ledger.available.delete(op);
      ledger.byInput.delete(op);
    }
  };
}
