import type { ReplaySide } from "./monte-carlo-engine";
import {
  WEEK,
  weeklyOrderId,
  type WeekEvent,
  type WeekLot,
  type WeekOrder,
} from "./week-model";
import { delay, statusOf } from "./week-review";

export type PlaybackLot = {
  key: string;
  order: WeekOrder;
  status: ReturnType<typeof statusOf>;
  lot: WeekLot;
  events: WeekEvent[];
  longest?: WeekEvent;
};

function indexBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

export function playbackWeek(time: number, weeks: number) {
  return Math.min(weeks, Math.floor(time / WEEK) + 1);
}

// Events may span several weeks. Keep the original objects for map focus,
// including instantaneous loss records exactly at the simulation cutoff.
export function eventsInWeek(events: WeekEvent[], week: number, weeks: number) {
  const from = (week - 1) * WEEK;
  return events.filter(
    (e) =>
      (e.start < week * WEEK || (week === weeks && e.start === week * WEEK)) &&
      (e.end > from || e.start === from),
  );
}

export function playbackIndex(
  {
    plans,
    run,
    orderIds,
    usesOrderIds,
  }: Pick<ReplaySide, "plans" | "orderIds" | "usesOrderIds"> & {
    run: Pick<ReplaySide["run"], "lots" | "events">;
  },
  compact = false,
) {
  const weeks = plans.map((_, i) => ({
    number: i + 1,
    missed: 0,
    due: 0,
    rows: [] as PlaybackLot[],
  }));
  const lots = indexBy(run.lots, (lot) => lot.orderId);
  const events = indexBy(run.events, (event) => event.lotId);
  const byKey = new Map<string, PlaybackLot>();
  const byId = new Map<string, PlaybackLot>();
  for (const [i, plan] of plans.entries()) {
    for (const original of plan.orders) {
      // A backlog decision can move a scheduled order into another week.
      // Compare by demand identity even if the run used scheduled IDs.
      const id =
        weeks.length === 1 ? original.id : weeklyOrderId(i, original.id);
      const demand = orderIds.get(id) ?? id;
      const order = {
        ...original,
        id: usesOrderIds ? demand : id,
        due: original.due + i * WEEK,
        release: original.release + i * WEEK,
      };
      const batches = lots.get(order.id) ?? [];
      const status = statusOf(order, batches);
      // A deadline exactly at the cutoff belongs to the ending week.
      const due = weeks[Math.ceil(order.due / WEEK) - 1];
      if (due) {
        due.due++;
        if (status !== "On time") due.missed++;
      }
      for (const lot of batches) {
        const key = demand + lot.id.slice(order.id.length);
        const row: PlaybackLot = {
          key,
          order,
          lot,
          status,
          events: events.get(lot.id) ?? [],
        };
        byKey.set(key, row);
        byId.set(lot.id, row);
        if (compact) continue;
        const visible = new Set([weeks[i]]);
        if (due) visible.add(due);
        for (const e of row.events) {
          const first = playbackWeek(e.start, weeks.length);
          const last = Math.min(
            weeks.length,
            Math.max(first, Math.ceil(e.end / WEEK)),
          );
          for (let w = first; w <= last; w++) visible.add(weeks[w - 1]);
          if (
            delay(e) &&
            e.plannedAt === undefined &&
            e.end > e.start &&
            (!row.longest ||
              e.end - e.start > row.longest.end - row.longest.start)
          )
            row.longest = e;
        }
        for (const w of visible) w.rows.push(row);
      }
    }
  }
  for (const w of weeks) {
    const priority = ({ order, status, lot }: PlaybackLot) => {
      if (status === "On time") return 3;
      if (Math.ceil(order.due / WEEK) !== w.number) return 2;
      return lot.status === "complete" &&
        lot.end !== undefined &&
        lot.end <= order.due
        ? 1
        : 0;
    };
    w.rows.sort(
      (a, b) => priority(a) - priority(b) || a.order.due - b.order.due,
    );
  }
  const first =
    weeks.find((w) => w.missed) ?? weeks.find((w) => w.rows.length) ?? weeks[0];
  return { weeks, first, byKey, byId };
}
