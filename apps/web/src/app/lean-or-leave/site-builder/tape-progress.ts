import { isProductionPhase, type PhaseAttendance, type Recipe } from "./model";
import { coatingIndex } from "./week-coating";
import type { FilmUse, TapeRun } from "./week-model";

export type TapeWinding = {
  run: TapeRun;
  returns?: (FilmUse | undefined)[];
  changeMinutes: number;
  wound: (index: number, at: number) => void;
};

export type TapeStep =
  | { kind: "wind"; roll: number; duration: number }
  | { kind: "change"; remnant?: boolean };

type Phase = {
  left: number;
  phase: string;
  attendance?: PhaseAttendance;
  people?: number;
};

export function validTapeProduction(recipe: Recipe) {
  const named = recipe.phases.filter(isProductionPhase);
  if (named.length) return named.length === 1;
  // A legacy free-form operation is unambiguous only if there is exactly
  // one candidate outside setup and cleaning.
  return recipe.phases.filter((p) => coatingIndex([p]) === 0).length === 1;
}

// A fractional winding time should not stretch or shrink a fixed setup
// or cleaning phase. A whole-cycle override still scales all phases.
export function tapePhaseEnd(
  duration: number,
  total: number,
  nominal: number,
  before: boolean,
) {
  if (duration !== Math.ceil(total))
    return Math.round((duration * nominal) / total);
  return before ? Math.round(nominal) : duration - Math.round(total - nominal);
}

// Same rounding in the plan as in the staffed execution calendar. Return
// only additional minutes beyond the rounded recipe cycle.
export function nominalTapeExtra(
  recipe: Recipe,
  duration: number,
  rollChangeMinutes: number,
) {
  const count = recipe.web?.rolls ?? 1;
  const index = coatingIndex(recipe.phases);
  if (count < 2 || index < 0) return 0;
  const cycle = Math.max(1, Math.ceil(duration));
  const total = recipe.phases.reduce((v, p) => v + p.minutes, 0);
  const before = recipe.phases
    .slice(0, index)
    .reduce((v, p) => v + p.minutes, 0);
  const start = Math.min(cycle - 1, tapePhaseEnd(cycle, total, before, true));
  const end = tapePhaseEnd(
    cycle,
    total,
    before + recipe.phases[index].minutes,
    false,
  );
  const productive = Math.max(1, end - start);
  return (count - 1) * rollChangeMinutes + Math.max(0, count - productive);
}

// Only the production segment winds tape. Leave setup and cleaning in place.
// The change between output rolls is distinct from changing the input pair
// and fibre via the machine's changeover matrix at the start of the job.
export function tapeProgram(
  phase: Phase,
  { run, changeMinutes, returns }: TapeWinding,
  crew: number,
  uninterrupted: boolean,
) {
  const steps: (Phase & { tape: TapeStep })[] = [];
  const duration = Math.max(run.rolls, phase.left);
  let previous = 0;
  for (let roll = 1; roll <= run.rolls; roll++) {
    if (roll > 1 && changeMinutes) {
      steps.push({
        phase: "Tape roll change " + (roll - 1) + " → " + roll,
        left: changeMinutes,
        people: crew,
        attendance: uninterrupted ? "continuous" : "manual",
        tape: { kind: "change" },
      });
    }
    // A replacement mounts before winding. For a partial roll charge the
    // extra input change only when moving from the remnant to fresh film.
    for (const [side, use] of (returns ?? []).entries()) {
      if (
        !use?.changeMinutes ||
        roll !== (use.replacesFilm ? 1 : use.rolls + 1)
      )
        continue;
      steps.push({
        phase: "Remnant change · " + (side ? "Bottom" : "Top"),
        left: use.changeMinutes,
        people: crew,
        attendance: uninterrupted ? "continuous" : "manual",
        tape: { kind: "change", remnant: true },
      });
    }
    // Cumulative rounding avoids adding a minute at every cut. A physical
    // handoff needs at least one production minute at this clock resolution.
    const end = Math.round((duration * roll) / run.rolls);
    const left = end - previous;
    steps.push({
      ...phase,
      phase: phase.phase + " · Roll " + roll,
      left,
      tape: { kind: "wind", roll, duration: left },
    });
    previous = end;
  }
  return steps;
}

// Return the completed roll number only at the winding edge. The calendar
// dispatches the handoff when its clock actually reaches that edge.
export function advanceTape(
  run: TapeRun,
  step: TapeStep,
  left: number,
  start: number,
  end: number,
  returns?: TapeWinding["returns"],
) {
  const elapsed = end - start;
  if (elapsed <= 0) return;
  if (step.kind === "change") {
    if (step.remnant) {
      run.remnantMinutes = (run.remnantMinutes ?? 0) + elapsed;
      return;
    }
    run.changeMinutes += elapsed;
    if (elapsed === left) run.changes++;
    return;
  }
  const { roll, duration } = step;
  // Instant changes have no separate work segment.
  run.changes = roll - 1;
  const fraction = (roll - (left - elapsed) / duration) / run.rolls;
  run.upperUsedM = run.upperM * fraction;
  run.lowerUsedM = run.lowerM * fraction;
  for (const [i, use] of (returns ?? []).entries())
    if (use && roll <= use.rolls)
      use.usedM = i ? run.lowerUsedM : run.upperUsedM;
  run.fibreUsedM = run.fibreM * fraction;
  if (run.fibreKg !== undefined) run.fibreUsedKg = run.fibreKg * fraction;

  // Unrelated timers may split an interval. Keep a single continuous draw
  // on the same roll, but preserve every genuine pause in the time trace.
  const prev = run.draws.at(-1);
  const same = prev?.roll === roll && prev.end === start;
  const from = same ? prev.start : start;
  const span = (end - from) / duration;
  const draw = {
    start: from,
    end,
    roll,
    metres: run.lengthM * span,
    upperM: (run.upperM * span) / run.rolls,
    lowerM: (run.lowerM * span) / run.rolls,
    fibreM: (run.fibreM * span) / run.rolls,
    ...(run.fibreKg === undefined
      ? {}
      : { fibreKg: (run.fibreKg * span) / run.rolls }),
  };
  if (same) run.draws[run.draws.length - 1] = draw;
  else run.draws.push(draw);
  if (elapsed === left) return roll;
}
