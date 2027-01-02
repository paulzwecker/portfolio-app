import { defaultOwner } from "./department-staff";
import type { InventoryRecord } from "./inventory-policy";
import type { FlowOwner, Site } from "./model";
import type { PurchaseTrace } from "./purchase-timing";
import type { WeekEvent, WeekProcessRun, WeekResult } from "./week-model";

export type MaterialWaitReason = {
  stage: "Purchasing" | "Delivery" | "Receiving" | "Release";
  label: string;
  owner?: FlowOwner;
  modelId?: string;
  blockId?: string;
  start: number;
  end: number;
  critical: boolean;
  detail?: string;
  overrun?: number;
};

type Call = NonNullable<WeekEvent["materialWait"]>;
export type MaterialWait = Omit<Call, "blockingId"> & {
  lotId: string;
  start: number;
  end: number;
  supplies: {
    materialId: string;
    inventoryId: string;
    readyAt?: number;
    stopReason?: string;
    critical: boolean;
    reasons: MaterialWaitReason[];
  }[];
};

// This is a batch's elapsed wait for release, not mixer occupancy. A process
// step may start before the call, overlap another step or serve several lots.
// Keep its own clock for drill-down, never sum step times to get the wait.
export function materialWaits(site: Site, run: WeekResult): MaterialWait[] {
  if (!run.inventory?.length || run.issues.length) return [];
  const records = new Map(run.inventory.map((row) => [row.id, row]));
  const purchases = new Map(run.purchases?.map((t) => [t.lotId, t]));
  const lots = new Map(run.lots.map((lot) => [lot.id, lot]));
  const workflows = new Map(
    site.workflows?.map((m) => [
      m.id,
      new Map(m.graph.blocks.map((b) => [b.id, b])),
    ]),
  );
  const assets = new Map(site.assets.map((a) => [a.id, a]));
  const events = new Map<string, WeekEvent[]>();
  for (const e of run.events) {
    if (!e.blockId || !records.has(e.lotId)) continue;
    const queue = events.get(e.lotId) ?? [];
    queue.push(e);
    events.set(e.lotId, queue);
  }

  function reasons(
    row: InventoryRecord,
    purchase: PurchaseTrace | undefined,
    start: number,
    until: number,
    critical: boolean,
  ) {
    const list: MaterialWaitReason[] = [];
    const history = events.get(row.id) ?? [];
    const arrived = row.deliveryNumber !== undefined && row.arrival <= until;
    const approved = purchase?.approvedAt;
    const reviewLate =
      purchase && approved !== undefined && approved <= until
        ? Math.max(
            0,
            approved -
              Math.max(
                purchase.commitAt,
                purchase.requestedAt ?? purchase.requestAt,
              ),
          )
        : 0;
    function process(visit: WeekProcessRun, stage: "Purchasing" | "Receiving") {
      const blocks = workflows.get(visit.modelId);
      const path = new Set(visit.result.criticalPath);
      const links = new Map(
        visit.result.handovers?.map((h) => [h.step.blockId, h]),
      );
      for (const s of [
        ...visit.result.steps,
        ...(visit.result.handovers?.map((h) => h.step) ?? []),
      ]) {
        const link = links.get(s.blockId);
        const block = link ? undefined : blocks?.get(s.blockId);
        if ((!block && !link) || s.state === "skipped" || s.state === "idle")
          continue;
        const ready = s.ready ?? s.start;
        if (ready === undefined) continue;
        const from = visit.started + ready;
        const to = Math.min(
          until,
          s.end === undefined ? until : visit.started + s.end,
        );
        if (
          to <= from ||
          (to <= start && !(stage === "Purchasing" && reviewLate))
        )
          continue;
        const observed = history.filter(
          (e) => e.blockId === s.blockId && e.start < to && e.end > from,
        );
        const queue = observed.find(
          (e) => e.kind === "staff" || e.kind === "closed" || e.kind === "wait",
        );
        const owner =
          observed.find((e) => e.processOwner)?.processOwner ??
          link?.owner ??
          (block &&
            (block.owner ??
              defaultOwner(block, assets.get(block.assetId ?? ""))));
        // For an unfinished process there is no completed critical path yet.
        // Show only steps still holding up this release at the cutoff.
        const active =
          visit.result.complete &&
          visit.started + visit.result.duration <= until
            ? link
              ? !!link.critical
              : path.has(s.blockId)
            : to === until;
        const detail =
          queue?.label ?? (s.end === undefined ? s.reason : undefined);
        list.push({
          stage,
          label: link?.label ?? block!.name,
          owner,
          ...(block && { modelId: visit.modelId, blockId: s.blockId }),
          start: from,
          end: to,
          critical: critical && active,
          ...(detail && { detail }),
          ...(stage === "Purchasing" &&
            reviewLate > 0 &&
            active &&
            to === approved && { overrun: reviewLate }),
        });
      }
    }
    if (row.approval) process(row.approval, "Purchasing");

    // A shipment starts only after commitment. An overdue approval shifts
    // arrival without creating a second supplier delay of the same size.
    const committed = purchase?.committedAt;
    // Untimed reviews and transport are independent gates. The receiving
    // timestamp already includes the later of them. A blocked review is
    // not evidence of another late truck.
    const approvalEnd = row.approval
      ? row.approval.released
        ? row.approval.started + row.approval.result.duration
        : until
      : start;
    const deliveryStart = Math.max(start, committed ?? approvalEnd);
    const deliveryEnd = arrived ? row.arrival : until;
    if ((!purchase || committed !== undefined) && deliveryEnd > deliveryStart) {
      // Only use elapsed time at cutoff, never tomorrow's simulated arrival.
      const overrun =
        purchase && committed !== undefined
          ? deliveryEnd - committed - (purchase.plannedAt - purchase.commitAt)
          : 0;
      list.push({
        stage: "Delivery",
        label: "Awaiting delivery",
        start: deliveryStart,
        end: deliveryEnd,
        critical: critical && (!reviewLate || overrun > 0),
        ...(overrun > 0 && { overrun }),
      });
    }
    if (row.inspection) process(row.inspection, "Receiving");
    if (!list.length) {
      list.push({
        stage: "Release",
        label: row.reason ?? "Awaiting material release",
        start,
        end: until,
        critical,
      });
    }
    return list.sort((a, b) => a.start - b.start || a.end - b.end);
  }

  const waits: MaterialWait[] = [];
  for (const { lotId, start, end, materialWait: call } of run.events) {
    if (!call || end <= start) continue;
    const { operation, machineId, status, blockingId } = call;
    // The actual issue allocations can differ from the original reservations.
    const ids = new Set(
      lots
        .get(lotId)
        ?.stockUses?.filter((u) => u.operation === operation)
        .map((u) => u.lotId),
    );
    const supplies: MaterialWait["supplies"] = [];
    for (const id of ids) {
      const row = records.get(id);
      if (
        !row ||
        (row.readyAt !== undefined && row.readyAt <= start && id !== blockingId)
      )
        continue;
      const readyAt =
        row.readyAt !== undefined && row.readyAt <= end
          ? row.readyAt
          : undefined;
      const critical =
        status === "held"
          ? id === blockingId
          : status === "pending"
            ? readyAt === undefined
            : readyAt === end;
      supplies.push({
        materialId: row.materialId,
        inventoryId: id,
        readyAt,
        critical,
        ...(id === blockingId && {
          stopReason: row.reason ?? "Shelf life expired",
        }),
        reasons: reasons(
          row,
          purchases.get(id),
          start,
          readyAt ?? end,
          critical,
        ),
      });
    }
    if (supplies.length)
      waits.push({ lotId, machineId, operation, start, end, status, supplies });
  }
  return waits;
}
