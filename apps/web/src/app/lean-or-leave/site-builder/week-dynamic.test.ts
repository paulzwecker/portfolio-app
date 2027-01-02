import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { dynamicMaterialsStudy } from "./week-dynamic.fixture";
import { simulateWeek, simulatePeriod } from "./week-engine";
import { plannedPurchases } from "./procurement-plan";
import { materialChangeSummary } from "./material-change-summary";

describe("Dynamic material planning", () => {
  it("uses each released quantity once without overwriting the planned orders", () => {
    const { site, plan, options } = dynamicMaterialsStudy();
    const before = plannedPurchases(site, [plan]);
    const baseline = simulateWeek(site, plan, options);
    expect(baseline.materialPlan).toBeUndefined();
    const run = () =>
      simulateWeek(site, plan, { ...options, dynamicMaterials: true });
    const result = run();
    expect(result.issues).toEqual([]);
    const { lots, changes } = result.materialPlan!;
    expect(materialChangeSummary(changes)).toMatchObject({
      containers: 3,
      slots: 3,
      cancelled: 3,
    });
    expect(
      changes
        .filter((c) => c.kind === "reduce")
        .map((c) => [c.materialId, c.amount]),
    ).toEqual([
      ["base", 125],
      ["paper", 1000],
      ["paper-lower", 1000],
    ]);
    expect(result.lots.map((lot) => lot.area)).toEqual([900, 600, 600, 600]);
    expect(result.lots[1].mixCheck?.skipped).toBe(true);
    expect(
      lots
        .filter((l) => l.materialId === "base")
        .map((l) => l.uses.map((u) => u.operation)),
    ).toEqual([["A01-1-mix"], ["C01-1-mix"], ["D01-1-mix"]]);
    for (const lot of lots) {
      expect(lot.remaining).toBeGreaterThanOrEqual(0);
      expect(
        lot.uses.reduce((sum, use) => sum + use.amount, lot.remaining),
      ).toBeCloseTo(lot.quantity, 8);
      expect(
        lot.uses.every(
          (u) => u.lotId === lot.id && u.materialId === lot.materialId,
        ),
      ).toBe(true);
    }
    expect(run().materialPlan).toEqual(result.materialPlan);
    expect(plannedPurchases(site, [plan])).toEqual(before);
  });
  it("releases paper but no raw materials for coating replaced after mixing", () => {
    const { site, plan, options } = dynamicMaterialsStudy();
    plan.orders[1].filmReuse!.beforeMix = false;
    const result = simulateWeek(site, plan, {
      ...options,
      dynamicMaterials: true,
    });

    expect(result.issues).toEqual([]);
    expect(
      result.materialPlan!.changes.some((c) => c.materialId === "base"),
    ).toBe(false);
    expect(
      result.materialPlan!.changes.some(
        (c) => c.materialId === "paper" && c.kind === "release",
      ),
    ).toBe(true);
  });

  it("allocates released inputs across weeks using distinct operation IDs", () => {
    const { site, plan, options } = dynamicMaterialsStudy();
    const [a, b, c, d] = plan.orders;
    const run = simulatePeriod(
      site,
      [
        { ...plan, orders: [a, b] },
        { ...plan, orders: [c, d] },
      ],
      { ...options, dynamicMaterials: true },
    );
    expect(run.issues).toEqual([]);
    const base = run.materialPlan!.lots.filter((l) => l.materialId === "base");
    expect(base).toHaveLength(3);
    expect(base[1].uses.map((s) => s.operation)).toEqual([
      run.lots[2].id + "-mix",
    ]);
    expect(base[2].uses.map((s) => s.operation)).toEqual([
      run.lots[3].id + "-mix",
    ]);
  });

  it("preserves advance preparation and throughput when no stock changes hands", () => {
    const { site, plan, options } = baselineV7Study();
    const [first, second] = dynamicMaterialsStudy().plan.orders;
    plan.orders[0] = { ...first, release: 200, filmReuse: second.filmReuse };
    const baseline = simulateWeek(site, plan, options);
    const { materialPlan, ...active } = simulateWeek(site, plan, {
      ...options,
      dynamicMaterials: true,
    });
    expect(baseline.issues).toEqual([]);
    expect(materialPlan?.changes).toEqual([]);
    expect(active).toEqual(baseline);
  });

  it("revises only the outstanding wait for a future booked mix", () => {
    const { site, plan, options } = dynamicMaterialsStudy();
    const next = plan.orders[2];
    next.release = 3100;
    next.bookings = [
      {
        batch: 1,
        step: "mix",
        at: 5000,
        assetId: site.assets.find((a) => a.name === "M2")!.id,
      },
    ];
    const off = simulateWeek(site, plan, options);
    const on = simulateWeek(site, plan, { ...options, dynamicMaterials: true });
    expect(on.issues).toEqual([]);
    const baseWait = (events: typeof off.events) =>
      events.filter(
        (e) => e.lotId === "C01-1" && e.label === "Inbound · Base resin",
      );
    expect(baseWait(off.events)).toMatchObject([{ start: 3100, end: 3560 }]);
    expect(baseWait(on.events)).toEqual([]);
    expect(on.lots[2].start).toBeGreaterThanOrEqual(5000);
    expect(
      on.materialPlan!.changes.filter(
        (c) => c.kind === "transfer" && c.materialId === "base",
      ),
    ).toMatchObject([{ operation: "C01-1-mix", at: 2600 }]);
  });
});
