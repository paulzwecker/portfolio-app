import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import {
  currentPlanning,
  planningLeadWeeks,
  scheduleRules,
  validPlanningRules,
  type GapRule,
  type PlanningRules,
} from "./planning-rules";
import { bookingIssues } from "./week-bookings";
import { planningRoutes } from "./week-defaults";
import { WEEK, type WeekOrder, type WeekPlan } from "./week-model";

const { site, plan, options } = baselineV7Study();
const friday = 4 * 1440;
const hours = (value: number): GapRule => ({ unit: "hours", value });
const days = (value: number): GapRule => ({ unit: "days", value });
const order: WeekOrder = {
  ...plan.orders[0],
  batches: 1,
  release: friday,
  due: 5 * WEEK,
  target: undefined,
};
const product = "h1-a-c";
const single: WeekPlan = {
  campaign: 1,
  orders: [order],
  rules: currentPlanning,
};

describe("Planning rules", () => {
  it("preserves the legacy schedule, frozen draft, manual inputs and all customer commitments", () => {
    const raw = [plan];
    expect(scheduleRules(site, raw, options).plans).toBe(raw);
    const input = { ...plan, rules: currentPlanning, frozen: true };
    const before = structuredClone({ input, options });
    const result = scheduleRules(site, [input], options);
    const output = result.plans[0];
    expect(output.rules).toBeUndefined();
    expect(output.frozen).toBe(true);
    expect(output.orders.map((o) => o.due)).toEqual(
      plan.orders.map((o) => o.due),
    );
    expect(result.targets).toHaveLength(216);
    expect(
      result.conflicts.filter((c) => c.includes("customer due date")),
    ).toHaveLength(21);
    expect(output.orders.filter((o) => !o.bookings)).toHaveLength(4);
    expect(result.targets.some((t) => t.assetId.startsWith("S"))).toBe(false);
    const routes = planningRoutes(site).routes;
    for (const o of output.orders)
      expect(
        bookingIssues(
          o,
          routes.find((r) => r.id === o.routeId),
        ),
      ).toEqual([]);
    expect(scheduleRules(site, result.plans, options).plans).toBe(result.plans);
    expect({ input, options }).toEqual(before);
  });

  it("distinguishes the following planning week from seven full days after the lab release", () => {
    const calendar = scheduleRules(site, [single], options);
    const elapsed = scheduleRules(
      site,
      [{ ...single, rules: { ...currentPlanning, film: days(7) } }],
      options,
    );
    expect(calendar.estimates[0]).toMatchObject({ step: "mix", at: friday });
    expect(calendar.targets.find((t) => t.step === "O1")).toMatchObject({
      at: WEEK,
      predecessor: friday + 445 + 65,
    });
    expect(calendar.targets.find((t) => t.step === "T1")?.at).toBe(2 * WEEK);
    expect(elapsed.targets.find((t) => t.step === "O1")?.at).toBe(
      friday + 445 + 65 + WEEK,
    );
    expect(calendar.conflicts).toEqual([]);
  });

  it("uses the later film of the actual pair and respects a manual start ahead of a product rule", () => {
    const pin = { batch: 1, step: "O1", assetId: "F2", at: 2 * WEEK };
    const rules: PlanningRules = {
      ...currentPlanning,
      overrides: {
        [product]: { film: hours(2), tape: hours(36), slit: hours(12) },
      },
    };
    const result = scheduleRules(
      site,
      [{ ...single, rules, orders: [{ ...order, bookings: [pin] }] }],
      options,
    );
    const get = (step: string) => result.targets.find((t) => t.step === step)!;
    expect(get("O1")).toMatchObject({ ...pin, source: "manual" });
    expect(get("U1").at).toBeLessThan(pin.at);
    expect(get("T1").predecessor).toBeGreaterThan(pin.at);
    expect(get("T1").at - get("T1").predecessor).toBe(36 * 60);
    expect(get("T1").source).toBe("product");
    expect(get("T2").at).toBeLessThan(get("T1").at);
    expect(get("T1.1-S").at - get("T1.1-S").predecessor).toBe(12 * 60);
    expect(
      result.plans[0].orders[0].bookings?.filter((b) => b.step === pin.step),
    ).toEqual([pin]);
  });

  it("keeps conflicting manual bookings visible and fits unpinned work around them", () => {
    const pins = [
      { assetId: "F2", step: "U1", at: WEEK + 12, batch: 1 },
      { assetId: "T2", step: "T1", batch: 1, at: 0 },
    ];
    const result = scheduleRules(site, [
      { ...single, orders: [{ ...order, bookings: pins }] },
    ]);
    expect(result.plans[0].orders[0].bookings?.slice(0, 2)).toEqual(pins);
    expect(result.targets.find((t) => t.step === "O1")!.at).toBeGreaterThan(
      pins[0].at,
    );
    expect(result.targets.find((t) => t.step === "T1")!.at).toBe(0);
    expect(
      result.estimates.find((t) => t.step === "T1.1-S")!.predecessor,
    ).toBeGreaterThan(WEEK);
    expect(result.conflicts).toEqual([
      expect.stringContaining("T2 · T1 · Manual"),
    ]);
  });

  it("allows work outside the visible window and flags unrepresentable starts without wrapping or truncating them", () => {
    const rules: PlanningRules = {
      ...currentPlanning,
      film: { unit: "weeks", value: 51 },
    };
    const { targets, conflicts } = scheduleRules(site, [{ ...single, rules }]);
    expect(targets.find((t) => t.step === "O1")!.at).toBe(51 * WEEK);
    expect(targets.find((t) => t.step === "T1")!.at).toBe(52 * WEEK);
    expect(conflicts).toContainEqual(expect.stringContaining("52-week"));
  });

  it("paces order starts per machine across week boundaries without spacing each roll", () => {
    const first = {
      ...single,
      rules: { ...currentPlanning, cadence: days(5) },
    };
    const second = { campaign: 1, orders: [{ ...order, release: 0 }] };
    const { targets, conflicts } = scheduleRules(site, [first, second]);
    const one = targets.filter((t) => t.week === 1);
    const two = targets.filter((t) => t.week === 2);
    expect(one.find((t) => t.step === "mix")?.at).toBe(friday);
    expect(two.find((t) => t.step === "mix")?.at).toBe(2 * 1440);
    expect(two.find((t) => t.step === "O1")?.at).toBe(WEEK);
    expect(two.find((t) => t.step === "U1")?.at).toBe(WEEK + 52);
    expect(conflicts).toEqual([]);
  });

  it("exposes the product-specific lead and rejects extraneous or ambiguous rules", () => {
    const rules: PlanningRules = {
      ...currentPlanning,
      overrides: { [product]: { slit: hours(2) } },
    };
    expect(planningLeadWeeks(site, rules)).toBe(3);
    expect(planningLeadWeeks(site, rules, product)).toBe(3);
    expect(planningLeadWeeks(site, rules, "h4-sale")).toBe(0);
    expect(planningLeadWeeks(site, rules, "h2-a-c")).toBe(2);
    expect(validPlanningRules(rules)).toBe(true);
    for (const malformed of [
      null,
      [],
      { ...rules, extra: 1 },
      { ...rules, film: hours(-1) },
      { ...rules, film: hours(24 * 364) },
      { ...rules, tape: days(0.5) },
      { ...rules, cadence: rules.film },
      { ...rules, overrides: { constructor: {} } },
      { ...rules, overrides: { [product]: {} } },
      { ...rules, overrides: { [product]: { cadence: hours(0) } } },
    ])
      expect(validPlanningRules(malformed)).toBe(false);
  });
});
