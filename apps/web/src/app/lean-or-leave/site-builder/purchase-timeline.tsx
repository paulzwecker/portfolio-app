import { useState } from "react";
import { clock, duration } from "./batch-engine";
import type { InventoryLot } from "./inventory-ledger";
import type { Site } from "./model";
import { qty } from "./packaging";
import { hasReleasedSurplus, purchaseSummary } from "./purchase-summary";
import { plannedPurchaseTrace, type PurchaseTrace } from "./purchase-timing";
import type { WeekResult } from "./week-model";

const status = {
  planned: "Planned",
  review: "In review",
  approved: "Approved",
  committed: "Committed",
  checking: "Awaiting inspection",
  released: "Received",
  held: "On hold",
  cancelled: "Cancelled",
  expired: "Expired",
} satisfies Record<PurchaseTrace["status"], string>;

function stamp(at: number) {
  return at < 0 ? duration(-at) + " before week start" : clock(at);
}

function Milestone({
  label,
  at,
  target,
}: {
  label: string;
  at?: number;
  target?: number;
}) {
  if (at === undefined) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {stamp(at)}
        {target !== undefined && at !== target && (
          <small>Target {stamp(target)}</small>
        )}
      </dd>
    </div>
  );
}

function Milestones({ row, actual }: { row: PurchaseTrace; actual: boolean }) {
  if (!actual)
    return (
      <dl>
        <Milestone label="Request" at={row.requestAt} />
        <Milestone label="Supplier commitment" at={row.commitAt} />
        <Milestone label="Receipt" at={row.plannedAt} />
      </dl>
    );
  const stopped = row.cancelledAt !== undefined || row.rejectedAt !== undefined;
  return (
    <dl>
      <Milestone
        label="Requested"
        at={row.requestedAt}
        target={row.requestAt}
      />
      <Milestone label="Approved" at={row.approvedAt} />
      <Milestone label="Rejected" at={row.rejectedAt} />
      <Milestone label="Cancelled" at={row.cancelledAt} />
      {row.requestedAt === undefined && !stopped && (
        <Milestone label="Request target" at={row.requestAt} />
      )}
      <Milestone
        label={
          row.committedAt === undefined ? "Commitment target" : "Committed"
        }
        at={row.committedAt ?? row.commitAt}
        target={row.commitAt}
      />
      <Milestone
        label={row.arrivedAt === undefined ? "Receipt target" : "Arrived"}
        at={row.arrivedAt ?? row.plannedAt}
        target={row.plannedAt}
      />
      {row.releasedAt !== row.arrivedAt && (
        <Milestone label="Released" at={row.releasedAt} />
      )}
    </dl>
  );
}

export function PurchaseTimeline({
  site,
  run,
  lots,
  materialId,
  lotIds,
  expanded = false,
}: {
  site: Site;
  run?: WeekResult;
  lots?: InventoryLot[];
  materialId?: string;
  lotIds?: Set<string>;
  expanded?: boolean;
}) {
  const [page, go] = useState(0);
  // A cancelled purchase has no final inventory lot. Keep its original
  // request visible here, including when tracing a single demand.
  const source = run
    ? run.purchases
    : lots
        ?.flatMap((lot) => plannedPurchaseTrace(lot) ?? [])
        .sort(
          (a, b) =>
            a.requestAt - b.requestAt || a.lotId.localeCompare(b.lotId, "en"),
        );
  if (!source?.length || run?.issues.length) return null;
  const rows = source.filter(
    (row) =>
      (!materialId || row.materialId === materialId) &&
      (!lotIds || lotIds.has(row.lotId)),
  );
  if (!rows.length) return null;
  const stats = run && purchaseSummary(rows);
  const materials = new Map(site.materials?.map((m) => [m.id, m]));
  const size = 6;
  const current = Math.min(page, Math.ceil(rows.length / size) - 1);
  const start = current * size;
  return (
    <section aria-label="Purchase timeline">
      <details className="sb-receipts sb-purchase-timeline" open={expanded}>
        <summary>
          Purchase timeline
          <span>
            {run ? "Simulation" : "Plan"} · {rows.length}{" "}
            {rows.length === 1 ? "purchase" : "purchases"}
            {stats &&
              " · " +
                stats.commitments +
                " committed · " +
                stats.cancellations +
                " cancelled"}
          </span>
        </summary>
        <p>
          {run
            ? "Supplier commitment fixes the quantity. Surplus is released stock without a reservation."
            : "Targets for materials with purchasing times. Purchasing reviews the request before supplier commitment. A late approval can delay receipt."}
        </p>
        {rows.length > size && (
          <div className="sb-receipt-pages">
            <button
              type="button"
              disabled={!current}
              onClick={() => go(current - 1)}
            >
              Previous purchases
            </button>
            <span>
              {start + 1}–{Math.min(start + size, rows.length)} of {rows.length}
            </span>
            <button
              type="button"
              disabled={start + size >= rows.length}
              onClick={() => go(current + 1)}
            >
              Next purchases
            </button>
          </div>
        )}
        <ol start={start + 1}>
          {rows.slice(start, start + size).map((row) => {
            const material = materials.get(row.materialId);
            const amount = (n: number) => qty(n) + " " + (material?.unit ?? "");
            return (
              <li key={row.lotId}>
                <header>
                  <strong>
                    {material?.name ?? row.materialId} ·{" "}
                    {row.plannedQuantity !== row.quantity &&
                      amount(row.plannedQuantity) + " → "}
                    {amount(row.quantity)}
                  </strong>
                  <span>{row.lotId}</span>
                  {run && <b>{status[row.status]}</b>}
                  {hasReleasedSurplus(row) && (
                    <strong>{amount(row.remaining)} surplus</strong>
                  )}
                </header>
                <Milestones row={row} actual={!!run} />
              </li>
            );
          })}
        </ol>
      </details>
    </section>
  );
}
