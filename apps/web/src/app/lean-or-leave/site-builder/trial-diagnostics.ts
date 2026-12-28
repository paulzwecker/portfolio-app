import type { ReplaySide } from "./monte-carlo-engine";
import { playbackIndex } from "./trial-playback-index";
import { WEEK } from "./week-model";

type Side = Omit<ReplaySide, "draws"> & { warmupWeeks?: number };
export type OrderRecord = {
  id: string;
  due: number;
  status: string;
  completion?: number;
  delay: number;
  area: number;
};
export type BatchRecord = {
  id: string;
  order: string;
  machine?: string;
  start?: number;
  release?: number;
  position?: number;
  area: number;
};
export type Sequence = {
  machine: string;
  lot: string;
  ahead: string;
  laterBy: number;
  earlierRelease?: number;
  areaDelta: number;
};
export type PairEvidence = {
  matched: number;
  earlier: number;
  later: number;
  same: number;
  gained: number;
  missed: number;
  lateA: number;
  lateB: number;
  mixedA: number;
  mixedB: number;
  inversions: number;
  example?: Sequence;
  releasedEarlier: number;
  reachedEarlier: number;
};

// Use playback's stable demand identity, even when a plan releases a job a week earlier.
// Only transient side indexes retain individual events. Workers return bounded counters.
export function observeTrial(side: Side) {
  const { byKey } = playbackIndex(side, true);
  const from = (side.warmupWeeks ?? 0) * WEEK,
    end = side.plans.length * WEEK;
  const machines = new Set(
    side.study.site.assets.filter((a) => a.kind === "mixer").map((a) => a.id),
  );
  const orders = new Map<string, OrderRecord>();
  const batches = new Map<string, BatchRecord>();
  const queues = new Map<string, BatchRecord[]>();
  let mixed = 0;
  for (const [key, row] of byKey) {
    const { order, lot, status, events } = row;
    const id = key.slice(0, key.length - (lot.id.length - order.id.length));
    const area = from
      ? lot.items.reduce(
          (v, item) =>
            item.kind === "slit" &&
            item.release !== undefined &&
            item.release > from
              ? v + item.area
              : v,
          0,
        )
      : lot.area;
    if (order.due > from) {
      const o = orders.get(id) ?? {
        id,
        due: order.due,
        status,
        delay: 0,
        area: 0,
      };
      if ((status === "On time" || status === "Late") && lot.end !== undefined)
        o.completion = Math.max(o.completion ?? 0, lot.end);
      o.delay = Math.max(0, (o.completion ?? end) - o.due);
      o.area += area;
      orders.set(id, o);
    }
    const batch: BatchRecord = { id: key, order: id, area };
    batches.set(key, batch);
    let started = false;
    for (const e of events) {
      if (
        e.processStage === "receiving" &&
        e.processOwner === "Lab" &&
        e.kind !== "staff" &&
        e.kind !== "wait" &&
        e.kind !== "closed" &&
        e.end > from
      )
        batch.release = Math.max(batch.release ?? 0, e.end);
      if (
        !started &&
        e.kind === "work" &&
        !e.processStage &&
        !e.maintenance &&
        !e.signal &&
        machines.has(e.assetId)
      ) {
        started = true;
        if (e.start < from) continue;
        batch.start = e.start;
        batch.machine = e.assetId;
        const q = queues.get(e.assetId) ?? [];
        q.push(batch);
        queues.set(e.assetId, q);
      }
    }
    if (lot.batchEnd !== undefined && lot.batchEnd > from) mixed++;
  }
  for (const q of queues.values())
    q.sort((a, b) => a.start! - b.start!).forEach((v, i) => {
      v.position = i;
    });
  return { orders, batches, queues, mixed };
}

type Observed = ReturnType<typeof observeTrial>;
export function compareTrials(
  a: Observed,
  b: Observed,
): PairEvidence | undefined {
  if (a.orders.size !== b.orders.size || !a.orders.size) return;
  const stats: PairEvidence = {
    matched: a.orders.size,
    earlier: 0,
    later: 0,
    same: 0,
    gained: 0,
    missed: 0,
    lateA: 0,
    lateB: 0,
    mixedA: a.mixed,
    mixedB: b.mixed,
    inversions: 0,
    releasedEarlier: 0,
    reachedEarlier: 0,
  };
  for (const [id, x] of a.orders) {
    const y = b.orders.get(id);
    if (!y || x.due !== y.due) return;
    if (x.completion !== undefined && y.completion !== undefined) {
      if (x.completion === y.completion) stats.same++;
      else if (y.completion < x.completion) stats.earlier++;
      else stats.later++;
    }
    if (x.due <= 0) continue;
    if (x.status === "On time" && y.status !== "On time") stats.missed++;
    if (x.status !== "On time" && y.status === "On time") stats.gained++;
    stats.lateA += x.delay;
    stats.lateB += y.delay;
  }
  // Track reversals in one pass. Find the first overtaking batch only for
  // the highlighted case. A reversal alone does not prove a cause.
  let score = -Infinity;
  for (const [machine, q] of b.queues) {
    let high = -1,
      ahead: string | undefined;
    for (const y of q) {
      const x = a.batches.get(y.id);
      if (!x || x.machine !== machine || x.position === undefined) continue;
      const earlierRelease =
        x.release !== undefined && y.release !== undefined
          ? x.release - y.release
          : undefined;
      const laterBy = y.start! - x.start!;
      if (earlierRelease !== undefined && earlierRelease > 0) {
        stats.releasedEarlier++;
        if (laterBy < 0) stats.reachedEarlier++;
      }
      if (high > x.position && ahead && laterBy > 0) {
        stats.inversions++;
        const areaDelta = y.area - x.area;
        const weight =
          (areaDelta < 0 ? 2 : 0) +
          (earlierRelease && earlierRelease > 0 ? 1 : 0) +
          laterBy / (laterBy + 1);
        if (weight > score) {
          score = weight;
          stats.example = {
            machine,
            lot: x.id,
            ahead,
            laterBy,
            earlierRelease,
            areaDelta,
          };
        }
      }
      if (x.position > high) {
        high = x.position;
        ahead = y.id;
      }
    }
  }
  if (stats.example) {
    const { machine, lot } = stats.example;
    const before = a.batches.get(lot)!.position!;
    for (const entry of b.queues.get(machine)!) {
      if (entry.id === lot) break;
      const prev = a.batches.get(entry.id);
      if (prev?.machine === machine && prev.position! > before) {
        stats.example.ahead = entry.id;
        break;
      }
    }
  }
  return stats;
}
