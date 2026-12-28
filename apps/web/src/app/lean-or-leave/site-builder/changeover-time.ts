import {
  eventLabels,
  fibreId,
  matrixCrew,
  readCell,
  rollEvents,
  type Activity,
} from "./changeovers";
import { cellKey } from "./distribution-keys";
import { physicalDrawId, eventDraw } from "./event-draws";
import type { Asset, Material, Recipe, Site } from "./model";

export type LastRun = {
  lotId: string;
  resin: string;
  fibre?: string;
  paper?: { id: string; left: number };
  ended?: number;
};

type Job = {
  machine: Asset;
  recipe: Recipe;
  resin: string;
  lot: { id: string };
  itemId?: string;
};

// The week books paper handling at the start of the coating operation. The
// previous roll stays on the machine until exhausted or the stock changes.
function paperDemand(
  recipe: Recipe,
  rolls: Map<string, number>,
  prior?: LastRun,
) {
  const item = recipe.inputs.find(
    (i) =>
      i.materialId &&
      rolls.has(i.materialId) &&
      i.unit.trim().toLowerCase() === "m",
  );
  if (!item?.materialId) return { count: 0 };
  const id = item.materialId;
  const length = rolls.get(id)!;
  const same = prior?.paper?.id === id;
  const available = same ? prior.paper!.left : length;
  const needed = Math.max(
    0,
    Math.ceil((item.amount - available) / length - 1e-9),
  );
  return {
    count: needed + (prior?.paper && !same ? 1 : 0),
    paper: { id, left: Math.max(0, available + needed * length - item.amount) },
  };
}

export function paperRolls(materials: Material[]) {
  return new Map(
    materials
      .filter((m) => m.unit.trim().toLowerCase() === "m" && m.quantity > 0)
      .map((m) => [m.id, m.quantity]),
  );
}

export function changeTime(
  { machine, recipe, lot, resin, itemId }: Job,
  prior: LastRun | undefined,
  now: number,
  rolls: Map<string, number>,
  site?: Site,
) {
  const settings = machine.changeEvents;

  const from = prior?.resin ?? resin;
  const next: LastRun = { lotId: lot.id, resin };
  const issues: string[] = [];
  const labels: string[] = [];
  function duration(activity: Activity, a = from, b = resin, count = 1) {
    const people = matrixCrew(machine, activity, a, b);
    const value = readCell(machine, activity, { from: a, to: b, people });
    if (value !== undefined) {
      if (!site) return value * count;
      const key = cellKey(machine.id, activity, a, b, people);
      const draw = (i: number) =>
        eventDraw(
          site,
          key,
          JSON.stringify([physicalDrawId(site, itemId ?? lot.id), i]),
        );
      let total = draw(0);
      if (total === undefined) return value * count;
      // Protect the worker from unbounded paper demand in imported recipes.
      if (!Number.isSafeInteger(count) || count > 100_000)
        throw Error(
          "Check the number of roll changes in " + machine.name + ".",
        );
      for (let i = 1; i < count; i++) total += draw(i)!;
      return total;
    }
    issues.push(
      machine.name +
        " · " +
        eventLabels[activity] +
        " " +
        a +
        " → " +
        b +
        " missing matrix value for " +
        people +
        " people. The result excludes this time.",
    );
    return 0;
  }
  let base = 0;
  let resinCleaning: { minutes: number; people: number } | undefined;
  if (prior && prior.lotId !== lot.id) {
    const setup = duration("setup");
    const cleaning = duration("cleaning");
    const people = matrixCrew(machine, "cleaning", from, resin);
    if (people !== machine.crew && cleaning > 0) {
      // Only a separate cleaning team requires a second reservation. Keep
      // the original combined rounding for all ordinary changeovers.
      resinCleaning = { minutes: Math.ceil(cleaning), people };
      base = Math.ceil(setup) + resinCleaning.minutes;
    } else base = setup + cleaning;
    labels.push("Lot change " + from + " → " + resin);
  } else if (
    settings?.afterIdleMinutes &&
    prior?.ended !== undefined &&
    now - prior.ended >= settings.afterIdleMinutes
  ) {
    base = duration("cleaning");
    labels.push("Interim cleaning after a stop");
  }
  let extra = 0;
  let offcutM = 0;
  let paperChanges = 0;
  for (const activity of rollEvents(machine)) {
    const mode = settings?.mode?.[activity] ?? "included";
    let a = from,
      b = resin;
    let count = prior ? 1 : 0;
    if (activity === "film" && machine.kind === "film")
      count += (recipe.web?.rolls ?? 1) - 1;
    if (activity === "paper") {
      const use = paperDemand(recipe, rolls, prior);
      if (prior?.paper && prior.paper.id !== use.paper?.id)
        offcutM = prior.paper.left;
      next.paper = use.paper;
      count = use.count;
      paperChanges = count;
    }
    if (activity === "fibre") {
      next.fibre = fibreId(recipe);
      if (!prior?.fibre || !next.fibre || prior.fibre === next.fibre) continue;
      a = prior.fibre;
      b = next.fibre;
    }
    if (!count || mode === "included") continue;
    // Only the first change can cross resin systems. Further rolls in this
    // run all use the current resin.
    const elapsed =
      count > 1 && a !== b
        ? duration(activity, a, b) + duration(activity, b, b, count - 1)
        : duration(activity, a, b, count);
    if (!elapsed) continue;
    labels.push((count > 1 ? count + " × " : "") + eventLabels[activity]);
    if (mode === "extra") extra += elapsed;
    else base = Math.max(base, elapsed);
  }
  return {
    setup: Math.ceil(base + extra),
    resinCleaning,
    transition: labels.join(" · "),
    offcutM,
    paperChanges,
    next,
    issues,
  };
}
