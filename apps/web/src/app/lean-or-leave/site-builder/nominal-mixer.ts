import { changeTime, paperRolls, type LastRun } from "./changeover-time";
import { departmentStaff } from "./department-staff";
import type { Asset, ProductionPlanner, Recipe, Site } from "./model";
import { shiftMinutes } from "./shift-policy";
import { canStaff } from "./staffing";
import { WEEK, type WeekOptions, type WeekOrder } from "./week-model";

const shifts = ["Früh", "Spät", "Nacht"] as const;

export function compareJobs(
  sequence: ProductionPlanner["sequence"],
  a: Pick<WeekOrder, "due" | "priority">,
  b: Pick<WeekOrder, "due" | "priority">,
) {
  const priority = a.priority - b.priority;
  const due = a.due - b.due;
  return sequence === "due" ? due || priority : priority || due;
}

export function nominalDuration(
  recipe: Recipe,
  assetId: string,
  options: WeekOptions,
) {
  const nominal = recipe.phases.reduce((sum, p) => sum + p.minutes, 0);
  return Math.max(
    1,
    Math.ceil((nominal * (options.fasterAsset === assetId ? 90 : 100)) / 100),
  );
}

function workWindows(staffed: boolean[]) {
  const next = (at: number) => {
    if (!Number.isSafeInteger(at) || at < 0) return at;
    let shift = Math.floor(at / shiftMinutes);
    while (!staffed[shift % staffed.length]) {
      at = ++shift * shiftMinutes;
    }
    return at;
  };
  function reserve(start: number, minutes: number) {
    const slots: { start: number; end: number }[] = [];
    if (
      !Number.isSafeInteger(start) ||
      start < 0 ||
      !Number.isSafeInteger(minutes) ||
      minutes > 52 * WEEK
    )
      return;
    while (minutes > 0) {
      const at = next(start);
      const used = Math.min(minutes, shiftMinutes - (at % shiftMinutes));
      const end = at + used;
      const previous = slots.at(-1);
      if (previous?.end === at) previous.end = end;
      else slots.push({ start: at, end });
      minutes -= used;
      start = end;
    }
    return slots;
  }
  return { next, reserve };
}

export function nominalSignoff(site: Site) {
  if (!site.planner) return;
  const planning = departmentStaff(site).Planning;
  const staffed = shifts.map((shift) => planning[shift] > 0);
  if (!staffed.some(Boolean)) return;
  return workWindows(staffed).reserve(0, site.planner.minutes)?.at(-1)?.end;
}

// Mixers run through weekends. Only the recurring roster is known at
// scheduling time. Shared workers and actual absences are resolved on
// the plant clock, not read from a future run.
export function mixerWindows(
  site: Site,
  machine: Asset,
  options: WeekOptions,
  conflicts: Set<string>,
) {
  const staffed = shifts.map(
    (shift) =>
      site.people.filter((p) => p.shift === shift && canStaff(p, machine.id))
        .length +
        options.crewBonus >=
      machine.crew,
  );
  if (!staffed.some(Boolean)) {
    conflicts.add(
      machine.name +
        " · No shift has enough qualified production staff. The displayed times are unstaffed.",
    );
    return;
  }
  if (staffed.every(Boolean)) return;
  return workWindows(staffed);
}

// Re-evaluate the *new* preceding recipe and projected crew windows. Using
// the old slot's duration could cross a manual pin after a resin change.
// Never supply an execution site to changeTime, as that would sample draws.
export function fitsMixerSlot(
  site: Site,
  options: WeekOptions,
  job: { machine: Asset; recipe: Recipe; resin: string; lot: { id: string } },
  previous: LastRun | undefined,
  start: number,
  until: number,
) {
  if (start >= until) return false;
  const conflicts = new Set<string>();
  const windows = mixerWindows(site, job.machine, options, conflicts);
  if (conflicts.size || (windows && windows.next(start) !== start))
    return false;
  const setup = changeTime(
    job,
    previous,
    start,
    paperRolls(site.materials ?? []),
  );
  if (setup.issues.length) return false;
  const minutes =
    nominalDuration(job.recipe, job.machine.id, options) + setup.setup;
  const end = windows
    ? windows.reserve(start, minutes)?.at(-1)?.end
    : start + minutes;
  return end !== undefined && end <= until;
}
