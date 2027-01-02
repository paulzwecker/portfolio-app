import { useLegacyResinPacks } from "./legacy-schedule.fixture";
import { describe, it, expect } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { exampleSchedule } from "./example-schedule";
import { calculateStudy, sameComparison, studyPeriod } from "./study-results";
import {
  STUDY_ENGINE,
  parseStudy,
  readStudy,
  serializeStudy,
} from "./week-study";

function campaign() {
  const { site, options } = baselineV7Study();
  return {
    ...exampleSchedule(site, options),
    period: { weeks: 3, week: 2, demand: "carry" as const },
  };
}
const savedAt = "2026-12-26T09:00:00.000Z";
describe("archived experiments", () => {
  it("preserves old plan inputs and never invents historical output for engine 4", () => {
    const study = campaign();
    useLegacyResinPacks(study.site);
    const previous = {
      ...JSON.parse(serializeStudy(study)),
      engine: 4,
      schema: 4,
    };
    const archive = readStudy(JSON.stringify(previous));
    expect(archive.engine).toBe(4);
    expect(archive.recorded).toBeUndefined();
    expect(archive.study.period).toEqual(study.period);
    expect(archive.study.plan).toEqual(study.plan);
    expect(() =>
      readStudy(JSON.stringify({ ...previous, recorded: { savedAt } })),
    ).toThrow();
  });
  it("saves a plan separately from the active comparison and strips both rosters", () => {
    const baseline = campaign();
    const study = structuredClone(baseline);
    study.site.people[0].name = "Hidden variant";
    baseline.site.people[1].name = "Hidden reference";
    Object.assign(study.options, {
      followMachine: true,
      isolateExpiredRolls: true,
    });
    const comparison = { mode: "plan" as const, baseline };
    const { outcome: original } = calculateStudy({ study, comparison });
    expect(original.variant).toMatchObject({
      orders: 25,
      area: 53000,
      handedOver: 28000,
      loss: 4,
    });
    expect(original.baseline?.loss).toBe(6);
    const file = serializeStudy(study, { ...original, savedAt }, comparison);
    expect(file).not.toContain("Hidden");
    const opened = readStudy(file);
    expect(opened.engine).toBe(STUDY_ENGINE);
    expect(opened.recorded).toEqual({ ...original, savedAt });
    expect(
      serializeStudy(opened.study, opened.recorded, opened.comparison),
    ).toEqual(file);
    const fresh = calculateStudy(opened);
    expect(fresh.outcome).toEqual(original);
    expect(fresh.result.b.area).toBe(original.variant.area);
    const input = {
      baseline: opened.comparison!.baseline,
      variant: opened.study,
    };
    const period = studyPeriod(opened);
    expect(sameComparison(opened, input, period)).toBe(true);
    for (const key of ["plan", "options", "site"] as const) {
      expect(
        sameComparison(
          opened,
          {
            ...input,
            variant: {
              ...input.variant,
              [key]: structuredClone(input.variant[key]),
            },
          },
          period,
        ),
      ).toBe(false);
    }
    expect(sameComparison(opened, { ...input, baseline: study }, period)).toBe(
      false,
    );
    for (const change of [{ weeks: 1 }, { backlog: true }, { repeat: true }])
      expect(sameComparison(opened, input, { ...period, ...change })).toBe(
        false,
      );
    expect(
      studyPeriod({ study, comparison: { ...comparison, mode: "year" } }),
    ).toMatchObject({ weeks: 52, backlog: true });
    expect(
      studyPeriod({ study, comparison: { ...comparison, mode: "week" } }),
    ).toMatchObject({ weeks: 1 });
  });
  it("uses only validated inputs for recalculation even if the recorded figures differ", () => {
    const study = campaign();
    const { outcome } = calculateStudy({ study });
    const data = JSON.parse(serializeStudy(study, { ...outcome, savedAt }));
    data.recorded.variant.area = 1;
    const file = JSON.stringify(data);
    expect(readStudy(file).recorded?.variant.area).toBe(1);
    expect(calculateStudy(readStudy(file)).outcome).toEqual(outcome);
    expect(parseStudy(file)).not.toHaveProperty("recorded");
    for (const change of [
      { area: -1 },
      { partial: 0.2 },
      { orders: 0 },
      { deliveries: "25" },
      { crew: [] },
      { area: null },
    ]) {
      const bad = structuredClone(data);
      Object.assign(bad.recorded.variant, change);
      expect(() => readStudy(JSON.stringify(bad))).toThrow(/summary/);
    }
    for (const change of [
      { savedAt: "2026" },
      { baseline: outcome.variant },
      { extra: 42 },
    ])
      expect(() =>
        readStudy(
          JSON.stringify({
            ...data,
            recorded: { ...data.recorded, ...change },
          }),
        ),
      ).toThrow(/summary/);
    expect(() =>
      readStudy(JSON.stringify({ ...data, engine: STUDY_ENGINE + 1 })),
    ).toThrow();
    expect(() =>
      readStudy(
        JSON.stringify({
          ...data,
          comparison: {
            mode: "year",
            baseline: { site: study.site, plan: study.plan, options: {} },
          },
        }),
      ),
    ).toThrow();
  });
});
