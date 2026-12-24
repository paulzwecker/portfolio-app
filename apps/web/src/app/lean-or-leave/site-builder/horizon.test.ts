import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { compareHorizon, summarizeHorizon } from "./horizon";
import { HorizonComparison } from "./horizon-comparison";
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

  it("keeps matching starts but excludes extra batches and rolls from pinned demand", () => {
    const baseline = fixture();
    const first = baseline.plan.orders[0];
    baseline.plan.orders = [{ ...first, batches: 1, target: 1000 }];
    baseline.plan.commitments = [];
    const variant = structuredClone(baseline);
    const order = variant.plan.orders[0];
    order.batches = 2;
    order.target = 4000;
    const delayed = { batch: 1, step: "mix", assetId: "M1", at: WEEK };
    const extra = [
      { ...delayed, batch: 2 },
      { ...delayed, step: "O2", assetId: "F1" },
    ];
    for (const period of [1, 52] as const) {
      order.bookings = extra;
      const { a, b } = compareHorizon({ baseline, variant }, period);
      expect(a.area).toBeGreaterThan(0);
      expect(a.issues).toEqual([]);
      expect(b).toEqual(a);
      order.bookings = [delayed, ...extra];
      const before = structuredClone({ baseline, variant });
      const result = compareHorizon({ baseline, variant }, period);
      expect(result.b.issues).toEqual([]);
      expect(result.b.orders).toBe(1);
      expect(result.b.deliveries).toBe(0);
      expect(result.b.area).toBe(period === 1 ? 0 : a.area);
      if (period === 52) expect(result.b.buckets[1]).toBe(a.area);
      expect({ baseline, variant }).toEqual(before);
    }
  });

  it("reports invalid starts even when the pinned order could accept them", () => {
    const baseline = fixture();
    const variant = structuredClone(baseline);
    const order = variant.plan.orders[0];
    order.batches = 1;
    order.bookings = [{ batch: 2, step: "mix", assetId: "M1", at: 0 }];
    const { a, b } = compareHorizon({ baseline, variant }, 1);
    expect(a.issues).toEqual([]);
    expect(b.issues.join(" ")).toContain("batch numbers");
    order.batches = 4;
    order.bookings = [{ batch: 4, step: "mix", assetId: "F1", at: 0 }];
    const stale = compareHorizon({ baseline, variant }, 1);
    expect(stale.b.issues.join(" ")).toContain("cannot be booked on F1");
  });

  it("shows a comparison error instead of misleading deltas for invalid storage", () => {
    const variant = fixture();
    variant.options.freezerSlots = 100;
    variant.options.freezerOpening = 101;
    const html = renderToStaticMarkup(
      createElement(HorizonComparison, variant),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Variant ·");
    expect(html).toContain("Opening stock exceeds capacity");
    expect(html).not.toContain("Released area");
    expect(html).not.toContain("of released slit tapes");
  });

  it("uses added and removed process stages without replacing pinned demand", () => {
    const baseline = fixture();
    const { site, plan } = baseline;
    site.workflows = [
      {
        id: "model",
        name: "Release",
        graph: {
          groups: [],
          edges: [],
          blocks: [{ id: "approved", name: "Approved", kind: "event" }],
        },
      },
      {
        id: "delay",
        name: "Delayed release",
        graph: {
          groups: [],
          edges: [],
          blocks: [
            {
              id: "approved",
              name: "Delayed",
              kind: "activity",
              minutes: 1_000_000,
            },
          ],
        },
      },
    ];
    const order = plan.orders[0];
    order.batches = 1;
    order.due = WEEK;
    order.process = { stage: "resin", modelId: "model", releaseId: "approved" };
    plan.orders = [order];
    plan.commitments = [];
    const variant: WeekStudy = {
      ...baseline,
      plan: {
        ...plan,
        orders: [
          {
            ...order,
            batches: 2,
            due: 1,
            additionalProcesses: [
              { stage: "mixing", modelId: "delay", releaseId: "approved" },
            ],
          },
        ],
      },
    };
    const before = structuredClone({ baseline, variant });
    for (const period of [1, 52] as const) {
      const { a, b } = compareHorizon({ baseline, variant }, period);
      expect(a).toMatchObject({
        orders: 1,
        open: 0,
        deliveries: 1,
        issues: [],
      });
      expect(a.area).toBeGreaterThan(0);
      expect(b).toMatchObject({
        orders: 1,
        open: 1,
        area: 0,
        deliveries: 0,
        issues: [],
      });
      const removed = compareHorizon(
        { baseline: variant, variant: baseline },
        period,
      );
      expect(removed.a.open).toBe(2);
      expect(removed.b).toMatchObject({
        orders: 1,
        open: 0,
        deliveries: 0,
        issues: [],
      });
      expect(removed.b.area).toBe(2 * a.area);
    }
    expect({ baseline, variant }).toEqual(before);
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
