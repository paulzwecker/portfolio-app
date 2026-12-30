import { changeTime, paperRolls, type LastRun } from "./changeover-time";
import { departmentStaff } from "./department-staff";
import type { Asset, ProductionPlanner, Recipe, Site } from "./model";
import {
  effectiveShiftPolicy,
  phaseStaffing,
  shiftMinutes,
} from "./shift-policy";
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

type Work = { minutes: number; people: number };
type Change = ReturnType<typeof changeTime>;

function workWindows(available: number[]) {
  const covers = (people: number) => available.some((n) => n >= people);
  const next = (at: number, people: number) => {
    if (!Number.isSafeInteger(at) || at < 0 || !covers(people)) return at;
    let shift = Math.floor(at / shiftMinutes);
    while (available[shift % available.length] < people) {
      at = ++shift * shiftMinutes;
    }
    return at;
  };
  function reserve(at: number, work: Work[]) {
    const slots: { start: number; end: number }[] = [];
    if (!Number.isSafeInteger(at) || at < 0) return;
    for (const { minutes, people } of work) {
      if (
        !Number.isSafeInteger(minutes) ||
        minutes > 52 * WEEK ||
        !covers(people)
      )
        return;
      let left = minutes;
      while (left > 0) {
        at = next(at, people);
        const used = Math.min(left, shiftMinutes - (at % shiftMinutes));
        const end = at + used;
        const previous = slots.at(-1);
        if (previous?.end === at) previous.end = end;
        else slots.push({ start: at, end });
        at = end;
        left -= used;
      }
    }
    return slots;
  }
  return { next, reserve, covers };
}

export function nominalSignoff(site: Site) {
  if (!site.planner) return;
  const planning = departmentStaff(site).Planning;
  return workWindows(shifts.map((shift) => planning[shift]))
    .reserve(0, [{ minutes: site.planner.minutes, people: 1 }])
    ?.at(-1)?.end;
}

// Mixers run through weekends. Only the recurring roster is known at
// scheduling time. Shared workers and actual absences are resolved on
// the plant clock, not read from a future run.
export function mixerWindows(
  site: Site,
  machine: Asset,
  options: WeekOptions,
  recipe: Recipe,
) {
  const available = shifts.map(
    (shift) =>
      site.people.filter((p) => p.shift === shift && canStaff(p, machine.id))
        .length + options.crewBonus,
  );
  const windows = workWindows(available);
  const duration = nominalDuration(recipe, machine.id, options);
  const total = recipe.phases.reduce((sum, p) => sum + p.minutes, 0);
  const policy = effectiveShiftPolicy(site, options);
  const phases: Work[] = [];
  let elapsed = 0,
    nominal = 0;
  // Match the calendar's rounded cumulative phase boundaries, including
  // a faster station that can round an individual phase down to zero.
  if (total)
    for (const phase of recipe.phases) {
      nominal += phase.minutes;
      const end = Math.round((duration * nominal) / total);
      if (end > elapsed) {
        const { people } = phaseStaffing(phase, machine, policy);
        phases.push({ people, minutes: end - elapsed });
      }
      elapsed = end;
    }
  if (!phases.length) phases.push({ minutes: duration, people: machine.crew });
  const first = phases[0].people;
  const deep = machine.changeEvents?.resinCleaningCrew;
  const always = Math.min(...available);
  if (
    always >= machine.crew &&
    always >= (deep ?? 0) &&
    phases.every((p) => always >= p.people)
  )
    return;
  return {
    next(at: number, setup?: () => Change) {
      // Only a different opening crew needs the preceding lot to choose
      // the start. Avoid recalculating changeovers for every queued lot.
      if (first === machine.crew && deep === undefined)
        return windows.next(at, first);
      const change = setup?.();
      if (!change?.setup) return windows.next(at, first);
      const cleaning = change.resinCleaning;
      return windows.next(
        at,
        cleaning?.minutes === change.setup ? cleaning.people : machine.crew,
      );
    },
    reserve(at: number, change?: Change) {
      const cleaning = change?.resinCleaning;
      const setup = (change?.setup ?? 0) - (cleaning?.minutes ?? 0);
      if (cleaning && !windows.covers(cleaning.people))
        return {
          conflict:
            machine.id +
            " · No shift can cover the resin-change cleaning crew.",
        };
      const work = [
        ...(setup ? [{ minutes: setup, people: machine.crew }] : []),
        ...(cleaning ? [cleaning] : []),
        ...phases,
      ];
      if (work.some((part) => !windows.covers(part.people)))
        return {
          conflict:
            machine.name +
            " · No shift has enough qualified production staff. The displayed times are unstaffed.",
        };
      if (work.every((part) => part.people <= always)) return {};
      return { slices: windows.reserve(at, work) };
    },
  };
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
  const windows = mixerWindows(site, job.machine, options, job.recipe);
  const setup = changeTime(
    job,
    previous,
    start,
    paperRolls(site.materials ?? []),
  );
  if (
    setup.issues.length ||
    (windows && windows.next(start, () => setup) !== start)
  )
    return false;
  const minutes =
    nominalDuration(job.recipe, job.machine.id, options) + setup.setup;
  const slot = windows?.reserve(start, setup);
  if (slot?.conflict) return false;
  return (slot?.slices?.at(-1)?.end ?? start + minutes) <= until;
}
