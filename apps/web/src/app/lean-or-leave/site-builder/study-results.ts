import {
  compareHorizon,
  type HorizonMetrics,
  type HorizonResult,
  type HorizonInput,
} from "./horizon";
import { initialPeriod } from "./planning-session";
import type { PlanningHorizon } from "./production-plan";
import {
  type StudyComparison,
  type StudyMetrics,
  type StudyOutcome,
  type WeekStudy,
  measures,
  parseStudy,
  serializeStudy,
} from "./week-study";

export type StudyRequest = { study: WeekStudy; comparison?: StudyComparison };
export type StudyCalculation = { outcome: StudyOutcome; result: HorizonResult };
export type StudyReply =
  StudyCalculation | { error: string; inputIssue?: boolean };
export class SimulationIssue extends Error {}

export const week: PlanningHorizon = { weeks: 1, backlog: false };
export const year: PlanningHorizon = { weeks: 52, backlog: true };

export function comparisonPeriod(
  active: PlanningHorizon,
  mode: StudyComparison["mode"],
) {
  if (mode === "year") return year;
  if (mode === "week" || active.weeks === 1) return week;
  return active.weeks === 52 && active.backlog && !active.repeat
    ? year
    : active;
}

export function studyPeriod({ study, comparison }: StudyRequest) {
  const { weeks, demand } = study.period ?? initialPeriod(study.plan);
  return comparisonPeriod(
    { weeks, backlog: demand === "pool", repeat: demand === "repeat" },
    comparison?.mode ?? "plan",
  );
}

// The import worker has just run the solver. Reuse its in-memory comparison
// only while all input references and the demand projection are unchanged.
export function sameComparison(
  file: StudyRequest,
  input: HorizonInput,
  horizon: PlanningHorizon,
) {
  const { study, comparison } = file;
  const period = studyPeriod(file);
  return (
    comparison?.baseline === input.baseline &&
    study.site === input.variant.site &&
    study.plan === input.variant.plan &&
    study.options === input.variant.options &&
    period.weeks === horizon.weeks &&
    period.backlog === horizon.backlog &&
    !!period.repeat === !!horizon.repeat
  );
}

function metrics(result: HorizonMetrics) {
  if (result.issues.length) throw new SimulationIssue(result.issues[0]);
  const values = {} as StudyMetrics;
  for (const key of Object.keys(measures) as (keyof typeof measures)[])
    values[key] = result[key];
  Object.assign(values, result.equipment);
  if (!result.shifts) return values;
  const {
    required,
    taken,
    breakMinutes,
    walkMinutes,
    handoverMinutes,
    reliefs,
    conflicts,
  } = result.shifts;
  return {
    ...values,
    required,
    taken,
    breakMinutes,
    walkMinutes,
    handoverMinutes,
    reliefs,
    conflicts,
    staffWaitMinutes: result.staffWaitMinutes,
    setupHours: result.setupHours,
  };
}

// Run the same demand projection as Compare, using only the file's inputs.
// When exporting, validate and calculate with the exact pseudonymised inputs.
export function calculateStudy(input: StudyRequest): StudyCalculation {
  const variant = parseStudy(serializeStudy(input.study));
  const baseline = input.comparison
    ? parseStudy(serializeStudy(input.comparison.baseline))
    : variant;
  const result = compareHorizon({ baseline, variant }, studyPeriod(input));
  const outcome = input.comparison
    ? { baseline: metrics(result.a), variant: metrics(result.b) }
    : { variant: metrics(result.b) };
  return { outcome, result };
}
