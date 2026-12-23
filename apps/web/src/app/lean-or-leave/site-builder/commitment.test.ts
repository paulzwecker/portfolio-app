import { describe, expect, it } from "vitest";
import { campusSite } from "./campus";
import {
  annualPlans,
  assignCommitment,
  generateCommitments,
  freezePlanning,
  initializePlanning,
  inTolerance,
  nominalQuantity,
  pairsForBatch,
  plannedQuantity,
  proposeOrder,
  regenerate,
  routeForOrder,
  setOrders,
  unplanned,
} from "./commitment";
import { planningRoutes, standardWeek, weekPlan } from "./week-defaults";
import { isSale, MAX_BATCHES, type WeekPlan } from "./week-model";
import { parseStudy, serializeStudy, validPlan } from "./week-study";

function fixture() {
  const site = campusSite();
  const { routes } = planningRoutes(site);
  const plan = weekPlan(routes);
  const order = plan.orders[0];
  const route = routes.find((r) => r.id === order.routeId)!;
  return { site, routes, plan, order, route };
}

describe("customer commitments and order-specific production", () => {
  it("uses a single clock and two equal film rolls, recalculating resin demand, both cores, tape and slitter speeds", () => {
    const { route, order } = fixture();
    const snapshot = JSON.stringify(route);
    const resized = routeForOrder(route, { ...order, filmM: 1600, tapeM: 800 });
    if (!resized || isSale(resized)) throw Error("Production route missing");
    expect(resized.upper.demand).toBe(64);
    expect(resized.lower.demand).toBe(64);
    for (const s of [resized.upper, resized.lower]) {
      expect(s.filmRecipe.web?.lengthM).toBe(1600);
      expect(
        s.filmRecipe.inputs.find((i) => i.materialId === "core")?.amount,
      ).toBe(1);
      expect(
        s.filmRecipe.phases.find((p) => p.name === "Production")?.minutes,
      ).toBeCloseTo(64);
    }
    expect(resized.tapeRecipe.web?.rolls).toBe(2);
    expect(
      resized.tapeRecipe.phases.find((p) => p.name === "Production")?.minutes,
    ).toBeCloseTo(1600 / 12);
    expect(
      resized.slitRecipe.phases.find((p) => p.name === "Production")?.minutes,
    ).toBeCloseTo(800 / 28);
    expect(nominalQuantity(resized)).toBe(1600);
    expect(JSON.stringify(route)).toEqual(snapshot);
    expect(routeForOrder(route, { ...order, tapeM: 1200 })).toBeUndefined();
    expect(routeForOrder(route, { ...order, filmM: 800 })).toBeUndefined();
    expect(routeForOrder(route, order)).toBe(route);
  });
  it("caps whole pairs without changing resin batch size and treats tolerance endpoints as inclusive", () => {
    const { route, order } = fixture();
    const small = { ...order, target: 4000, tolerance: 10 };
    expect(plannedQuantity(route, small)).toBe(4000);
    expect([0, 1, 2].map((n) => pairsForBatch(small, 2, 1000, n))).toEqual([
      2, 1, 1,
    ]);
    expect(route.upper.kg).toBe(200);
    expect(
      [3599, 3600, 4000, 4400, 4401].map((n) => inTolerance(small, n)),
    ).toEqual([false, true, true, true, false]);
    expect(inTolerance({ ...small, tolerance: 0 }, 4001)).toBe(false);
  });
  it("requests a second batch when 2,000 m is short and a single extra pair meets the target", () => {
    const { route, routes } = fixture();
    const c = {
      ...generateCommitments(routes)[0],
      productId: route.upper.product.id,
      target: 2920,
    };
    const proposed = proposeOrder([route], c, 2)!;
    expect(proposed.batches).toBe(2);
    expect(plannedQuantity(route, proposed)).toBe(3000);
    expect(proposeOrder([route], c, 1)?.batches).toBe(1);
  });
  it("leaves week one frozen and projects the exact same awarded jobs across 51 future weeks", () => {
    const { site, routes, plan } = fixture();
    const frozen = initializePlanning(site, {
      ...plan,
      campaigns: { F1: 3, T2: 4 },
    });
    expect(frozen.orders).toEqual(
      plan.orders.map((o) => ({
        ...o,
        target:
          nominalQuantity(routes.find((r) => r.id === o.routeId)!) * o.batches,
        tolerance: 10,
      })),
    );
    const revised = { ...plan.orders[0], target: 5400, tolerance: 0 };
    expect(
      initializePlanning(site, { ...plan, orders: [revised] }).orders,
    ).toEqual([revised]);
    expect(frozen.frozen).toBe(true);
    expect(
      freezePlanning(routes, {
        ...plan,
        orders: [{ ...plan.orders[0], filmM: 1600, tapeM: 800 }],
      }).orders[0].target,
    ).toBe(4800);
    const pool = unplanned(routes, frozen);
    expect(pool).toEqual(
      generateCommitments([...routes].reverse(), frozen.seed),
    );
    expect(pool.every((c) => !("routeId" in c))).toBe(true);
    expect(assignCommitment(routes, frozen, pool[0].id)).toBe(frozen);
    expect(setOrders(frozen, [])).toBe(frozen);
    const annual = annualPlans(site, frozen);
    expect(annual.length).toBe(52);
    expect(annual[0]).toBe(frozen);
    const planned = annual.slice(1).flatMap((p) => p.orders);
    expect(
      annual
        .slice(1)
        .every(({ orders }) => orders.length >= 9 && orders.length <= 12),
    ).toBe(true);
    expect(
      planned.every(
        (o) =>
          o.due >= 5 * 1440 &&
          inTolerance(
            o,
            plannedQuantity(
              routes.find((r) => r.id === o.routeId)!,
              o,
            ),
          ),
      ),
    ).toBe(true);
    expect(planned.map((o) => o.id).sort()).toEqual(
      pool.map((c) => c.id).sort(),
    );
    expect(
      annual.every(
        (p) =>
          validPlan(p) &&
          p.campaigns?.F1 === 3 &&
          p.orders.reduce((n, o) => n + o.batches, 0) <= MAX_BATCHES,
      ),
    ).toBe(true);
    expect(annualPlans(site, frozen, 3)).toEqual(annual.slice(0, 3));
    const rerolled = regenerate(routes, frozen, 1122);
    expect(rerolled.orders).toBe(frozen.orders);
    expect(rerolled.commitments).not.toEqual(frozen.commitments);
    expect(
      parseStudy(
        serializeStudy({ plan: frozen, site, options: standardWeek() }),
      ).plan,
    ).toEqual(frozen);
  });
  it("moves each job once, preserving its edited commercial target when returning it to the pool", () => {
    const { site, routes, plan } = fixture();
    const c = unplanned(routes, plan)[0];
    const next = assignCommitment(routes, plan, c.id);
    expect(validPlan(next)).toBe(true);
    expect(assignCommitment(routes, next, c.id)).toBe(next);
    expect(unplanned(routes, next).some((row) => row.id === c.id)).toBe(false);
    expect(
      annualPlans(site, next)
        .flatMap((p) => p.orders)
        .filter((o) => o.id === c.id),
    ).toHaveLength(1);
    const edited = setOrders(
      next,
      next.orders.map((o) =>
        o.id === c.id ? { ...o, target: 1800, tolerance: 5 } : o,
      ),
    );
    expect(validPlan(edited)).toBe(true);
    const returned = setOrders(edited, plan.orders);
    expect(
      unplanned(routes, returned).find((row) => row.id === c.id),
    ).toMatchObject({ target: 1800, tolerance: 5 });
  });
  it("rejects malformed or duplicate demand and never drops a stored order if its product disappears", () => {
    const { site, routes, plan, order } = fixture();
    const c = unplanned(routes, plan)[0];
    const invalid: Partial<WeekPlan>[] = [
      { frozen: 0 as unknown as boolean },
      { seed: 0 },
      { campaigns: { F1: 0 } },
      { commitments: [c, c] },
      { commitments: [{ ...c, week: 1 }] },
      { orders: [{ ...order, target: 0 }] },
      { orders: [{ ...order, target: 2, tolerance: 100 }] },
      { orders: [{ ...order, filmM: Infinity }] },
      { orders: [{ ...order, commitmentId: c.id }] },
    ];
    for (const patch of invalid)
      expect(validPlan({ ...plan, ...patch })).toBe(false);
    const missing = annualPlans(
      site,
      { ...plan, commitments: [{ ...c, productId: "unavailable" }] },
      2,
    );
    expect(missing[1].orders[0]).toMatchObject({ routeId: "", id: c.id });
  });
});
