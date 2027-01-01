import { carries } from "./week-cargo";
import type { WeekEvent, WeekLot } from "./week-model";
import { delay } from "./week-review";

export const stages = {
  resin: "Resin",
  film: "Film",
  tape: "Master rolls",
  slit: "Slit tapes",
  unknown: "Unlinked",
};
export type OuttimeStage = keyof typeof stages;

export function lotBalance(lots: WeekLot[]) {
  const count = { open: 0, blocked: 0, complete: 0, partial: 0, expired: 0 };
  for (const lot of lots) count[lot.status]++;
  return count;
}

// A partial lot can have multiple independent expiries. An unmatched
// film is unavailable for its pair, but did not itself run out of time.
export function expiryRecord(
  lot: WeekLot,
  events: WeekEvent[],
  selected?: string,
) {
  const id = selected ?? lot.expiredItemId ?? lot.rollLosses?.[0]?.itemId;
  const loss = lot.rollLosses?.find((x) => x.itemId === id);
  if (!loss && (lot.status !== "expired" || id !== lot.expiredItemId)) return;
  const at = loss?.at ?? lot.end;
  const event = events.find(
    (e) =>
      e.kind === "loss" &&
      e.scrapKg === undefined &&
      e.lotId === lot.id &&
      (at === undefined || e.start === at) &&
      (id === undefined || id === e.itemId),
  );
  const item = lot.items.find((i) => i.id === id);
  const unit = lot.units.find((u) => u.id === id);
  const row = item ?? unit;
  const stage: OuttimeStage = item
    ? item.kind === "upper" || item.kind === "lower"
      ? "film"
      : item.kind
    : unit
      ? "resin"
      : "unknown";
  const made = unit ? lot.batchEnd : item?.at;
  const release = unit ? lot.labEnd : item?.release;
  const frozen = row?.frozen;
  const exit = row?.exit;
  // This is the exposure on the identified step only. A shorter remaining
  // budget inherited from its inputs can expire before its own full limit.
  const cold =
    at !== undefined && frozen !== undefined && frozen <= at
      ? Math.max(0, Math.min(at, exit ?? at) - frozen)
      : 0;
  const warm =
    at !== undefined && made !== undefined
      ? Math.max(0, at - made - cold)
      : undefined;
  const storage = !row
    ? "Unknown"
    : unit?.pickup !== undefined &&
        at !== undefined &&
        unit.pickup <= at &&
        (frozen === undefined || frozen > at)
      ? "In transit"
      : frozen === undefined
        ? "No freezer entry"
        : exit === undefined
          ? "In freezer"
          : "After retrieval";
  // A sibling may be waiting in a different queue. Only describe a
  // recorded concurrent wait for this load or a lot-wide pickup window.
  const wait = events.find(
    (e) =>
      e.lotId === lot.id &&
      at !== undefined &&
      e.start < at &&
      at <= e.end &&
      delay(e) &&
      ((id !== undefined && carries(e, id)) ||
        (e.label === "Customer pickup window" && lot.shipReady !== undefined)),
  );
  return {
    lot,
    loss,
    event,
    stage,
    id,
    at,
    made,
    release,
    storage,
    frozen,
    exit,
    warm,
    wait,
  };
}

export function outtimeReview(
  lots: WeekLot[],
  activity: Map<string, WeekEvent[]>,
) {
  const rows = lots
    .flatMap((lot) => {
      const items = new Set(lot.rollLosses?.map((loss) => loss.itemId));
      if (lot.status === "expired" && lot.expiredItemId)
        items.add(lot.expiredItemId);
      const events = activity.get(lot.id) ?? [];
      return (items.size ? [...items] : [undefined]).flatMap((id) => {
        const row = expiryRecord(lot, events, id);
        return row ? [row] : [];
      });
    })
    .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  const counts = { resin: 0, film: 0, tape: 0, slit: 0, unknown: 0 };
  for (const row of rows) counts[row.stage]++;
  return { rows, counts };
}
