import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { currentPlanning } from "./planning-rules";
import { exampleSchedule } from "./example-schedule";
import {
  planningReport,
  repeatTail,
  customerSeries,
  rawPlanningSeries,
} from "./production-plan";
import { comparisonChanges } from "./comparison-inputs";
import { compareHorizon } from "./horizon";
import { procurementPlan } from "./procurement-plan";
import { simulateWeek } from "./week-engine";
import { WEEK, type WeekOrder, type WeekPlan } from "./week-model";
import { serializeStudy, parseStudy } from "./week-study";
import { planningRoutes } from "./week-defaults";

const hours = (value: number) => ({ unit: "hours" as const, value });
const period = { weeks: 3, backlog: false };
function fixture() {
  const { site, options } = baselineV7Study();
  return exampleSchedule(site, options);
}
function cohort(plans: WeekPlan[]) {
  return plans
    .flatMap((p, i) =>
      p.orders.map((o) => [o.id, o.routeId, o.target, o.due + i * WEEK]),
    )
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
}
describe("One policy through planning, purchasing and execution", () => {
  it("keeps all customer dates and logistics settings independent and shows missed promises", () => {
    const base = baselineV7Study();
    const original = structuredClone(base);
    const study = { ...base, plan: { ...base.plan, rules: currentPlanning } };
    const scheduled = planningReport({ ...study, ...period });
    expect(scheduled.targets).toHaveLength(216);
    expect(
      scheduled.conflicts.filter((c) => c.includes("customer due date")),
    ).toHaveLength(21);
    expect(cohort(scheduled.plans)).toEqual(cohort([original.plan]));
    expect(base).toEqual(original);
    expect(study.plan.orders.some((o) => o.bookings)).toBe(false);
    const input = { baseline: base, variant: study };
    const { a, b } = compareHorizon(input, period);
    expect(a.deliveries).toBe(21);
    expect(b.deliveries).toBe(scheduled.run.onTime);
    expect(b.area).toBe(scheduled.run.area);
    expect(b.dueOrders).toBe(25);
    expect(
      comparisonChanges(input)
        .rows.filter((c) => c.name.includes("Planning rules"))
        .map((c) => c.after),
    ).toEqual(["1 week", "1 week", "0 hours", "0 hours"]);
    expect(
      comparisonChanges(input).rows.some((c) =>
        c.name.includes("Planning rules"),
      ),
    ).toBe(true);
  });
  it("releases future production before the due week while preserving the original demand and lot limits", () => {
    const input = { ...fixture(), weeks: 6, backlog: true };
    const initial = customerSeries(input);
    const release = rawPlanningSeries(input);
    expect(cohort(release)).toEqual(cohort(initial));
    expect(
      release.some(
        (p, i) =>
          i < 5 && p.orders.some((o) => o.due > WEEK && o.id.startsWith("K")),
      ),
    ).toBe(true);
    for (const plan of release)
      expect(
        plan.orders.reduce((n, o) => n + o.batches, 0),
      ).toBeLessThanOrEqual(48);
    const report = planningReport(input);
    expect(report.run.issues).toEqual([]);
    const future = report.plans
      .flatMap((p) => p.orders)
      .filter((o) => o.id.startsWith("K"));
    expect(future).toHaveLength(48);
    const routes = planningRoutes(input.site).routes;
    for (const o of future) {
      const r = routes.find((r) => r.id === o.routeId)!;
      if ("tape" in r)
        expect(o.bookings?.some((b) => b.step === "T1")).toBe(true);
      else expect(o.bookings).toBeUndefined();
    }
    expect(
      report.operations
        .filter((o) => o.orderId.startsWith("K") && o.week === 1)
        .some((o) => o.editable),
    ).toBe(false);
  });
  it("retains the same release cohort for both comparisons even when runout differs", () => {
    const base = fixture();
    const plan = {
      ...base.plan,
      orders: base.plan.orders.slice(0, 1),
      rules: {
        ...currentPlanning,
        overrides: { "h2-a-c": { tape: hours(3000) } },
      },
    };
    expect(repeatTail(base.site, plan)).toBe(2);
    const variant = {
      ...base,
      plan: {
        ...plan,
        rules: { ...currentPlanning, film: hours(0), tape: hours(24) },
      },
    };
    expect(repeatTail(base.site, variant.plan)).toBe(1);
    const h = { weeks: 6, repeat: true, backlog: false };
    const { a, b } = compareHorizon(
      { baseline: { ...base, plan }, variant },
      h,
    );
    expect(a.orders).toBe(4);
    expect(b.orders).toBe(a.orders);
    expect(b.dueOrders).toBe(a.dueOrders);
    expect(planningReport({ ...variant, ...h }).run.totalOrders).toBe(5);
  });
  it("restores manual times, rules, options and period through a study file, never materialized starts", () => {
    const trial = fixture();
    const entry = {
      site: trial.site,
      plan: {
        ...trial.plan,
        orders: [
          {
            ...trial.plan.orders[0],
            bookings: [{ batch: 1, step: "O1", assetId: "F2", at: 400 }],
          },
        ],
      },
      options: { ...trial.options, receiptDelayHours: 18 },
      period: { weeks: 5, week: 2, demand: "repeat" as const },
    };
    const saved = serializeStudy(entry);
    const loaded = parseStudy(saved);
    expect(loaded.period).toEqual(entry.period);
    expect(loaded.plan).toEqual(entry.plan);
    expect(serializeStudy(loaded)).toEqual(saved);
    const invalid = JSON.parse(saved);
    invalid.period.week = 9;
    expect(() => parseStudy(JSON.stringify(invalid))).toThrow();
    expect(() =>
      serializeStudy({
        ...trial,
        plan: {
          ...trial.plan,
          rules: {
            ...currentPlanning,
            overrides: { missing: { film: hours(2) } },
          },
        },
      }),
    ).toThrow(/missing product/);
  });
  it("times paper and fibre against separate consuming starts and gates the creel on the fibre receipt", () => {
    const trial = fixture();
    trial.plan.orders = [{ ...trial.plan.orders[0], batches: 1 }];
    const { site, plan, options } = trial;
    const lines = procurementPlan(site, plan, options).lines;
    const first = (id: string) =>
      Math.min(...lines.filter((l) => l.material.id === id).map((l) => l.need));
    expect(first("base")).toBe(0);
    expect(first("paper")).toBe(WEEK);
    expect(first("c")).toBe(2 * WEEK);
    const normal = planningReport({ ...trial, ...period }).run;
    site.materials!.find((m) => m.id === "c")!.deliveryLeadDays = 0;
    const late = planningReport({ ...trial, ...period }).run;
    expect(
      late.events.find((e) => e.label === "Inbound · Carbon fibre")?.end,
    ).toBe(2 * WEEK);
    const firstTape = (r: typeof normal) =>
      r.lots[0].items.find((i) => i.kind === "tape")!.release!;
    expect(firstTape(late)).toBeGreaterThan(firstTape(normal));
  });
  it("does not reserve a mixer input before a later delivery is available, nor let it hold earlier work", () => {
    const { site, plan, options } = baselineV7Study();
    const first = { ...plan.orders[0], batches: 1, target: 1000 };
    const future: WeekOrder = {
      ...first,
      id: "Later",
      due: 3 * WEEK,
      bookings: [{ batch: 1, step: "mix", at: 2 * WEEK, assetId: "M2" }],
    };
    const today = { ...first, id: "Today", release: 30 };
    const run = (orders: WeekOrder[]) =>
      simulateWeek(site, { campaign: 1, orders }, options);
    const both = run([future, today]);
    expect(both.lots[1].start).toBe(run([today]).lots[0].start);
    expect(both.lots[0].start).toBeUndefined();
    const delayed = simulateWeek(
      site,
      { campaign: 1, orders: [today] },
      { ...options, receiptDelayHours: 500 },
    );
    expect(delayed.lots[0].reason).toMatch(/Inbound/);
    expect(delayed.lots[0].start).toBeUndefined();
  });
});
