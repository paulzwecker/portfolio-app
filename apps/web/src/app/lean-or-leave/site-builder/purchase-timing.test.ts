import { describe, expect, it } from "vitest";
import { dynamicMaterialsStudy } from "./week-dynamic.fixture";
import { plannedPurchases } from "./procurement-plan";
import { simulatePeriod, simulateWeek } from "./week-engine";
import { WEEK } from "./week-model";
import { departmentStaff } from "./department-staff";

function example(release = 2600) {
  const { site, plan, options } = dynamicMaterialsStudy();
  const base = site.materials!.find((m) => m.id === "base")!;
  base.supplierLeadHours = 16;
  base.purchaseReviewHours = 4;
  plan.orders = plan.orders.slice(0, 3);
  plan.orders[1].release = release;
  options.dynamicMaterials = true;
  const run = () => simulateWeek(site, plan, options);
  return { site, plan, base, options, run };
}

describe("Purchase requests and binding supplier orders", () => {
  it.each([2599, 2600, 2601])(
    "changes only uncommitted quantities when B01 releases at minute %i",
    (at) => {
      const { site, plan, run } = example(at);
      const original = plannedPurchases(site, [plan]);
      const lotId = "IN-base-C01-1-mix";
      expect(original.lots.find((l) => l.id === lotId)).toMatchObject({
        quantity: 125,
        purchase: { requestAt: 2360, commitAt: 2600 },
        plannedAt: 3560,
      });
      const result = run();
      expect(result.issues).toEqual([]);
      expect(result.lots.map((l) => l.area)).toEqual([900, 600, 600]);
      expect(result.lots[1].mixCheck?.skipped).toBe(true);
      const [a, b, c] = result.purchases!;
      expect(a).toMatchObject({
        requestedAt: -2640,
        approvedAt: -2640,
        committedAt: -2400,
        arrivedAt: -1440,
        status: "released",
      });
      expect(c).toMatchObject({
        lotId,
        plannedAt: 3560,
        requestedAt: 2360,
        approvedAt: 2360,
        plannedQuantity: 125,
      });
      if (at < 2600) {
        expect(c).toMatchObject({
          status: "cancelled",
          cancelledAt: at,
          quantity: 0,
        });
        expect(c.committedAt).toBeUndefined();
        expect(c.arrivedAt).toBeUndefined();
        expect(b.remaining).toBe(0);
      } else {
        expect(c).toMatchObject({
          status: "released",
          quantity: 125,
          committedAt: 2600,
          arrivedAt: 3560,
          remaining: 0,
        });
        expect(b).toMatchObject({
          quantity: 125,
          remaining: 125,
          status: "released",
        });
        expect(
          result.materialPlan!.changes.filter((ch) => ch.materialId === "base"),
        ).toMatchObject([{ kind: "release", at }]);
      }
      expect(plannedPurchases(site, [plan])).toEqual(original);
      expect(run().purchases).toEqual(result.purchases);
    },
  );
  it("does not invent request or approval events for a cancelled future requirement", () => {
    const { run, base } = example();
    base.supplierLeadHours = 1;
    const c = run().purchases![2];
    expect(c).toMatchObject({
      status: "cancelled",
      quantity: 0,
      cancelledAt: 2600,
      requestAt: 3260,
    });
    expect(c.requestedAt).toBeUndefined();
    expect(c.approvedAt).toBeUndefined();
    expect(c.committedAt).toBeUndefined();
  });
  it("preserves historical behaviour and delivery dates when both offsets are zero", () => {
    const { base, run } = example();
    base.supplierLeadHours = base.purchaseReviewHours = 0;
    const explicit = run();
    expect(explicit.purchases).toBeUndefined();
    delete base.supplierLeadHours;
    delete base.purchaseReviewHours;
    expect(run()).toEqual(explicit);
  });
  it("does not lose supplier travel when the plan itself is signed late", () => {
    const { site, run, options } = example();
    site.planner = {
      minutes: 30,
      sequence: "due",
      recovery: "review",
      reviewMinutes: 10,
    };
    site.departmentStaff = departmentStaff(site);
    options.receiptDelayHours = 2;
    options.dynamicMaterials = false;
    const result = run();
    expect(result.issues).toEqual([]);
    const signed = result.planning!.signedAt!;
    const expected = signed + 16 * 60 + 120;
    expect(result.purchases![0]).toMatchObject({
      requestedAt: signed,
      approvedAt: signed,
      committedAt: signed,
      arrivedAt: expected,
    });
    expect(result.lots[0].start!).toBeGreaterThanOrEqual(expected);
    expect(result.materialPlan).toBeUndefined();
  });
  it("preserves absolute milestones and the same supplier clock across weeks", () => {
    const { site, plan, options } = example(2599);
    const [a, b, c] = plan.orders;
    const result = simulatePeriod(
      site,
      [
        { ...plan, orders: [a, b] },
        { ...plan, orders: [c] },
      ],
      { ...options, dynamicMaterials: false },
    );
    expect(result.issues).toEqual([]);
    expect(result.purchases!.at(-1)).toMatchObject({
      requestedAt: WEEK + 2360,
      committedAt: WEEK + 2600,
      arrivedAt: WEEK + 3560,
    });
  });

  it("reports surplus without reallocating or shrinking fixed orders even with no warehouse link", () => {
    const { run, options } = example(2599);
    options.dynamicMaterials = false;
    const result = run();
    expect(result.issues).toEqual([]);
    expect(result.materialPlan).toBeUndefined();
    expect(result.purchases!.map((p) => [p.quantity, p.remaining])).toEqual([
      [125, 0],
      [125, 125],
      [125, 0],
    ]);
    expect(
      result
        .purchaseLots!.filter((l) => l.materialId === "base")
        .map((l) => l.uses.map((u) => u.operation)),
    ).toEqual([["A01-1-mix"], [], ["C01-1-mix"]]);
  });
});
