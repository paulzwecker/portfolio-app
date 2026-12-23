import { describe, expect, it } from "vitest";
import { mixerSchedules } from "./mixer-schedule";

describe("Factory Twin mixer trial", () => {
  const { direct, oven } = mixerSchedules();

  it("uses the available operators for setup while one fetches material", () => {
    expect(direct.map((r) => r.dose.start)).toEqual([17, 12, 8]);
    expect(direct.map((r) => r.setup.crew)).toEqual([["1"], ["2"], ["2", "3"]]);
    expect(direct.every((r) => r.heat === null)).toBe(true);
    expect(direct[0].setup.start).toBe(direct[0].fetch.end);
  });

  it("limits the two larger crews to the same start because of the oven", () => {
    expect(oven.map((r) => r.dose.start)).toEqual([17, 15, 15]);
    expect(oven[1].heat).toMatchObject({ start: 5, end: 15, crew: [] });
    expect(oven[1].dose.start - oven[1].setup.end).toBe(3);
  });

  it("propagates the start time through the seven-hour M1 batch and final cleaning", () => {
    for (const run of [...direct, ...oven]) {
      expect(run.blend.start).toBe(run.dose.end);
      expect(run.fill.start).toBe(run.blend.end);
      expect(run.clean.start).toBe(run.fill.end);
      expect(run.fill.end - run.dose.start).toBe(420);
      expect(run.clean.end - run.fill.end).toBe(25);
    }
  });
});
