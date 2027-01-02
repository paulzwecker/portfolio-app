import { useLegacyResinPacks } from "./legacy-schedule.fixture";
import { baselineV7Study } from "./baseline-v7";
import { describe, expect, it } from "vitest";
import { comparisonChanges, shiftPresets } from "./comparison-inputs";
import { differences, normalizeDocument } from "./project-model";
import { parseProject } from "./storage";
import { standardWeek, weekPlan } from "./week-defaults";
import { weekExample, weekRoutes } from "./week-routes";
import {
  STUDY_ENGINE,
  readStudy,
  serializeStudy,
  validOptions,
  type WeekStudy,
} from "./week-study";
import { calculateStudy } from "./study-results";
import {
  breakModes,
  defaultShiftPolicy,
  effectiveShiftPolicy,
  maxBreakSeed,
  validShiftPolicy,
} from "./shift-policy";

function fixture(): WeekStudy {
  const site = weekExample();
  return {
    site,
    plan: weekPlan(weekRoutes(site).routes),
    options: standardWeek(),
    period: { weeks: 1, week: 1, demand: "carry" },
  };
}

describe("shift policy", () => {
  it("uses explicit activation, retaining shift rules across presets, snapshots and shared projects", () => {
    const study = fixture();
    const { site, options, plan } = study;
    const policy = defaultShiftPolicy();
    expect(effectiveShiftPolicy(site, options)).toBeUndefined();
    site.shiftPolicy = policy;
    expect(effectiveShiftPolicy(site, options)).toBeUndefined();
    expect(policy.regular.duration + policy.flexible.duration).toBe(45);
    policy.seed = 42;
    for (const breakMode of breakModes) {
      const current = { ...options, breakMode };
      expect(effectiveShiftPolicy(site, current)).toEqual({
        ...policy,
        enabled: true,
        mode: breakMode,
      });
      expect(
        shiftPresets(site, current).every(
          (p) => p.options.breakMode === breakMode,
        ),
      ).toBe(true);
      const project = normalizeDocument({
        site,
        study: { plan, options: current, pinned: study },
      });
      expect(project.study!.pinned!.site.shiftPolicy).toEqual(policy);
      expect(project.study!.options.breakMode).toBe(breakMode);
    }
    expect(policy.enabled).toBe(false);
    policy.enabled = true;
    expect(effectiveShiftPolicy(site, options)).toEqual(policy);
    expect(
      differences({ site: { ...site, shiftPolicy: undefined } }, { site }),
    ).toContain("Breaks and relief changed");
  });
  it("guards window order, the full break duration, shift end, overrides and numbers across imports", () => {
    const study = fixture();
    const base = defaultShiftPolicy();
    expect(
      validShiftPolicy({
        ...base,
        regular: { earliest: 0, latest: 0, duration: 1 },
        flexible: { earliest: 1, latest: 465, duration: 15 },
        handoverMinutes: 0,
        walkMinutes: 0,
        seed: maxBreakSeed,
      }),
    ).toBe(true);
    for (const bad of [
      null,
      false,
      {},
      { ...base, note: "unused" },
      { ...base, seed: 0 },
      { ...base, seed: maxBreakSeed + 1 },
      { ...base, enabled: 1 },
      { ...base, mode: "unknown" },
      { ...base, walkMinutes: -1 },
      { ...base, handoverMinutes: 481 },
      { ...base, regular: { ...base.regular, latest: 179 } },
      { ...base, regular: { ...base.regular, duration: 0 } },
      { ...base, flexible: { ...base.flexible, earliest: 299 } },
      { ...base, flexible: { ...base.flexible, latest: 466 } },
      { ...base, flexible: { ...base.flexible, duration: 15.5 } },
      { ...base, regular: { ...base.regular, hours: 3 } },
    ]) {
      expect(validShiftPolicy(bad)).toBe(false);
      expect(() =>
        parseProject(JSON.stringify({ ...study.site, shiftPolicy: bad })),
      ).toThrow(/Shift breaks/);
    }
    for (const mode of [null, true, 0, "none", {}, ["fixed"]]) {
      expect(validOptions({ ...study.options, breakMode: mode })).toBe(false);
    }
  });
  it("compares only the effective shift rules and a seed that actually controls the timing", () => {
    const baseline = fixture();
    baseline.site.shiftPolicy = {
      ...defaultShiftPolicy(),
      enabled: true,
      mode: "adaptive",
    };
    const variant = structuredClone(baseline);
    variant.site.shiftPolicy!.seed = 712;
    variant.options.breakMode = "adaptive";
    const changes = () => comparisonChanges({ baseline, variant }).rows;
    expect(changes()).toEqual([]);
    variant.options.breakMode = "random";
    expect(changes()).toEqual([
      { name: "Break strategy", before: "Adaptive", after: "Random" },
    ]);
    baseline.options.breakMode = "random";
    expect(changes()).toEqual([
      { name: "Break seed", before: "1", after: "712" },
    ]);
    variant.site.shiftPolicy!.walkMinutes = 9;
    expect(changes()).toContainEqual({
      name: "Walk between stations (min)",
      before: "3",
      after: "9",
    });
  });
  it("requires complete shift results only where enabled and reads older summaries without inventing fields", () => {
    const baseline: WeekStudy = {
      ...baselineV7Study(),
      period: { weeks: 1, week: 1, demand: "carry" },
    };
    useLegacyResinPacks(baseline.site);
    baseline.plan.orders = baseline.plan.orders.slice(0, 1);
    const study = structuredClone(baseline);
    study.options.breakMode = "random";
    const comparison = { mode: "week" as const, baseline };
    const { outcome } = calculateStudy({ study, comparison });
    expect(outcome.variant.required).toBeGreaterThan(0);
    expect(outcome.variant.taken).toBe(outcome.variant.required);
    expect(outcome.baseline).not.toHaveProperty("taken");
    const savedAt = "2026-12-26T14:00:00.000Z";
    const file = serializeStudy(study, { ...outcome, savedAt }, comparison);
    const opened = readStudy(file);
    expect(opened.engine).toBe(STUDY_ENGINE);
    expect(opened.recorded?.variant).toEqual(outcome.variant);
    expect(calculateStudy(opened).outcome).toEqual(outcome);
    for (const patch of [
      { required: 0 },
      { taken: 1.2 },
      { walkMinutes: -1 },
      { staffWaitMinutes: undefined },
      { note: 2 },
    ]) {
      expect(() =>
        serializeStudy(
          study,
          { ...outcome, variant: { ...outcome.variant, ...patch }, savedAt },
          comparison,
        ),
      ).toThrow(/summary/);
    }
    const previous = {
      ...JSON.parse(
        serializeStudy(baseline, { variant: outcome.baseline!, savedAt }),
      ),
      engine: 5,
      schema: 5,
    };
    expect(
      readStudy(JSON.stringify(previous)).recorded?.variant,
    ).not.toHaveProperty("taken");
    previous.options.breakMode = "fixed";
    expect(() => readStudy(JSON.stringify(previous))).toThrow(
      /newer production week file/,
    );
  });
});
