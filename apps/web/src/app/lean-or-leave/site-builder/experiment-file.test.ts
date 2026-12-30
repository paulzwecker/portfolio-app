import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import {
  createExperiment,
  openExperiment,
  saveExperiment,
} from "./experiment-file";
import { parseForm, initialForm, automaticLimit } from "./monte-carlo";
import { simulationForm } from "./simulation-draft";

describe("Experiment stopping criteria in private snapshots", () => {
  const baseline = baselineV7Study();
  const input = { baseline, variant: baseline };
  const period = {
    weeks: 8,
    backlog: false,
    repeat: true,
    continuous: true,
    warmupWeeks: 1,
  };
  it("reopens the automatic input and outcome tolerances without a trial quota", () => {
    const form = simulationForm();
    form.monitor.inputPrecision = "4.5";
    form.monitor.precision = "7";
    form.trials = "3";
    form.lever = "labStaff";
    form.values = "1, 2, 3";
    const copy = openExperiment(saveExperiment({ input, period, form }));
    expect(copy.period).toEqual(period);
    expect(copy.form).toEqual(form);
    expect(parseForm(copy.form).count).toBe(automaticLimit(3));
  });
  it("keeps a legacy distribution budget and a manually selected count", () => {
    expect(createExperiment(input, period.weeks).monitor.automatic).toBe(true);
    const form = initialForm(period.weeks);
    form.trials = "250";
    form.monitor.mode = "distribution";
    form.monitor.precision = "8";
    for (const settings of [{}, { automatic: false, inputPrecision: "5" }]) {
      Object.assign(form.monitor, settings);
      const copy = openExperiment(saveExperiment({ input, period, form }));
      expect(copy.form).toEqual(form);
      expect(parseForm(copy.form).count).toBe(250);
    }
  });
  it("rejects malformed or unknown convergence settings", () => {
    const form = simulationForm();
    const doc = JSON.parse(saveExperiment({ input, period, form }));
    for (const patch of [
      { automatic: "true" },
      { early: false },
      { mode: "rate" },
      { inputPrecision: 5 },
      { inputPrecision: "0" },
      { unknown: true },
    ]) {
      doc.form.monitor = { ...form.monitor, ...patch };
      expect(() => openExperiment(JSON.stringify(doc))).toThrow();
    }
  });
});
