import type { Asset } from "./model";
import { sourceId } from "./storage-uses";
import { minutes, type WeekCalendar } from "./week-calendar";
import type { Unit, WeekLot, WeekRoute } from "./week-model";
import { pullWhenReady } from "./week-pull";
import { travelTime } from "./week-travel";

type Call = () => void;
type Pallet = { unit: Unit; release: Call };

// Both legs share the regular fleet. A ready group leaves without waiting
// for another pallet to finish conditioning or for the next slot to open.
function carrier(
  cal: WeekCalendar,
  lot: WeekLot,
  from: Asset,
  to: Asset,
  travel: number,
  cold: boolean,
  depart: (group: Pallet[]) => void,
  arrive: (p: Pallet) => void,
) {
  const { options } = cal;
  const queue: Pallet[] = [];
  function dispatch() {
    while (queue.length && lot.status === "open") {
      const group = queue.splice(0, options.vehicleSlots);
      const pallets = group.map((p) => p.unit);
      cal.service(
        lot,
        "logistics",
        from,
        options.vehicles,
        travel,
        from.name + " → " + to.name,
        () => group.forEach(arrive),
        {
          from: sourceId(from.id),
          to: sourceId(to.id),
          units: group.length,
          resin: !cold,
          pallets,
          takeReady: () => group.length,
          depart: () => {
            if (!options.dynamicLogistics)
              cal.result.loadedTrips = (cal.result.loadedTrips ?? 0) + 1;
            depart(group);
          },
        },
      );
    }
  }
  return (p: Pallet) => {
    if (!queue.length) cal.at(cal.now, dispatch);
    queue.push(p);
  };
}

// Called after the final cold receipt, minimum cooling and successful QA.
// The booking is only a target. Material is not available at the machine
// until every pallet of its assigned resin lot has actually arrived.
export function supplyFilm(
  cal: WeekCalendar,
  lot: WeekLot,
  route: WeekRoute,
  supply: NonNullable<WeekLot["supply"]>,
  delay: number,
  withdrawal: number,
  requestAt: (ready: number) => number,
  checkAge: Call,
  ready: Call,
) {
  const { storage, options } = cal;
  const { film, filmRecipe, freezer, thaw, material, feed } = route.upper;
  const pull = {
    lot,
    machine: film,
    recipe: filmRecipe,
    target: supply.target,
    requestAt,
  };
  let delivered = 0;
  function after(duration: number, next: Call) {
    cal.at(cal.now + duration, () => {
      if (lot.status === "open") next();
    });
  }
  const toFilm = carrier(
    cal,
    lot,
    thaw,
    film,
    travelTime(options, thaw, film, feed),
    false,
    (group) => {
      for (const { unit, release } of group) {
        unit.feedPickup = cal.now;
        release();
      }
    },
    ({ unit }) => {
      unit.atFilm = cal.now;
      if (lot.status !== "open") return;
      checkAge();
      if (++delivered === lot.units.length && lot.status === "open") ready();
    },
  );
  const toThaw = carrier(
    cal,
    lot,
    freezer,
    thaw,
    withdrawal,
    true,
    (group) => {
      for (const { unit } of group) unit.exit = cal.now;
      storage.withdrawResin(lot, freezer, group.length);
      checkAge();
    },
    (p) => {
      p.unit.arrived = cal.now;
      if (lot.status !== "open") return p.release();
      lot.reason = "Conditioning resin for " + film.name;
      after(minutes(material.thaw * 60), () => {
        p.unit.thawed = cal.now;
        after(minutes(material.warm * 60), () => {
          p.unit.warmed = cal.now;
          toFilm(p);
        });
      });
    },
  );
  function allocate() {
    lot.reason = "Waiting for thawing space · " + thaw.name;
    for (const unit of lot.units)
      storage.occupy(
        lot,
        thaw,
        (release) => {
          unit.thawReserved = cal.now;
          toThaw({ unit, release });
        },
        undefined,
        1,
        unit,
      );
  }
  function request() {
    supply.requested = cal.now;
    if (!delay) return allocate();
    lot.reason = "Frozen · Delayed resin pickup";
    cal.log(
      lot,
      freezer.id,
      "wait",
      lot.reason,
      cal.now,
      Math.min(cal.end, cal.now + delay),
    );
    after(delay, () => pullWhenReady(cal, pull, allocate));
  }
  lot.reason = "Frozen · Reserved for " + film.name;
  after(Math.max(0, (supply.planned ?? 0) - cal.now), () =>
    pullWhenReady(cal, pull, request),
  );
}
