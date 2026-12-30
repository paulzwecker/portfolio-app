import { fleetSettings, stationSettings } from "./resource-capacity";
import {
  compareTrials,
  observeTrial,
  type PairEvidence,
} from "./trial-diagnostics";
import { resolveResources } from "./resource-sources";
import { departmentStaff } from "./department-staff";
import { codedRoster } from "./coded-roster";
import { codeFor } from "./resources";
import { bindDraws, bindProcessLog, runOrderId } from "./event-draws";
import { createDrawLog, type DrawLog } from "./trial-draws";
import {
  decisions,
  labCoverage,
  experimentRows,
  resolveDraws,
  type Choices,
  type Setting,
} from "./experiment-design";
import type { Distribution } from "./distribution";
import { projectHorizon, summarizeHorizon, type HorizonInput } from "./horizon";
import {
  processSeedOffsets,
  sampleDraw,
  sampleStudy,
  sampleProcesses,
  type MonteCarloInputs,
  type Resample,
} from "./monte-carlo-inputs";
import {
  scheduleRules,
  validPlanningRules,
  type PlanningRules,
} from "./planning-rules";
import type { PlanningHorizon } from "./production-plan";
import { oversizedPlans, simulatePeriod } from "./week-engine";
import { statusOf } from "./week-review";
import {
  WEEK,
  type WeekLot,
  type WeekPlan,
  type WeekResult,
} from "./week-model";
import type { WeekStudy } from "./week-study";

export type GapTest = {
  key: Exclude<keyof PlanningRules, "overrides">;
  hours: number;
};

export type TrialMetrics = ReturnType<typeof trialMetrics>;
export type { Resample };
export type ReplaySide = {
  study: WeekStudy;
  plans: WeekPlan[];
  run: WeekResult;
  metrics: TrialMetrics;
  orderIds: ReadonlyMap<string, string>;
  usesOrderIds: boolean;
  warmupWeeks?: number;
  draws: DrawLog;
};
export type Replay = { a: ReplaySide; b: ReplaySide };
export type TrialPair = {
  // Worker-only counters on the first pair of each seed, consumed on arrival.
  coverage?: Uint32Array;
  evidence?: PairEvidence;
  seed: number;
  draw: ReturnType<typeof sampleDraw>;
  a: TrialMetrics;
  b: TrialMetrics;
};

// An elapsed gap is different from the calendar-week alignment in the plant
// example. Enabling rules on a previously unruled plan adds no other gaps.
export function withGap(study: WeekStudy, gap?: GapTest): WeekStudy {
  if (!gap) return study;
  const { plan } = study;
  const rules = {
    ...(plan.rules ?? {
      film: { unit: "hours", value: 0 },
      tape: { unit: "hours", value: 0 },
      slit: { unit: "hours", value: 0 },
      cadence: { unit: "hours", value: 0 },
    }),
    [gap.key]: { unit: "hours", value: gap.hours },
  };
  if (!validPlanningRules(rules))
    throw Error("Check the gap in whole hours and the planning rules.");
  return { ...study, plan: { ...plan, rules } };
}

function resolvedStudy(study: WeekStudy): WeekStudy {
  const options = resolveResources(
    study.site,
    study.options,
    study.plan.frozen,
  );
  return options === study.options ? study : { ...study, options };
}

export function applySetting(source: WeekStudy, setting?: Setting) {
  // Resolve the current plant before the variant detaches a tested resource.
  const study = resolvedStudy(source);
  if (!setting) return study;
  return decisions(setting).reduce<WeekStudy>((s, d) => {
    if ("hours" in d) return withGap(s, d);
    if (d.key === "labStaff") {
      const current = departmentStaff(s.site);
      const Lab = { ...current.Lab };
      const roster = s.site.teams?.Lab;
      const extended = roster && [...roster];
      const codes = new Set(
        roster && codedRoster(roster, "L").map((p) => p.id),
      );
      for (const shift of labCoverage(d.value)) {
        if (extended && extended.length >= 297)
          throw Error("Extra Lab staff would exceed the 297-profile limit.");
        if (Lab[shift] >= 99)
          throw Error("Extra Lab staff would exceed 99 people on a shift.");
        Lab[shift]++;
        if (extended) {
          let n = 1;
          while (codes.has(codeFor("Lab", n))) n++;
          const id = codeFor("Lab", n);
          codes.add(id);
          extended.push({ id, name: id, shift, skills: [] });
        }
      }
      return {
        ...s,
        // Extra positions inherit the team rate. Keep personal overrides
        // on the existing roster without mutating the saved plant.
        site: {
          ...s.site,
          ...(extended && {
            teams: { ...s.site.teams, Lab: extended },
          }),
          departmentStaff: { ...current, Lab },
        },
      };
    }
    if (d.key === "vehicles")
      return { ...s, options: fleetSettings(s.options, d.value) };
    if (d.key === "labSlots")
      return { ...s, options: stationSettings(s.options, d.value) };
    if (d.key === "campaign")
      return { ...s, plan: { ...s.plan, campaign: d.value } };
    return { ...s, options: { ...s.options, [d.key]: d.value } };
  }, study);
}

// A reserved slot is unavailable even while a truck is in transit. With
// several freezers, summing their individual peaks would overstate demand.
// Combine starts and ends at each instant before measuring the next interval.
export function freezerPeak(study: WeekStudy, run: WeekResult, from = 0) {
  const ids = study.site.assets
    .filter((a) => a.kind === "freezer")
    .map((a) => a.id);
  if (!ids.length) return undefined;
  if (ids.length === 1 && !from) return run.peak[ids[0]] ?? 0;
  const cold = new Set(ids);
  const changes = new Map<number, number>();
  for (const { kind, assetId, start, end, units } of run.events) {
    if (kind !== "storage" || !units || !cold.has(assetId) || end <= from)
      continue;
    const begin = Math.max(start, from);
    changes.set(begin, (changes.get(begin) ?? 0) + units);
    changes.set(end, (changes.get(end) ?? 0) - units);
  }
  let load = ids.reduce((n, id) => n + (run.opening?.[id] ?? 0), 0);
  let peak = load;
  for (const [, delta] of [...changes].sort(([a], [b]) => a - b)) {
    load += delta;
    peak = Math.max(peak, load);
  }
  return peak;
}

// The calendar runs continuously. Promises belong to their due week, output
// belongs to its release week and open work is a stock at the final cutoff.
function windowTotals(
  study: WeekStudy,
  plans: WeekPlan[],
  run: WeekResult,
  from: number,
) {
  const lots = new Map<string, WeekLot[]>();
  let area = 0,
    sale = 0,
    open = 0,
    loss = 0,
    blocked = 0;
  for (const lot of run.lots) {
    const group = lots.get(lot.orderId) ?? [];
    group.push(lot);
    lots.set(lot.orderId, group);
    if (lot.status === "open") open++;
    if (lot.end !== undefined && lot.end > from) sale += lot.saleKg ?? 0;
    for (const item of lot.items)
      if (
        item.kind === "slit" &&
        item.release !== undefined &&
        item.release > from
      )
        area += item.area;
  }
  let orders = 0,
    dueOrders = 0,
    onTime = 0,
    dueOnTime = 0;
  for (const [i, plan] of plans.entries())
    for (const o of plan.orders) {
      const due = o.due + i * WEEK;
      if (due <= from) continue;
      const group = lots.get(runOrderId(study.site, i, o.id)) ?? [];
      orders++;
      for (const lot of group) {
        if (lot.status === "expired") loss++;
        if (lot.status === "blocked") blocked++;
      }
      const hit = statusOf({ ...o, due }, group) === "On time";
      if (hit) onTime++;
      if (due <= plans.length * WEEK) {
        dueOrders++;
        if (hit) dueOnTime++;
      }
    }
  if (!orders)
    throw Error("No orders due after warm-up. Shorten it or extend demand.");
  let setup = 0,
    staffWaitMinutes = 0;
  for (const e of run.events) {
    const minutes = Math.max(0, e.end - Math.max(from, e.start));
    if (e.kind === "setup") setup += minutes;
    if (e.kind === "staff") staffWaitMinutes += minutes;
  }
  return {
    area,
    sale,
    orders,
    dueOrders,
    otif: (100 * onTime) / orders,
    dueRate: dueOrders ? (100 * dueOnTime) / dueOrders : undefined,
    loss,
    open,
    blocked,
    setupHours: setup / 60,
    staffWaitMinutes,
  };
}

function trialMetrics(
  study: WeekStudy,
  plans: WeekPlan[],
  side: string,
  run: WeekResult,
  warmupWeeks: number,
) {
  const from = warmupWeeks * WEEK;
  if (run.issues.length) throw Error(side + " · " + run.issues[0]);
  const issue = run.kanban?.locations.find((row) => row.issue);
  if (issue) throw Error(side + " · " + issue.placeId + " · " + issue.issue);
  if (!run.totalOrders)
    throw Error("Add at least one baseline order in this period.");

  const {
    area,
    sale,
    orders,
    dueOrders,
    otif,
    dueRate,
    loss,
    open,
    blocked,
    setupHours,
    staffWaitMinutes,
  } = from
    ? windowTotals(study, plans, run, from)
    : summarizeHorizon(study, run, plans.length);
  // Match shiftLog's named assignments. Equipment and anonymous logistics
  // reservations have no assigned crew and add no person-minutes.
  let staffMinutes = 0;
  let labWaitMinutes: number | undefined;
  let labStationMinutes: number | undefined;
  for (const e of run.events) {
    if (from && e.end <= from) continue;
    const minutes = e.end - (from ? Math.max(e.start, from) : e.start);
    staffMinutes += minutes * (e.crew?.length ?? 0);
    if (e.kind === "wait" && e.service === "lab")
      labStationMinutes = (labStationMinutes ?? 0) + minutes;
    else if (e.kind === "lab") labStationMinutes ??= 0;
    // A linked process must actually use or request the Lab team. A default
    // sample, a closed lab or a busy test bench is not a personnel queue.
    if (!e.processStage || e.processOwner !== "Lab") continue;
    if (e.kind === "staff") labWaitMinutes = (labWaitMinutes ?? 0) + minutes;
    else if (e.crew?.length && e.kind !== "closed") labWaitMinutes ??= 0;
  }
  let released = 0,
    releaseMinutes = 0;
  for (const lot of run.lots) {
    if (lot.start === undefined) continue;
    for (const item of lot.items) {
      if (
        item.kind !== "slit" ||
        item.release === undefined ||
        (from && item.release <= from)
      )
        continue;
      releaseMinutes += item.release - lot.start;
      released++;
    }
  }
  return {
    area,
    sale,
    orders,
    dueOrders,
    otif,
    dueRate,
    loss,
    open,
    blocked,
    setupHours,
    staffWaitMinutes,
    labWaitMinutes,
    labStationMinutes,
    staffHours: staffMinutes / 60,
    releaseHours: released ? releaseMinutes / released / 60 : undefined,
    freezerPeak: freezerPeak(study, run, from),
  };
}

// Fix promised demand and planned starts BEFORE drawing uncertainty. A later
// inspection may delay execution, but the planner cannot foresee that delay.
function preparePlan(
  study: WeekStudy,
  plans: WeekPlan[],
  side: string,
  values: Record<string, Distribution>,
  orderIds: ReadonlyMap<string, string>,
  warmupWeeks: number,
  baseline?: { plans: WeekPlan[]; inventory: WeekStudy["site"]["inventory"] },
) {
  const enabled = Object.keys(values).length > 0 || orderIds.size > 0;
  const offsets =
    baseline &&
    processSeedOffsets(
      baseline.plans,
      plans,
      baseline.inventory,
      study.site.inventory,
    );
  const nominal = oversizedPlans(plans)
    ? plans
    : scheduleRules(study.site, plans, study.options).plans;
  return (
    inputs: MonteCarloInputs,
    seed: number,
    change?: Resample,
    log?: Pick<ReturnType<typeof createDrawLog>, "record"> & {
      process?: boolean;
    },
  ) => {
    const sampled = sampleStudy(
      { ...study, plan: nominal[0] },
      seed,
      inputs,
      offsets,
      change,
    );
    const processSeed = change?.source === "processDraws" ? change.seed : seed;
    const actual = inputs.processDraws
      ? nominal.map((plan, i) =>
          i === 0 ? sampled.plan : sampleProcesses(plan, processSeed, offsets),
        )
      : nominal;
    if (enabled || log?.process) sampled.site = { ...sampled.site };
    if (log?.process && inputs.processDraws)
      bindProcessLog(sampled.site, log.record);
    if (enabled) {
      bindDraws(sampled.site, seed, values, orderIds, {
        redraw: change?.source === "event" ? change : undefined,
        record: log?.record,
        multiweek: actual.length > 1,
      });
    }
    const run = simulatePeriod(sampled.site, actual, sampled.options);
    const metrics = trialMetrics(sampled, actual, side, run, warmupWeeks);
    return {
      study: sampled,
      plans: actual,
      run,
      metrics,
      orderIds,
      usesOrderIds: enabled,
      warmupWeeks,
    };
  };
}

function compilePlans(
  input: HorizonInput,
  period: PlanningHorizon,
  gaps: readonly (Setting | undefined)[],
  choices: Choices = {},
) {
  const baseline = resolvedStudy(input.baseline);
  const draws = resolveDraws(experimentRows(input), choices);
  const individual =
    Object.keys(choices).length ||
    Object.keys(draws.a).length ||
    Object.keys(draws.b).length;
  const sameDraws = JSON.stringify(draws.a) === JSON.stringify(draws.b);
  let control: ReturnType<typeof preparePlan> | undefined;
  const alternatives = gaps.map((gap) => {
    const variant = applySetting(input.variant, gap);
    const side = gap
      ? "Variant · " +
        ("hours" in gap ? gap.hours + " h" : gap.key + " " + gap.value)
      : "Variant";
    const { plans, adjusted, invalidBookings, baselineIds, variantIds } =
      projectHorizon({ baseline, variant }, period);
    if (invalidBookings.length) throw Error(side + " · " + invalidBookings[0]);
    control ??= preparePlan(
      baseline,
      plans,
      "Baseline",
      draws.a,
      baselineIds,
      period.warmupWeeks ?? 0,
    );
    return adjusted === plans && sameDraws
      ? undefined
      : preparePlan(
          variant,
          adjusted,
          side,
          draws.b,
          variantIds,
          period.warmupWeeks ?? 0,
          {
            plans,
            inventory: baseline.site.inventory,
          },
        );
  });
  const simulateBaseline = control;
  if (!simulateBaseline) throw Error("Choose a setting to test.");
  function check(inputs: MonteCarloInputs) {
    if (
      individual &&
      (inputs.receiptDelayHours ||
        inputs.labPercent ||
        inputs.changeoverPercent)
    )
      throw Error("Choose individual distributions or run-wide examples.");
  }
  return { simulateBaseline, alternatives, check };
}

export function prepareTrialSet(
  input: HorizonInput,
  period: PlanningHorizon,
  gaps: readonly (Setting | undefined)[],
  choices: Choices = {},
) {
  const { simulateBaseline, alternatives, check } = compilePlans(
    input,
    period,
    gaps,
    choices,
  );
  return (
    inputs: MonteCarloInputs,
    seed: number,
    onSettingComplete?: (completed: number) => void,
    observe?: (side: number, key: string, event: string, value: number) => void,
  ): TrialPair[] => {
    check(inputs);
    const draw = sampleDraw(seed, inputs);
    const log = (side: number) =>
      observe
        ? {
            process: true,
            record: (key: string, event: string, value: number) =>
              observe(side, key, event, value),
          }
        : undefined;
    const base = simulateBaseline(inputs, seed, undefined, log(-1));
    const a = base.metrics;
    const before = alternatives.some(Boolean) ? observeTrial(base) : undefined;
    return alternatives.map((simulate, index) => {
      const result = simulate?.(inputs, seed, undefined, log(index));
      const b = result?.metrics ?? a;
      const evidence =
        before && result
          ? compareTrials(before, observeTrial(result))
          : undefined;
      onSettingComplete?.(index + 1);
      return { seed, draw, a, b, evidence };
    });
  };
}

// Keep the plan and all other streams paired. Reuse the archived original
// measurements on the caller's side. No baseline is simulated here.
export function prepareResample(
  input: HorizonInput,
  period: PlanningHorizon,
  setting: Setting | undefined,
  choices: Choices,
) {
  const { simulateBaseline, alternatives, check } = compilePlans(
    input,
    period,
    [setting],
    choices,
  );
  const variant = alternatives[0] ?? simulateBaseline;
  return (inputs: MonteCarloInputs, seed: number, change: Resample) => {
    check(inputs);
    return variant(inputs, seed, change).metrics;
  };
}

// Normal runs retain metrics and compact diagnostics. Recreate just this seed
// through the same plan compiler before releasing any event history to the UI.
export function replayPair(
  input: HorizonInput,
  period: PlanningHorizon,
  setting: Setting | undefined,
  choices: Choices,
  inputs: MonteCarloInputs,
  pair: TrialPair,
): Replay {
  const { simulateBaseline, alternatives, check } = compilePlans(
    input,
    period,
    [setting],
    choices,
  );
  check(inputs);
  const { seed } = pair;
  function replay(simulate: typeof simulateBaseline): ReplaySide {
    const log = createDrawLog();
    return { ...simulate(inputs, seed, undefined, log), draws: log.finish() };
  }
  const a = replay(simulateBaseline);
  const b = alternatives[0] ? replay(alternatives[0]) : a;
  const same = <T extends object>(actual: T, expected: T) =>
    (Object.keys(actual) as (keyof T)[]).every(
      (k) => actual[k] === expected[k],
    );
  if (
    !same(sampleDraw(seed, inputs), pair.draw) ||
    !same(a.metrics, pair.a) ||
    !same(b.metrics, pair.b) ||
    (pair.evidence &&
      JSON.stringify(pair.evidence) !==
        JSON.stringify(compareTrials(observeTrial(a), observeTrial(b))))
  )
    throw Error(
      "The replay does not match the recorded trial. Run the experiment again.",
    );
  return { a, b };
}

export function runTrialSet(
  input: HorizonInput,
  period: PlanningHorizon,
  inputs: MonteCarloInputs,
  seed: number,
  gaps: readonly (Setting | undefined)[],
  choices: Choices = {},
): TrialPair[] {
  return prepareTrialSet(input, period, gaps, choices)(inputs, seed);
}

export function runTrial(
  input: HorizonInput,
  period: PlanningHorizon,
  inputs: MonteCarloInputs,
  seed: number,
  gap?: GapTest,
): TrialPair {
  return runTrialSet(input, period, inputs, seed, [gap])[0];
}
