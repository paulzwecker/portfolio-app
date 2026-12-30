import { codedRoster, rosterPrefix } from "./coded-roster";
import { profilesFromPositions, type TeamKind } from "./resources";
import type { Role } from "./team-coverage";
import { drawDistribution, type Distribution } from "./distribution";
import { percentile } from "./process-results";
import type { ProcessGraph, ProcessOptions } from "./process-v7";
import {
  inspectionKey,
  cycleKey,
  outcomeKey,
  processKey,
  sampleKey,
  speedKey,
  staffKey,
  personalKey,
  rotationKey,
} from "./distribution-keys";
import type { Person, Recipe, SamplePlan, Shift, Site, Step } from "./model";
import { mixerCycle, timedRecipe, withMixerCycle } from "./recipe-scaling";
import { sampleLimits, sampleMaterial } from "./sample-plan";
import { shiftMinutes } from "./shift-policy";
import {
  dutyWindow,
  legacyShiftAt,
  nextDutyChange,
  rosterAt,
} from "./shift-model";
import { weeklyOrderId } from "./week-model";

// The MC worker supplies a distinct site snapshot per run. Runtime state never
// enters the model, planning calendar, project history or exported study.
type DrawOptions = {
  multiweek?: boolean;
  redraw?: { key?: string; seed: number };
  record?: (key: string, event: string, value: number) => void;
};
const runs = new WeakMap<
  Site,
  {
    seed: number;
    values: Record<string, Distribution>;
    orderIds?: ReadonlyMap<string, string>;
  } & DrawOptions
>();

export function bindDraws(
  site: Site,
  seed: number,
  values: Record<string, Distribution>,
  orderIds?: ReadonlyMap<string, string>,
  options?: DrawOptions,
) {
  runs.set(site, { seed, values, orderIds, ...options });
}

// The process runtime uses its own seeds. Observe those draws without
// changing the event sampler, order identities or any planned duration.
const processLogs = new WeakMap<Site, NonNullable<DrawOptions["record"]>>();
export function bindProcessLog(
  site: Site,
  record: NonNullable<DrawOptions["record"]>,
) {
  processLogs.set(site, record);
}
export function processObserver(
  site: Site,
  modelId: string,
  seed: number,
): ProcessOptions["observeDraw"] {
  const log = processLogs.get(site);
  if (!log) return;
  return (block, attempt, kind, value) => {
    const key =
      kind === "minutes"
        ? processKey(modelId, block.id)
        : outcomeKey(modelId, block.id, block.outcomes!);
    log(key, seed + "/" + attempt, value);
  };
}

function eventSeed(run: DrawOptions & { seed: number }, key: string) {
  return run.redraw?.key === key ? run.redraw.seed : run.seed;
}

// The calendar and purchasing share operation IDs. Match shifted backlog
// orders by their original demand week while keeping weekly repeats distinct.
export function runOrderId(site: Site, index: number, id: string) {
  const scheduled = weeklyOrderId(index, id);
  return runs.get(site)?.orderIds?.get(scheduled) ?? scheduled;
}

// Week one has no prefix in a single-week calendar. Canonicalize only
// physical work IDs, never a named delivery, roster index or material ID.
export function physicalDrawId(site: Site, id: string) {
  if (!runs.get(site)?.multiweek) return id;
  if (id.startsWith("W1-")) return id.slice(3);
  // Separate later weeks from user-supplied IDs starting with "W2-" etc.
  return /^W[0-9]+-/.test(id) ? "\u0000" + id : id;
}

// Use physical event identities rather than a stream cursor. Checking a setup
// twice or dispatching another lot first must not change this lot's draw.
export function eventDraw(site: Site, key: string, event: string) {
  const run = runs.get(site);
  const distribution = run?.values[key];
  if (!run || !distribution) return;
  const value = drawDistribution(
    distribution,
    eventSeed(run, key),
    JSON.stringify([key, event]),
  );
  run.record?.(key, event, value);
  return value;
}

// Keep the process seed, retry counters and connected decision paths intact.
// Only the probability thresholds of selected blocks differ in this run.
export function processWithChoices(
  site: Site,
  modelId: string,
  graph: ProcessGraph,
) {
  const values = runs.get(site)?.values;
  if (!values) return graph;
  const blocks = graph.blocks.map((block) => {
    if (!block.outcomes) return block;
    const choice = values[outcomeKey(modelId, block.id, block.outcomes)];
    if (!choice) return block;
    return {
      ...block,
      outcomes: block.outcomes.map((o, i) => ({
        ...o,
        probability: choice.params[i],
      })),
    };
  });
  return { ...graph, blocks };
}

export function runningRecipe(
  site: Site,
  assetId: string,
  recipe: Recipe,
  operation: string,
) {
  if (!runs.has(site)) return recipe;
  if (!recipe.speedMPerMinute) {
    const draw = eventDraw(
      site,
      cycleKey(assetId, recipe.productId, recipe.stepId),
      operation,
    );
    if (draw === undefined) return recipe;
    const cycle = mixerCycle(recipe);
    return cycle
      ? withMixerCycle(recipe, Math.max(cycle.fixed + 1, Math.round(draw)))
      : recipe;
  }
  const speed = eventDraw(
    site,
    speedKey(assetId, recipe.productId, recipe.stepId),
    operation,
  );
  return speed === undefined
    ? recipe
    : timedRecipe({ ...recipe, speedMPerMinute: Math.max(0.01, speed) });
}

export function inspectionMinutes(
  site: Site,
  materialId: string,
  field: "sampling" | "measurement",
  event: string,
  nominal: number,
) {
  const draw = eventDraw(
    site,
    inspectionKey(materialId, field),
    physicalDrawId(site, event),
  );
  return draw === undefined ? nominal : Math.max(1, Math.round(draw));
}

export function sampleAt(
  site: Site,
  productId: string,
  step: Step,
  plan: SamplePlan | undefined,
  event: string,
) {
  if (!plan || !runs.has(site)) return { sample: plan, delay: 0 };
  const sample = { ...plan };
  const material = sampleMaterial(site, step);
  const draw = (field: string) =>
    eventDraw(
      site,
      sampleKey(productId, step.id, field),
      physicalDrawId(site, event),
    );
  for (const field of [
    "sampling",
    "transport",
    "notification",
    "scheduling",
    "measurement",
    "feedback",
  ] as const) {
    // An explicit workflow value has precedence over a material default.
    if (
      (field === "sampling" || field === "measurement") &&
      step.sample?.[field] === undefined &&
      material?.inspection
    ) {
      sample[field] = inspectionMinutes(
        site,
        material.id,
        field,
        event,
        plan[field],
      );
    } else {
      const value = draw(field);
      if (value !== undefined)
        sample[field] = Math.max(sampleLimits[field][0], Math.round(value));
    }
  }
  const delay = Math.round(draw("failure") ?? 0);
  sample.transport += delay;
  return { sample, delay };
}

// Use one roster for every assignment, break and rework reservation within
// a shift. A missing operator cannot be offered to another machine later.
export function shiftAttendance(
  site: Site,
  team: Person[],
  role: Role = "Production",
) {
  const shifts: Shift[] = ["Früh", "Spät", "Nacht"];
  const run = runs.get(site);
  const rotates = team.some((p) => p.rotation);
  const roster = new Map<number, Person[]>();
  const scheduled = rotates
    ? (at: number) => {
        const until = nextDutyChange(site, at);
        const active = roster.get(until) ?? rosterAt(site, team, at);
        roster.set(until, active);
        return active;
      }
    : undefined;
  if (!run) return scheduled;
  const keys = shifts.map((s) => {
    const roleKey = staffKey(s, role);
    // A configured override excluded by an experiment's Fixed mode is
    // nominal attendance. It still shields this team from its parent rate.
    return run.values[roleKey] || site.uncertainty?.[roleKey]
      ? roleKey
      : staffKey(s);
  });
  const individual = new Map<Person, string>();
  if (team.some((p) => p.absence)) {
    const codes = codedRoster(team, rosterPrefix[role]);
    team.forEach((p, i) => {
      if (p.absence) individual.set(p, personalKey(role, codes[i].id));
    });
  }
  const overrides = new Map<string, string>();
  for (const model of site.shiftModels ?? []) {
    const key = rotationKey(model.id, role);
    if (model.absence?.[role] || run.values[key]) overrides.set(model.id, key);
  }
  if (
    !individual.size &&
    ![...keys, ...overrides.values()].some((key) => run.values[key])
  )
    return scheduled;

  const sample = (index: number, current: Person[], key: string) => {
    const missing = new Set<Person>();
    const inherited = current.filter((person) => {
      const own = individual.get(person);
      if (!own) return true;
      const draw = eventDraw(site, own, String(index));
      if (draw !== undefined) {
        // A personal empirical percentage is a chance, not a headcount
        // rounded to zero or one before sampling.
        const absent =
          run.values[own].kind === "empirical"
            ? percentile(
                eventSeed(run, own),
                JSON.stringify([own, index, "present"]),
                0,
              ) < draw
            : draw > 0;
        if (absent) missing.add(person);
      }
      return false;
    });
    if (inherited.length && run.values[key]?.kind === "empirical") {
      // One observed rate per shift, applied to each inheriting team.
      const rate = eventDraw(site, key, String(index))!;
      const absent = Math.round((inherited.length * rate) / 100);
      const ranking = inherited
        .map((person, i) => ({
          person,
          value: percentile(
            eventSeed(run, key),
            JSON.stringify(
              role === "Production"
                ? [key, index, "roster"]
                : [key, index, "roster", role],
            ),
            i,
          ),
        }))
        .sort((a, b) => a.value - b.value);
      for (const { person } of ranking.slice(0, absent)) missing.add(person);
    } else if (run.values[key]?.kind === "binomial") {
      // Keep production's draw identities stable. Give each other team
      // its own positions even when sharing the same shift distribution.
      current.forEach((person, position) => {
        if (individual.has(person)) return;
        const event =
          role === "Production" ? [index, position] : [index, role, position];
        if (eventDraw(site, key, JSON.stringify(event))) missing.add(person);
      });
    }
    return current.filter((p) => !missing.has(p));
  };
  if (!rotates) {
    const teams = shifts.map((s) => team.filter((p) => p.shift === s));
    return (at: number) => {
      const index = Math.floor(at / shiftMinutes);
      const cached = roster.get(index);
      if (cached) return cached;
      const shift = shifts.indexOf(legacyShiftAt(at));
      const available = sample(index, teams[shift], keys[shift]);
      roster.set(index, available);
      return available;
    };
  }
  // One draw per actual duty. A 09–17 member keeps the same result at
  // 14:00, even while the fixed-shift roster changes around them.
  const draws = new Map<number, Set<Person>>();
  function attending(start: number) {
    const cached = draws.get(start);
    if (cached) return cached;
    // Sample all co-starters, even if the first query comes later in the
    // day after some of them have gone home. Never resample a shorter duty.
    const groups = new Map<string, Person[]>();
    for (const p of team) {
      if (dutyWindow(site, p, start)?.start !== start) continue;
      const key =
        (p.rotation && overrides.get(p.rotation.modelId)) ??
        keys[shifts.indexOf(legacyShiftAt(start))];
      const members = groups.get(key) ?? [];
      members.push(p);
      groups.set(key, members);
    }
    const present = new Set<Person>();
    for (const [key, members] of groups)
      for (const p of sample(start / shiftMinutes, members, key))
        present.add(p);
    draws.set(start, present);
    return present;
  }
  return (at: number) => {
    const until = nextDutyChange(site, at);
    const cached = roster.get(until);
    if (cached) return cached;
    const shift = legacyShiftAt(at);
    const active = team
      .filter((p) => {
        const duty = dutyWindow(site, p, at);
        return duty && attending(duty.start).has(p);
      })
      .map((p) => (p.shift === shift ? p : { ...p, shift }));
    roster.set(until, active);
    return active;
  };
}

export function departmentAttendance(
  site: Site,
  role: TeamKind,
  positions: Record<Shift, number>,
) {
  if (!runs.has(site) && !site.teams?.[role]?.some((p) => p.rotation)) return;
  const team = site.teams?.[role] ?? profilesFromPositions(role, positions);
  return shiftAttendance(site, team, role);
}
