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
  it("preserves purchased material times in engine 25 variants and rejects backdating", () => {
    const variant = structuredClone(baseline);
    const times = { supplierLeadHours: 16, purchaseReviewHours: 4 };
    Object.assign(
      variant.site.materials!.find((m) => m.id === "base")!,
      times,
    );
    const pair = { baseline, variant };
    const data = saveExperiment({
      input: pair,
      period,
      form: createExperiment(pair, period.weeks),
    });
    const copy = openExperiment(data).input;
    expect(
      copy.variant.site.materials!.find((m) => m.id === "base"),
    ).toMatchObject(times);
    expect(
      copy.baseline.site.materials!.find((m) => m.id === "base")
        ?.supplierLeadHours,
    ).toBeUndefined();
    const archive = JSON.parse(data);
    archive.engine = archive.baseline.engine = archive.variant.engine = 24;
    expect(() => openExperiment(JSON.stringify(archive))).toThrow(
      /Purchasing times/,
    );
    archive.variant.site = archive.baseline.site;
    expect(openExperiment(JSON.stringify(archive)).input.variant.site).toEqual(
      copy.baseline.site,
    );
  });
  it("keeps dynamic material planning on the variant and reads unmodified engine 23 studies", () => {
    const variant = {
      ...baseline,
      options: { ...baseline.options, dynamicMaterials: true },
    };
    const pair = { baseline, variant };
    const data = saveExperiment({
      input: pair,
      period,
      form: createExperiment(pair, period.weeks),
    });
    const copy = openExperiment(data).input;
    expect(copy.baseline.options.dynamicMaterials).toBeUndefined();
    expect(copy.variant.options.dynamicMaterials).toBe(true);
    const archive = JSON.parse(data);
    archive.engine = archive.baseline.engine = archive.variant.engine = 23;
    expect(() => openExperiment(JSON.stringify(archive))).toThrow(
      /Dynamic material planning/,
    );
    delete archive.variant.options.dynamicMaterials;
    expect(
      openExperiment(JSON.stringify(archive)).input.variant.options,
    ).toEqual(baseline.options);
  });
  it("retains coating settings in the selected variant only and rejects backdating", () => {
    const variant = structuredClone(baseline);
    variant.plan.orders[0].filmTrial = { stagingMinutes: 5, changeMinutes: 2 };
    const pair = { baseline, variant };
    const data = saveExperiment({
      input: pair,
      period,
      form: createExperiment(pair, period.weeks),
    });
    const copy = openExperiment(data).input;
    expect(copy.baseline.plan.orders).toEqual(baseline.plan.orders);
    expect(copy.variant.plan.orders).toEqual(variant.plan.orders);
    const archive = JSON.parse(data);
    archive.engine = archive.baseline.engine = archive.variant.engine = 18;
    expect(() => openExperiment(JSON.stringify(archive))).toThrow(
      /newer production week/,
    );
  });
  it("keeps the individual roll variant separate and refuses an older engine stamp", () => {
    const variant = structuredClone(baseline);
    variant.plan.orders[0].filmRolls = {
      dailyM: 24000,
      packMinutes: 5,
      labelMinutes: 2,
      directMinutes: 90,
    };
    const pair = { baseline, variant };
    const data = saveExperiment({
      input: pair,
      period,
      form: createExperiment(pair, period.weeks),
    });
    const copy = openExperiment(data).input;
    expect(copy.baseline.plan.orders).toEqual(baseline.plan.orders);
    expect(copy.variant.plan.orders).toEqual(variant.plan.orders);
    const archive = JSON.parse(data);
    archive.engine = archive.baseline.engine = archive.variant.engine = 19;
    expect(() => openExperiment(JSON.stringify(archive))).toThrow(
      /newer production week/,
    );
  });
  it.each([
    [20, /Film campaigns require a newer/],
    [21, /Film reuse requires a newer/],
    [22, /Checking film before mixing requires a newer/],
  ] as const)(
    "keeps the film policy on its variant and rejects an experiment backdated to engine %i",
    (engine, error) => {
      const variant = structuredClone(baseline);
      variant.plan.orders[0].filmRolls = {
        dailyM: 12000,
        packMinutes: 2,
        labelMinutes: 1,
        directMinutes: 60,
      };
      variant.plan.orders[0].filmCampaign = {
        mode: "adaptive",
        setSize: 3,
        minLeadMinutes: 60,
        crossBatch: true,
        rollChangeMinutes: 5,
      };
      if (engine >= 21)
        variant.plan.orders[0].filmReuse = {
          mode: "economic",
          changeMinutes: 6,
          ...(engine === 22 ? { beforeMix: true } : {}),
        };
      const pair = { baseline, variant };
      const data = saveExperiment({
        input: pair,
        period,
        form: createExperiment(pair, period.weeks),
      });
      const copy = openExperiment(data).input;
      expect(copy.baseline.plan.orders).toEqual(baseline.plan.orders);
      expect(copy.variant.plan.orders).toEqual(variant.plan.orders);
      const archive = JSON.parse(data);
      archive.engine =
        archive.baseline.engine =
        archive.variant.engine =
          engine;
      expect(() => openExperiment(JSON.stringify(archive))).toThrow(error);
      if (engine === 22) {
        delete archive.variant.plan.orders[0].filmReuse.beforeMix;
        const legacy = openExperiment(JSON.stringify(archive)).input;
        expect(legacy.variant.plan.orders[0].filmReuse).toEqual({
          mode: "economic",
          changeMinutes: 6,
        });
      }
    },
  );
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
