import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { comparisonChanges, equivalentOptions } from "./comparison-inputs";
import { flowSettingsIssue } from "./flow-settings";
import { weekRoutes } from "./week-routes";
import { parseStudy, serializeStudy, validOptions } from "./week-study";
import { travelLegs } from "./week-travel";

const baseline = baselineV7Study();
const first = { from: "F1", to: "TK", minutes: 0 };
const second = { from: "TK", to: "RT", minutes: 23 };
const options = {
  ...baseline.options,
  followMachine: true,
  stagingBufferMinutes: 27,
  isolateExpiredRolls: true,
  travelTimes: [first, second],
};
const variant = { ...baseline, options };

describe("Cold chain settings", () => {
  it("only attributes cold pickup protection to a fleet with a shutdown", () => {
    const shared = { ...options, dynamicLogistics: true };
    const saved = { ...shared, protectColdPickup: true };
    expect(
      comparisonChanges({
        baseline: { ...baseline, options: { ...saved, logistics24: false } },
        variant: { ...baseline, options: { ...saved, logistics24: true } },
      }).rows,
    ).toEqual([{ name: "Logistics 24/7", before: "Off", after: "On" }]);
    for (const logistics24 of [true, false]) {
      const active = { ...shared, logistics24 };
      const before = {
        ...baseline,
        options: { ...active, protectColdPickup: false },
      };
      const after = {
        ...baseline,
        options: { ...active, protectColdPickup: true },
      };
      expect(
        comparisonChanges({ baseline: before, variant: after }).rows,
      ).toEqual(
        logistics24
          ? []
          : [
              {
                name: "Keep loads cold during shutdown",
                before: "Off",
                after: "On",
              },
            ],
      );
    }
  });

  it("preserves optional fields on export and leaves legacy studies unchanged", () => {
    for (const study of [baseline, variant]) {
      expect(parseStudy(serializeStudy(study)).options).toEqual(study.options);
    }
    const legs = travelLegs(baseline.site);
    expect(
      legs.filter((leg) => leg.from === "TK" && leg.to === "ship"),
    ).toEqual([expect.objectContaining({ variable: true })]);
    const all = legs.map(({ from, to }) => ({ from, to, minutes: 10080 }));
    expect(
      flowSettingsIssue(baseline.site, { ...options, travelTimes: all }),
    ).toBeUndefined();
  });

  it("compares directed legs by identity even after a reorder or round-trip", () => {
    const reordered = {
      ...variant,
      options: { ...options, travelTimes: [{ ...second }, { ...first }] },
    };
    expect(equivalentOptions(variant.options, reordered.options)).toBe(true);
    expect(
      comparisonChanges({ baseline: variant, variant: reordered }).rows,
    ).toEqual([]);
    const adjusted = {
      ...reordered,
      options: { ...options, travelTimes: [second, { ...first, minutes: 30 }] },
    };
    expect(equivalentOptions(variant.options, adjusted.options)).toBe(false);
    expect(
      comparisonChanges({ baseline: variant, variant: adjusted }).rows,
    ).toEqual([
      { name: "Travel time (min) · F1 → Freezer", before: "0", after: "30" },
    ]);
    const changed = comparisonChanges({ baseline, variant }).rows;
    expect(changed.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        "Travel time (min) · Freezer → Thaw",
        "Follow machine availability",
        "Staging buffer (min)",
        "Isolate expired rolls",
      ]),
    );
    const off = { ...variant, options: { ...options, followMachine: false } };
    expect(
      comparisonChanges({ baseline, variant: off }).rows.some((row) =>
        row.name.includes("Staging buffer"),
      ),
    ).toBe(false);
  });

  it("rejects ambiguous, invalid, stale or non-operational travel settings", () => {
    for (const patch of [
      { followMachine: 0 },
      { isolateExpiredRolls: "true" },
      { stagingBufferMinutes: -1 },
      { stagingBufferMinutes: 10081 },
      { stagingBufferMinutes: true },
      ...[
        null,
        "private",
        [null],
        [{}],
        [first, first],
        [{ ...first, note: "private" }],
        [{ ...first, to: "F1" }],
        [{ ...first, from: 1 }],
        [{ ...first, to: "" }],
        ...[true, 0.5, -1, 10081].map((minutes) => [{ ...first, minutes }]),
      ].map((travelTimes) => ({ travelTimes })),
    ])
      expect(validOptions({ ...options, ...patch })).toBe(false);
    const reverse = { from: "TK", to: "F1", minutes: 0 };
    for (const leg of [reverse, { ...first, to: "missing" }]) {
      const stale = { ...options, travelTimes: [leg] };
      expect(validOptions(stale)).toBe(true);
      expect(() => serializeStudy({ ...variant, options: stale })).toThrow(
        /transport legs/,
      );
    }
    const site = {
      ...baseline.site,
      products: baseline.site.products.filter((p) => p.shippingId),
    };
    expect(weekRoutes(site).routes).toHaveLength(0);
    expect(flowSettingsIssue(site, options)).toMatch(/transport legs/);
  });
});
