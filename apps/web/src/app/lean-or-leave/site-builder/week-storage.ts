import type { Asset } from "./model";
import type { WeekCalendar } from "./week-calendar";
import type { WeekItem, WeekLot } from "./week-model";

type Hold = {
  lot: WeekLot;
  asset: Asset;
  since: number;
  units: number;
  item?: WeekItem;
};
type Pending = { need: Hold; allocate: () => void };

// Resin moves as a lot, rolls independently. All reservations, including
// inbound loads and opening stock, compete for the same physical capacity.
export function weekStorage(calendar: WeekCalendar) {
  const { result, options, end } = calendar;
  const pending: Pending[] = [];
  const held: Hold[] = [];
  const used = new Map<string, number>();
  const free = (asset: Asset) =>
    result.capacity[asset.id] -
    (result.opening?.[asset.id] ?? 0) -
    (used.get(asset.id) ?? 0);
  function wait({ lot, since, asset, item }: Hold) {
    calendar.log(
      lot,
      asset.id,
      "wait",
      "No space available · " + asset.name,
      since,
      lot.end ?? calendar.now,
      item ? { itemId: item.id } : {},
    );
  }
  function assign() {
    const queued = new Set<string>();
    for (let i = 0; i < pending.length;) {
      const { need, allocate } = pending[i];
      const { asset, lot, units } = need;
      if (lot.status !== "open") {
        pending.splice(i, 1);
        continue;
      }
      if (queued.has(asset.id) || free(asset) < units) {
        if (!options.bypass) queued.add(asset.id);
        i++;
        continue;
      }
      pending.splice(i, 1);
      wait(need);
      held.push({ ...need, since: calendar.now });
      used.set(asset.id, (used.get(asset.id) ?? 0) + units);
      result.peak[asset.id] = Math.max(
        result.peak[asset.id] ?? 0,
        result.capacity[asset.id] - free(asset),
      );
      allocate();
    }
  }
  function occupy(
    lot: WeekLot,
    asset: Asset,
    allocate: () => void,
    item?: WeekItem,
    units = item ? 1 : lot.units.length,
  ) {
    pending.push({
      need: { lot, asset, since: calendar.now, units, item },
      allocate,
    });
    assign();
  }
  // Reserve the entire shipment on the first request. Each released
  // bundle takes one of these places, so that two partial lots cannot
  // permanently block each other at a shared shipping freezer.
  function shipment(lot: WeekLot, asset: Asset, units: number) {
    let first: WeekItem | undefined;
    let reservation: Hold | undefined;
    const queued: Array<() => void> = [];
    return (item: WeekItem, move: () => void) => {
      const assignBundle = () => {
        if (item !== first) {
          reservation!.units--;
          held.push({ ...reservation!, item, units: 1 });
        }
        move();
      };
      if (reservation) return assignBundle();
      queued.push(assignBundle);
      if (first) return;
      first = item;
      occupy(
        lot,
        asset,
        () => {
          reservation = held.find(
            (h) => h.lot === lot && h.asset === asset && h.item === first,
          )!;
          for (const send of queued.splice(0)) send();
        },
        first,
        units,
      );
    };
  }
  function finish({ asset, lot, item, since, units }: Hold) {
    used.set(asset.id, used.get(asset.id)! - units);
    const stock =
      item?.kind === "slit"
        ? "finished"
        : item?.kind === "tape"
          ? "tape"
          : "film";
    const label =
      stock === "film"
        ? "Film"
        : stock === "tape"
          ? "Master roll"
          : "Finished goods";
    calendar.log(
      lot,
      asset.id,
      asset.kind === "freezer" ||
        asset.kind === "inbound" ||
        lot.plannedSaleKg !== undefined ||
        item?.kind === "slit"
        ? "storage"
        : "thaw",
      item ? label + " · " + item.id : "Reserved · " + units + " slots",
      since,
      calendar.now,
      item ? { units, itemId: item.id, stock } : { units },
    );
  }
  function release(lot: WeekLot, asset: Asset, item?: WeekItem) {
    const index = held.findIndex(
      (h) => h.lot === lot && h.asset.id === asset.id && h.item === item,
    );
    if (index < 0) return;
    finish(held.splice(index, 1)[0]);
    if (calendar.now < end) assign();
  }
  // Withdraw a single request only while it is still queued. A load that
  // already has space booked must finish its journey before being shipped.
  function withdraw(lot: WeekLot, asset: Asset, item?: WeekItem) {
    const index = pending.findIndex(
      ({ need }) =>
        need.lot === lot && need.asset === asset && need.item === item,
    );
    if (index < 0) return false;
    wait(pending.splice(index, 1)[0].need);
    // A withdrawn FIFO head may have blocked a smaller load that fits now.
    if (calendar.now < end) assign();
    return true;
  }
  function cancel(lot: WeekLot, itemId?: string) {
    let at: Asset | undefined;
    for (let i = pending.length - 1; i >= 0; i--) {
      if (pending[i].need.lot !== lot) continue;
      const { need } = pending.splice(i, 1)[0];
      wait(need);
      if (
        !itemId ||
        need.item?.id === itemId ||
        (!need.item && lot.units.some((u) => u.id === itemId))
      )
        at = need.asset;
    }
    for (let i = held.length - 1; i >= 0; i--) {
      if (held[i].lot === lot) finish(held.splice(i, 1)[0]);
    }
    if (calendar.now < end) assign();
    return at;
  }
  function close() {
    for (const h of held) finish(h);
    for (const { need } of pending) {
      need.lot.reason = "No space available · " + need.asset.name;
      wait(need);
    }
  }
  return { free, occupy, shipment, release, withdraw, cancel, close };
}
