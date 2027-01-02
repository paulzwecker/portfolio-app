import { isProductionPhase, type PhaseAttendance, type Recipe } from "./model";
import { coatingIndex } from "./week-coating";
import type { FilmUse, TapeRun } from "./week-model";

export type TapeWinding = {
  run: TapeRun;
  returns?: (FilmUse | undefined)[];
  changeMinutes: number;
  wound: (index: number, at: number) => void;
  tailComplete?: (at: number) => void;
};

export type TapeStep =
  | {
      kind: "wind";
      roll: number;
      duration: number;
      metres: number;
      through: number;
      gross: number;
      scrap?: "startup" | "changeover";
    }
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

function productionWindow(recipe: Recipe, duration: number) {
  const index = coatingIndex(recipe.phases);
  if (index < 0) return;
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
  return { start, productive: Math.max(1, end - start) };
}

const segments = (rolls: number, startup = 0, tail = 0) =>
  rolls + Number(!!startup) + Number(!!tail);

// Plan and execution reserve the same minimum time per visible edge.
export function nominalTapeExtra(
  recipe: Recipe,
  duration: number,
  rollChangeMinutes = 0,
) {
  const count = recipe.web?.rolls ?? 1;
  const n = segments(count, recipe.startupScrapM, recipe.changeoverScrapM);
  const window = n > 1 && productionWindow(recipe, duration);
  return window
    ? (count - 1) * rollChangeMinutes + Math.max(0, n - window.productive)
    : 0;
}

// Cumulative rounding preserves the total duration while allowing a pause
// between any two stages, even if an end is shorter than one nominal minute.
function winding(
  rolls: number,
  lengthM: number,
  startup: number,
  tail: number,
  minutes: number,
) {
  const gross = startup + lengthM * rolls + tail;
  let left = segments(rolls, startup, tail);
  const duration = Math.max(left, minutes);
  let previous = 0;
  function cut(through: number) {
    left--;
    previous = Math.min(
      duration - left,
      Math.max(previous + 1, Math.round((duration * through) / gross)),
    );
    return previous;
  }
  const first = startup ? cut(startup) : 0;
  const rollsAt = Array.from({ length: rolls }, (_, i) =>
    cut(startup + (i + 1) * lengthM),
  );
  return { first, rollsAt, duration, gross };
}

// A complete replacement feeds both ends. Slitting can start as soon as the
// last good roll leaves, in parallel with the final metres to discard.
// Input mounting and roll changes are priced separately by the stock pool.
export function tapeExposure(recipe: Recipe, slitting: number) {
  const { rolls, lengthM } = recipe.web!;
  const cycle = Math.ceil(recipe.phases.reduce((v, p) => v + p.minutes, 0));
  const startup = recipe.startupScrapM ?? 0;
  const tail = recipe.changeoverScrapM ?? 0;
  const window = (startup || tail) && productionWindow(recipe, cycle);
  if (!window)
    return (count: number) => Math.ceil((cycle * count) / rolls) + slitting;
  const { rollsAt, duration } = winding(
    rolls,
    lengthM,
    startup,
    tail,
    window.productive,
  );
  return (count: number) =>
    window.start +
    Math.max(
      count === rolls ? duration : 0,
      (rollsAt[count - 1] ?? 0) + slitting,
    );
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
  const startup = run.startupTargetM ?? 0;
  const tail = run.changeoverTargetM ?? 0;
  const { first, rollsAt, duration, gross } = winding(
    run.rolls,
    run.lengthM,
    startup,
    tail,
    phase.left,
  );
  let previous = 0;
  function draw(
    roll: number,
    metres: number,
    through: number,
    end: number,
    scrap?: "startup" | "changeover",
  ) {
    const left = end - previous;
    steps.push({
      ...phase,
      phase:
        scrap === "startup"
          ? "Startup scrap"
          : scrap === "changeover"
            ? "Changeover scrap"
            : phase.phase + " · Roll " + roll,
      left,
      tape: {
        kind: "wind",
        roll,
        duration: left,
        metres,
        through,
        gross,
        scrap,
      },
    });
    previous = end;
  }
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
    if (roll === 1 && startup) draw(roll, startup, startup, first, "startup");
    draw(roll, run.lengthM, startup + run.lengthM * roll, rollsAt[roll - 1]);
  }
  if (tail) draw(run.rolls, tail, gross, duration, "changeover");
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
  const { roll, duration, scrap, metres: stageM, through, gross } = step;
  // Instant changes have no separate work segment.
  run.changes = roll - 1;
  const pendingM = stageM * ((left - elapsed) / duration);
  if (scrap === "startup") run.startupScrapM = stageM - pendingM;
  if (scrap === "changeover") run.changeoverScrapM = stageM - pendingM;
  const fraction = (through - pendingM) / gross;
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
  const same =
    prev?.roll === roll &&
    prev.end === start &&
    (prev.startupScrapM !== undefined) === (scrap === "startup") &&
    (prev.changeoverScrapM !== undefined) === (scrap === "changeover");
  const from = same ? prev.start : start;
  const metres = stageM * ((end - from) / duration);
  const span = metres / gross;
  const draw = {
    start: from,
    end,
    roll,
    metres: scrap ? 0 : metres,
    ...(scrap === "startup" && { startupScrapM: metres }),
    ...(scrap === "changeover" && { changeoverScrapM: metres }),
    upperM: run.upperM * span,
    lowerM: run.lowerM * span,
    fibreM: run.fibreM * span,
    ...(run.fibreKg === undefined ? {} : { fibreKg: run.fibreKg * span }),
  };
  if (same) run.draws[run.draws.length - 1] = draw;
  else run.draws.push(draw);
  if (!scrap && elapsed === left) return roll;
}
