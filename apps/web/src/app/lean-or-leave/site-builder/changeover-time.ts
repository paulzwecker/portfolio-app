import {
  eventLabels,
  fibreId,
  readCell,
  rollEvents,
  type Activity,
} from "./changeovers";
import type { Asset, Material, Recipe } from "./model";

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
  { machine, recipe, lot, resin }: Job,
  prior: LastRun | undefined,
  now: number,
  rolls: Map<string, number>,
) {
  const settings = machine.changeEvents;
  const { crew: people } = machine;
  const from = prior?.resin ?? resin;
  const next: LastRun = { lotId: lot.id, resin };
  const issues: string[] = [];
  const labels: string[] = [];
  function duration(activity: Activity, a = from, b = resin) {
    const value = readCell(machine, activity, { from: a, to: b, people });
    if (value !== undefined) return value;
    issues.push(
      machine.name +
        " · " +
        eventLabels[activity] +
        " " +
        a +
        " → " +
        b +
        " ohne Matrixwert für " +
        people +
        " Personen. Diese Zeit fehlt im Ergebnis.",
    );
    return 0;
  }
  let base = 0;
  if (prior && prior.lotId !== lot.id) {
    base = duration("setup") + duration("cleaning");
    labels.push("Loswechsel " + from + " → " + resin);
  } else if (
    settings?.afterIdleMinutes &&
    prior?.ended !== undefined &&
    now - prior.ended >= settings.afterIdleMinutes
  ) {
    base = duration("cleaning");
    labels.push("Zwischenreinigung nach Stillstand");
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
        ? duration(activity, a, b) + (count - 1) * duration(activity, b, b)
        : count * duration(activity, a, b);
    if (!elapsed) continue;
    labels.push((count > 1 ? count + " × " : "") + eventLabels[activity]);
    if (mode === "extra") extra += elapsed;
    else base = Math.max(base, elapsed);
  }
  return {
    setup: Math.ceil(base + extra),
    transition: labels.join(" · "),
    offcutM,
    paperChanges,
    next,
    issues,
  };
}
