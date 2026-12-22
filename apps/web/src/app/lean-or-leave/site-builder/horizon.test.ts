import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { compareHorizon, summarizeHorizon } from "./horizon";
import { standardWeek, planningRoutes, weekPlan } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import type { WeekStudy } from "./week-study";

function fixture(): WeekStudy {
  const site = campusSite();
  return {
    site,
    plan: weekPlan(planningRoutes(site).routes),
    options: standardWeek(),
  };
}

describe("horizon comparison", () => {
  it("matches the weekly engine, keeps demand fixed and adds distinct commercial units", () => {
    const baseline = fixture();
    const snapshot = JSON.stringify(baseline);
    const variant = structuredClone(baseline);
    variant.plan.orders.pop();
    variant.options.lab24 = true;
    const { a, b } = compareHorizon({ baseline, variant }, 1);
    const actual = simulateWeek(variant.site, baseline.plan, variant.options);
    expect(b.area).toBe(actual.area);
    expect(b.sale).toBe(actual.saleKg);
    expect(b.paperChanges).toBe(actual.paperChanges);
    expect(b.remainders.length).toBeGreaterThan(0);
    expect(b.remainders).toMatchObject(actual.remainders!);
    expect(b.orders).toBe(a.orders);
    expect(b.otif).toBeCloseTo((100 * actual.onTime) / actual.totalOrders);
    for (const result of [a, b]) {
      expect(result.buckets.reduce((s, n) => s + n, 0)).toBeCloseTo(
        result.area,
      );
      expect(result.oee).toBeCloseTo(
        (result.availability! * result.performance! * result.quality!) / 10000,
      );
      expect(result.upper).toBeGreaterThanOrEqual(result.oee!);
      expect(result.upper).toBeLessThanOrEqual(100);
      expect(result.scheduled).toBe(2 * 6 * 1440);
    }
    expect(JSON.stringify(baseline)).toBe(snapshot);
  });

  it("keeps a late order in progress across the week boundary and counts it once", () => {
    const baseline = fixture();
    const first = baseline.plan.orders[0];
    baseline.plan.orders = [
      { ...first, batches: 1, release: WEEK - 1, due: WEEK },
    ];
    baseline.plan.commitments = [];
    const input = { baseline, variant: baseline };
    const week = compareHorizon(input, 1);
    const year = compareHorizon(input, 52);
    expect(week.a.area).toBe(0);
    expect(year.a.area).toBeGreaterThan(0);
    expect(year.a.buckets[0]).toBe(0);
    expect(year.a.buckets[1]).toBe(year.a.area);
    expect(year.a.orders).toBe(1);
    expect(year.a.otif).toBe(0);
    expect(year.a).toEqual(year.b);
    expect(year.a.scheduled).toBe(week.a.scheduled * 52);
  });

  it("weights production by rated minutes and separates unfinished testing from loss", () => {
    const input = fixture();
    const run = simulateWeek(input.site, input.plan, input.options);
    const lot = run.lots.find((l) => l.items.some((i) => i.kind === "slit"))!;
    const item = lot.items.find((i) => i.kind === "slit")!;
    const slitter = input.site.assets.find((a) => a.id === item.assetId)!;
    slitter.capacity = 20;
    const model = {
      ...run,
      area: 1000,
      events: [
        {
          lotId: lot.id,
          assetId: slitter.id,
          label: "Slitter",
          kind: "work" as const,
          start: 0,
          end: 160,
        },
      ],
      lots: [
        {
          ...lot,
          status: "open" as const,
          items: [
            { ...item, area: 1000, release: WEEK },
            { ...item, area: 500, release: undefined },
          ],
        },
      ],
    };
    const result = summarizeHorizon(input, model, 1);
    expect(result.performance).toBeCloseTo((100 * 75) / 160);
    expect(result.quality).toBeCloseTo((100 * 50) / 75);
    expect(result.oee).toBeCloseTo((100 * 50) / result.scheduled);
    expect(result.upper).toBeCloseTo((100 * 75) / result.scheduled);
    expect(result.buckets[6]).toBe(1000);
    slitter.capacity = 1;
    expect(summarizeHorizon(input, model, 1).oee).toBeUndefined();
  });
});
