import { WEEK, type WeekLot, type WeekResult } from "./week-model";
import type { PlanningReport } from "./production-plan";

const categories = ["resin", "film", "tape", "finished"] as const;
type Stock = (typeof categories)[number];

// Build exact change points from actual arrivals and departures. Cold
// reservations can continue beyond a quality hold while loads arrive.
export function stockHistory(run: WeekResult, freezer: string, week: number) {
  const from = (week - 1) * WEEK,
    to = from + WEEK;
  const changes = new Map<number, Record<Stock | "booked", number>>();
  function add(t: number, kind: Stock | "booked", n: number) {
    const row = changes.get(t) ?? {
      resin: 0,
      film: 0,
      tape: 0,
      finished: 0,
      booked: 0,
    };
    row[kind] += n;
    changes.set(t, row);
  }
  const opening = run.opening?.[freezer] ?? 0;
  add(from, "booked", opening);
  add(to, "resin", 0);
  const lots = new Map(run.lots.map((l) => [l.id, l]));
  for (const e of run.events) {
    if (
      e.kind !== "storage" ||
      e.assetId !== freezer ||
      e.end <= from ||
      e.start >= to
    )
      continue;
    // A reservation consumes capacity even before the load arrives.
    add(Math.max(from, e.start), "booked", e.units ?? 0);
    add(Math.min(to, e.end), "booked", -(e.units ?? 0));
    const lot = lots.get(e.lotId);
    if (!lot) continue;
    const loads = e.stock
      ? lot.items.filter((r) => r.id === e.itemId)
      : lot.units;
    for (const row of loads) {
      if (row.frozen === undefined) continue;
      const start = Math.max(from, e.start, row.frozen),
        end = Math.min(to, row.exit ?? e.end, e.end);
      if (start >= end) continue;
      add(start, e.stock ?? "resin", 1);
      add(end, e.stock ?? "resin", -1);
    }
  }
  const time = [...changes.keys()].sort((a, b) => a - b);
  const current = { resin: 0, film: 0, tape: 0, finished: 0 };
  let booked = 0,
    peakBooked = 0,
    peak = 0,
    peakAt = from,
    minutes = 0;
  const spans = time.slice(0, -1).map((start, i) => {
    const end = time[i + 1];
    booked += changes.get(start)!.booked;
    peakBooked = Math.max(peakBooked, booked);
    let level = 0;
    const segments = categories.map((kind) => {
      current[kind] += changes.get(start)![kind];
      level += current[kind];
      return { kind, level, units: current[kind] };
    });
    if (level > peak) {
      peak = level;
      peakAt = start;
    }
    minutes += level * (end - start);
    return { start: start - from, end: end - from, segments, booked };
  });
  return {
    spans,
    peak,
    peakAt: peakAt - from,
    average: minutes / WEEK,
    opening,
    peakBooked,
  };
}

// The lead is measured before thawing and transport. A second timestamp
// distinguishes late production from a pair held up on its way to the line.
export type PairMargin = {
  step: string;
  target: number;
  release?: number;
  available?: number;
};
export function filmPairTimes(lot: WeekLot, step: string) {
  const films = ["O", "U"].map((side) =>
    lot.items.find((r) => r.id === lot.id + "-" + side + step.slice(1)),
  );
  const last = (key: "release" | "available") => {
    const a = films[0]?.[key],
      b = films[1]?.[key];
    if (a !== undefined && b !== undefined) return Math.max(a, b);
  };
  return { release: last("release"), available: last("available") };
}
export function filmMargins(report: PlanningReport) {
  const lots = new Map(report.run.lots.map((l) => [l.id, l]));
  const margins = new Map<string, PairMargin[]>();
  for (const op of report.operations) {
    if (!op.booked || !/^T\d+$/.test(op.step)) continue;
    const lot = lots.get(op.lotId);
    if (!lot) continue;
    const list = margins.get(lot.id) ?? [];
    list.push({
      step: op.step,
      target: op.plannedStart,
      ...filmPairTimes(lot, op.step),
    });
    margins.set(lot.id, list);
  }
  return margins;
}

export function awaitingCollection(lots: WeekLot[], at: number) {
  let area = 0,
    kg = 0;
  for (const lot of lots) {
    if (lot.end !== undefined && lot.end <= at) continue;
    for (const row of lot.items)
      if (
        row.kind === "slit" &&
        row.release !== undefined &&
        row.release <= at &&
        (row.removedAt === undefined || row.removedAt > at)
      )
        area += row.area;
    if (
      lot.plannedSaleKg &&
      lot.labEnd !== undefined &&
      lot.labEnd <= at &&
      (!lot.filling || (lot.ready !== undefined && lot.ready <= at))
    )
      kg += lot.plannedSaleKg;
  }
  return { area, kg };
}
