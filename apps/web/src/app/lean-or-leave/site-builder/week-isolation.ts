import type { WeekItem, WeekLot } from "./week-model";

// Operation IDs are local to the physical lot. Reject one film pair before
// impregnation, or one branch of a split tape run after impregnation.
export function stoppedAt(lot: WeekLot, itemId?: string) {
  return itemId
    ? lot.rollLosses?.find((loss) => loss.ids.includes(itemId))?.at
    : undefined;
}
export function stopped(lot: WeekLot, itemId?: string) {
  return stoppedAt(lot, itemId) !== undefined;
}

export function isolate(
  lot: WeekLot,
  item: WeekItem,
  at: number,
  rolls: number,
  areaPerBundle: number,
) {
  const film = item.kind === "upper" || item.kind === "lower";
  const pair = item.id.slice(lot.id.length + 2);
  const partner = film
    ? lot.id + (item.kind === "upper" ? "-U" : "-O") + pair
    : undefined;
  const ids = partner
    ? [item.id, partner, lot.id + "-T" + pair]
    : item.kind === "tape"
      ? [item.id, item.id + "-S"]
      : [item.id];
  for (const row of lot.items) if (ids.includes(row.id)) row.removedAt = at;
  const bundles = film ? rolls : 1;
  (lot.rollLosses ??= []).push({
    ids,
    itemId: item.id,
    at,
    bundles,
    area: bundles * areaPerBundle,
  });
  return { partner, bundles };
}

export function handedOver(lot: WeekLot) {
  return lot.handedOverArea ?? (lot.status === "complete" ? lot.area : 0);
}
