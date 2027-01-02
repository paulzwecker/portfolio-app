import type { Asset, Recipe } from "./model";
import type { WeekCalendar } from "./week-calendar";
import { stopped } from "./week-isolation";
import type { FilmRun, WeekLot } from "./week-model";

type Pull = {
  lot: WeekLot;
  machine: Asset;
  recipe?: Pick<Recipe, "phases">;
  target: number | undefined;
  requestAt: (ready: number) => number;
  itemId?: string;
  // An individually routed film always follows its consumer's queue. Include
  // shutdowns starting while the film would be thawing or in transit.
  film?: {
    roll: Pick<NonNullable<FilmRun["roll"]>, "heldAt">;
    earliestArrival: () => number;
  };
};

// Called only once the original plan and the minimum cooling period
// permit a withdrawal. The lead is measured backwards from expected
// machine availability, without moving the production booking itself.
export function pullWhenReady(
  calendar: WeekCalendar,
  { lot, machine, recipe, target, requestAt, itemId, film }: Pull,
  begin: () => void,
) {
  function check() {
    if (lot.status !== "open" || stopped(lot, itemId)) return;
    if (film?.roll.heldAt !== undefined) return;
    if (!film && !calendar.options.followMachine) return begin();
    const now = calendar.now;
    const earliest = film
      ? Math.max(target ?? 0, film.earliestArrival())
      : target;
    const forecast = calendar.machineReadyAt(machine, earliest, recipe);
    const buffer = calendar.options.stagingBufferMinutes ?? 0;
    const request = Number.isFinite(forecast)
      ? requestAt(Math.max(target ?? 0, forecast - buffer))
      : Infinity;
    if (request <= now) return begin();
    if (now >= calendar.end) return;

    // This is a planned cold hold. No thaw space, staff or truck is
    // reserved. Recheck actual remaining work before committing a trip.
    calendar.at(Math.min(request, calendar.end), () => {
      calendar.log(
        lot,
        machine.id,
        "wait",
        "Frozen · Awaiting " + machine.name,
        now,
        film?.roll.heldAt ?? lot.end ?? calendar.now,
        {
          itemId,
          machineHold: Number.isFinite(forecast) ? "waiting" : "unavailable",
          plannedAt: Number.isFinite(forecast) ? forecast : calendar.end,
        },
      );
      if (calendar.now < calendar.end) check();
    });
  }
  check();
}
