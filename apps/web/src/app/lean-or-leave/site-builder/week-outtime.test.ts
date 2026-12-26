import { describe, expect, it } from "vitest";
import { baselineV7Study } from "./baseline-v7";
import { bookingSteps } from "./week-bookings";
import { WeekCalendar } from "./week-calendar";
import { simulateWeek } from "./week-engine";
import type { WeekOptions, WeekOrder } from "./week-model";
import { weekRoutes } from "./week-routes";
import { weekStorage } from "./week-storage";

function example() {
  const { site, plan, options } = baselineV7Study();
  const order: WeekOrder = { ...plan.orders[0], batches: 1, target: 3000 };
  const route = weekRoutes(site).routes.find((r) => r.id === order.routeId)!;
  const run = (patch: Partial<WeekOptions> = {}) => {
    const result = simulateWeek(
      site,
      { ...plan, orders: [order] },
      { ...options, ...patch },
    );
    expect(result.issues).toEqual([]);
    return result;
  };
  const delayTape = () => {
    order.target = 1000;
    order.bookings = [
      { step: "T1", batch: 1, assetId: route.tape.id, at: 7800 },
    ];
  };
  return { site, options, route, run, delayTape, order };
}

describe("Material exposure from mixing to handover", () => {
  it("carries a tighter film limit through both master rolls even without a freezer detour", () => {
    const { route, run } = example();
    route.upperMaterial.outtime = 5;
    const result = run();
    const [lot] = result.lots;
    const film = lot.items.find((i) => i.kind === "upper")!;
    const daughters = lot.items.filter((i) => i.parents.includes(film.id));
    expect(daughters).toHaveLength(2);
    expect(film.expires).toBe(film.at + 5 * 60);
    expect(film.consumed).toBe(daughters[0].at);
    for (const roll of daughters) expect(roll.expires).toBe(film.expires);
    expect(lot).toMatchObject({ status: "expired", end: film.expires });
    expect(result.onTime).toBe(0);
    expect(result.area).toBe(0);
    expect(result.events.filter((e) => e.kind === "loss")).toHaveLength(1);
  });

  it("checks a released bundle through the full lot handover, accepting the exact deadline", () => {
    const { route, run } = example();
    const [reference] = run().lots;
    const first = reference.items.find((i) => i.kind === "slit")!;
    const budget = reference.end! - first.at;
    expect(first.release!).toBeLessThan(reference.end! - 1);
    route.slitMaterial.outtime = budget / 60;
    const [exact] = run().lots;
    expect(exact.status).toBe("complete");
    expect(exact.items.find((i) => i.id === first.id)).toMatchObject({
      consumed: reference.end,
      expires: reference.end,
    });

    route.slitMaterial.outtime = (budget - 1) / 60;
    const failed = run();
    expect(failed.lots[0]).toMatchObject({
      status: "expired",
      end: reference.end! - 1,
      reason: "Outtime · " + first.id,
    });
    expect(failed.onTime).toBe(0);
    expect(
      failed.lots[0].items.find((i) => i.id === first.id)?.consumed,
    ).toBeUndefined();
  });

  it("budgets empty returns on both legs when one driver makes multiple resin trips", () => {
    const { order, route, run } = example();
    const target = 2 * 24 * 60;
    order.bookings = bookingSteps(order, route, 1)
      .filter((job) => job.assetId === route.upper.film.id)
      .map(({ assetId, step }) => ({ assetId, step, batch: 1, at: target }));
    const result = run({
      dynamicLogistics: true,
      drivers: 1,
      vehicles: 1,
      vehicleSlots: 1,
      packaging: "drums",
      returnMinutes: 15,
    });
    const [lot] = result.lots;
    expect(lot.units).toHaveLength(2);
    expect(lot.ready!).toBeLessThanOrEqual(target);
    expect(lot.filmStart).toBe(target);
    const shortestStay = Math.min(
      ...lot.units.map((unit) => unit.exit! - unit.frozen!),
    );
    expect(lot.expires).toBe(
      lot.batchEnd! + route.upper.material.outtime! * 60 + shortestStay,
    );
  });

  it("pauses each film only for its own physical stay, then inherits the shortest remaining clock", () => {
    const { run, delayTape } = example();
    delayTape();
    const result = run({ rollBuffers: true });
    const [lot] = result.lots;
    expect(lot.status).toBe("complete");
    const films = lot.items.filter(
      (i) => i.kind === "upper" || i.kind === "lower",
    );
    expect(films).toHaveLength(2);
    for (const film of films) {
      expect(film.frozen!).toBeLessThan(lot.expires!);
      expect(film.exit!).toBeGreaterThan(lot.expires!);
      expect(film.expires).toBe(lot.expires! + film.exit! - film.frozen!);
    }
    const tightest = Math.min(...films.map((film) => film.expires));
    expect(films[0].expires).not.toBe(films[1].expires);
    for (const row of lot.items.filter(
      (i) => i.kind === "tape" || i.kind === "slit",
    )) {
      expect(row.expires).toBe(tightest);
      expect(row.consumed!).toBeLessThanOrEqual(row.expires);
    }
    expect(result.events.some((e) => e.kind === "loss")).toBe(false);
  });

  it("does not grant cold time for a reservation or finish a delivery after expiry", () => {
    const { route, run, delayTape } = example();
    delayTape();
    route.upperMaterial.outtime = 1.5;
    const result = run({ rollBuffers: true });
    const [lot] = result.lots;
    const film = lot.items.find((i) => i.kind === "upper")!;
    expect(lot).toMatchObject({ status: "expired", end: film.at + 90 });
    expect(film.frozen).toBeUndefined();
    expect(film.exit).toBeUndefined();
    expect(
      result.events.some(
        (e) =>
          e.kind === "storage" && e.itemId === film.id && e.end === lot.end,
      ),
    ).toBe(true);
    expect(result.events.filter((e) => e.kind === "loss")).toHaveLength(1);
    expect(lot.items.some((i) => i.kind === "tape")).toBe(false);
  });

  it("attributes a storage wait only to the expired roll or its whole resin batch", () => {
    const { site, options, route, run } = example();
    const [sample] = run().lots;
    const lot = { ...sample, status: "open" as const, end: undefined };
    const [top, bottom] = lot.items;
    const { freezer, thaw } = route.upper;
    const result = simulateWeek(site, { orders: [], campaign: 1 }, options);
    result.capacity[freezer.id] = result.capacity[thaw.id] = 0;
    const storage = weekStorage(new WeekCalendar(site, options, result, 1));
    const unavailable = () => {
      throw Error("The requested slot is occupied");
    };
    storage.occupy(lot, thaw, unavailable, bottom);
    expect(storage.cancel(lot, top.id)).toBeUndefined();

    storage.occupy(lot, thaw, unavailable, bottom);
    storage.occupy(lot, freezer, unavailable, top);
    expect(storage.cancel(lot, top.id)).toBe(freezer);

    storage.occupy(lot, freezer, unavailable);
    expect(storage.cancel(lot, lot.units[0].id)).toBe(freezer);
  });
});
