import { describe, expect, it } from "vitest";
import { bookingSteps } from "./week-bookings";
import { SAT22, SUN22 } from "./week-calendar";
import { emptyPlan } from "./week-defaults";
import { simulatePeriod, simulateWeek } from "./week-engine";
import { WEEK, type WeekResult } from "./week-model";
import { resinMinutesLeft } from "./week-outtime";
import { chainStudy } from "./week-resin-chain.fixture";
import { weekRoutes } from "./week-routes";
import { parseStudy, serializeStudy, type WeekStudy } from "./week-study";

function run({ site, plan, options }: WeekStudy) {
  const week = simulateWeek(site, plan, options);
  expect(week.issues).toEqual([]);
  return week;
}

function bookFilm({ site, plan }: WeekStudy, at: number) {
  const [route] = weekRoutes(site).routes;
  const [order] = plan.orders;
  order.bookings = bookingSteps(order, route, 1)
    .filter((step) => step.assetId === route.upper.film.id)
    .map(({ assetId, step }) => ({ assetId, step, batch: 1, at }));
}

function places({ events }: WeekResult, assetId: string, at: number) {
  return events.reduce(
    (sum, e) =>
      (e.kind === "storage" || e.kind === "thaw") &&
      e.assetId === assetId &&
      e.start <= at &&
      at < e.end
        ? sum + e.units!
        : sum,
    0,
  );
}

describe("Resin supply from the freezer to the film line", () => {
  it("tracks both trips and both conditioning clocks for every pallet", () => {
    const study = chainStudy();
    const { material } = weekRoutes(study.site).routes[0].upper;
    material.thaw = 2;
    material.warm = 1;
    study.options.travelTimes = [{ from: "RT", to: "F1", minutes: 13 }];
    const week = run(study);
    const [lot] = week.lots;
    const ids = lot.units.map((u) => u.id);
    for (const [from, to, minutes] of [
      ["TK", "RT", 60],
      ["RT", "F1", 13],
    ] as const) {
      const trips = week.events.filter(
        (e) => e.transportPhase === "loaded" && e.from === from && e.to === to,
      );
      expect(trips.flatMap((e) => e.itemIds)).toEqual(ids);
      expect(trips.map((e) => e.units)).toEqual([2, 2]);
      for (const trip of trips) {
        expect(trip.end - trip.start).toBe(minutes);
        for (const id of trip.itemIds!) {
          const unit = lot.units.find((u) => u.id === id)!;
          expect(from === "TK" ? unit.exit : unit.feedPickup).toBe(trip.start);
          // The destination receives a pallet after two minutes of unloading.
          expect(from === "TK" ? unit.arrived : unit.atFilm).toBe(trip.end + 2);
        }
      }
    }
    const first = lot.units[0];
    const last = lot.units.at(-1)!;
    expect(first.thawed!).toBeLessThan(last.thawed!);
    for (const u of lot.units) {
      expect(u.thawed).toBe(u.arrived! + 120);
      expect(u.warmed).toBe(u.thawed! + 60);
      expect(u.feedPickup!).toBeGreaterThanOrEqual(u.warmed!);
      const beforeCooling = u.frozen! - lot.batchEnd!;
      const afterCooling = u.atFilm! - u.exit!;
      expect(resinMinutesLeft(lot, u, material, u.atFilm!)).toBe(
        100 * 60 - beforeCooling - afterCooling,
      );
    }
    expect(places(week, "TK", first.exit!)).toBe(2);
    expect(places(week, "TK", last.exit!)).toBe(0);
    expect(places(week, "RT", first.feedPickup!)).toBe(2);
    expect(places(week, "RT", last.feedPickup!)).toBe(0);
    expect(lot.ready).toBe(last.atFilm);
    expect(lot.filmStart).toBe(lot.ready);
    expect(lot).toMatchObject({ status: "complete", usedKg: 480 });
    expect(week.remainders).toEqual([
      { materialId: "h1", unit: "kg", kept: 20, scrap: 0 },
    ]);
  });

  it("serializes two batches through one shared thawing place without losing the partial pallets", () => {
    const study = chainStudy();
    weekRoutes(study.site).routes[0].upper.material.thaw = 2;
    study.options.thawSlots = 1;
    study.plan.orders.push({ ...study.plan.orders[0], id: "B" });
    const week = run(study);
    expect(week.peak.RT).toBe(1);
    expect(week.lots.map((lot) => lot.status)).toEqual([
      "complete",
      "complete",
    ]);
    const pallets = week.lots
      .flatMap((lot) => lot.units)
      .sort((a, b) => a.thawReserved! - b.thawReserved!);
    expect(pallets).toHaveLength(8);
    expect(week.events.filter((e) => e.kind === "thaw")).toMatchObject(
      pallets.map((p) => ({
        itemIds: [p.id],
        start: p.thawReserved,
        end: p.feedPickup,
        units: 1,
      })),
    );
    for (const [i, pallet] of pallets.entries()) {
      if (i)
        expect(pallet.thawReserved!).toBeGreaterThanOrEqual(
          pallets[i - 1].feedPickup!,
        );
      expect(pallet.exit!).toBeGreaterThanOrEqual(pallet.thawReserved!);
      expect(pallet.atFilm!).toBeGreaterThan(pallet.feedPickup!);
    }
    for (const lot of week.lots) {
      expect(lot.ready).toBe(Math.max(...lot.units.map((u) => u.atFilm!)));
      expect(lot.filmStart!).toBeGreaterThanOrEqual(lot.ready!);
    }
  });

  it("keeps a held comparison lot out of the occupied thaw bay and off the line", () => {
    const study = chainStudy();
    study.options.thawSlots = 1;
    study.plan.orders.push({
      ...study.plan.orders[0],
      id: "B",
      resinReview: { delayMinutes: 220, hold: true },
    });
    const week = run(study);
    const [active, held] = week.lots;
    // With only one bay, four 18-hour cycles use up most of the
    // budget. The resin arrives in time, a downstream film expires.
    expect(active.filmStart).toBe(active.ready);
    expect(active.usedKg).toBe(480);
    expect(active).toMatchObject({
      status: "expired",
      expiredItemId: "A-1-O5",
    });
    expect(held.status).toBe("blocked");
    expect(held.filling!.heldAt).toBeGreaterThan(active.units[0].thawReserved!);
    expect(held.filling!.heldAt).toBeLessThan(active.units.at(-1)!.feedPickup!);
    expect(places(week, "RT", held.filling!.heldAt!)).toBe(1);
    expect(held.supply!.reservedAt).toBeUndefined();
    expect(held.supply!.requested).toBeUndefined();
    expect(
      held.units.every((u) => u.exit === undefined && u.atFilm === undefined),
    ).toBe(true);
    expect(held.usedKg).toBe(0);
    expect(
      week.events.some((e) => e.lotId === held.id && e.kind === "thaw"),
    ).toBe(false);
  });

  it("honours lab release, minimum cooling and extra delay even with a very early request", () => {
    const study = chainStudy();
    bookFilm(study, 2000);
    const [order] = study.plan.orders;
    order.resinReview = { hold: false, delayMinutes: 220 };
    order.resinSupply = { advanceMinutes: 120, delayMinutes: 25 };
    study.options.coldMinutes = 180;
    const [lot] = run(study).lots;
    // The final pallet reaches TK at 980, after the first pair at 901.
    expect(lot.supply).toMatchObject({
      filmId: "F1",
      target: 2000,
      reservedAt: 1097,
      coldReady: 1160,
      requested: 1160,
    });
    expect(lot.units[0].thawReserved).toBe(1185);
    order.resinReview.hold = true;
    const [held] = run(study).lots;
    expect(held.status).toBe("blocked");
    expect(held.supply?.requested).toBeUndefined();
    expect(
      held.units.every(
        (u) => u.thawReserved === undefined && u.exit === undefined,
      ),
    ).toBe(true);
    expect(held.filmStart).toBeUndefined();
  });

  it("keeps the production booking while moving the pull with the film forecast and replays the saved trial", () => {
    const study = chainStudy();
    bookFilm(study, 4000);
    const [base] = run(study).lots;
    study.plan.orders[0].resinSupply = { advanceMinutes: 90, delayMinutes: 15 };
    study.options = {
      ...study.options,
      followMachine: true,
      outageAsset: "F1",
      outageStart: 4000,
      outageMinutes: 360,
    };
    const [lot] = run(study).lots;
    const planned = base.supply!.planned! - 90;
    expect(lot.supply).toMatchObject({
      target: 4000,
      planned,
      requested: planned + 360,
    });
    expect(lot.units[0].thawReserved).toBe(planned + 360 + 15);
    expect(lot.filmStart).toBe(4360);
    const [replay] = run(parseStudy(serializeStudy(study))).lots;
    expect(replay.supply).toEqual(lot.supply);
    expect(replay.units).toEqual(lot.units);
  });

  it.each([true, false])(
    "plans four successive thaw cycles only for a complete booking (dynamic fleet: %s)",
    (dynamicLogistics) => {
      const study = chainStudy();
      weekRoutes(study.site).routes[0].upper.material.thaw = 3;
      study.options.dynamicLogistics = dynamicLogistics;
      study.options.thawSlots = 1;
      study.options.travelTimes = [{ from: "RT", to: "F1", minutes: 13 }];
      bookFilm(study, 5000);
      const [scheduled] = run(study).lots;
      expect(scheduled.supply!.target).toBe(5000);
      expect(scheduled.ready!).toBeLessThanOrEqual(5000);
      expect(scheduled.filmStart).toBe(5000);

      study.plan.orders[0].bookings!.pop();
      const [partial] = run(study).lots;
      expect(partial.supply!.target).toBeUndefined();
      expect(partial.supply!.planned).toBeUndefined();
      expect(partial.supply!.requested).toBe(partial.supply!.coldReady);
      expect(partial.ready!).toBeLessThan(scheduled.supply!.requested!);
    },
  );

  it("opts a conventional batch into pallet supply and waits for delayed lab work", () => {
    const study = chainStudy();
    const { mixer, mixStep } = weekRoutes(study.site).routes[0].upper;
    delete mixer.recipes![0].filling;
    mixStep.sample!.measurement = 450;
    study.options.dynamicLogistics = false;
    study.options.travelTimes = [{ from: "RT", to: "F1", minutes: 13 }];
    const [legacy] = run(study).lots;
    expect(legacy.supply).toBeUndefined();
    study.plan.orders[0].resinSupply = { advanceMinutes: 30, delayMinutes: 10 };
    const {
      lots: [lot],
      events,
    } = run(study);
    expect(lot.units).toHaveLength(5);
    expect(lot.supply!.coldReady!).toBeLessThan(lot.labEnd!);
    expect(lot.supply!.requested).toBe(lot.labEnd);
    expect(lot.units[0].thawReserved).toBe(lot.labEnd! + 10);
    expect(lot.status).toBe("complete");
    const feeds = events.filter((e) => e.from === "RT" && e.to === "F1");
    expect(feeds.map((e) => e.units)).toEqual([2, 2, 1]);
    expect(feeds.flatMap((e) => e.itemIds)).toEqual(lot.units.map((u) => u.id));
  });

  it("expires during the first thaw and cancels all remaining withdrawals", () => {
    const study = chainStudy();
    study.options.thawSlots = 1;
    weekRoutes(study.site).routes[0].upper.material.outtime = 4;
    const week = run(study);
    const [lot] = week.lots;
    const [first, ...rest] = lot.units;
    const deadline = lot.batchEnd! + 240 + first.exit! - first.frozen!;
    expect(lot).toMatchObject({
      status: "expired",
      end: deadline,
      expiredItemId: first.id,
    });
    expect(first.arrived!).toBeLessThan(deadline);
    expect(first.thawed).toBeUndefined();
    expect(rest.every((u) => u.exit === undefined)).toBe(true);
    expect(lot.filmStart).toBeUndefined();
    expect(week.events.filter((e) => e.kind === "loss")).toMatchObject([
      { start: deadline, itemId: first.id, assetId: "RT" },
    ]);
  });

  it("reports a loss at the film line when the first pallet expires there waiting for the rest", () => {
    const study = chainStudy();
    const { material } = weekRoutes(study.site).routes[0].upper;
    material.thaw = 0;
    material.outtime = 4;
    study.options.thawSlots = 1;
    const {
      lots: [lot],
      events,
    } = run(study);
    const [first, second] = lot.units;
    expect(first.atFilm!).toBeLessThan(lot.end!);
    expect(second.arrived!).toBeLessThan(lot.end!);
    expect(second.feedPickup).toBeUndefined();
    expect(lot.ready).toBeUndefined();
    expect(lot.usedKg).toBe(0);
    expect(events.filter((e) => e.kind === "loss")).toMatchObject([
      { start: lot.end, itemId: first.id, assetId: "F1" },
    ]);
  });

  it("keeps resin cold during a shutdown that would otherwise exhaust its outtime in transit", () => {
    const study = chainStudy();
    const { material } = weekRoutes(study.site).routes[0].upper;
    material.thaw = 0;
    material.outtime = 16;
    study.plan.orders[0].release = SAT22 - 1000;
    study.options.logistics24 = false;
    study.options.thawSlots = 1;
    study.options.protectColdPickup = false;
    const week = run(study);
    const [exposed] = week.lots;
    const [first] = exposed.units;
    expect(first.exit!).toBeLessThan(SAT22);
    expect(exposed.status).toBe("expired");
    expect(exposed.end!).toBeLessThan(SUN22);
    // The vehicle completes its journey after reopening. Expired resin
    // must not enter production even when it physically reaches the bay.
    expect(first.arrived!).toBeGreaterThan(SUN22);
    expect(places(week, "RT", SUN22)).toBe(1);
    expect(places(week, "RT", first.arrived!)).toBe(0);
    expect(first.feedPickup).toBeUndefined();
    expect(exposed.filmStart).toBeUndefined();

    study.options.protectColdPickup = true;
    const [protectedLot] = run(study).lots;
    expect(protectedLot.supply!.requested).toBe(exposed.supply!.requested);
    expect(protectedLot.units[0].exit).toBe(SUN22 + 2);
    expect(protectedLot.filmStart!).toBeLessThan(WEEK);
    expect(protectedLot.usedKg).toBeGreaterThan(0);
  });

  it("carries a thawing pallet across the week boundary with the others still frozen", () => {
    const study = chainStudy();
    const { site, plan, options } = study;
    options.thawSlots = 1;
    weekRoutes(site).routes[0].upper.material.thaw = 3;
    plan.orders[0].release = WEEK - 1200;
    const [open] = run(study).lots;
    expect(open.status).toBe("open");
    expect(open.units[0].arrived!).toBeLessThan(WEEK);
    expect(open.units[0].thawed).toBeUndefined();
    expect(
      open.units.slice(1).every((u) => u.frozen && u.exit === undefined),
    ).toBe(true);
    const both = simulatePeriod(site, [plan, emptyPlan()], options);
    expect(both.issues).toEqual([]);
    const [lot] = both.lots;
    expect(lot.units[0].arrived).toBe(open.units[0].arrived);
    expect(lot.units[0].thawed).toBe(open.units[0].arrived! + 3 * 60);
    expect(lot).toMatchObject({ status: "complete", usedKg: 480 });
  });
});
