import type { InventoryLot, simulateInventory } from "./inventory-ledger";
import type { InventoryRecord } from "./inventory-policy";
import type { Material } from "./model";
import type { PlannerRuntime } from "./planner-runtime";
import type { WeekCalendar } from "./week-calendar";

export type PurchaseTiming = { requestAt: number; commitAt: number };
export type PurchaseTrace = PurchaseTiming & {
  lotId: string;
  materialId: string;
  plannedQuantity: number;
  quantity: number;
  remaining: number;
  plannedAt: number;
  requestedAt?: number;
  approvedAt?: number;
  committedAt?: number;
  arrivedAt?: number;
  releasedAt?: number;
  cancelledAt?: number;
  rejectedAt?: number;
  status:
    | "planned"
    | "review"
    | "approved"
    | "committed"
    | "checking"
    | "released"
    | "held"
    | "cancelled"
    | "expired";
};

export function hasPurchaseTiming(material: Material) {
  return !!(material.supplierLeadHours || material.purchaseReviewHours);
}

// Delivery buffer is measured back from consumption. Supplier lead and the
// review window are separate offsets measured back from planned receipt.
export function purchaseTiming(
  material: Material,
  plannedAt: number,
): PurchaseTiming {
  const commitAt = plannedAt - (material.supplierLeadHours ?? 0) * 60;
  return {
    requestAt: commitAt - (material.purchaseReviewHours ?? 0) * 60,
    commitAt,
  };
}

export function plannedPurchaseTrace(
  lot: InventoryLot,
): PurchaseTrace | undefined {
  if (!lot.purchase) return;
  return {
    ...lot.purchase,
    plannedAt: lot.plannedAt,
    lotId: lot.id,
    materialId: lot.materialId,
    plannedQuantity: lot.quantity,
    quantity: lot.quantity,
    remaining: lot.remaining,
    status: "planned",
  };
}

type Ledger = ReturnType<typeof simulateInventory>;
type Entry = {
  trace: PurchaseTrace;
  row?: InventoryRecord;
  cancelReview?: () => void;
};

// An approval authorizes up to the reviewed quantity. An order can only
// shrink until the supplier commitment, including while review is pending.
export function startPurchasing(
  ledger: Ledger,
  calendar: Pick<WeekCalendar, "now" | "end">,
) {
  const entries = new Map<InventoryLot, Entry>();
  const linked = new Set<string>();
  for (const lot of ledger.lots) {
    const trace = plannedPurchaseTrace(lot);
    if (trace) entries.set(lot, { trace });
  }
  if (!entries.size) return;

  // Return the simulated inbound date. A late approval shifts the shipment
  // by its full overrun. The original delay draw is applied exactly once.
  function approve(lot: InventoryLot, at: number) {
    const entry = entries.get(lot)!;
    entry.cancelReview = undefined;
    const trace = entry.trace;
    trace.approvedAt = at;
    trace.committedAt = Math.max(at, trace.commitAt);
    lot.arrival += trace.committedAt - trace.commitAt;
    return lot.arrival;
  }

  function result() {
    return Array.from(entries, ([lot, { trace, row }]) => {
      const t = { ...trace, quantity: lot.quantity, remaining: lot.remaining };
      const cutoff = t.cancelledAt ?? calendar.end;
      // In the simplified path future events are computed in advance. Keep
      // only milestones actually reached while this request still existed.
      if ((t.requestedAt ?? -Infinity) > cutoff) delete t.requestedAt;
      if ((t.approvedAt ?? -Infinity) > cutoff) delete t.approvedAt;
      if ((t.committedAt ?? -Infinity) > cutoff) delete t.committedAt;
      if (t.cancelledAt !== undefined) t.status = "cancelled";
      else if (t.rejectedAt !== undefined) t.status = "held";
      else if (t.committedAt !== undefined) {
        t.status = "committed";
        if (row && row.status !== "due") {
          t.status = row.status;
          t.arrivedAt = row.arrival;
          if (row.readyAt !== undefined) t.releasedAt = row.readyAt;
        } else if (!row && lot.arrival <= calendar.end) {
          t.status = "released";
          t.arrivedAt = t.releasedAt = lot.arrival;
        }
      } else if (t.approvedAt !== undefined) t.status = "approved";
      else if (t.requestedAt !== undefined) t.status = "review";
      return t;
    }).sort(
      (a, b) =>
        a.requestAt - b.requestAt || a.lotId.localeCompare(b.lotId, "en"),
    );
  }

  return {
    result,
    open(lot: InventoryLot) {
      const t = entries.get(lot)!.trace;
      return (
        t.cancelledAt === undefined &&
        t.rejectedAt === undefined &&
        (t.committedAt === undefined || t.committedAt > calendar.now)
      );
    },
    cancel(lot: InventoryLot) {
      const entry = entries.get(lot)!;
      entry.trace.cancelledAt = calendar.now;
      entry.cancelReview?.();
      entry.cancelReview = undefined;
    },
    linked: (materialId: string) => linked.has(materialId),
    register(lot: InventoryLot, row: InventoryRecord) {
      linked.add(lot.materialId);
      entries.get(lot)!.row = row;
    },
    request(lot: InventoryLot, cancelReview?: () => void) {
      const entry = entries.get(lot)!;
      entry.trace.requestedAt = calendar.now;
      entry.cancelReview = cancelReview;
    },
    reject(lot: InventoryLot) {
      const entry = entries.get(lot)!;
      entry.trace.rejectedAt = calendar.now;
      entry.cancelReview = undefined;
    },
    approve,
    // Unlinked inputs have no staffed purchasing or inspection workflow.
    // Index their dates before the first production call after plan sign-off.
    automatic(planner?: PlannerRuntime) {
      const names =
        planner &&
        new Map(
          ledger.lines.map(({ material }) => [material.id, material.name]),
        );
      const begin = () => {
        for (const [lot, { trace, row }] of entries) {
          if (row) continue;
          const at = Math.max(
            planner ? calendar.now : -Infinity,
            trace.requestAt,
          );
          trace.requestedAt = at;
          const original = lot.arrival;
          const arrival = approve(lot, at);
          if (arrival === original) continue;
          for (const { operation, materialId } of lot.uses) {
            const times = ledger.byInput.get(operation)!;
            times.set(
              materialId,
              Math.max(arrival, times.get(materialId) ?? -Infinity),
            );
            if (arrival > (ledger.available.get(operation)?.at ?? -Infinity))
              ledger.available.set(operation, {
                at: arrival,
                material: names!.get(materialId)!,
              });
          }
        }
      };
      if (planner) planner.afterSignoff(begin);
      else begin();
    },
  };
}

export type Purchasing = NonNullable<ReturnType<typeof startPurchasing>>;
