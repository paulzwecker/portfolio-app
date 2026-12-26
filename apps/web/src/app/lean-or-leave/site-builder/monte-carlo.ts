import type { HorizonRequest } from "./horizon";
import { ruleLimits } from "./planning-rules";
import type { GapTest, TrialPair, TrialMetrics } from "./monte-carlo-engine";
import {
  defaultMonteCarloInputs,
  validMonteCarloInputs,
  type MonteCarloInputs,
} from "./monte-carlo-inputs";
import { MAX_PROCESS_SEED } from "./week-model";

export const gapLabels = {
  film: "Mixer → film",
  tape: "Film → tape",
  slit: "Tape → slitter",
  cadence: "Order spacing",
} satisfies Record<GapTest["key"], string>;

export type MonteForm = {
  trials: string;
  seed: string;
  inputs: MonteCarloInputs;
  lever: GapTest["key"] | "current";
  values: string;
  unit: "hours" | "days";
};
export const initialForm = (weeks: number): MonteForm => ({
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
  gaps: (GapTest | undefined)[];
  identical: boolean[];
};
export type MonteMessage =
  { completed: number } | { error: string } | { result: MonteOutput };

export function parseForm({
  trials,
  seed,
  inputs,
  lever,
  values,
  unit,
}: MonteForm) {
  const count = Number(trials),
    first = Number(seed);
  if (!Number.isInteger(count) || count < 2 || count > 1000)
    throw Error("Choose between 2 and 1,000 whole trials.");
  if (!Number.isInteger(first) || first < 1 || first > MAX_PROCESS_SEED)
    throw Error("Enter a whole starting seed from 1 to 2,147,483,647.");
  if (!validMonteCarloInputs(inputs))
    throw Error("Check the delay and percentage ranges.");
  const gaps: (GapTest | undefined)[] = [];
  if (lever === "current") gaps.push(undefined);
  else {
    const parts = values.split(",");
    if (parts.length > 6) throw Error("Test up to six values at a time.");
    if (
      !Object.hasOwn(gapLabels, lever) ||
      (unit !== "hours" && unit !== "days")
    )
      throw Error("Choose a planning interval and a unit.");
    for (const part of parts) {
      const value = Number(part);
      if (
        !/^\d+$/.test(part.trim()) ||
        !Number.isInteger(value) ||
        value > ruleLimits[unit]
      )
        throw Error(
          "Enter whole values from 0 to " +
            ruleLimits[unit] +
            " " +
            unit +
            ", separated by commas.",
        );
      const hours = value * (unit === "days" ? 24 : 1);
      if (gaps.some((g) => g?.hours === hours))
        throw Error("Use a different value for each interval.");
      gaps.push({ key: lever, hours });
    }
  }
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
        output.gaps[i]?.hours,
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
