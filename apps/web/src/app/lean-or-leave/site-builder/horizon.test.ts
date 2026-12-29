import { staggeredTrial } from "./legacy-schedule.fixture";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import { baselineV7Study } from "./baseline-v7";
import { comparisonChanges, shiftPresets } from "./comparison-inputs";
import { campaignTrial, demoRoute, planningReport } from "./production-plan";
import { compareHorizon, projectHorizon, summarizeHorizon } from "./horizon";
import { HorizonComparison } from "./horizon-comparison";
import { standardWeek, planningRoutes, weekPlan } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { defaultSupport } from "./support";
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
  it.each([
    ["plantFleet", "No vehicles available"],
    ["plantStations", "No devices available"],
  ] as const)(
    "keeps %s live only on the unlocked side without a planner",
    (link, message) => {
      const baseline = baselineV7Study();
      delete baseline.site.planner;
      baseline.plan.orders = baseline.plan.orders.slice(0, 1);
      baseline.plan.frozen = true;
      baseline.site.vehicles = [];
      baseline.site.labDevices = [];
      baseline.options[link] = true;
      const variant = structuredClone(baseline);
      delete variant.plan.frozen;
      const period = {
        weeks: 2,
        backlog: false,
        repeat: true,
        continuous: true,
      };
      const { plans, adjusted } = projectHorizon({ baseline, variant }, period);
      expect(plans.map((p) => p.frozen)).toEqual([true, true]);
      expect(adjusted.map((p) => p.frozen)).toEqual([undefined, undefined]);
      const forward = compareHorizon({ baseline, variant }, period);
      expect(forward.a.issues).toEqual([]);
      expect(forward.b.issues.join(" ")).toContain(message);
      const reverse = compareHorizon(
        { baseline: variant, variant: baseline },
        period,
      );
      expect(reverse.a.issues).toEqual(forward.b.issues);
      expect(reverse.b).toEqual(forward.a);
    },
  );

  it("uses the variant plan lock and priorities while keeping the same customer demand", () => {
    const baseline = baselineV7Study();
    baseline.site.planner = {
      minutes: 30,
      sequence: "priority",
      recovery: "review",
      reviewMinutes: 10,
    };
    baseline.site.support = { ...defaultSupport(), enabled: false };
    baseline.plan.frozen = true;
    const routeId = baseline.plan.orders[0].routeId;
    baseline.plan.orders = ["A", "B"].map((id, i) => ({
      id,
      routeId,
      batches: 1,
      release: 0,
      priority: i + 1,
      due: 3000 + i * 2500,
    }));
    baseline.site.workflows!.push({
      id: "verify",
      name: "Inspection",
      graph: {
        blocks: [
          {
            id: "test",
            name: "Sample",
            kind: "activity",
            owner: "Lab",
            minutes: 180,
            people: 1,
          },
        ],
        edges: [],
        groups: [],
      },
    });
    baseline.plan.orders[0].process = {
      modelId: "verify",
      stage: "receiving",
      releaseId: "test",
    };
    const variant = structuredClone(baseline);
    const input = { baseline, variant };
    const project = () => projectHorizon(input, { weeks: 1, backlog: false });
    const simulate = (study: WeekStudy) =>
      simulateWeek(study.site, study.plan, study.options).planning!;
    delete variant.plan.frozen;
    const first = project();
    expect(first.plans[0].frozen).toBe(true);
    expect(first.adjusted[0].frozen).toBeUndefined();
    const reviewed = simulate({ ...variant, plan: first.adjusted[0] });
    expect(reviewed).toEqual(simulate(variant));
    expect(reviewed.slots[1].revision).toBe(40);
    expect(simulate(baseline).slots[1].revision).toBeUndefined();
    expect(comparisonChanges(input)).toEqual({
      rows: [
        {
          name: "Production planning · Plan locked",
          before: "On",
          after: "Off",
        },
      ],
      excluded: false,
    });

    variant.plan.frozen = true;
    variant.plan.orders[0].priority = 2;
    variant.plan.orders[1].priority = 1;
    const second = project();
    expect(second.adjusted).not.toBe(second.plans);
    expect(simulate({ ...variant, plan: second.adjusted[0] }).slots[1].at).toBe(
      30,
    );
    expect(comparisonChanges(input)).toEqual({
      rows: [
        { name: "A · Priority", before: "1", after: "2" },
        { name: "B · Priority", before: "2", after: "1" },
      ],
      excluded: false,
    });
    variant.plan.orders[1].due = 8000;
    expect(project().adjusted[0].orders[1].due).toBe(5500);
    expect(comparisonChanges(input).excluded).toBe(true);

    variant.site.planner!.recovery = "fixed";
    expect(comparisonChanges(input).rows).toContainEqual({
      name: "Production planning · Mixer schedule",
      before: "Review on disruption",
      after: "Keep original slots",
    });
  });

  it("uses the active plant inputs for the first baseline", () => {
    const variant = baselineV7Study();
    const baseline = structuredClone(variant);
    expect(shiftPresets(variant.site)[0].options).toEqual(variant.options);
    expect(comparisonChanges({ baseline, variant })).toEqual({
      rows: [],
      excluded: false,
    });
    const { a, b } = compareHorizon({ baseline, variant }, 1);
    expect(a).toMatchObject({
      area: 64000,
      otif: 84,
      deliveries: 21,
      orders: 25,
    });
    expect(b).toEqual(a);
    const html = renderToStaticMarkup(
      createElement(HorizonComparison, variant),
    );
    expect(html).toContain("Baseline and variant use the same inputs.");
    expect(html).toContain("0 pp");
    expect(html).not.toContain("+4,000 m²");
  });

  it("switches calendars without losing logistics, sampling, freezer rules or technical stops", () => {
    const fixture = baselineV7Study();
    const baseline = staggeredTrial(
      fixture,
      planningRoutes(fixture.site).routes,
    );
    Object.assign(baseline.options, {
      outageAsset: "S2",
      outageStart: 1450,
      outageMinutes: 90,
      freezerOpening: 11,
    });
    const [a, b, c] = shiftPresets(baseline.site, baseline.options);
    expect(a.options).toEqual(baseline.options);
    expect(b.options).toEqual({ ...baseline.options, production24: true });
    expect(c.options).toEqual({
      ...baseline.options,
      production24: true,
      lab24: true,
      logistics24: true,
    });
    expect(shiftPresets(baseline.site, c.options)[0].options).toEqual(
      a.options,
    );
    expect(
      comparisonChanges({
        baseline,
        variant: { ...baseline, options: c.options },
      }),
    ).toEqual({
      excluded: false,
      rows: ["Production 24/7", "Logistics 24/7", "Lab 24/7"].map((name) => ({
        name,
        before: "Off",
        after: "On",
      })),
    });
  });

  it("compares defect and pickup policies only while the matching operation is enabled", () => {
    const baseline = fixture();
    const variant = structuredClone(baseline);
    variant.options.defectMinutes = 11;
    variant.options.pickupEarlyHours = 0;
    variant.options.pickupHour = 8;
    expect(comparisonChanges({ baseline, variant }).rows).toEqual([]);
    for (const study of [baseline, variant]) {
      study.options.slitterStops = 2;
      study.options.pickupHours = 24;
    }
    expect(comparisonChanges({ baseline, variant }).rows).toEqual([
      { name: "Defect cut duration (min)", before: "5", after: "11" },
      { name: "Maximum early pickup (h)", before: "24", after: "0" },
      { name: "Monday pickup time", before: "06:00", after: "08:00" },
    ]);
  });

  it("shows effective settings and flags order changes excluded from both runs", () => {
    const baseline = fixture();
    const variant = structuredClone(baseline);
    variant.plan.orders.pop();
    variant.options.vehicles = 2;
    variant.options.receiptDelayHours = 36;
    variant.options.sampleStaff = true;
    variant.options.slitterStops = 0;
    variant.options.pickupHours = 24;
    variant.plan.orders[0].bookings = [
      { batch: 1, step: "mix", assetId: "M1", at: WEEK },
    ];
    const { rows, excluded } = comparisonChanges({ baseline, variant });
    expect(excluded).toBe(true);
    expect(rows).toEqual([
      { name: "Inbound delay (h)", before: "0", after: "36" },
      { name: "Vehicles", before: "1", after: "2" },
      { name: "Pickup interval (h)", before: "0", after: "24" },
      { name: "Shift staff for sampling", before: "Off", after: "On" },
      { name: "Start · A01-1 · mix", before: "–", after: "M1 · W2 Mon 06:00" },
    ]);
  });

  it.each([
    { weeks: 3, backlog: false, repeat: false },
    { weeks: 6, backlog: false, repeat: true },
    { weeks: 3, backlog: true, repeat: false },
  ])(
    "matches the plan window and future demand $weeks / $backlog / $repeat",
    (period) => {
      const { site, options } = baselineV7Study();
      const baseline = campaignTrial(
        site,
        demoRoute(planningRoutes(site).routes)!,
        options,
      );
      if (period.backlog) delete baseline.plan.commitments;
      const variant = structuredClone(baseline);
      for (const start of variant.plan.orders[0].bookings!)
        start.at += 2 * WEEK;
      const { a, b } = compareHorizon({ baseline, variant }, period);
      for (const [study, summary] of [
        [baseline, a],
        [variant, b],
      ] as const) {
        const expected = planningReport({ ...study, ...period }).run;
        expect(summary).toEqual(
          summarizeHorizon(study, expected, period.weeks),
        );
        expect(summary.buckets).toHaveLength(period.weeks);
      }
      expect(a.buckets[0]).toBeGreaterThan(b.buckets[0]);
      if (period.repeat) expect(a.orders).toBe(4);
    },
  );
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
    expect(html).not.toContain("Change versus baseline");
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

it("separates all booked orders from the four due by the end of campaign week one", () => {
  const base = baselineV7Study();
  const trial = staggeredTrial(base, planningRoutes(base.site).routes);
  const { a } = compareHorizon({ baseline: trial, variant: trial }, 1);
  expect(a).toMatchObject({
    orders: 25,
    deliveries: 1,
    otif: 4,
    dueOrders: 4,
    dueOnTime: 1,
    dueRate: 25,
  });
});
