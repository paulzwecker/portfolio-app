import { parseTarget } from "./monte-carlo-stats";
import {
  distributionPrecision,
  earliestCheck,
  lastCheckpoint,
  trackedOutcomes,
} from "./distribution-convergence";
import type { HorizonRequest } from "./horizon";
import {
  axesFor,
  decisions,
  labCoverageLabel,
  validateGoals,
  type Axis,
  type Goal,
  type Choices,
  type Setting,
} from "./experiment-design";
import type { TrialPair, TrialMetrics } from "./monte-carlo-engine";
import {
  defaultMonteCarloInputs,
  trialSeed,
  validMonteCarloInputs,
  type MonteCarloInputs,
} from "./monte-carlo-inputs";
import { MAX_PROCESS_SEED } from "./week-model";
import { validateMonitor, defaultMonitor, type Monitor } from "./convergence";

// Keep a bounded, inspectable set of paired KPI rows in the browser.
export const MAX_TRIALS = 100_000;
export const MAX_PAIRS = 200_000;
export const trialLimit = (settings: number) =>
  Math.min(MAX_TRIALS, Math.floor(MAX_PAIRS / Math.max(1, settings)));

export const automaticLimit = (settings: number) =>
  lastCheckpoint(trialLimit(settings));

export type MonteForm = Axis & {
  name: string;
  description: string;
  trials: string;
  seed: string;
  inputs: MonteCarloInputs;
  choices: Choices;
  goals: Goal[];
  extra: Axis[];
  monitor: Monitor;
};
export const initialForm = (weeks: number): MonteForm => ({
  monitor: defaultMonitor(),
  name: "Production study",
  description: "",
  choices: {},
  goals: [],
  extra: [],
  trials: weeks > 12 ? "5" : "30",
  seed: "42",
  inputs: defaultMonteCarloInputs,
  lever: "current",
  values: "0, 1, 3, 7",
  unit: "days",
});

// InitialForm remains the compatibility default for legacy files.
export function automaticForm(weeks: number): MonteForm {
  const form = initialForm(weeks);
  form.monitor = {
    ...form.monitor,
    mode: "distribution",
    automatic: true,
    early: true,
    inputPrecision: "5",
    precision: distributionPrecision,
  };
  return form;
}

export type MonteRequest = HorizonRequest & { form: MonteForm };
export type MonteOutput = {
  rows: TrialPair[][];
  gaps: (Setting | undefined)[];
  identical: boolean[];
};

// Each trial shares a seed and one baseline across all decision settings.
// The final pair publishes the report directly, so this is always the next pair.
export function trialProgress(
  completedPairs: number,
  settings: number,
  first: number,
) {
  const index = Math.floor(completedPairs / settings);
  return {
    trial: index + 1,
    seed: trialSeed(first, index),
    setting: (completedPairs % settings) + 1,
    settings,
    completed: completedPairs / settings,
  };
}

export function parseForm(form: MonteForm) {
  const { name, description, trials, seed, inputs, extra, goals } = form;
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 90 ||
    typeof description !== "string" ||
    description.length > 1000
  )
    throw Error(
      "Give your experiment a name and a description of up to 1,000 characters.",
    );
  if (
    typeof trials !== "string" ||
    typeof seed !== "string" ||
    !/^\d+$/.test(trials) ||
    !/^\d+$/.test(seed)
  )
    throw Error("Enter whole numbers for trials and seed.");
  validateGoals(goals);
  validateMonitor(form.monitor, goals.length > 0);
  const gaps = axesFor(form, extra);
  const limit = trialLimit(gaps.length);
  const auto = form.monitor.automatic;
  const count = auto ? automaticLimit(gaps.length) : Number(trials),
    first = Number(seed);
  if (
    auto &&
    (earliestCheck(
      trackedOutcomes(form).length * gaps.length,
      parseTarget("otif", form.monitor.precision)!,
    ) ?? Infinity) > limit
  )
    throw Error(
      "The outcome tolerance cannot be reached within the browser safety limit. Increase the tolerance or reduce the number of settings.",
    );
  if (
    !Number.isInteger(Number(trials)) ||
    Number(trials) < 2 ||
    Number(trials) > (auto ? MAX_TRIALS : limit)
  )
    throw Error(
      "Choose between 2 and " +
        limit.toLocaleString("en-US") +
        " trials per setting. The browser holds up to 200,000 pairs.",
    );
  if (!Number.isInteger(first) || first < 1 || first > MAX_PROCESS_SEED)
    throw Error("Enter a whole starting seed from 1 to 2,147,483,647.");
  if (!validMonteCarloInputs(inputs))
    throw Error("Check the delay and percentage ranges.");
  return { count, first, gaps };
}

// Numeric samples and fixed labels only. No plant, order, or employee names.
const columns: (keyof TrialMetrics)[] = [
  "otif",
  "dueRate",
  "area",
  "sale",
  "loss",
  "setupHours",
  "freezerPeak",
  "staffHours",
  "releaseHours",
  "staffWaitMinutes",
  "labWaitMinutes",
  "labStationMinutes",
  "blocked",
  "open",
  "orders",
  "dueOrders",
];
export function trialCsvParts(
  { period, form }: MonteRequest,
  output: MonteOutput,
) {
  const { inputs } = form;
  const header = [
    "weeks",
    "demand",
    "gap",
    "gapHours",
    "decisions",
    "trial",
    "seed",
    "maxDelayHours",
    "labRangePct",
    "changeoverRangePct",
    "processDraws",
    "delayHours",
    "labPct",
    "changeoverPct",
    ...["baseline", "variant"].flatMap((side) =>
      columns.map((c) => side + "_" + c),
    ),
  ];
  const parts: string[] = [header.join(",") + "\r\n"];
  const lines: string[] = [];
  output.rows.forEach((rows, i) => {
    const label = output.gaps[i]
      ? decisions(output.gaps[i]!)
          .map(
            (d) =>
              d.key +
              "=" +
              ("hours" in d
                ? d.hours + "h"
                : d.key === "labStaff"
                  ? labCoverageLabel(d.value)
                  : d.value),
          )
          .join("|")
      : "current";
    rows.forEach(({ a, b, seed, draw }, j) => {
      lines.push(
        [
          period.weeks,
          (period.continuous
            ? "continuous"
            : period.repeat
              ? "repeat"
              : period.backlog
                ? "pool"
                : "carry") +
            (period.poolCheck ? "|receiving" : "") +
            (period.warmupWeeks ? "|warmup=" + period.warmupWeeks : ""),
          output.gaps[i]?.key ?? "current",
          "hours" in (output.gaps[i] ?? {})
            ? (output.gaps[i] as { hours: number }).hours
            : undefined,
          label,
          j + 1,
          seed,
          inputs.receiptDelayHours,
          inputs.labPercent,
          inputs.changeoverPercent,
          inputs.processDraws,
          draw.receiptDelayHours,
          draw.labPercent,
          draw.changeoverPercent,
          ...columns.map((k) => a[k]),
          ...columns.map((k) => b[k]),
        ].join(",") + "\r\n",
      );
      if (lines.length === 1024) {
        parts.push(lines.join(""));
        lines.length = 0;
      }
    });
  });
  if (lines.length) parts.push(lines.join(""));
  return parts;
}

export function trialCsv(request: MonteRequest, output: MonteOutput) {
  return trialCsvParts(request, output).join("");
}
