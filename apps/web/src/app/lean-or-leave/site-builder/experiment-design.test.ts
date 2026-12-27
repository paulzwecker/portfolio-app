import { describe, it, expect } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import {
  axesFor,
  experimentRows,
  goalSummary,
  resolveDraws,
  settingLabel,
  type Goal,
} from "./experiment-design";
import {
  checkExperiment,
  createExperiment,
  openExperiment,
  saveExperiment,
  hasRanges,
} from "./experiment-file";
import {
  applySetting,
  runTrialSet,
  type TrialPair,
} from "./monte-carlo-engine";
import { trialCsv, type MonteRequest } from "./monte-carlo";
import { staffKey } from "./distribution-keys";
import type { Distribution } from "./distribution";

const stops: Distribution = {
  kind: "poisson",
  origin: "expert",
  params: [3],
  note: "Line lead · December",
};
const shift = staffKey("Früh");

function request(): MonteRequest {
  const study = baselineV7Study();
  study.plan.orders = study.plan.orders.slice(0, 1);
  study.options.uncertainty = { slitterStops: stops };
  study.site.uncertainty = {
    [shift]: { kind: "binomial", origin: "assumption", params: [7] },
  };
  const input = { baseline: study, variant: structuredClone(study) };
  return {
    input,
    period: { weeks: 1, backlog: false },
    form: createExperiment(input, 1),
  };
}

describe("Experiment design", () => {
  it("combines up to three decisions with whole values in the chosen units", () => {
    const { form, input } = request();
    const axis = {
      ...form,
      lever: "film" as const,
      values: "1,2",
      extra: [
        { lever: "vehicles" as const, unit: "hours" as const, values: "1, 3" },
        { lever: "campaign" as const, unit: "days" as const, values: "2, 4" },
      ],
    };
    const settings = axesFor(axis, axis.extra);
    expect(settings).toHaveLength(8);
    expect(settingLabel(settings[7], axis)).toContain("2 d");
    const study = applySetting(input.variant, settings[7]);
    expect(study.options.vehicles).toBe(3);
    expect(study.plan.campaign).toBe(4);
    expect(study.plan.rules?.film).toEqual({ unit: "hours", value: 48 });
    expect(input.variant).toEqual(input.baseline);
    expect(() => axesFor(axis, [axis])).toThrow();
    expect(() => axesFor(axis, [{ ...axis.extra[0], values: "0" }])).toThrow();
    expect(() =>
      axesFor({ ...axis, values: "1,2,3,4,5,6" }, [
        { ...axis.extra[0], values: "1,2,3,4" },
        axis.extra[1],
      ]),
    ).toThrow(/36/);
  });
  it("keeps plant defaults separate from experiments and disables the example ranges", () => {
    const { form, input, period } = request();
    const rows = experimentRows(input);
    expect(hasRanges(form)).toBe(false);
    const model = resolveDraws(rows, {});
    expect(model.a).toEqual(model.b);
    const override: Distribution = {
      ...stops,
      params: [20],
      origin: "assumption",
    };
    const choices = { slitterStops: override, [shift]: "fixed" as const };
    const { a, b } = resolveDraws(rows, choices);
    expect(a).toEqual({ slitterStops: stops });
    expect(b).toEqual({ slitterStops: override });
    const [same] = runTrialSet(input, period, form.inputs, 43, [undefined]);
    expect(same.b).toBe(same.a);
    const [pair] = runTrialSet(
      input,
      period,
      form.inputs,
      43,
      [undefined],
      choices,
    );
    expect(pair.b).not.toBe(pair.a);
    expect(pair.b).not.toEqual(pair.a);
    expect(input.variant).toEqual(input.baseline);
    expect(() =>
      checkExperiment(
        { ...form, inputs: { ...form.inputs, labPercent: 2 } },
        rows,
      ),
    ).toThrow(/example/);
    expect(() => resolveDraws(rows, { [shift]: override })).toThrow();
    expect(() => resolveDraws(rows, { deleted: "fixed" })).toThrow();
  });
  it("round-trips an isolated snapshot including provenance, goals and seeds, and exports numeric trials separately", () => {
    const original = request(),
      { form, input, period } = original;
    input.baseline.site.people[0].name = "Private Roster";
    form.choices = {
      receiptDelayHours: {
        kind: "skew",
        params: [2, 1, 3],
        origin: "fitted",
        note: "Receipt study",
      },
    };
    form.goals = [{ metric: "otif", target: "90", required: "75" }];
    form.extra = [{ lever: "vehicles", unit: "hours", values: "1,2" }];
    form.lever = "tape";
    form.values = "24";
    form.unit = "hours";
    const data = saveExperiment(original);
    expect(data).not.toContain("Private Roster");
    const copy = openExperiment(data);
    expect(copy.form).toEqual(form);
    expect(copy.input.baseline.options.uncertainty?.slitterStops).toEqual(
      stops,
    );
    const { gaps } = checkExperiment(form, experimentRows(input));
    const result = runTrialSet(
      input,
      period,
      form.inputs,
      42,
      gaps,
      form.choices,
    );
    expect(
      runTrialSet(
        copy.input,
        copy.period,
        copy.form.inputs,
        42,
        gaps,
        copy.form.choices,
      ),
    ).toEqual(result);
    const csv = trialCsv(copy, {
      gaps,
      rows: result.map((r) => [r]),
      identical: [false, false],
    });
    expect(csv).toContain("tape=24h|vehicles=2");
    expect(csv).not.toMatch(/Private Roster|Receipt study|Line lead/);
    for (const bad of [
      data.replace('"fitted"', '"unknown"'),
      data.replace('"skew"', '"poisson"'),
      data.replace('"required":"75"', '"required":"101"'),
      data.replace('"weeks":1', '"weeks":0'),
      data.replace('"expert"', '"fake"'),
    ])
      expect(() => openExperiment(bad)).toThrow();
  });
  it("does not mistake separate target hits, or missing values, for joint successes", () => {
    const goals: Goal[] = [
      { metric: "otif", target: "90", required: "75" },
      { metric: "freezerPeak", target: "80", required: "50" },
    ];
    const rows = [
      { otif: 91, freezerPeak: 87 },
      { otif: 85, freezerPeak: 77 },
      { otif: 90, freezerPeak: 80 },
      { otif: 95 },
    ].map((b) => ({ b })) as TrialPair[];
    expect(goalSummary(rows, goals, "b")).toEqual({
      counts: [
        { hits: 3, count: 4 },
        { hits: 2, count: 3 },
      ],
      complete: 3,
      all: 1,
    });
  });
});
