import { concurrentVehicles } from "./resource-capacity";
import { sourceId } from "./storage-uses";
import { pullWhenReady } from "./week-pull";
import { travelTime } from "./week-travel";
import { SAT22, SUN22, minutes, type WeekCalendar } from "./week-calendar";
import {
  HANDLING_MINUTES,
  type Load,
  type PickupWindow,
} from "./week-logistics";
import { defaultPickupEarlyHours, defaultPickupHour } from "./flow-settings";
import type { Asset, Material, Recipe } from "./model";
import {
  WEEK,
  type FilmRun,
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
  thawCapacity?: number,
) {
  const dynamic = options.dynamicLogistics;
  const fleet = concurrentVehicles(options);
  const approach = minutes(options.returnMinutes);
  const journey = (travel: number, count: number) => {
    const waves = Math.ceil(count / (options.vehicleSlots * fleet));
    return (
      waves *
        (minutes(travel) + (dynamic ? 2 * HANDLING_MINUTES + approach : 0)) +
      (dynamic ? 0 : (waves - 1) * approach)
    );
  };
  // Size the first request for successive groups sharing the same thaw
  // space. This is a conservative allowance, not an actual slot booking.
  const capacity = Math.max(1, thawCapacity ?? slots);
  const conditioning =
    thawCapacity === undefined
      ? minutes((material.thaw + material.warm) * 60)
      : minutes(material.thaw * 60) + minutes(material.warm * 60);
  let at = target;
  for (let n = slots; n > 0 && at > 0;) {
    const count = n % capacity || capacity;
    // A static truck must return before serving the next group. On the
    // first leg its return overlaps conditioning, except across a shutdown.
    const returns = !dynamic && thawCapacity !== undefined;
    const stage = latestTransfer(
      returns && n < slots ? latestTransfer(at, approach, options) : at,
      dynamic || thawCapacity !== undefined
        ? journey(feed, count)
        : minutes(feed),
      options,
    );
    at = latestTransfer(
      returns
        ? Math.min(
            stage - conditioning,
            latestTransfer(stage, approach, options),
          )
        : stage - conditioning,
      journey(withdrawal, count),
      options,
    );
    n -= count;
  }
  return Math.max(0, at);
}

export type DispatchTravel = number | [cold: number, direct: number];

export function dispatchWindow(
  ready: number,
  due: number,
  travel: DispatchTravel,
  loadsByOrigin: number[],
  options: WeekOptions,
  mode: "pallets" | "rolls",
  earliestSlot = 0,
  lead = 0,
) {
  if (!options.pickupHours)
    return { request: ready, latest: ready, slot: ready };
  const fleet = concurrentVehicles(options);
  // A vehicle cannot combine rolls from the freezer and the slitter
  // on a single point-to-point trip.
  const trips = loadsByOrigin.map((n) => Math.ceil(n / options.vehicleSlots));
  const waves =
    mode === "rolls" && !options.dynamicLogistics
      ? 1
      : Math.ceil(trips.reduce((a, b) => a + b, 0) / fleet);
  // A single vehicle drives each trip in turn. Parallel trips share a
  // window. Reserve time for the longer drive in every wave it can affect,
  // since dispatch priority may change which trips start together.
  const [cold, direct] = typeof travel === "number" ? [travel, travel] : travel;
  const longer = Math.min(waves, trips[cold > direct ? 0 : 1] ?? 0);
  const driving =
    longer * minutes(Math.max(cold, direct)) +
    (waves - longer) * minutes(Math.min(cold, direct));
  // The initial empty approach can be skipped if a vehicle is already
  // here. Each subsequent trip requires it. Request the vehicle early,
  // but do not discard a feasible slot just because of that allowance.
  const approach = minutes(options.returnMinutes);
  const work =
    driving +
    waves * (options.dynamicLogistics ? 2 * HANDLING_MINUTES : 0) +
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

// This bundle is still waiting for freezer space. Until a slot opens it
// must be possible to stage it directly, even if all other bundles freeze.
// Once the split is known, bookShipment prices the actual trips again.
export function stagingTime(
  ready: number,
  due: number,
  travel: [cold: number, direct: number],
  bundles: number,
  options: WeekOptions,
) {
  const request = (cold: number) =>
    dispatchWindow(ready, due, travel, [cold, bundles - cold], options, "rolls")
      .request;
  // With one common travel time, allow for one extra partial vehicle.
  if (travel[0] === travel[1]) return request(bundles > 1 ? 1 : 0);

  // The longest mix can miss an otherwise feasible pickup. Check the
  // all-direct case and every possible split, up to 160 bundles per lot.
  let earliest = request(0);
  for (let cold = 1; cold < bundles && earliest > ready; cold++)
    earliest = Math.min(earliest, request(cold));
  return earliest;
}
type Call = () => void;
export type FilmTransfer = {
  roll: NonNullable<FilmRun["roll"]>;
  directMinutes: number;
};

// Earliest arrival with a vehicle already at the line. An empty approach
// or a busy driver can still delay a trip when it is actually dispatched.
function earliestDropOff(
  calendar: WeekCalendar,
  start: number,
  travel: number,
) {
  let at = start + minutes(travel);
  if (!calendar.options.dynamicLogistics) return at;
  at += 2 * HANDLING_MINUTES;
  if (!calendar.options.logistics24) {
    let stop = calendar.weekend(start) ? start : calendar.nextStop(start);
    while (at > stop) {
      const resume = calendar.weekendEnd(stop);
      at += resume - stop;
      stop = calendar.nextStop(resume);
    }
  }
  return at;
}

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
    pickup: Call | { depart: Call; film: Load["film"] } = () => {},
    units = 1,
    rolls = row ? [row] : undefined,
    window?: PickupWindow,
  ) {
    travel = travelTime(options, from, to, travel);
    const depart = typeof pickup === "function" ? pickup : pickup.depart;
    const film = typeof pickup === "function" ? undefined : pickup.film;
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
            from: sourceId(from.id),
            to: sourceId(to.id),
            units: load,
            film,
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
          {
            itemId: row?.id,
            from: sourceId(from.id),
            to: sourceId(to.id),
            units: load,
          },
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
          if (row.removedAt !== undefined) return;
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
    recipe: Recipe,
    row: WeekItem,
    material: Material,
    travel: number,
    target: number | undefined,
    done: Call,
    inbound?: Asset,
    routing?: FilmTransfer,
  ) {
    const active = () => row.removedAt === undefined;
    if (routing && (!active() || lot.status !== "open")) return;
    const held = () => routing?.roll.heldAt !== undefined;
    const pickup = (depart: Call, onHold: Call) =>
      routing ? { depart, film: { roll: routing.roll, onHold } } : depart;
    const stage = (start: Call) => {
      if (!active()) return;
      if (inbound) storage.occupy(lot, inbound, start, row);
      else start();
    };
    const arrive = () => {
      if (!active()) return;
      row.available = calendar.now;
      done();
    };
    const direct = travelTime(options, from, to, travel);
    const arrival = calendar.now + direct;
    const warm = minutes((material.thaw + material.warm) * 60);
    const withdrawal = travelTime(options, freezer, thaw, travel);
    const feed = travelTime(options, thaw, to, travel);
    const requestAt = (at: number) =>
      thawRequest(at, withdrawal, feed, material, 1, options);
    let useCold =
      options.rollBuffers && target !== undefined && target > arrival;
    if (routing) {
      // Route each packed film at dispatch, independently of its lab result.
      // The order's window also applies to an explicit tape booking.
      const earliest = earliestDropOff(calendar, calendar.now, direct);
      const demand = calendar.machineReadyAt(
        to,
        Math.max(target ?? 0, earliest),
        recipe,
      );
      useCold = held() || demand > earliest + routing.directMinutes;
      routing.roll.destination = useCold ? "freezer" : "tape";
      if (Number.isFinite(demand)) routing.roll.demandAt = demand;
    } else if (!useCold && options.rollBuffers && options.followMachine) {
      // Avoid a full thaw cycle for a short queue on a classic route.
      const forecast = calendar.machineReadyAt(
        to,
        Math.max(target ?? 0, arrival),
        recipe,
      );
      const putAway =
        travelTime(options, from, freezer, travel) +
        (options.dynamicLogistics
          ? 2 * HANDLING_MINUTES + options.returnMinutes
          : 0);
      useCold =
        !Number.isFinite(forecast) ||
        requestAt(forecast - (options.stagingBufferMinutes ?? 0)) >
          calendar.now + putAway + options.coldMinutes;
    }
    if (!useCold) {
      const quarantine = () => {
        if (!routing || !active() || lot.status !== "open") return;
        routing.roll.destination = "freezer";
        freeze(from, row, travel, () => {});
      };
      stage(() => {
        if (held()) return quarantine();
        move(
          from,
          to,
          row,
          direct,
          arrive,
          pickup(() => {}, quarantine),
        );
      });
      return;
    }
    freeze(from, row, travel, () => {
      if (held()) return;
      const request = target === undefined ? calendar.now : requestAt(target);
      after(Math.max(options.coldMinutes, request - calendar.now), () => {
        if (!active() || held()) return;
        pullWhenReady(
          calendar,
          {
            lot,
            machine: to,
            recipe,
            target,
            requestAt,
            itemId: row.id,
            film: routing && {
              roll: routing.roll,
              earliestArrival: () => {
                const atThaw = earliestDropOff(
                  calendar,
                  calendar.now,
                  withdrawal,
                );
                return earliestDropOff(calendar, atThaw + warm, feed);
              },
            },
          },
          () => {
            storage.occupy(
              lot,
              thaw,
              (release) => {
                if (held()) return release();
                move(
                  freezer,
                  thaw,
                  row,
                  withdrawal,
                  () => {
                    if (!active()) return;
                    // A hold after freezer departure keeps the film at
                    // the thawing position until its outtime expires.
                    after(warm, () =>
                      stage(() => {
                        if (held()) return;
                        move(
                          thaw,
                          to,
                          row,
                          feed,
                          arrive,
                          pickup(release, () => {}),
                        );
                      }),
                    );
                  },
                  pickup(() => {
                    if (active()) take(row);
                  }, release),
                );
              },
              row,
            );
          },
        );
      });
    });
  }
  return { move, freeze, take, supply };
}
