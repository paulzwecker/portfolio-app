import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { dispatchWindow, stagingTime, type DispatchTravel } from "./week-flow";
import type { TravelLeg, WeekOptions, WeekOrder } from "./week-model";
import { weekRoutes } from "./week-routes";
import { travelKey, travelLegs, travelTime } from "./week-travel";

function fixture() {
  const { site, plan, options } = baselineV7Study();
  const order: WeekOrder = {
    ...plan.orders[0],
    batches: 1,
    target: 1000,
    due: 7920,
  };
  const { routes, sales } = weekRoutes(site);
  const route = routes.find((r) => r.id === order.routeId)!;
  const run = (travelTimes: TravelLeg[], patch: Partial<WeekOptions> = {}) => {
    const result = simulateWeek(
      site,
      { ...plan, orders: [order] },
      {
        ...options,
        dynamicLogistics: true,
        vehicles: 4,
        returnMinutes: 0,
        logistics24: true,
        production24: true,
        travelTimes,
        ...patch,
      },
    );
    expect(result.issues).toEqual([]);
    return result;
  };
  return { site, route, sale: sales[0], order, run };
}

describe("Directed transport times", () => {
  it("lists the real paths once and retains route-specific defaults until overridden", () => {
    const { site, route, sale } = fixture();
    const legs = travelLegs(site);
    expect(new Set(legs.map(travelKey)).size).toBe(legs.length);
    const freezer = route.upper.freezer;
    const dispatch = route.dispatch;
    expect(legs).toContainEqual(
      expect.objectContaining({
        from: freezer.id,
        to: dispatch.id,
        variable: true,
      }),
    );
    expect(
      legs.some((leg) => leg.from === dispatch.id && leg.to === freezer.id),
    ).toBe(false);
    const options = standardWeek();
    expect(travelTime(options, freezer, dispatch, route.dispatchMove)).toBe(60);
    expect(
      travelTime(options, freezer, sale.shipping, sale.upper.outboundMinutes),
    ).toBe(90);
    options.travelTimes = [{ from: freezer.id, to: dispatch.id, minutes: 0 }];
    expect(travelTime(options, freezer, dispatch, 60)).toBe(0);
    expect(travelTime(options, freezer, sale.shipping, 90)).toBe(0);
    expect(travelTime(options, dispatch, freezer, 60)).toBe(60);
    expect(travelKey({ from: "A→B", to: "C" })).not.toBe(
      travelKey({ from: "A", to: "B→C" }),
    );
  });

  it("uses each calibrated leg on the loaded trip and back-plans the same thaw and pickup times", () => {
    const { order, route, run } = fixture();
    order.bookings = [
      { batch: 1, step: "T1", assetId: route.tape.id, at: 4080 },
      { batch: 1, step: "T1.1-S", assetId: route.slitter.id, at: 6120 },
      { batch: 1, step: "T1.2-S", assetId: route.slitter.id, at: 6120 },
    ];
    const travelTimes = [
      { from: "M2", to: "AB2", minutes: 8 },
      { from: "AB2", to: "TK", minutes: 11 },
      { from: "TK", to: "RT", minutes: 13 },
      { from: "RT", to: "F2", minutes: 17 },
      { from: "F2", to: "TK", minutes: 19 },
      { from: "RT", to: "T2", minutes: 23 },
      { from: "T2", to: "TK", minutes: 29 },
      { from: "RT", to: "S2", minutes: 31 },
      { from: "S2", to: "TK", minutes: 37 },
      { from: "TK", to: "ship", minutes: 41 },
    ];
    const result = run(travelTimes, { rollBuffers: true, pickupHours: 12 });
    const [lot] = result.lots;
    const loaded = result.events.filter((e) => e.transportPhase === "loaded");
    expect(lot.status).toBe("complete");
    expect(lot.units[0].pickup! - lot.batchEnd!).toBe(8 + 2);
    for (const leg of travelTimes.slice(1)) {
      const trips = loaded.filter(
        (e) => e.from === leg.from && e.to === leg.to,
      );
      expect(trips.length, travelKey(leg)).toBeGreaterThan(0);
      for (const trip of trips) expect(trip.end - trip.start).toBe(leg.minutes);
    }
    const film = lot.items.find((i) => i.kind === "upper")!;
    expect(film.available).toBe(4080);
    expect(film.available! - film.exit!).toBe(13 + 2 + 18 * 60 + 2 + 23 + 2);
    expect(lot.shipReady).toBe(6480);
    expect(lot.pickupAt).toBe(lot.shipReady);
  });

  it.each([
    [15, 45],
    [45, 15],
    [0, 21],
  ])(
    "stages one frozen and one warm bundle on the same truck using %i and %i minute trips",
    (cold, direct) => {
      const { order, run } = fixture();
      order.due = 5040;
      const result = run(
        [
          { from: "TK", to: "ship", minutes: cold },
          { from: "S2", to: "ship", minutes: direct },
        ],
        { vehicles: 1, drivers: 1, pickupHours: 12, freezerSlots: 1 },
      );
      const [lot] = result.lots;
      const bundles = lot.items.filter((i) => i.kind === "slit");
      const frozen = bundles.find((i) => i.frozen !== undefined)!;
      const warm = bundles.find((i) => i.frozen === undefined)!;
      expect(lot).toMatchObject({
        status: "complete",
        shipReady: 3600,
        pickupAt: 3600,
      });
      expect(frozen.available! - frozen.exit!).toBe(cold + 2);
      expect(warm.available! - frozen.available!).toBe(direct + 4);
      expect(warm.available).toBe(lot.shipReady);
    },
  );

  it("keeps a direct trip independent of the freezer detour and applies the sale leg to resin", () => {
    const { sale, order, run } = fixture();
    const direct = run(
      [
        { from: "F2", to: "T2", minutes: 9 },
        { from: "F2", to: "TK", minutes: 250 },
      ],
      { dynamicLogistics: false },
    );
    const film = direct.lots[0].items.find((i) => i.kind === "upper")!;
    expect(film.frozen).toBeUndefined();
    expect(film.available! - film.release!).toBe(9);
    order.routeId = sale.id;
    order.target = sale.upper.kg;
    const result = run(
      [{ from: sale.upper.freezer.id, to: sale.shipping.id, minutes: 27 }],
      { pickupHours: 12 },
    );
    const [lot] = result.lots;
    expect(lot.status).toBe("complete");
    expect(lot.units[0].arrived! - lot.units[0].exit!).toBe(27 + 2);
    expect(lot.shipReady).toBe(lot.pickupAt);
  });
});

describe("Dispatch timing by origin", () => {
  function forecast(
    travel: DispatchTravel,
    loads: number[],
    drivers = 1,
    dynamicLogistics = true,
  ) {
    return dispatchWindow(
      0,
      120,
      travel,
      loads,
      {
        ...standardWeek(),
        pickupHours: 1,
        pickupEarlyHours: 0,
        vehicleSlots: 2,
        vehicles: 2,
        dynamicLogistics,
        drivers,
        returnMinutes: 5,
      },
      "rolls",
    );
  }

  it("keeps all-direct and partial freezer pickups reachable until the split is known", () => {
    const options = {
      ...standardWeek(),
      dynamicLogistics: true,
      vehicles: 1,
      drivers: 1,
      vehicleSlots: 4,
      pickupHours: 1,
      pickupEarlyHours: 0,
      returnMinutes: 0,
    };
    // Two full-length trips for five direct bundles. A mixed origin
    // needs just one long and one short trip.
    expect(stagingTime(0, 120, [10, 40], 5, options)).toBe(120 - 2 * 44);
    // Starting at minute 40 the longer mix would call for the next truck.
    // The mixed case can still be dispatched at minute 62.
    expect(stagingTime(40, 120, [10, 40], 5, options)).toBe(120 - 44 - 14);
    // One direct bundle cannot use the slower, unrelated freezer route.
    expect(stagingTime(0, 120, [90, 10], 1, options)).toBe(106);
    expect(stagingTime(0, 120, [20, 20], 2, options)).toBe(120 - 2 * 24);
  });

  it("uses only the occupied origin and preserves identical travel times", () => {
    expect(forecast([10, 80], [2, 0])).toEqual(forecast(10, [2, 0]));
    expect(forecast([80, 10], [0, 2])).toEqual(forecast(10, [0, 2]));
    expect(forecast([17, 17], [3, 2])).toEqual(forecast(17, [3, 2]));
  });

  it("counts partial loads separately and respects parallel vehicle and driver limits", () => {
    // One long trip, two short trips, three sets of handling, two empty legs.
    expect(forecast([30, 10], [1, 3])).toEqual({
      request: 43,
      latest: 48,
      slot: 120,
    });
    expect(forecast([30, 10], [1, 3], 2)).toEqual({
      request: 62,
      latest: 67,
      slot: 120,
    });
    expect(forecast([30, 10], [1, 3], 2, false)).toEqual({
      request: 90,
      latest: 90,
      slot: 120,
    });
    expect(forecast([50, 80], [1, 2]).slot).toBe(180);
  });
});
