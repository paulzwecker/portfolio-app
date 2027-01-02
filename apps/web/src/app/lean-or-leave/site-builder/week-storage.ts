import { isRoom } from "./storage-layout";
import type { Asset } from "./model";
import type { WeekCalendar } from "./week-calendar";
import type { Unit, WeekItem, WeekLot } from "./week-model";

type Hold = {
  lot: WeekLot;
  asset: Asset;
  since: number;
  units: number;
  item?: WeekItem;
  pallet?: Unit;
};
type Allocate = (release: () => void) => void;
type Pending = { need: Hold; allocate: Allocate };

export function sharedHandoff(a: Asset) {
  return (a.kind === "inbound" || a.kind === "outbound") && !a.place?.machineId;
}

// All reservations, including pallet staging, independent rolls,
// inbound loads and opening stock, compete for the same physical capacity.
export function weekStorage(calendar: WeekCalendar) {
  const { result, options, end } = calendar;
  const pending: Pending[] = [];
  const held: Hold[] = [];
  const used = new Map<string, number>();
  // The process owns the physical carriers. Its cancellation and pickup
  // callbacks, not a simultaneous route release, return these reservations.
  const deliveries = new Set<Hold>();
  const waitingDeliveries = new Set<string>();
  function registerHandoff(asset: Asset) {
    // All compatible consumers use one address, even when a material
    // restriction narrows one route to a subset of the available slots.
    result.capacity[asset.id] = Math.max(
      result.capacity[asset.id] ?? 0,
      asset.capacity,
    );
    if (asset.place?.occupied)
      (result.opening ??= Object.create(null))[asset.id] = asset.place.occupied;
  }
  const occupied = (asset: Asset) =>
    (result.opening?.[asset.id] ?? 0) + (used.get(asset.id) ?? 0);
  const free = (asset: Asset) => {
    const shared = result.capacity[asset.id];
    // On a configured room, different routes can have different eligible
    // slot counts. Never overwrite another route's limit on the shared ID.
    const limit =
      sharedHandoff(asset) ||
      asset.kind === "outbound" ||
      asset.storage?.floorSlots !== undefined ||
      (isRoom(asset) && asset.capacity === 0)
        ? Math.min(shared, asset.capacity)
        : shared;
    return Math.max(0, limit - occupied(asset));
  };
  // A forklift may only depart with a committed destination. Never enqueue
  // a callback here: the next attempt must check staffing and the lift again.
  function tryDelivery(lot: WeekLot, asset: Asset, eligible: number) {
    if (
      occupied(asset) >= eligible ||
      free(asset) < 1 ||
      pending.some(
        ({ need }) => need.asset.id === asset.id && need.lot.status === "open",
      )
    ) {
      waitingDeliveries.add(asset.id);
      return;
    }
    const hold = { lot, asset, since: calendar.now, units: 1 };
    deliveries.add(hold);
    used.set(asset.id, (used.get(asset.id) ?? 0) + 1);
    result.peak[asset.id] = Math.max(
      result.peak[asset.id] ?? 0,
      occupied(asset),
    );
    return () => {
      if (!deliveries.delete(hold)) return;
      finish(hold);
      if (calendar.now < end) assign();
    };
  }
  function wait({ lot, since, asset, item, pallet }: Hold) {
    calendar.log(
      lot,
      asset.id,
      "wait",
      "No space available · " + asset.name,
      since,
      lot.end ?? calendar.now,
      item ? { itemId: item.id } : pallet ? { itemIds: [pallet.id] } : {},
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
        if (!options.bypass || sharedHandoff(asset)) queued.add(asset.id);
        i++;
        continue;
      }
      pending.splice(i, 1);
      wait(need);
      const hold = { ...need, since: calendar.now };
      held.push(hold);
      used.set(asset.id, (used.get(asset.id) ?? 0) + units);
      result.peak[asset.id] = Math.max(
        result.peak[asset.id] ?? 0,
        occupied(asset),
      );
      // One lot can stage several loads of different sizes. Each departure
      // releases exactly the slots that its own vehicle reserved.
      allocate(() => {
        if (!held.includes(hold)) return;
        resize(hold, 0);
        if (calendar.now < end) assign();
      });
    }
  }
  function occupy(
    lot: WeekLot,
    asset: Asset,
    allocate: Allocate,
    item?: WeekItem,
    units = item ? 1 : lot.units.length,
    pallet?: Unit,
  ) {
    pending.push({
      need: { lot, asset, since: calendar.now, units, item, pallet },
      allocate,
    });
    assign();
  }
  // Keep the unassigned part of a shared cold shipping reservation
  // separate. The first bundle can be quarantined while others still arrive.
  function shipment(lot: WeekLot, asset: Asset, units: number) {
    let requested = false;
    let reservation: Hold | undefined;
    const queued: Array<() => void> = [];
    return (item: WeekItem, move: () => void) => {
      const assignBundle = () => {
        if (item.removedAt !== undefined || !reservation) return;
        const place = { ...reservation, item, units: 1, since: calendar.now };
        resize(reservation, reservation.units - 1);
        held.push(place);
        used.set(asset.id, (used.get(asset.id) ?? 0) + 1);
        move();
      };
      if (reservation) return assignBundle();
      queued.push(assignBundle);
      if (requested) return;
      requested = true;
      occupy(
        lot,
        asset,
        () => {
          reservation = held.find(
            (h) => h.lot === lot && h.asset === asset && !h.item,
          );
          for (const send of queued.splice(0)) send();
        },
        undefined,
        units,
      );
    };
  }
  function resize(hold: Hold, units: number) {
    if (hold.units === units) return;
    finish(hold);
    if (!units) held.splice(held.indexOf(hold), 1);
    else {
      hold.since = calendar.now;
      hold.units = units;
      used.set(hold.asset.id, (used.get(hold.asset.id) ?? 0) + units);
    }
  }
  // Release only the affected branches. A dock reservation is shared by
  // all surviving rolls, even if its identifying first roll is rejected.
  function isolate(
    lot: WeekLot,
    dock: Asset,
    remaining: number,
    item: WeekItem,
  ) {
    let at: Asset | undefined;
    const rejected = (h: Hold) =>
      h.lot === lot &&
      h.item?.removedAt !== undefined &&
      (h.asset !== dock || dock.kind === "freezer");
    for (let i = pending.length - 1; i >= 0; i--) {
      const { need } = pending[i];
      if (!rejected(need)) continue;
      pending.splice(i, 1);
      wait(need);
      if (need.item === item) at = need.asset;
    }
    for (const h of held.filter(rejected)) resize(h, 0);
    const shared = (h: Hold) =>
      h.lot === lot && h.asset === dock && (dock.kind !== "freezer" || !h.item);
    const unassigned =
      remaining -
      (dock.kind === "freezer"
        ? held.filter(
            (h) => h.lot === lot && h.asset === dock && h.item?.kind === "slit",
          ).length
        : 0);
    const waiting = pending.find((p) => shared(p.need));
    if (waiting) waiting.need.units = unassigned;
    const reserved = held.find(shared);
    if (reserved && reserved.units > unassigned) resize(reserved, unassigned);
    if (calendar.now < end) assign();
    return at;
  }
  function finish({ asset, lot, item, pallet, since, units }: Hold) {
    used.set(asset.id, used.get(asset.id)! - units);
    // A standard route can release a point after process dispatch for this
    // minute. Revisit the calendar before it advances to the next deadline.
    if (
      waitingDeliveries.delete(asset.id) &&
      calendar.now >= 0 &&
      calendar.now < end
    )
      calendar.at(calendar.now, () => {});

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
        asset.kind === "outbound" ||
        lot.plannedSaleKg !== undefined ||
        item?.kind === "slit"
        ? "storage"
        : "thaw",
      item ? label + " · " + item.id : "Reserved · " + units + " slots",
      since,
      calendar.now,
      item
        ? { units, itemId: item.id, stock }
        : pallet
          ? { units, itemIds: [pallet.id] }
          : { units },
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
  function cancel(
    lot: WeekLot,
    itemId?: string,
    quarantine?: { freezer: Asset; outbound: Asset },
  ) {
    let at: Asset | undefined;
    for (let i = pending.length - 1; i >= 0; i--) {
      if (pending[i].need.lot !== lot) continue;
      const { need } = pending.splice(i, 1)[0];
      wait(need);
      if (
        !itemId ||
        need.item?.id === itemId ||
        need.pallet?.id === itemId ||
        (!need.item && !need.pallet && lot.units.some((u) => u.id === itemId))
      )
        at = need.asset;
    }
    for (let i = held.length - 1; i >= 0; i--) {
      const h = held[i];
      if (h.lot !== lot) continue;
      // Even if a lot expires en route, its truck must still unload. The
      // arrival callback returns this slot when the physical trip ends.
      if (h.pallet?.exit !== undefined && h.pallet.arrived === undefined)
        continue;
      if (quarantine && !h.item) {
        // A hold cannot recall a vehicle or make filled containers vanish.
        // Return only the uncommitted part of the cold reservation.
        if (h.asset.id === quarantine.freezer.id) {
          resize(h, lot.units.filter((u) => u.pickup !== undefined).length);
          continue;
        }
        if (h.asset.id === quarantine.outbound.id) continue;
      }
      finish(held.splice(i, 1)[0]);
    }
    if (calendar.now < end) assign();
    return at;
  }
  // The freezer was booked for the whole lot before filling. Only pallets
  // actually loaded onto a departing vehicle relinquish their cold slots.
  function withdrawResin(lot: WeekLot, asset: Asset, units: number) {
    const hold = held.find(
      (h) => h.lot === lot && h.asset.id === asset.id && !h.item,
    );
    if (!hold || hold.units < units)
      throw new Error("Missing resin freezer reservation");
    resize(hold, hold.units - units);
    if (calendar.now < end) assign();
  }
  function clearResin(lot: WeekLot, asset: Asset) {
    for (const h of held.filter(
      (h) => h.lot === lot && h.asset.id === asset.id && !h.item,
    ))
      resize(h, 0);
    if (calendar.now < end) assign();
  }
  function close() {
    for (const h of held) finish(h);
    for (const h of deliveries) finish(h);
    deliveries.clear();
    for (const { need } of pending) {
      need.lot.reason = "No space available · " + need.asset.name;
      wait(need);
    }
  }
  return {
    registerHandoff,
    tryDelivery,
    free,
    occupy,
    shipment,
    release,
    withdraw,
    cancel,
    withdrawResin,
    clearResin,
    isolate,
    close,
  };
}
