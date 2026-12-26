import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { maxReceiptDelayHours } from "./flow-settings";
import { projectHorizon } from "./horizon";
import { runTrial } from "./monte-carlo-engine";
import {
  defaultMonteCarloInputs as ranges,
  sampleDraw,
  sampleStudy,
  trialSeed,
  validMonteCarloInputs,
} from "./monte-carlo-inputs";
import { rawPlanningSeries } from "./production-plan";
import { resolvedSample } from "./sample-plan";
import { simulatePeriod, simulateWeek } from "./week-engine";
import { MAX_PROCESS_SEED } from "./week-model";
import { parseStudy, serializeStudy, type WeekStudy } from "./week-study";

const fixed = {
  receiptDelayHours: 0,
  labPercent: 0,
  changeoverPercent: 0,
  processDraws: false,
};
const run = ({ site, plan, options }: WeekStudy) =>
  simulateWeek(site, plan, options);

function inspectionStudy() {
  const base = baselineV7Study();
  base.plan.orders = base.plan.orders.slice(0, 2);
  base.site.workflows = [
    {
      id: "lab",
      name: "Inspection",
      graph: {
        groups: [],
        edges: [],
        blocks: [
          {
            id: "release",
            name: "Raw check",
            kind: "activity",
            assetId: "lab",
            owner: "Lab",
            people: 1,
            minutes: 15,
            maxMinutes: 55,
          },
        ],
      },
    },
  ];
  for (const order of base.plan.orders) {
    const binding = { modelId: "lab", releaseId: "release" };
    order.process = { ...binding, stage: "receiving", deliveryId: "raw-1" };
    order.additionalProcesses = [{ ...binding, stage: "resin" }];
  }
  return base;
}

describe("Paired operating conditions", () => {
  it("uses independent streams, stable seeds and bounded triangular draws", () => {
    expect(trialSeed(MAX_PROCESS_SEED, 1)).toBe(1);
    expect(() => trialSeed(0, 0)).toThrow();
    expect(() => trialSeed(1, -1)).toThrow();
    expect(sampleDraw(1, ranges)).toEqual({
      receiptDelayHours: 7,
      labPercent: 10,
      changeoverPercent: 18,
    });
    const draws = Array.from({ length: 1000 }, (_, index) => {
      const seed = trialSeed(1, index);
      const draw = sampleDraw(seed, ranges);
      expect(sampleDraw(seed, { ...ranges, receiptDelayHours: 0 })).toEqual({
        ...draw,
        receiptDelayHours: 0,
      });
      return draw;
    });
    for (const key of [
      "receiptDelayHours",
      "labPercent",
      "changeoverPercent",
    ] as const) {
      const values = draws.map((d) => d[key]);
      expect(Math.min(...values)).toBeGreaterThanOrEqual(
        key === "receiptDelayHours" ? 0 : -ranges[key],
      );
      expect(Math.max(...values)).toBeLessThanOrEqual(ranges[key]);
      // The one-sided triangle has expectation max / 3. Both two-sided
      // triangles center on the plan. Tolerate integer rounding.
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      expect(
        Math.abs(mean - (key === "receiptDelayHours" ? ranges[key] / 3 : 0)),
      ).toBeLessThan(1);
    }
  });

  it("rejects fractional ranges, out-of-bounds inputs and invalid types", () => {
    for (const invalid of [
      { receiptDelayHours: 8761 },
      { receiptDelayHours: -1 },
      { labPercent: 0.1 },
      { labPercent: 101 },
      { changeoverPercent: NaN },
      { processDraws: 1 },
    ])
      expect(validMonteCarloInputs({ ...ranges, ...invalid })).toBe(false);
    expect(() =>
      sampleDraw(1, { ...ranges, changeoverPercent: 105 }),
    ).toThrow();
  });

  it("leaves customer demand, due dates, release weeks and the source model untouched", () => {
    const base = baselineV7Study();
    base.plan.seed = 987;
    const before = structuredClone(base);
    expect(sampleStudy(base, 1, fixed)).toEqual(base);
    const sampled = sampleStudy(base, 1, ranges);
    const period = { weeks: 4, backlog: true };
    expect(rawPlanningSeries({ ...sampled, ...period })).toEqual(
      rawPlanningSeries({ ...base, ...period }),
    );
    expect(sampleStudy(base, 1, ranges)).toEqual(sampled);
    expect(parseStudy(serializeStudy(sampled)).plan).toEqual(base.plan);
    expect(base).toEqual(before);
  });

  it("changes actual machine setup, inspection and receipt events independently", () => {
    const base = baselineV7Study();
    base.plan.orders = base.plan.orders.slice(0, 1);
    const original = run(base);
    const lab = run(sampleStudy(base, 1, { ...fixed, labPercent: 25 }));
    expect(lab.lots[0].labEnd).toBe(original.lots[0].labEnd! + 3);
    const longer = run(
      sampleStudy(base, 1, { ...fixed, changeoverPercent: 20 }),
    );
    expect(longer.setup).toBeGreaterThan(original.setup);
    const late = run(
      sampleStudy(base, 1, {
        ...fixed,
        receiptDelayHours: maxReceiptDelayHours,
      }),
    );
    expect(late.lots[0].reason).toMatch(/Inbound/);
    expect(late.lots[0].start).toBeUndefined();
  });

  it("keeps duration overrides, inherited measurements, matrix modes and option limits intact", () => {
    const base = baselineV7Study();
    base.options.receiptDelayHours = maxReceiptDelayHours - 1;
    base.options.labMinutes = 0;
    base.site.products[0].steps[1].sample!.measurement = 100;
    const film = base.site.assets.find((a) => a.id === "F1")!;
    film.changeEvents = {
      afterIdleMinutes: 45,
      mode: { paper: "extra" },
      times: [
        { from: "H1", to: "H1", people: 2, activity: "paper", minutes: 10 },
        {
          from: "H2",
          to: "H2",
          people: 2,
          activity: "paper",
          minutes: 900_000,
        },
      ],
    };
    const { site, options } = sampleStudy(base, 1, ranges);
    const [inherited, override] = site.products[0].steps;
    expect(inherited.sample?.measurement).toBeUndefined();
    expect(resolvedSample(site, inherited)?.measurement).toBe(33);
    expect(resolvedSample(site, override)?.measurement).toBe(110);
    expect(site.assets.find((a) => a.id === "F1")!.changeEvents).toMatchObject({
      afterIdleMinutes: 45,
      mode: { paper: "extra" },
      times: [{ minutes: 11.8 }, { minutes: 999_999 }],
    });
    expect(options).toMatchObject({
      receiptDelayHours: maxReceiptDelayHours,
      labMinutes: 0,
    });
    film.changeovers![0].setup = Number.MAX_VALUE;
    expect(() => sampleStudy(base, 1, ranges)).toThrow(/changeover/);
  });

  it("assigns native process draws by order and stage, sharing named receipts across consumers", () => {
    const base = inspectionStudy();
    const sample = (seed: number) =>
      sampleStudy(base, seed, ranges).plan.orders;
    const [first, second] = sample(10);
    expect(first.process!.seed).toBe(second.process!.seed);
    expect(first.additionalProcesses![0].seed).not.toBe(
      second.additionalProcesses![0].seed,
    );
    expect(sample(11)[0].process!.seed).not.toBe(first.process!.seed);
    expect(
      sampleStudy(base, 10, { ...ranges, processDraws: false }).plan,
    ).toEqual(base.plan);
    base.plan.orders.reverse();
    expect(sample(10)).toEqual([second, first]);
    // Sampling must not silently repair malformed shared delivery bindings.
    base.plan.orders[0].process!.seed = 3;
    const inconsistent = sample(10);
    expect(inconsistent[0].process!.seed).not.toBe(
      inconsistent[1].process!.seed,
    );
  });
  it("pairs edited receipt and inspection seeds only during sampling, preserving invalid bindings", () => {
    const baseline = inspectionStudy();
    const variant = structuredClone(baseline);
    for (const order of variant.plan.orders) {
      order.process!.seed = 73;
      order.additionalProcesses![0].seed = MAX_PROCESS_SEED;
    }
    const period = { weeks: 4, backlog: false, repeat: true };
    const trial = (processDraws: boolean) =>
      runTrial({ baseline, variant }, period, { ...fixed, processDraws }, 10);
    const paired = trial(true);
    expect(paired.a).toEqual(paired.b);
    const deterministic = trial(false);
    expect(deterministic.a.staffHours).not.toEqual(deterministic.b.staffHours);
    expect(variant.plan.orders[0].process!.seed).toBe(73);
    variant.plan.orders[1].process!.seed = 72;
    expect(() => trial(true)).toThrow(/Variant .*raw-1/);
    variant.plan.orders[1].process!.seed = 0;
    expect(() => trial(true)).toThrow(/Variant .*seed/);
  });

  it("uses the same physical receipt and per-batch inspection draws for both plans across repeated weeks", () => {
    const base = inspectionStudy();
    const scenario = (seed: number, processDraws: boolean) => {
      const inputs = { ...fixed, processDraws };
      const baseline = sampleStudy(base, seed, inputs);
      const variant = sampleStudy(
        { ...base, options: { ...base.options, labSlots: 2 } },
        seed,
        inputs,
      );
      const { plans, adjusted } = projectHorizon(
        { baseline, variant },
        { weeks: 4, backlog: false, repeat: true },
      );
      const timings = (study: WeekStudy, series: typeof plans) => {
        const result = simulatePeriod(study.site, series, study.options);
        expect(result.issues).toEqual([]);
        const [first, ...others] = result.lots;
        expect(others).toHaveLength(7);
        expect(
          others.every((lot) => lot.process?.sharedWith === first.id),
        ).toBe(true);
        return result.lots.map((lot) =>
          lot.processRuns!.map((p) => p.result.duration),
        );
      };
      const rows = timings(baseline, plans);
      expect(timings(variant, adjusted)).toEqual(rows);
      return rows;
    };
    expect(scenario(10, false)).toEqual(scenario(11, false));
    expect(scenario(10, true).slice(0, 2)).toEqual([
      [46, 26],
      [46, 18],
    ]);
    expect(scenario(11, true).slice(0, 2)).toEqual([
      [55, 27],
      [55, 49],
    ]);
  });
});
