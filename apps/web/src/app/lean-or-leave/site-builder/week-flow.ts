import { SAT22, SUN22, minutes, type WeekCalendar } from "./week-calendar";
import { HANDLING_MINUTES, type PickupWindow } from "./week-logistics";
import { defaultPickupEarlyHours, defaultPickupHour } from "./flow-settings";
import type { Asset, Material } from "./model";
import {
  WEEK,
  type WeekItem,
  type WeekLot,
  type WeekOptions,
} from "./week-model";
import type { weekStorage } from "./week-storage";

// The pickup cadence is anchored to a Monday hour in the plant calendar.
// During shutdown skip unavailable slots without changing the cadence.
export function collectionTime(
  ready: number,
  due: number,
  options: WeekOptions,
) {
  const interval = (options.pickupHours ?? 0) * 60;
  if (!interval) return ready;
  // Minute zero is Monday 06:00. An earlier anchor stays on the same
  // grid even when the first slot was before the simulation started.
  const anchor = ((options.pickupHour ?? defaultPickupHour) - 6) * 60;
  const early = (options.pickupEarlyHours ?? defaultPickupEarlyHours) * 60;
  const nextSlot = (time: number) =>
    anchor + Math.ceil((time - anchor) / interval) * interval;
  let at = nextSlot(Math.max(ready, due - early));
  while (!options.logistics24 && at % WEEK >= SAT22 && at % WEEK < SUN22)
    at = nextSlot(at - (at % WEEK) + SUN22);
  return at;
}

// Walk the dispatch calendar backwards. Thawing itself can span a shift
// closure. Only driving and handling require staffed minutes.
export function latestTransfer(
  arrival: number,
  work: number,
  options: WeekOptions,
) {
  if (options.logistics24) return arrival - work;
  while (arrival > 0 && work > 0) {
    const week = Math.floor((arrival - 1) / WEEK) * WEEK;
    if (arrival > week + SAT22 && arrival <= week + SUN22) {
      arrival = week + SAT22;
      continue;
    }
    const take = Math.min(
      work,
      arrival - (arrival > week + SUN22 ? week + SUN22 : week),
    );
    arrival -= take;
    work -= take;
  }
  return arrival - work;
}
// Plan both legs separately. Thawing is continuous, but the journey from
// the thawing area to the machine needs its own staffed driving window.
// An empty approach is an allowance only. The fleet still determines the
// actual departure, pickup and arrival of each load.
export function thawRequest(
  target: number,
  withdrawal: number,
  feed: number,
  material: Material,
  slots: number,
  options: WeekOptions,
) {
  const dynamic = options.dynamicLogistics;
  const fleet = dynamic
    ? Math.min(options.vehicles, options.drivers ?? options.vehicles)
    : options.vehicles;
  const waves = Math.ceil(slots / (options.vehicleSlots * fleet));
  const approach = minutes(options.returnMinutes);
  const journey = (travel: number) =>
    waves *
      (minutes(travel) + (dynamic ? 2 * HANDLING_MINUTES + approach : 0)) +
    (dynamic ? 0 : (waves - 1) * approach);
  const stage = latestTransfer(
    target,
    dynamic ? journey(feed) : minutes(feed),
    options,
  );
  return Math.max(
    0,
    latestTransfer(
      stage - minutes((material.thaw + material.warm) * 60),
      journey(withdrawal),
      options,
    ),
  );
}

export function dispatchWindow(
  ready: number,
  due: number,
  travel: number,
  loadsByOrigin: number[],
  options: WeekOptions,
  mode: "pallets" | "rolls",
  earliestSlot = 0,
  lead = 0,
) {
  if (!options.pickupHours)
    return { request: ready, latest: ready, slot: ready };
  const fleet = options.dynamicLogistics
    ? Math.min(options.vehicles, options.drivers ?? options.vehicles)
    : options.vehicles;
  // A vehicle cannot combine rolls from the freezer and the slitter
  // on a single point-to-point trip.
  const trips = loadsByOrigin.reduce(
    (sum, n) => sum + Math.ceil(n / options.vehicleSlots),
    0,
  );
  const waves =
    mode === "rolls" && !options.dynamicLogistics
      ? 1
      : Math.ceil(trips / fleet);
  // The initial empty approach can be skipped if a vehicle is already
  // here. Each subsequent trip requires it. Request the vehicle early,
  // but do not discard a feasible slot just because of that allowance.
  const approach = minutes(options.returnMinutes);
  const work =
    waves *
      (minutes(travel) +
        (options.dynamicLogistics ? 2 * HANDLING_MINUTES : 0)) +
    (waves - 1) * approach;
  const slot = collectionTime(
    Math.max(earliestSlot, ready + work),
    due,
    options,
  );
  const latest = latestTransfer(slot, work, options);
  const request = Math.max(
    ready,
    latestTransfer(
      slot,
      work + (options.dynamicLogistics ? approach : 0) + lead,
      options,
    ),
  );
  return { request, latest, slot };
}
export function stagingTime(...args: Parameters<typeof dispatchWindow>) {
  return dispatchWindow(...args).request;
}
type Call = () => void;
export function rollFlow(
  calendar: WeekCalendar,
  storage: ReturnType<typeof weekStorage>,
  lot: WeekLot,
  freezer: Asset,
  thaw: Asset,
  after: (delay: number, call: Call) => void,
  expire: (row: WeekItem) => void,
) {
  const { options } = calendar;
  function move(
    from: Asset,
    to: Asset,
    row: WeekItem | undefined,
    travel: number,
    done: Call,
    depart: Call = () => {},
    units = 1,
    rolls = row ? [row] : undefined,
    window?: PickupWindow,
  ) {
    const label = (row?.id ?? lot.id) + " → " + to.name;
    const loads = options.dynamicLogistics
      ? Math.ceil(units / options.vehicleSlots)
      : 1;
    let sent = 0,
      received = 0;
    for (let i = 0; i < loads; i++) {
      const load = options.dynamicLogistics
        ? Math.min(options.vehicleSlots, units - i * options.vehicleSlots)
        : units;
      if (options.dynamicLogistics) {
        calendar.service(
          lot,
          "logistics",
          from,
          options.vehicles,
          travel,
          label,
          () => {
            if (++received === loads) done();
          },
          {
            from: from.id,
            to: to.id,
            units: load,
            window,
            rolls: rolls?.slice(
              i * options.vehicleSlots,
              i * options.vehicleSlots + load,
            ),
            resin: row ? undefined : true,
            depart: () => {
              if (++sent === loads) depart();
            },
          },
          row?.id,
        );
      } else {
        depart();
        calendar.log(
          lot,
          from.id,
          "move",
          row ? label : "To film line",
          calendar.now,
          calendar.now + minutes(travel),
          { itemId: row?.id, from: from.id, to: to.id, units: load },
        );
        after(travel, done);
      }
    }
  }
  function freeze(from: Asset, row: WeekItem, travel: number, stored: Call) {
    storage.occupy(
      lot,
      freezer,
      () =>
        move(from, freezer, row, travel, () => {
          row.frozen = calendar.now;
          stored();
        }),
      row,
    );
  }
  function take(row: WeekItem) {
    row.exit = calendar.now;
    row.expires += row.exit - row.frozen!;
    storage.release(lot, freezer, row);
    expire(row);
  }
  // Working backwards affects only the request time. The actual departure
  // still needs a free thawing slot, a vehicle and a driver.
  function supply(
    from: Asset,
    to: Asset,
    row: WeekItem,
    material: Material,
    travel: number,
    target: number | undefined,
    done: Call,
    inbound?: Asset,
  ) {
    const stage = (start: Call) =>
      inbound ? storage.occupy(lot, inbound, start, row) : start();
    const arrive = () => {
      row.available = calendar.now;
      done();
    };
    if (
      !options.rollBuffers ||
      target === undefined ||
      target <= calendar.now + travel
    ) {
      stage(() => move(from, to, row, travel, arrive));
      return;
    }
    const warm = minutes((material.thaw + material.warm) * 60);
    freeze(from, row, travel, () => {
      const request = thawRequest(target, travel, travel, material, 1, options);
      after(Math.max(options.coldMinutes, request - calendar.now), () => {
        storage.occupy(
          lot,
          thaw,
          () =>
            move(
              freezer,
              thaw,
              row,
              travel,
              () => {
                after(warm, () =>
                  stage(() =>
                    move(thaw, to, row, travel, arrive, () =>
                      storage.release(lot, thaw, row),
                    ),
                  ),
                );
              },
              () => take(row),
            ),
          row,
        );
      });
    });
  }
  return { move, freeze, take, supply };
}
