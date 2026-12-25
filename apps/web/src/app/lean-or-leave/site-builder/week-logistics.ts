import type { WeekCalendar } from "./week-calendar";
import type { WeekEvent, WeekLot } from "./week-model";

export const HANDLING_MINUTES = 2;

type Call = () => void;
export type Load = { from: string; to: string; units: number; depart: Call };
type Vehicle = { id: string; at?: string; busy: boolean };
type Driver = { id: string; busy: boolean };
type Phase = NonNullable<WeekEvent["transportPhase"]>;

// A driver slot represents one staffed position while logistics is open.
// Positions belong to this pool only, not to the production roster.
export class WeekLogistics {
  private vehicles: Vehicle[];
  private drivers: Driver[];

  constructor(
    private calendar: WeekCalendar,
    workerIds: Set<string>,
  ) {
    const { vehicles, drivers } = calendar.options;
    this.vehicles = Array.from({ length: vehicles }, (_, i) => ({
      id: "Vehicle " + (i + 1),
      busy: false,
    }));
    this.drivers = Array.from({ length: drivers ?? vehicles }, (_, i) => {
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
        { itemId, service: "logistics" },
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
    const tryStart = () => {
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
      stop();
      vehicle.busy = driver.busy = true;
      this.trip(vehicle, driver, lot, load, minutes, label, done, itemId);
      return true;
    };
    return { lot, queued, stop, tryStart };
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
    const { from, to, units } = load;
    const release = (at: string) => {
      vehicle.at = at;
      vehicle.busy = driver.busy = false;
    };
    const info = {
      resource: vehicle.id,
      driverId: driver.id,
      itemId,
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
      function advance(elapsed: number) {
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
        // A cancelled request can still leave the truck at the pickup.
        // Never start a phantom load. Once departed, finish the physical trip.
        if (
          elapsed === 0 &&
          (kind === "pickup" || kind === "loaded") &&
          lot.status !== "open"
        )
          return release(from);
        if (kind === "loaded" && elapsed === 0) {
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
              units: approach ? 0 : units,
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
      if (lot.status === "open") done();
    };
    const pickup = () =>
      phase("pickup", HANDLING_MINUTES, () =>
        phase("loaded", travel, () =>
          phase("dropoff", HANDLING_MINUTES, delivered),
        ),
      );
    if (vehicle.at !== undefined && vehicle.at !== from)
      phase("empty", Math.ceil(cal.options.returnMinutes), pickup);
    else pickup();
  }
}
