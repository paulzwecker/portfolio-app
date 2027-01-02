import type { PurchaseTrace } from "./purchase-timing";

export function hasReleasedSurplus(row: PurchaseTrace) {
  return (
    row.status === "released" &&
    row.arrivedAt !== undefined &&
    row.releasedAt !== undefined &&
    row.remaining > 0
  );
}

// Count deliveries, not quantities: a horizon combines different material units.
export function purchaseSummary(rows?: PurchaseTrace[]) {
  if (!rows?.length) return;
  return {
    requests: rows.filter((r) => r.requestedAt !== undefined).length,
    approvals: rows.filter((r) => r.approvedAt !== undefined).length,
    commitments: rows.filter((r) => r.committedAt !== undefined).length,
    cancellations: rows.filter((r) => r.cancelledAt !== undefined).length,
    receipts: rows.filter((r) => r.arrivedAt !== undefined).length,
    surplus: rows.filter(hasReleasedSurplus).length,
  };
}
