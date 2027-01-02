import {
  remainder,
  requiredContainers,
  type InventoryLot,
  type simulateInventory,
} from "./inventory-ledger";
import type { InventoryRecord } from "./inventory-policy";
import { containersPerSlot } from "./material-policy";
import type { WeekCalendar } from "./week-calendar";

export type MaterialChange = {
  at: number;
  materialId: string;
  lotId: string;
  amount: number;
} & (
  | { kind: "release"; operation: string }
  | { kind: "transfer"; operation: string; previousLotId: string }
  | {
      kind: "reduce";
      before: number;
      after: number;
      containers: number;
      slots: number;
    }
);
export type MaterialPlan = { lots: InventoryLot[]; changes: MaterialChange[] };

type Ledger = ReturnType<typeof simulateInventory>;
type Line = Ledger["lines"][number];

// Work only on this run's ledger. The original delivery plan remains available
// for comparison. Arrival draws belong to execution, never to candidate order.
export function dynamicMaterials(
  ledger: Ledger,
  clock: Pick<WeekCalendar, "now" | "at">,
  purchasing?: import("./purchase-timing").Purchasing,
) {
  const { lots, reservations, available, byInput } = ledger;
  const byId = new Map(lots.map((lot) => [lot.id, lot]));
  const lines = new Map<string, Line[]>();
  const locked = new Set<string>();
  const waiting = new Map<string, () => void>();
  const records = new Map<string, InventoryRecord>();
  const pending = new Map<InventoryLot, number>();
  const changes: MaterialChange[] = [];
  // Group by need, preserving order entry for ties. Delivery order can differ.
  for (const line of [...ledger.lines].sort((a, b) => a.need - b.need)) {
    const group = lines.get(line.material.id) ?? [];
    group.push(line);
    lines.set(line.material.id, group);
  }

  function refresh(operation: string) {
    available.delete(operation);
    byInput.delete(operation);
    const times = new Map<string, number>();
    for (const share of reservations.get(operation) ?? []) {
      const lot = byId.get(share.lotId)!;
      if (lot.source === "stock") continue;
      const at = lot.arrival;
      times.set(
        lot.materialId,
        Math.max(at, times.get(lot.materialId) ?? -Infinity),
      );
      if (at > (available.get(operation)?.at ?? -Infinity))
        available.set(operation, {
          at,
          material: lines.get(lot.materialId)![0].material.name,
        });
    }
    if (times.size) byInput.set(operation, times);
  }

  // A delayed truck or pending inspection never reopens a commitment.
  // Legacy orders without a separate supplier window retain their cutoff.
  function open(lot: InventoryLot) {
    if (lot.source !== "purchase") return false;
    if (lot.purchase && purchasing) return purchasing.open(lot);
    return (lot.purchase?.commitAt ?? lot.plannedAt) > clock.now;
  }

  function resize(lot: InventoryLot) {
    if (!open(lot)) return;
    const { material } = lines.get(lot.materialId)![0];
    const before = lot.quantity;
    const total = lot.uses.reduce((n, share) => n + share.amount, 0);
    const packs = requiredContainers(total / material.quantity);
    const original = Math.round(before / material.quantity);
    if (packs >= original) return;
    const after = packs * material.quantity;
    const perSlot = containersPerSlot(material);
    const row = records.get(lot.id);
    if (row) row.remaining = row.quantity = after;
    lot.quantity = after;
    if (!after && lot.purchase) purchasing?.cancel(lot);
    lot.remaining = remainder(after, total);
    changes.push({
      at: clock.now,
      kind: "reduce",
      materialId: lot.materialId,
      lotId: lot.id,
      amount: before - after,
      before,
      after,
      containers: original - packs,
      slots: Math.ceil(original / perSlot) - Math.ceil(packs / perSlot),
    });
  }

  // A transfer can leave a newly spare fraction of a still-needed container.
  // Offer it again only when that particular delivery has actually cleared.
  function settle(lot: InventoryLot, amount: number) {
    const before = lot.quantity;
    resize(lot);
    const scheduled = pending.has(lot);
    const extra = remainder(
      (pending.get(lot) ?? 0) + amount,
      before - lot.quantity,
    );
    if (!extra || !lot.remaining) {
      pending.delete(lot);
      return;
    }
    pending.set(lot, Math.min(lot.remaining, extra));
    if (records.has(lot.id) || lot.arrival <= clock.now) reassign(lot);
    else if (!scheduled) clock.at(lot.arrival, () => reassign(lot));
  }

  function reassign(lot: InventoryLot) {
    const row = records.get(lot.id);
    if (row && row.status !== "released") return;
    const at = clock.now;
    const materialId = lot.materialId;
    let free = Math.min(pending.get(lot) ?? 0, lot.remaining);
    pending.delete(lot);
    const changed = new Map<InventoryLot, number>();
    for (const line of lines.get(materialId)!) {
      if (!free || (row?.expires !== undefined && row.expires <= line.need))
        break;
      if (line.need < at) continue;
      for (const share of [...line.shares]) {
        if (!free) break;
        const { operation, lotId: previousLotId } = share;
        const previous = byId.get(previousLotId)!;
        if (locked.has(operation) || !open(previous)) continue;

        const amount = Math.min(share.amount, free);
        free = remainder(free, amount, lot.quantity);
        lot.remaining = remainder(lot.remaining, amount, lot.quantity);
        previous.remaining += amount;
        changed.set(previous, (changed.get(previous) ?? 0) + amount);
        const allocations = reservations.get(operation)!;
        const assigned = allocations.find((s) => s.lotId === lot.id);
        const moved = { ...share, lotId: lot.id, amount };
        const left = remainder(share.amount, amount);
        if (!left) previous.uses.splice(previous.uses.indexOf(share), 1);
        else share.amount = left;
        for (const list of [allocations, line.shares])
          list.splice(
            list.indexOf(share),
            left ? 0 : 1,
            ...(assigned ? [] : [moved]),
          );
        if (assigned) assigned.amount += amount;
        else lot.uses.push(moved);
        refresh(operation);
        const resume = waiting.get(operation);
        if (resume) {
          waiting.delete(operation);
          // Let all materials in this release settle before rechecking.
          clock.at(at, resume);
        }
        changes.push({
          kind: "transfer",
          at,
          materialId,
          lotId: lot.id,
          previousLotId,
          operation,
          amount,
        });
      }
    }
    for (const [previous, amount] of changed) settle(previous, amount);
  }

  // Process completions run after normal timers at the same minute. If a
  // review ends exactly now, give the supplier commitment precedence over
  // a simultaneous release, regardless of which timer was registered first.
  function afterApprovals(lot: InventoryLot, apply: () => void) {
    if (purchasing?.linked(lot.materialId)) clock.at(clock.now, apply, true);
    else apply();
  }

  function release(operations: Set<string>) {
    const freed = new Map<InventoryLot, number>();
    for (const operation of operations) {
      if (locked.has(operation)) continue;
      for (const share of reservations.get(operation) ?? []) {
        const { materialId, lotId, amount } = share;
        const lot = byId.get(lotId)!;
        lot.uses.splice(lot.uses.indexOf(share), 1);
        lot.remaining += amount;
        freed.set(lot, (freed.get(lot) ?? 0) + amount);
        const line = lines
          .get(materialId)!
          .find((l) => l.shares.includes(share))!;
        line.shares.splice(line.shares.indexOf(share), 1);
        line.quantity = remainder(line.quantity, amount);
        changes.push({
          kind: "release",
          at: clock.now,
          materialId,
          lotId,
          operation,
          amount,
        });
      }
      reservations.delete(operation);
      refresh(operation);
    }
    // Remove every cancelled operation first, so that another side of the
    // same skipped batch can never receive its partner's released inputs.
    for (const [lot, amount] of freed)
      afterApprovals(lot, () => settle(lot, amount));
  }

  return {
    // A transfer can bring a future material call forward. Retire the
    // old callback without changing the order of unrelated preparation.
    waitForInput(
      operation: string,
      at: number,
      check: (changed: boolean) => void,
    ) {
      const wake = () => check(true);
      waiting.set(operation, wake);
      clock.at(at, () => {
        if (waiting.get(operation) !== wake) return;
        waiting.delete(operation);
        check(false);
      });
    },
    lock: (operation: string) => locked.add(operation),
    register: (row: InventoryRecord) => records.set(row.id, row),
    received(lot: InventoryLot) {
      if (pending.has(lot)) afterApprovals(lot, () => reassign(lot));
    },
    release,
    result(): MaterialPlan {
      return { lots: lots.filter((lot) => lot.quantity > 0), changes };
    },
  };
}
