import { isFillingPhase } from "./resin-filling";
import { mixingProgram } from "./mixing-sequence";
import { nextDutyChange, onDuty } from "./shift-model";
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
  options: Pick<WeekOptions, "fasterAsset">,
) {
  // Speed changes apply only to the mix. Timed filling and cleaning keep
  // their own rates and are rounded separately on the plant clock.
  const tail = recipe.filling ? recipe.phases.findIndex(isFillingPhase) : -1;
  const mix = tail < 0 ? recipe.phases : recipe.phases.slice(0, tail);
  const fixed =
    tail < 0
      ? 0
      : recipe.phases
          .slice(tail)
          .reduce((sum, p) => sum + Math.ceil(p.minutes), 0);
  const nominal = mix.reduce((sum, p) => sum + p.minutes, 0);
  return (
    fixed +
    Math.max(
      mix.some((p) => p.charge) ? mix.length : 1,
      Math.ceil((nominal * (options.fasterAsset === assetId ? 90 : 100)) / 100),
    )
  );
}

type Work = { minutes: number; people: number };
type Change = ReturnType<typeof changeTime>;

function workWindows(
  available: number[],
  rotation?: { site: Site; qualified: Site["people"]; bonus: number },
) {
  const covers = (people: number) => available.some((n) => n >= people);
  const until = (at: number) =>
    rotation
      ? nextDutyChange(rotation.site, at)
      : (Math.floor(at / shiftMinutes) + 1) * shiftMinutes;
  const count = (at: number) =>
    rotation
      ? rotation.qualified.filter((p) => onDuty(rotation.site, p, at)).length +
        rotation.bonus
      : available[Math.floor(at / shiftMinutes) % available.length];
  const next = (at: number, people: number) => {
    if (!Number.isSafeInteger(at) || at < 0 || !covers(people)) return at;
    // 12 weeks cover every combination of cycles up to four weeks.
    const limit = at + 12 * WEEK;
    for (let cursor = at; cursor < limit; cursor = until(cursor))
      if (count(cursor) >= people) return cursor;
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
        if (rotation && count(at) < people) return;
        const used = Math.min(left, until(at) - at);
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
  const qualified = site.people.filter((p) => canStaff(p, machine.id));
  const rotation = qualified.some((p) => p.rotation)
    ? { site, qualified, bonus: options.crewBonus }
    : undefined;
  const available = rotation
    ? [qualified.length + options.crewBonus]
    : shifts.map(
        (shift) =>
          qualified.filter((p) => p.shift === shift).length + options.crewBonus,
      );
  const windows = workWindows(available, rotation);
  const duration = nominalDuration(recipe, machine.id, options);
  const tail = recipe.filling ? recipe.phases.findIndex(isFillingPhase) : -1;
  const mix =
    tail >= 0
      ? { ...recipe, filling: undefined, phases: recipe.phases.slice(0, tail) }
      : recipe;
  const mixMinutes =
    tail >= 0 ? nominalDuration(mix, machine.id, options) : duration;
  const total = mix.phases.reduce((sum, p) => sum + p.minutes, 0);
  const policy = effectiveShiftPolicy(site, options);
  const phases: Work[] = [];
  let elapsed = 0,
    nominal = 0;
  // Match the calendar's rounded cumulative phase boundaries, including
  // a faster station that can round an individual phase down to zero.
  const program = mixingProgram(mix, mixMinutes);
  if (program) {
    // A corrective charge is not known to the planner before the check.
    for (const { phase, minutes, mix } of program) {
      if (mix?.kind === "topUp" || mix?.kind === "recheck") continue;
      const { people } = phaseStaffing(phase, machine, policy);
      phases.push({ people, minutes });
    }
  } else if (total)
    for (const phase of mix.phases) {
      nominal += phase.minutes;
      const end = Math.round((mixMinutes * nominal) / total);
      if (end > elapsed) {
        const { people } = phaseStaffing(phase, machine, policy);
        phases.push({ people, minutes: end - elapsed });
      }
      elapsed = end;
    }
  if (tail >= 0)
    for (const phase of recipe.phases.slice(tail))
      phases.push({
        people: phaseStaffing(phase, machine, policy).people,
        minutes: Math.ceil(phase.minutes),
      });
  if (!phases.length) phases.push({ minutes: duration, people: machine.crew });
  const first = phases[0].people;
  const deep = machine.changeEvents?.resinCleaningCrew;
  const always = rotation ? options.crewBonus : Math.min(...available);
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
      if (work.every((part) => part.people <= always)) return {};
      const slices = windows.reserve(at, work);
      if (!slices)
        return {
          conflict:
            machine.name +
            " · No shift has enough qualified production staff. The displayed times are unstaffed.",
        };
      return { slices };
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
