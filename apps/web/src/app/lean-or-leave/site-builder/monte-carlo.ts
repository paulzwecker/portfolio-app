import type { HorizonRequest } from "./horizon";
import {
  axesFor,
  decisions,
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

export type MonteForm = Axis & {
  name: string;
  description: string;
  trials: string;
  seed: string;
  inputs: MonteCarloInputs;
  choices: Choices;
  goals: Goal[];
  extra: Axis[];
};
export const initialForm = (weeks: number): MonteForm => ({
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

export type MonteRequest = HorizonRequest & { form: MonteForm };
export type MonteOutput = {
  rows: TrialPair[][];
  gaps: (Setting | undefined)[];
  identical: boolean[];
};
export type MonteMessage =
  { completedPairs: number } | { error: string } | { result: MonteOutput };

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
  const count = Number(trials),
    first = Number(seed);
  if (!Number.isInteger(count) || count < 2 || count > 1000)
    throw Error("Choose between 2 and 1,000 whole trials.");
  if (!Number.isInteger(first) || first < 1 || first > MAX_PROCESS_SEED)
    throw Error("Enter a whole starting seed from 1 to 2,147,483,647.");
  if (!validMonteCarloInputs(inputs))
    throw Error("Check the delay and percentage ranges.");
  const gaps = axesFor(form, extra);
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
  "blocked",
  "open",
  "orders",
  "dueOrders",
];
export function trialCsv({ period, form }: MonteRequest, output: MonteOutput) {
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
  const lines = output.rows.flatMap((rows, i) =>
    rows.map(({ a, b, seed, draw }, j) =>
      [
        period.weeks,
        period.repeat ? "repeat" : period.backlog ? "pool" : "carry",
        output.gaps[i]?.key ?? "current",
        "hours" in (output.gaps[i] ?? {})
          ? (output.gaps[i] as { hours: number }).hours
          : undefined,
        output.gaps[i]
          ? decisions(output.gaps[i]!)
              .map(
                (d) => d.key + "=" + ("hours" in d ? d.hours + "h" : d.value),
              )
              .join("|")
          : "current",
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
      ].join(","),
    ),
  );
  return [header.join(","), ...lines].join("\r\n") + "\r\n";
}
