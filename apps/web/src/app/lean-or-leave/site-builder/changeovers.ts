import type { Asset, Changeover, Recipe, Site } from "./model";
import { mixerOutputs, resinSystem } from "./materials-resin";
import { cellField, setDistribution } from "./distribution-keys";

function validSystem(value: unknown): value is string {
  return (
    typeof value === "string" && value.trim() !== "" && value === value.trim()
  );
}

function minutes(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

// A resin transition is directed. A same-system change may still require cleaning.
export function validChangeovers(value: unknown): value is Changeover[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<string>();
  for (const rule of value) {
    if (
      !validSystem(rule?.from) ||
      !validSystem(rule.to) ||
      !Number.isInteger(rule.people) ||
      rule.people < 1 ||
      rule.people > 30 ||
      !minutes(rule.setup) ||
      !minutes(rule.cleaning) ||
      !Number.isFinite(rule.setup + rule.cleaning)
    )
      return false;
    const key = JSON.stringify([rule.from, rule.to, rule.people]);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

export function changeoverRows(rules: Changeover[], people: number) {
  const rows = new Map<
    string,
    Pick<Changeover, "from" | "to"> & { rule?: Changeover }
  >();
  for (const rule of rules) {
    const { from, to } = rule;
    const pair = JSON.stringify([from, to]);
    if (!rows.has(pair) || rule.people === people) {
      rows.set(pair, {
        from,
        to,
        rule: rule.people === people ? rule : undefined,
      });
    }
  }
  return [...rows.values()];
}

export const eventLabels = {
  setup: "Setup",
  cleaning: "Cleaning",
  film: "Film change",
  paper: "Paper change",
  fibre: "Fibre change",
};
export type Activity = keyof typeof eventLabels;
export type RollEvent = Exclude<Activity, "setup" | "cleaning">;
type Timing = "included" | "extra" | "parallel";
type Direction = Pick<Changeover, "from" | "to" | "people">;
type Cell = Direction & { activity: Activity; minutes: number };
export type ChangeEvents = {
  // A complete setup/cleaning pair lives in changeovers. Until its second
  // value exists, the individual measured cell is kept here, never as zero.
  times: Cell[];
  mode?: Partial<Record<RollEvent, Timing>>;
  afterIdleMinutes?: number;
  // A mixer may require a separate team only for deep cleaning on a
  // change of resin. Omitted values follow the production crew.
  resinCleaningCrew?: number;
};

export function rollEvents(asset: Asset): RollEvent[] {
  return asset.kind === "film"
    ? ["film", "paper"]
    : asset.kind === "tape"
      ? ["film", "fibre"]
      : [];
}

function same(a: Direction, b: Direction) {
  return a.from === b.from && a.to === b.to && a.people === b.people;
}

export function validChangeEvents(asset: Asset): boolean {
  const events = asset.changeEvents;
  if (!events || !Array.isArray(events.times)) return false;
  const { afterIdleMinutes, mode, resinCleaningCrew } = events;
  if (
    resinCleaningCrew !== undefined &&
    (asset.kind !== "mixer" ||
      !Number.isInteger(resinCleaningCrew) ||
      resinCleaningCrew < 1 ||
      resinCleaningCrew > 30)
  )
    return false;
  if (
    afterIdleMinutes !== undefined &&
    (!Number.isInteger(afterIdleMinutes) ||
      afterIdleMinutes < 1 ||
      afterIdleMinutes > 10080)
  )
    return false;
  const allowed: Activity[] = ["setup", "cleaning", ...rollEvents(asset)];
  if (
    mode !== undefined &&
    (!mode ||
      typeof mode !== "object" ||
      Array.isArray(mode) ||
      Object.entries(mode).some(
        ([kind, timing]) =>
          !rollEvents(asset).includes(kind as RollEvent) ||
          !["included", "extra", "parallel"].includes(timing),
      ))
  )
    return false;
  const key = (activity: string, r: Direction) =>
    JSON.stringify([activity, r.from, r.to, r.people]);
  const seen = new Set((asset.changeovers ?? []).map((r) => key("pair", r)));
  for (const cell of events.times) {
    if (
      !cell ||
      !allowed.includes(cell.activity) ||
      !validSystem(cell.from) ||
      !validSystem(cell.to) ||
      !Number.isInteger(cell.people) ||
      cell.people < 1 ||
      cell.people > 30 ||
      !minutes(cell.minutes) ||
      cell.minutes >= 1_000_000 ||
      (cell.activity === "fibre" && cell.from === cell.to)
    )
      return false;
    const id = key(
      cell.activity === "setup" || cell.activity === "cleaning"
        ? "pair"
        : cell.activity,
      cell,
    );
    if (seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

export function readCell(
  asset: Asset,
  activity: Activity,
  direction: Direction,
) {
  if (activity === "setup" || activity === "cleaning") {
    const pair = asset.changeovers?.find((r) => same(r, direction));
    if (pair) return pair[activity];
  }
  return asset.changeEvents?.times.find(
    (r) => r.activity === activity && same(r, direction),
  )?.minutes;
}

export function matrixCrew(
  asset: Asset,
  activity: Activity,
  from: string,
  to: string,
) {
  return activity === "cleaning" && from !== to && asset.kind === "mixer"
    ? (asset.changeEvents?.resinCleaningCrew ?? asset.crew)
    : asset.crew;
}

// A crew change selects existing directed durations. It must not synthesize
// new matrix entries, drop existing directions or substitute another crew.
export function resinCleaningCrews(asset: Asset): number[] {
  if (asset.kind !== "mixer") return [];
  // Cell identities are unique after project validation. Count coverage
  // in one pass so even a sparse import never builds a quadratic grid.
  const systems = new Set<string>();
  const supplied = new Map<number, number>();
  for (const cell of [
    ...(asset.changeovers ?? []),
    ...(asset.changeEvents?.times ?? []),
  ]) {
    systems.add(cell.from);
    systems.add(cell.to);
    if (cell.from === cell.to) continue;
    if (!("activity" in cell) || cell.activity === "cleaning")
      supplied.set(cell.people, (supplied.get(cell.people) ?? 0) + 1);
  }
  return [...supplied]
    .filter(([, n]) => n === systems.size * (systems.size - 1))
    .map(([v]) => v)
    .sort((a, b) => a - b);
}

export function canSetResinCleaningCrew(asset: Asset, count: number) {
  return resinCleaningCrews(asset).includes(count);
}

// One edit is one immutable patch, so undo, import and autosave see identical data.
export function writeCell(
  asset: Asset,
  activity: Activity,
  direction: Direction,
  value: number | undefined,
): Pick<Asset, "changeovers" | "changeEvents" | "uncertainty"> {
  const paired = activity === "setup" || activity === "cleaning";
  const changes = asset.changeovers ?? [];
  const times = (asset.changeEvents?.times ?? []).filter(
    (c) =>
      !same(c, direction) ||
      (c.activity !== activity &&
        !(paired && (c.activity === "setup" || c.activity === "cleaning"))),
  );
  let changeovers = changes;
  const { from, to, people } = direction;
  const ids = { from, to, people };
  if (paired) {
    const setup =
      activity === "setup" ? value : readCell(asset, "setup", direction);
    const cleaning =
      activity === "cleaning" ? value : readCell(asset, "cleaning", direction);
    const index = changes.findIndex((r) => same(r, direction));
    changeovers = changes.slice();
    if (setup !== undefined && cleaning !== undefined) {
      changeovers[index === -1 ? changes.length : index] = {
        ...ids,
        setup,
        cleaning,
      };
    } else {
      if (index >= 0) changeovers.splice(index, 1);
      if (setup !== undefined)
        times.push({ ...ids, activity: "setup", minutes: setup });
      if (cleaning !== undefined)
        times.push({ ...ids, activity: "cleaning", minutes: cleaning });
    }
  } else if (value !== undefined)
    times.push({ ...ids, activity, minutes: value });
  const field = cellField(activity, from, to, people);
  return {
    changeovers,
    changeEvents: { ...asset.changeEvents, times },
    ...(value === undefined && asset.uncertainty?.[field]
      ? { uncertainty: setDistribution(asset.uncertainty, field) }
      : {}),
  };
}

export function fibreId(recipe: Pick<Recipe, "inputs">) {
  const fibre = recipe.inputs.find((i) => i.unit.trim().toLowerCase() === "kg");
  return fibre?.materialId || fibre?.name;
}

export function axes(asset: Asset, activity: Activity): string[] {
  const fibres = activity === "fibre";
  const extra = (asset.changeEvents?.times ?? []).filter(
    (t) => (t.activity === "fibre") === fibres,
  );
  const existing = fibres
    ? (asset.recipes ?? []).map(fibreId).filter((v): v is string => !!v)
    : (asset.changeovers ?? []).flatMap((r) => [r.from, r.to]);
  return [...new Set([...existing, ...extra.flatMap((r) => [r.from, r.to])])];
}

// All output resins are available even on an empty machine. Keep older,
// unlinked measurements visible without inventing entries for missing pairs.
export function matrixAxes(site: Site, asset: Asset, activity: Activity) {
  const keys = axes(asset, activity);
  if (activity === "fibre") return keys;
  const outputs = mixerOutputs(site);
  const systems = new Set(keys);
  for (const m of site.materials ?? [])
    if (m.resinSystem || outputs.has(m.id)) systems.add(resinSystem(m));
  return [...systems].sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );
}

// Extra handling is assumed to be within the recipe's existing time budget.
// Only explicit opt-in books additional downtime on the weekly calendar.
export function withChangeEvents(asset: Asset): Asset {
  if (asset.changeEvents || !rollEvents(asset).length) return asset;
  const times: Cell[] = [];
  for (const activity of rollEvents(asset)) {
    const systems = axes(asset, activity);
    // Keep imported sparse plants sparse instead of guessing thousands of times.
    if (systems.length > 12) continue;
    for (const from of systems)
      for (const to of systems) {
        if (activity === "fibre" && from === to) continue;
        const base =
          activity === "paper"
            ? 12
            : activity === "fibre"
              ? 25
              : asset.kind === "film"
                ? 8
                : 12;
        for (const people of [asset.crew, asset.crew + 1].filter(
          (n) => n <= 30,
        )) {
          times.push({
            from,
            to,
            activity,
            people,
            minutes: Math.round(base * (people === asset.crew ? 1 : 0.75)),
          });
        }
      }
  }
  return { ...asset, changeEvents: { times } };
}
