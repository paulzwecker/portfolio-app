import { describe, expect, it } from "vitest";
import type { Asset } from "./model";
import {
  WEEK,
  type WeekItem,
  type WeekLot,
  type WeekOptions,
} from "./week-model";
import { SAT22, SUN22, WeekCalendar } from "./week-calendar";
import { emptyPlan, standardWeek } from "./week-defaults";
import { simulateWeek } from "./week-engine";
import { retrievalEstimate, rollFlow } from "./week-flow";
import { weekExample, weekRoutes } from "./week-routes";

function fixture(settings: Partial<WeekOptions> = {}, frozen = 0) {
  const site = weekExample();
  const route = weekRoutes(site).routes[0];
  const { freezer, thaw } = route.upper;
  const { tape, tapeRecipe } = route;
  const material = { ...route.upperMaterial, thaw: 0.5, warm: 0 };
  const inbound: Asset = {
    ...thaw,
    id: "incoming",
    kind: "inbound",
    capacity: 1,
  };
  const options = { ...standardWeek(), production24: true, ...settings };
  const result = simulateWeek(site, emptyPlan(), options);
  for (const a of [freezer, thaw, inbound]) result.capacity[a.id] = 1;
  const calendar = new WeekCalendar(site, options, result, 1);
  const { storage } = calendar;
  const row: WeekItem = {
    id: "A-1-O1-rest",
    kind: "upper",
    parents: ["A-1-O1"],
    assetId: tape.id,
    area: 400,
    at: 0,
    frozen,
    expires: frozen + 300,
    release: 0,
  };
  const job: WeekLot = {
    id: "A-1",
    orderId: "A",
    routeId: route.id,
    product: route.upper.product.name,
    kg: 0,
    packs: "",
    units: [],
    items: [row],
    area: 0,
    plannedArea: 0,
    usedKg: 0,
    status: "open",
    reason: "",
  };
  storage.occupy(job, freezer, () => {}, row);
  const deadlines: number[] = [];
  const departures: number[] = [];
  const arrivals: number[] = [];
  const flow = rollFlow(
    calendar,
    storage,
    job,
    freezer,
    thaw,
    (delay, call) =>
      calendar.at(calendar.now + Math.ceil(delay), () => {
        if (job.status === "open") call();
      }),
    (item) => {
      deadlines.push(item.expires);
      calendar.at(
        item.expires,
        () => {
          if (row.available !== undefined) return;
          job.status = "expired";
          row.removedAt = calendar.now;
          storage.cancel(job, row.id);
        },
        true,
      );
    },
  );
  const start = (target?: number, staging?: Asset) =>
    flow.retrieve(
      tape,
      tapeRecipe,
      row,
      material,
      10,
      target,
      () => {
        expect(row.exit).toBe(calendar.now);
        expect(storage.free(freezer)).toBe(1);
        departures.push(calendar.now);
      },
      () => {
        expect(row.available).toBe(calendar.now);
        arrivals.push(calendar.now);
      },
      staging,
    );
  const estimate = () =>
    retrievalEstimate(calendar, freezer, thaw, tape, material, 10, frozen);
  const block = (asset: Asset, until: number) =>
    storage.occupy(
      { ...job, id: "other" },
      asset,
      (release) => calendar.at(until, release),
      undefined,
      1,
    );
  return {
    calendar,
    row,
    job,
    start,
    estimate,
    deadlines,
    departures,
    arrivals,
    block,
    storage,
    freezer,
    thaw,
    inbound,
    result,
    options,
    tape,
    material,
  };
}

describe("Withdraw an already frozen film remnant", () => {
  it("counts time already spent cold, takes both directed travel times and restores remaining outtime only at pickup", () => {
    const {
      calendar,
      row,
      start,
      estimate,
      options,
      material,
      freezer,
      thaw,
      tape,
      inbound,
      storage,
      job,
      departures,
      deadlines,
      arrivals,
    } = fixture({ coldMinutes: 30 }, 10);
    options.travelTimes = [
      { from: freezer.id, to: thaw.id, minutes: 7 },
      { from: thaw.id, to: tape.id, minutes: 13 },
    ];
    material.warm = 0.25;
    calendar.at(35, () => {
      expect(estimate()).toEqual({ arrival: 105, exposure: 65 });
      start(undefined, inbound);
    });
    calendar.at(39, () => expect(storage.free(freezer)).toBe(0));
    calendar.at(42, () => expect(storage.free(thaw)).toBe(0));
    calendar.at(106, () => {
      expect(storage.free(thaw)).toBe(1);
      expect(storage.free(inbound)).toBe(0);
      storage.release(job, inbound, row);
    });
    calendar.run();
    expect(row).toMatchObject({
      frozen: 10,
      exit: 40,
      expires: 340,
      available: 105,
    });
    expect(departures).toEqual([40]);
    expect(deadlines).toEqual([340]);
    expect(arrivals).toEqual([105]);
    expect(storage.free(inbound)).toBe(1);
  });

  it("holds the original cold slot until both the booking and a new tape shutdown permit withdrawal", () => {
    const { calendar, start, departures, arrivals, deadlines } = fixture({
      outageAsset: "T1",
      outageStart: 145,
      outageMinutes: 95,
    });
    start(150);
    calendar.run();
    expect(departures).toEqual([190]);
    expect(arrivals).toEqual([240]);
    expect(deadlines).toEqual([490]);
  });

  it("waits in the freezer for thaw space and in the thaw slot for inbound space", () => {
    const {
      calendar,
      start,
      block,
      thaw,
      inbound,
      storage,
      departures,
      arrivals,
      deadlines,
    } = fixture();
    block(thaw, 20);
    block(inbound, 70);
    start(undefined, inbound);
    calendar.at(65, () => expect(storage.free(thaw)).toBe(0));
    calendar.at(71, () => expect(storage.free(thaw)).toBe(1));
    calendar.run();
    expect(departures).toEqual([20]);
    expect(arrivals).toEqual([80]);
    expect(deadlines).toEqual([320]);
  });

  it("withdraws a pending thaw request without losing the cold reservation or blocking a retry", () => {
    const {
      calendar,
      start,
      block,
      thaw,
      storage,
      freezer,
      departures,
      arrivals,
    } = fixture();
    block(thaw, 25);
    const cancel = start();
    calendar.at(10, () => {
      expect(cancel()).toBe(true);
      expect(cancel()).toBe(false);
      expect(storage.free(freezer)).toBe(0);
      start(150);
    });
    calendar.at(30, () => expect(storage.free(thaw)).toBe(1));
    calendar.run();
    expect(departures).toEqual([100]);
    expect(arrivals).toEqual([150]);
  });

  it.each([1, 2])(
    "cancels the vehicle at %i during loading, releases the thaw slot and retries exactly once",
    (at) => {
      const {
        calendar,
        start,
        storage,
        freezer,
        thaw,
        departures,
        arrivals,
        deadlines,
        estimate,
        result,
      } = fixture({ dynamicLogistics: true });
      expect(estimate()).toEqual({ arrival: 58, exposure: 56 });
      const cancel = start();
      calendar.at(
        at,
        () => {
          expect(storage.free(thaw)).toBe(0);
          expect(cancel()).toBe(true);
          expect(storage.free(thaw)).toBe(1);
          expect(storage.free(freezer)).toBe(0);
          start();
        },
        true,
      );
      calendar.run();
      expect(departures).toEqual([4]);
      expect(deadlines).toEqual([304]);
      expect(arrivals).toEqual([60]);
      expect(result.loadedTrips).toBe(2);
    },
  );

  it("keeps an assigned trip alive after physical pickup and refuses duplicate reservations", () => {
    const { calendar, start, departures, arrivals } = fixture({
      dynamicLogistics: true,
    });
    const cancel = start();
    expect(start()()).toBe(false);
    calendar.at(3, () => expect(cancel()).toBe(false));
    calendar.at(4, () => expect(start()()).toBe(false));
    calendar.run();
    expect(departures).toEqual([2]);
    expect(arrivals).toEqual([58]);
  });

  it("uses the rearmed expiry while waiting for an inbound slot", () => {
    const {
      calendar,
      start,
      block,
      inbound,
      row,
      storage,
      thaw,
      departures,
      arrivals,
    } = fixture({ coldMinutes: 120 });
    row.expires = 45;
    block(inbound, 200);
    start(undefined, inbound);
    calendar.run();
    expect(departures).toEqual([120]);
    expect(arrivals).toEqual([]);
    expect(row.removedAt).toBe(165);
    expect(storage.free(thaw)).toBe(1);
    expect(storage.free(inbound)).toBe(1);
  });

  it.each([false, true])(
    "forecasts the weekend and respects protected cold pickups (%s)",
    (protectedPickup) => {
      const { calendar, start, estimate, departures, arrivals, row } = fixture({
        dynamicLogistics: true,
        protectColdPickup: protectedPickup,
      });
      row.expires = WEEK;
      calendar.at(SAT22 - 7, () => {
        expect(estimate()).toEqual({
          arrival: SUN22 + (protectedPickup ? 58 : 51),
          exposure: 56,
        });
        start();
      });
      calendar.run();
      expect(departures).toEqual([protectedPickup ? SUN22 + 2 : SAT22 - 5]);
      expect(arrivals).toEqual([SUN22 + (protectedPickup ? 58 : 51)]);
    },
  );
});
