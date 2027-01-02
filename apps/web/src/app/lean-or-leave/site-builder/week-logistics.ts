import { effectiveDrivers } from "./resource-capacity";
import { defaultMaxQueueHours } from "./flow-settings";
import type { QueuedService, WeekCalendar } from "./week-calendar";
import type { FilmRun, WeekEvent, WeekItem, WeekLot } from "./week-model";

export const HANDLING_MINUTES = 2;

type Call = () => void;
// Shared by the vehicles of a single, fully refrigerated consignment.
// Once the first vehicle is assigned, no part of the transfer can be undone.
export type PickupWindow = {
  latest: number;
  started: boolean;
  cancelled: boolean;
};
export type Load = {
  window?: PickupWindow;
  from: string;
  to: string;
  units: number;
  // A ready pallet requests a vehicle. Claim further finished pallets only
  // at departure. A dispatched load must arrive even after a quality hold.
  takeReady?: (capacity: number) => number;
  pallets?: readonly { id: string }[];
  depart: Call;
  rolls?: WeekItem[];
  // An individual film may request a truck before lab feedback. Only a
  // known hold before departure can cancel or redirect this particular leg.
  film?: { roll: Pick<NonNullable<FilmRun["roll"]>, "heldAt">; onHold: Call };
  // true: warm resin to storage or film, false: cold resin leaving storage.
  resin?: boolean;
};
export type Transport = { load: Load; minutes: number; done: Call };
const cold = (row: WeekItem) =>
  row.frozen !== undefined && row.exit === undefined;

// Source conditions remain fixed until departure. Ignore any pre-freeze
// deadline until the clock resumes on withdrawal.
function runningDeadline(lot: WeekLot, load: Load) {
  let at = load.resin ? (lot.expires ?? Infinity) : Infinity;
  for (const row of load.rolls ?? [])
    if (!cold(row) && row.consumed === undefined)
      at = Math.min(at, row.expires);
  return at;
}

// Combine only independently released units of the same lot already waiting
// for this leg. Never hold a truck to fill a missing place.
function collect(
  queue: QueuedService[],
  index: number,
  slots: number,
  now: number,
  first: Transport,
) {
  const { load } = first;
  const eligible = (cargo: Load): cargo is Load & { rolls: WeekItem[] } =>
    cargo.units > 0 &&
    cargo.rolls?.length === cargo.units &&
    cargo.rolls.every(
      (r) =>
        r.release !== undefined &&
        r.release <= now &&
        r.consumed === undefined &&
        r.removedAt === undefined,
    );
  if (!eligible(load) || load.units >= slots) return first;
  const batch = [first];
  const rows = [...load.rolls];
  for (let j = index + 1; j < queue.length && rows.length < slots; j++) {
    const candidate = queue[j];
    const next = candidate.transport;
    if (
      !next ||
      candidate.lot !== queue[index].lot ||
      next.minutes !== first.minutes
    )
      continue;
    const cargo = next.load;
    if (
      cargo.window !== load.window ||
      cargo.window?.cancelled ||
      cargo.from !== load.from ||
      cargo.to !== load.to ||
      cargo.units + rows.length > slots ||
      !eligible(cargo) ||
      cold(cargo.rolls[0]) !== cold(rows[0])
    )
      continue;
    queue.splice(j--, 1);
    candidate.stop();
    rows.push(...cargo.rolls);
    batch.push(next);
  }
  if (batch.length === 1) return first;
  return {
    load: {
      ...load,
      rolls: rows,
      units: rows.length,
      depart: () => batch.forEach((b) => b.load.depart()),
    },
    done: () => batch.forEach((b) => b.done()),
  };
}

type Vehicle = { id: string; at?: string; busy: boolean };
type Driver = { id: string; busy: boolean };
type Phase = NonNullable<WeekEvent["transportPhase"]>;

function approachMinutes(vehicle: Vehicle, from: string, duration: number) {
  return vehicle.at !== undefined && vehicle.at !== from
    ? Math.ceil(duration)
    : 0;
}

// A driver slot represents one staffed position while logistics is open.
// Positions belong to this pool only, not to the production roster.
export class WeekLogistics {
  private vehicles: Vehicle[];
  private drivers: Driver[];

  constructor(
    private calendar: WeekCalendar,
    workerIds: Set<string>,
  ) {
    const { vehicles } = calendar.options;
    const drivers = effectiveDrivers(calendar.options);
    this.vehicles = Array.from({ length: vehicles }, (_, i) => ({
      id: "Vehicle " + (i + 1),
      busy: false,
    }));
    this.drivers = Array.from({ length: drivers }, (_, i) => {
      let id = "Driver " + (i + 1);
      while (workerIds.has(id)) id += "+";
      return { id, busy: false };
    });
  }

  request(
    lot: WeekLot,
    load: Load,
    minutes: number,
    label: string,
    done: Call,
    itemId?: string,
  ) {
    const cal = this.calendar;
    const queued = cal.now;
    let since = queued;
    let reason = "";
    const stop = () => {
      if (!reason) return;
      cal.log(
        lot,
        load.from,
        reason === "Logistics during weekend shutdown" ? "closed" : "wait",
        reason,
        since,
        lot.end ?? cal.now,
        {
          itemId,
          ...(load.rolls &&
            load.rolls.length > 1 && { itemIds: load.rolls.map((r) => r.id) }),
          service: "logistics",
        },
      );
    };
    const wait = (next: string) => {
      if (next !== reason) {
        stop();
        since = cal.now;
        reason = next;
      }
      return false;
    };
    const tryStart = (queue: QueuedService[], index: number) => {
      if (
        load.rolls?.length &&
        load.rolls.every((r) => r.removedAt !== undefined)
      ) {
        stop();
        return true;
      }
      if (load.film?.roll.heldAt !== undefined) {
        stop();
        // A redirect can request another vehicle. Remove this service first.
        cal.at(cal.now, load.film.onHold);
        return true;
      }
      if (!cal.options.logistics24 && cal.weekend(cal.now))
        return wait("Logistics during weekend shutdown");
      // A new vehicle starts at its first pickup. Prefer a truck already
      // there, then an unused one. No vehicle returns to base by default.
      const vehicle =
        this.vehicles.find((v) => !v.busy && v.at === load.from) ??
        this.vehicles.find((v) => !v.busy && v.at === undefined) ??
        this.vehicles.find((v) => !v.busy);
      if (!vehicle) return wait("Vehicle busy");
      const driver = this.drivers.find((d) => !d.busy);
      if (!driver) return wait("Driver busy");
      const { options, now } = cal;
      const window = load.window;
      if (
        window &&
        !window.started &&
        now + approachMinutes(vehicle, load.from, options.returnMinutes) >
          window.latest
      )
        return wait("Pickup window · Approach too long");
      if (
        options.protectColdPickup &&
        !options.logistics24 &&
        (load.resin === false || load.rolls?.some(cold))
      ) {
        const approach = approachMinutes(
          vehicle,
          load.from,
          options.returnMinutes,
        );
        const work = minutes + 2 * HANDLING_MINUTES + approach;
        if (cal.crossesAvoidableStop(work))
          return wait("Cold pickup · Waiting for a full driving window");
      }
      stop();
      if (window) window.started = true;
      vehicle.busy = driver.busy = true;
      const trip = options.combineRolls
        ? collect(queue, index, options.vehicleSlots, now, transport)
        : transport;
      this.trip(
        vehicle,
        driver,
        lot,
        trip.load,
        minutes,
        label,
        trip.done,
        itemId,
      );
      return true;
    };
    const transport = { load, minutes, done };
    // Give even a frozen or untimed load a finite queue deadline. It
    // can still wait for a vehicle, but newer work cannot starve it.
    const deadline = cal.options.prioritizeOuttime
      ? Math.min(
          runningDeadline(lot, load),
          load.window?.latest ?? Infinity,
          queued + 60 * (cal.options.maxQueueHours ?? defaultMaxQueueHours),
        )
      : Infinity;
    return { lot, queued, stop, tryStart, transport, deadline };
  }

  private trip(
    vehicle: Vehicle,
    driver: Driver,
    lot: WeekLot,
    load: Load,
    travel: number,
    label: string,
    done: Call,
    itemId?: string,
  ) {
    const cal = this.calendar;
    const { from, to } = load;
    let units = load.units;
    let palletIds: string[] | undefined;
    const release = (at: string) => {
      vehicle.at = at;
      vehicle.busy = driver.busy = false;
    };
    const info = {
      resource: vehicle.id,
      driverId: driver.id,
      itemId,
      ...(load.rolls &&
        load.rolls.length > 1 && { itemIds: load.rolls.map((r) => r.id) }),
      service: "logistics" as const,
    };
    const phase = (kind: Phase, duration: number, finish: Call) => {
      const approach = kind === "empty";
      const moving = approach || kind === "loaded";
      const asset = approach ? vehicle.at! : kind === "dropoff" ? to : from;
      const name = {
        empty: "Empty trip",
        pickup: "Pickup",
        loaded: label,
        dropoff: "Drop-off",
      }[kind];
      function advance(elapsed: number, decided = false) {
        const { now, options } = cal;
        if (now >= cal.end) return;
        if (!options.logistics24 && cal.weekend(now)) {
          const restart = cal.weekendEnd(now);
          cal.log(
            lot,
            asset,
            "closed",
            "Weekend shutdown · Vehicle",
            now,
            restart,
            info,
          );
          cal.at(restart, () => advance(elapsed));
          return;
        }
        // A lab result or expiry at the end of loading takes effect before
        // departure, including after a weekend at the pickup point.
        if (
          kind === "loaded" &&
          !elapsed &&
          (load.takeReady || load.film) &&
          !decided
        ) {
          cal.at(now, () => advance(0, true), true);
          return;
        }
        // A cancelled request can still leave the truck at the pickup.
        // Never start a phantom load. Once departed, finish the physical trip.
        if (
          elapsed === 0 &&
          (kind === "pickup" || kind === "loaded") &&
          (lot.status !== "open" ||
            (load.rolls?.length &&
              load.rolls.every((r) => r.removedAt !== undefined)))
        )
          return release(from);
        if (kind === "loaded" && elapsed === 0) {
          if (load.film?.roll.heldAt !== undefined) {
            release(from);
            load.film.onHold();
            return;
          }
          if (load.rolls?.some((r) => r.removedAt !== undefined)) {
            const remaining = load.rolls.filter(
              (r) => r.removedAt === undefined,
            );
            info.itemId = remaining[0]?.id;
            info.itemIds = remaining.map((r) => r.id);
          }
          if (load.takeReady) {
            units = load.takeReady(options.vehicleSlots);
            palletIds = load.pallets?.map((unit) => unit.id);
          }
          cal.result.loadedTrips = (cal.result.loadedTrips ?? 0) + 1;
          load.depart();
        }
        const length = Math.min(
          duration - elapsed,
          cal.end - now,
          options.logistics24 ? Infinity : cal.nextStop(now) - now,
        );
        if (length > 0) {
          cal.log(lot, asset, "move", name, now, now + length, {
            ...info,
            crew: [driver.id],
            transportPhase: kind,
            ...(moving && {
              from: asset,
              to: approach ? from : to,
              units: approach ? 0 : (info.itemIds?.length ?? units),
              ...(!approach && palletIds && { itemIds: palletIds }),
              progressStart: elapsed / duration,
              progressEnd: (elapsed + length) / duration,
            }),
          });
        }
        cal.at(
          now + length,
          elapsed + length === duration
            ? finish
            : () => advance(elapsed + length),
        );
      }
      advance(0);
    };
    const delivered = () => {
      release(to);
      if (lot.status === "open" || load.takeReady) done();
    };
    const pickup = () =>
      phase("pickup", HANDLING_MINUTES, () =>
        phase("loaded", travel, () =>
          phase("dropoff", HANDLING_MINUTES, delivered),
        ),
      );
    const approach = approachMinutes(vehicle, from, cal.options.returnMinutes);
    if (approach) phase("empty", approach, pickup);
    else pickup();
  }
}
