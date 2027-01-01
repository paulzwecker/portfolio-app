import type { WeekCalendar } from "./week-calendar";
import { stopped } from "./week-isolation";
import type { FilmRun, WeekLot, WeekRoute } from "./week-model";

type FilmPart = WeekRoute["upper"];

// The order already projects the recipe onto the actual roll length and
// selects the correct backing paper. Only resin follows the pallet ledger.
export function filmInputs(part: FilmPart): FilmRun["inputs"] {
  return part.filmRecipe.inputs
    .filter((input) => input.materialId !== part.material.id)
    .map(({ materialId, name, amount, unit }) => ({
      materialId,
      name,
      amount,
      unit,
    }));
}

// Inventory issues, planned starts and inbound arrivals have already been
// resolved. This optional lead time stages the remaining BOM together. The
// calendar still reserves Kanban stock at dispatch and consumes it at start.
export function stageFilmInputs(
  calendar: WeekCalendar,
  lot: WeekLot,
  run: FilmRun,
  part: FilmPart,
  stagingMinutes: number,
  enqueue: () => void,
) {
  const active = () => lot.status === "open" && !stopped(lot, run.id);
  if (!active()) return;
  const ready = () => {
    run.stagedAt = calendar.now;
    enqueue();
  };
  if (!run.inputs.length || !stagingMinutes) return ready();

  const start = calendar.now;
  run.stagingAt = start;
  const finish = start + stagingMinutes;
  const label = "Stage film inputs · " + part.filmStep.name;
  calendar.at(Math.min(finish, calendar.end), () => {
    calendar.log(
      lot,
      part.film.id,
      "wait",
      label,
      start,
      lot.end ?? calendar.now,
      { itemId: run.id },
    );
    if (!active()) return;
    if (finish <= calendar.now) ready();
    else if (lot.filmStart === undefined) lot.reason = label;
  });
}
