import { describe, expect, it } from "vitest";
import { annualPlan } from "./annual-plan";
import { balance } from "./annual-model";

describe("Annual mixer example", () => {
  const plan = annualPlan();
  it("uses the 52-week forecast and counts routine cleaning exactly once", () => {
    expect(plan.weeks).toBe(52);
    expect(plan.source.capacity).toBe(52 * 7 * 24 * 60);
    expect(plan.gap).toBe(31615);
    expect(plan.stoppage).toBe(50335);
    expect(plan.illustrativeOee).toBeCloseTo(0.90943, 5);
    const start = balance(plan, 0, 0);
    expect(start.load).toBeCloseTo(106.03);
    expect(start.orderEquivalent).toBeCloseTo(59.9, 1);
    expect(start.neededOrders).toBe(62);
    expect(start.neededCut).toBe(63);
  });
  it("keeps major resin changes and excludes transferred work from savings", () => {
    const result = balance(plan, 52, 10);
    expect(result.transfer).toBe(52 * 515);
    expect(result.saving).toBe((plan.stoppage - 52 * 35) * 0.1);
    expect(result.shortfall).toBe(-16.5);
    expect(result.m1Batches).toBe(60);
    expect(result.receivingLoad).toBeCloseTo(69.3, 1);
  });
  it("reaches capacity at the first whole order or percentage point, respecting M1 capacity", () => {
    const { neededOrders, neededCut } = balance(plan, 0, 0);
    for (let moved = 0; moved <= neededOrders; moved++) {
      const {
        neededCut: cut,
        m1Batches,
        receivingLoad,
      } = balance(plan, moved, 0);
      expect(balance(plan, moved, cut).shortfall).toBeLessThanOrEqual(0);
      if (cut > 0)
        expect(balance(plan, moved, cut - 1).shortfall).toBeGreaterThan(0);
      expect(m1Batches * plan.target.kg).toBeGreaterThanOrEqual(
        moved * plan.source.kg,
      );
      expect(receivingLoad).toBeLessThan(100);
    }
    for (let cut = 0; cut <= neededCut; cut++) {
      const { neededOrders: moved } = balance(plan, 0, cut);
      expect(balance(plan, moved, cut).shortfall).toBeLessThanOrEqual(0);
      if (moved > 0)
        expect(balance(plan, moved - 1, cut).shortfall).toBeGreaterThan(0);
    }
  });
});
