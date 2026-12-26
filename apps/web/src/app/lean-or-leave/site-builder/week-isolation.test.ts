import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { awaitingCollection } from "./buffer-history";
import { exampleSchedule } from "./example-schedule";
import { summarizeHorizon } from "./horizon";
import { outtimeReview, lotBalance } from "./outtime";
import { planningReport } from "./production-plan";
import { simulateWeek } from "./week-engine";
import { handedOver, stopped, tapeOutput } from "./week-isolation";
import type { WeekOrder, WeekOptions, WeekResult } from "./week-model";
import { statusOf } from "./week-review";
import { weekRoutes } from "./week-routes";

function fixture() {
  const { site, plan, options } = baselineV7Study();
  const order: WeekOrder = { ...plan.orders[0], batches: 1, target: 3000 };
  const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
  const study = {
    site,
    plan: { ...plan, orders: [order] },
    options: { ...options, isolateExpiredRolls: true },
  };
  const run = (patch: Partial<WeekOptions> = {}) =>
    simulateWeek(site, study.plan, { ...study.options, ...patch });
  return { study, order, route, run };
}

function review(result: WeekResult) {
  expect(result.issues).toEqual([]);
  return outtimeReview(
    result.lots,
    new Map(
      result.lots.map((l) => [
        l.id,
        result.events.filter((e) => e.lotId === l.id),
      ]),
    ),
  );
}

describe("Isolate affected rolls", () => {
  it.each(["film", "master"] as const)(
    "removes just the %s branch, not an adjacent good roll",
    (stage) => {
      const { order, route, run } = fixture();
      const film = stage === "film";
      order.bookings = [
        {
          step: film ? "T1" : "T1.1-S",
          batch: 1,
          assetId: film ? route.tape.id : route.slitter.id,
          at: 7800,
        },
      ];
      const reference = run({ isolateExpiredRolls: false }).lots[0];
      expect(reference.status).toBe("expired");
      expect(handedOver(reference)).toBe(0);
      const result = run();
      const lot = result.lots[0];
      expect(lot.status).toBe("partial");
      expect(lot.handedOverArea).toBe(film ? 2000 : 2500);
      expect(lot.rollLosses).toHaveLength(1);
      expect(lot.rollLosses![0].area + handedOver(lot)).toBe(lot.plannedArea);
      expect(lot.items.filter((r) => r.removedAt !== undefined)).toHaveLength(
        film ? 2 : 1,
      );
      expect(
        lot.items.some((r) => r.parents.some((id) => stopped(lot, id))),
      ).toBe(false);
      expect(
        lot.items.filter((r) => r.kind === "slit" && r.consumed === lot.end),
      ).toHaveLength(film ? 4 : 5);
      expect(statusOf(order, [lot])).toBe("Partial");
      expect(result.onTime).toBe(0);
      const { rows } = review(result);
      expect(rows).toHaveLength(1);
      expect(rows[0].event?.itemId).toBe(lot.rollLosses![0].itemId);
    },
  );
  it("counts QA output once and removes each expired bundle from waiting stock before handover", () => {
    const { route, run, study } = fixture();
    route.slitMaterial.outtime = 1;
    const result = run(),
      lot = result.lots[0];
    expect(result.onTime).toBe(0);
    expect(lot.status).toBe("partial");
    expect(lot.area).toBe(3000);
    expect(lot.handedOverArea).toBe(1000);
    const { rows } = review(result);
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((r) => r.event?.itemId)).size).toBe(4);
    for (const { event, id, at, loss } of rows) {
      expect(event).toMatchObject({ itemId: id, start: at });
      expect(loss?.area).toBe(500);
    }
    const first = rows[0].at!;
    const expected =
      lot.items.filter(
        (r) =>
          r.kind === "slit" && r.release !== undefined && r.release <= first,
      ).length * 500;
    expect(awaitingCollection([lot], first).area).toBe(expected - 500);
    expect(awaitingCollection([lot], lot.end!).area).toBe(0);
    const output = tapeOutput(result.lots);
    expect(output).toEqual({
      affected: 1,
      partial: 1,
      partialArea: 1000,
      excludedArea: 2000,
      handedOver: 1000,
      releasedOnExpiredLots: 0,
    });
    expect(summarizeHorizon(study, result, 1)).toMatchObject({
      ...output,
      area: 3000,
      loss: 0,
    });
  });
  it("stops a common resin failure and never claims an empty partial delivery", () => {
    const { route, run } = fixture();
    route.upper.material.outtime = 1;
    const resin = run();
    expect(resin.lots[0].status).toBe("expired");
    expect(resin.lots[0].rollLosses).toBeUndefined();
    expect(tapeOutput(resin.lots)).toMatchObject({
      affected: 1,
      excludedArea: 0,
      handedOver: 0,
    });
    expect(review(resin).counts.resin).toBe(1);
    route.upper.material.outtime = 100;
    route.upperMaterial.outtime = 0.5;
    const result = run();
    expect(result.lots[0].status).toBe("expired");
    expect(review(result).counts.film).toBe(3);
    expect(result.lots[0].items.some((i) => i.kind === "tape")).toBe(false);
    expect(
      result.lots[0].items.some(
        (i) =>
          i.removedAt !== undefined &&
          i.available !== undefined &&
          i.available > i.removedAt,
      ),
    ).toBe(false);
    expect(handedOver(result.lots[0])).toBe(0);
  });
  it("reconciles all surviving bundles and unique events after multiple trips, including simultaneous expiries", () => {
    const { site, options } = baselineV7Study();
    const study = exampleSchedule(site, {
      ...options,
      followMachine: true,
      isolateExpiredRolls: true,
      travelTimes: [{ from: "TK", to: "RT", minutes: 30 }],
    });
    const { run } = planningReport({ ...study, weeks: 3, backlog: false });
    expect(lotBalance(run.lots)).toEqual({
      complete: 15,
      partial: 1,
      expired: 3,
      open: 13,
      blocked: 0,
    });
    const partial = run.lots.find((l) => l.status === "partial")!;
    expect(partial.rollLosses).toHaveLength(4);
    expect(partial.handedOverArea).toBe(1000);
    const { rows } = review(run);
    expect(rows).toHaveLength(18);
    for (const { id, event, at } of rows)
      expect(event).toMatchObject({ itemId: id, start: at });
    const goods = partial.items.filter(
      (r) => r.kind === "slit" && r.removedAt === undefined,
    );
    expect(goods).toHaveLength(2);
    for (const row of goods) {
      expect(row.consumed).toBe(partial.end);
      expect(row.expires).toBeGreaterThanOrEqual(partial.end!);
    }
    expect(summarizeHorizon(study, run, 3)).toMatchObject({
      affected: 7,
      partialArea: 1000,
      handedOver: 21000,
      area: 55000,
      deliveries: 8,
    });
    for (const [id, count] of Object.entries(run.peak))
      expect(count).toBeLessThanOrEqual(run.capacity[id]);
  });
});
