import { projectHorizon, summarizeHorizon, type HorizonInput } from "./horizon";
import {
  processSeedOffsets,
  sampleDraw,
  sampleStudy,
  sampleProcesses,
  type MonteCarloInputs,
} from "./monte-carlo-inputs";
import {
  scheduleRules,
  validPlanningRules,
  type PlanningRules,
} from "./planning-rules";
import type { PlanningHorizon } from "./production-plan";
import { oversizedPlans, simulatePeriod } from "./week-engine";
import type { WeekPlan, WeekResult } from "./week-model";
import type { WeekStudy } from "./week-study";

export type GapTest = {
  key: Exclude<keyof PlanningRules, "overrides">;
  hours: number;
};

export type TrialMetrics = ReturnType<typeof trialMetrics>;
export type TrialPair = {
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

// A reserved slot is unavailable even while a truck is in transit. With
// several freezers, summing their individual peaks would overstate demand.
// Combine starts and ends at each instant before measuring the next interval.
export function freezerPeak(study: WeekStudy, run: WeekResult) {
  const ids = study.site.assets
    .filter((a) => a.kind === "freezer")
    .map((a) => a.id);
  if (!ids.length) return undefined;
  if (ids.length === 1) return run.peak[ids[0]] ?? 0;
  const cold = new Set(ids);
  const changes = new Map<number, number>();
  for (const { kind, assetId, start, end, units } of run.events) {
    if (kind !== "storage" || !units || !cold.has(assetId)) continue;
    changes.set(start, (changes.get(start) ?? 0) + units);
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

function trialMetrics(study: WeekStudy, plans: WeekPlan[], side: string) {
  const run = simulatePeriod(study.site, plans, study.options);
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
  } = summarizeHorizon(study, run, plans.length);
  // Match shiftLog's named assignments. Equipment and anonymous logistics
  // reservations have no assigned crew and add no person-minutes.
  const staffMinutes = run.events.reduce(
    (sum, e) => sum + (e.end - e.start) * (e.crew?.length ?? 0),
    0,
  );
  let released = 0,
    releaseMinutes = 0;
  for (const lot of run.lots) {
    if (lot.start === undefined) continue;
    for (const item of lot.items) {
      if (item.kind !== "slit" || item.release === undefined) continue;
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
    staffHours: staffMinutes / 60,
    releaseHours: released ? releaseMinutes / released / 60 : undefined,
    freezerPeak: freezerPeak(study, run),
  };
}

// Fix promised demand and planned starts BEFORE drawing uncertainty. A later
// inspection may delay execution, but the planner cannot foresee that delay.
function preparePlan(
  study: WeekStudy,
  plans: WeekPlan[],
  side: string,
  baseline?: WeekPlan[],
) {
  const offsets = baseline && processSeedOffsets(baseline, plans);
  const nominal = oversizedPlans(plans)
    ? plans
    : scheduleRules(study.site, plans, study.options).plans;
  return (inputs: MonteCarloInputs, seed: number) => {
    const sampled = sampleStudy(
      { ...study, plan: nominal[0] },
      seed,
      inputs,
      offsets,
    );
    const actual = inputs.processDraws
      ? nominal.map((plan, i) =>
          i === 0 ? sampled.plan : sampleProcesses(plan, seed, offsets),
        )
      : nominal;
    return trialMetrics(sampled, actual, side);
  };
}

export function prepareTrialSet(
  input: HorizonInput,
  period: PlanningHorizon,
  gaps: readonly (GapTest | undefined)[],
) {
  const { baseline } = input;
  let control: ReturnType<typeof preparePlan> | undefined;
  const alternatives = gaps.map((gap) => {
    const variant = withGap(input.variant, gap);
    const side = gap ? "Variant · " + gap.hours + " h" : "Variant";
    const { plans, adjusted, invalidBookings } = projectHorizon(
      { baseline, variant },
      period,
    );
    if (invalidBookings.length) throw Error(side + " · " + invalidBookings[0]);
    control ??= preparePlan(baseline, plans, "Baseline");
    return adjusted === plans
      ? undefined
      : preparePlan(variant, adjusted, side, plans);
  });
  const simulateBaseline = control;
  if (!simulateBaseline) throw Error("Choose a setting to test.");
  return (inputs: MonteCarloInputs, seed: number): TrialPair[] => {
    const draw = sampleDraw(seed, inputs);
    const a = simulateBaseline(inputs, seed);
    return alternatives.map((simulate) => ({
      seed,
      draw,
      a,
      b: simulate ? simulate(inputs, seed) : a,
    }));
  };
}

export function runTrialSet(
  input: HorizonInput,
  period: PlanningHorizon,
  inputs: MonteCarloInputs,
  seed: number,
  gaps: readonly (GapTest | undefined)[],
): TrialPair[] {
  return prepareTrialSet(input, period, gaps)(inputs, seed);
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
