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
  exchangeable = false,
) {
  const film = item.kind === "upper" || item.kind === "lower";
  const pair = item.id.slice(lot.id.length + 2);
  const partner =
    film && !exchangeable
      ? lot.id + (item.kind === "upper" ? "-U" : "-O") + pair
      : undefined;
  const ids =
    film && exchangeable
      ? [item.id, lot.id + "-T" + pair]
      : partner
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

// Compare like-for-like throughout Results, Compare and the study record.
// An excluded roll represents planned area. It may never have been produced.
export function tapeOutput(lots: WeekLot[]) {
  const total = {
    handedOver: 0,
    releasedOnExpiredLots: 0,
    partial: 0,
    partialArea: 0,
    affected: 0,
    excludedArea: 0,
  };
  for (const lot of lots) {
    total.handedOver += handedOver(lot);
    if (lot.status === "expired") total.releasedOnExpiredLots += lot.area;
    if (lot.status === "partial") total.partial++;
    total.partialArea += lot.handedOverArea ?? 0;
    if (lot.status === "expired" || lot.rollLosses?.length) total.affected++;
    total.excludedArea +=
      lot.rollLosses?.reduce((sum, loss) => sum + loss.area, 0) ?? 0;
  }
  return total;
}
