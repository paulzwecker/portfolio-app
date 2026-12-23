import { describe, expect, it } from "vitest";
import {
  baselineV7Study,
  forecastLoad,
  referenceWeek,
  releasedOee,
} from "./baseline-v7";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { parseStudy, serializeStudy } from "./week-study";
import { werkSite } from "./werk-v7";

describe("The Plant · simulated reference", () => {
  it("replays the editable customer book and accounts for both film sides", () => {
    const study = baselineV7Study();
    const snapshot = structuredClone(study);
    const replay = parseStudy(serializeStudy(study));
    const week = referenceWeek(replay);
    expect(week).toMatchObject({
      orders: 25,
      lots: 32,
      onTime: 21,
      area: 64000,
    });
    const film = week.lines.find((line) => line.id === "F2")!;
    const tape = week.lines.find((line) => line.id === "T2")!;
    expect(film.metres).toBe(68000);
    expect(tape.metres).toBe(34000);
    // Product mix in running metres, checked independently of event times.
    expect(film.ideal).toBeCloseTo(
      2 * (12000 / 24 + 8000 / 22 + 6000 / 10 + 8000 / 20),
    );
    expect(tape.ideal).toBeCloseTo(
      12000 / 12 + 8000 / 11 + 6000 / 8 + 8000 / 10,
    );
    for (const line of week.lines) {
      expect(line.planned).toBe(144 * 60);
      expect(line.percent).toBeCloseTo((100 * line.ideal) / (144 * 60));
    }
    expect(study).toEqual(snapshot);
  });
  it("distinguishes shorter crew waits from additional output", () => {
    const study = baselineV7Study();
    const [regular, one, two] = [0, 1, 2].map((crewBonus) =>
      referenceWeek({ ...study, options: { ...study.options, crewBonus } }),
    );
    expect(regular.staffWait).toBe(165);
    expect(one.staffWait).toBe(regular.staffWait);
    expect(two.staffWait).toBe(0);
    expect(two.area).toBe(regular.area);
    expect(two.onTime).toBe(regular.onTime);
  });
  it("reflects actual releases and denominator changes instead of reporting static percentages", () => {
    const study = baselineV7Study();
    const result = simulateWeek(study.site, study.plan, study.options);
    const first = result.lots
      .flatMap((l) => l.items)
      .find((item) => item.assetId === "F2" && item.release !== undefined)!;
    delete first.release;
    expect(
      releasedOee(study, result).find((line) => line.id === "F2")!.metres,
    ).toBe(68000 - first.area);
    const fewer = referenceWeek({
      ...study,
      options: { ...study.options, vehicles: 1 },
    });
    expect(fewer.onTime).toBeLessThan(result.onTime);
    const weekend = referenceWeek({
      ...study,
      options: {
        ...study.options,
        production24: true,
        lab24: true,
        logistics24: true,
      },
    });
    expect(weekend.area).toBeGreaterThan(result.area);
    expect(weekend.lines.every((line) => line.planned === WEEK)).toBe(true);
  });
  it("carries directed changeovers over week boundaries and preserves downstream demand when reallocating", () => {
    const site = werkSite();
    const base = forecastLoad(site);
    const peak = base[0];
    expect(peak.id).toBe("M2");
    expect(peak.cycles).toBe(20 * 52);
    expect(peak.work).toBe((4 * 445 + 10 * 505 + 6 * 565) * 52);
    expect(peak.setup).toBe((17 * 10 + 95 + 100) * 52 + 105 * 51);
    expect(peak.gap).toBe(peak.work + peak.setup - WEEK * 52);
    expect(peak.gap).toBeGreaterThan(0);
    expect(forecastLoad(site, 1)[0].gap).toBeGreaterThan(0);
    const shift = forecastLoad(site, 2);
    expect(shift[0].gap).toBeLessThan(0);
    expect(shift.find((r) => r.id === "M1")!.cycles).toBe(
      base.find((r) => r.id === "M1")!.cycles + 2 * 52,
    );
    for (const row of base.filter((r) => !["M1", "M2"].includes(r.id)))
      expect(shift).toContainEqual(row);
    expect(forecastLoad(site, 6)[0].id).toBe("M1");
    expect(() => forecastLoad(site, 7)).toThrow();
  });
  it("rejects missing qualifications and incomplete change matrices", () => {
    const site = werkSite();
    site.assets.find((a) => a.id === "M2")!.changeovers = [];
    expect(() => forecastLoad(site)).toThrow(/missing matrix value/);
    site.products = site.products.filter((p) => p.id !== "h3-a-c");
    expect(() => baselineV7Study(site)).toThrow(/Missing approval for h3-a-c/);
  });
});
